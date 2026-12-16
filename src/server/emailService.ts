import type { Router, Response } from 'express';
import nodemailer from 'nodemailer';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import { companySettings } from '../db/schema.ts';
import type { AuthRequest } from '../middleware/auth.ts';

export type EmailProviderType = 'none' | 'smtp' | 'brevo' | 'resend' | 'mailgun';

export interface StoredEmailConfig {
  provider: EmailProviderType;
  fromName: string;
  fromEmail: string;
  replyTo: string;
  // SMTP
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean; // true = SSL/TLS 465, false = STARTTLS 587
  smtpUser: string;
  smtpPassword?: string;
  // Transactional APIs (Brevo / Resend / Mailgun)
  apiKey?: string;
  mailgunDomain: string;
  mailgunRegion: 'eu' | 'us';
  // Legacy / workspace display fields preserved if present
  imapHost?: string;
  imapPort?: number;
  webmailUrl?: string;
  updatedAt?: string;
}

export interface EmailDeliveryLogEntry {
  id: string;
  to: string;
  subject: string;
  category: string;
  provider: EmailProviderType | 'env_smtp';
  status: 'sent' | 'failed' | 'preview';
  messageId?: string;
  error?: string;
  createdAt: string;
}

export interface SendEmailInput {
  to: string;
  subject: string;
  text: string;
  html?: string;
  category:
    | 'order_confirmation'
    | 'order_status'
    | 'email_verification'
    | 'password_reset'
    | 'sav_reply'
    | 'rma_confirmation'
    | 'stock_alert'
    | 'abandoned_cart'
    | 'test'
    | 'system';
  replyTo?: string;
}

export interface SendEmailResult {
  delivered: boolean;
  via: 'smtp' | 'brevo' | 'resend' | 'mailgun' | 'preview';
  messageId?: string;
  error?: string;
}

const DEFAULT_EMAIL_CONFIG: StoredEmailConfig = {
  provider: 'none',
  fromName: '',
  fromEmail: '',
  replyTo: '',
  smtpHost: '',
  smtpPort: 587,
  smtpSecure: false,
  smtpUser: '',
  smtpPassword: '',
  apiKey: '',
  mailgunDomain: '',
  mailgunRegion: 'eu',
};

const BLOCKED_SMTP_HOSTS = new Set([
  'localhost',
  '127.0.0.1',
  '0.0.0.0',
  '::1',
  '169.254.169.254',
  'metadata.google.internal',
]);

const MAILGUN_DOMAIN_RE = /^[a-zA-Z0-9][a-zA-Z0-9.-]{1,250}[a-zA-Z0-9]$/;

export function escapeHtml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isSafeSmtpHost(host: string): boolean {
  const cleaned = host.trim().toLowerCase();
  if (!cleaned || cleaned.length > 253) return false;
  if (BLOCKED_SMTP_HOSTS.has(cleaned)) return false;
  if (cleaned.startsWith('127.') || cleaned.startsWith('169.254.') || cleaned.startsWith('10.')) return false;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(cleaned)) return false;
  if (cleaned.startsWith('192.168.')) return false;
  return /^[a-z0-9][a-z0-9.-]*[a-z0-9]$/.test(cleaned);
}

function normalizeStoredConfig(raw: Record<string, any> | undefined, company?: { tradeName?: string; companyName?: string; email?: string } | null): StoredEmailConfig {
  const r = raw || {};
  let provider: EmailProviderType = ['none', 'smtp', 'brevo', 'resend', 'mailgun'].includes(r.provider)
    ? r.provider
    : 'none';

  // Auto-upgrade legacy config that only had smtpHost filled
  if (provider === 'none' && typeof r.smtpHost === 'string' && r.smtpHost.trim() && r.smtpPassword) {
    provider = 'smtp';
  }

  return {
    provider,
    fromName: String(r.fromName || company?.tradeName || company?.companyName || 'Boutique'),
    fromEmail: String(r.fromEmail || company?.email || ''),
    replyTo: String(r.replyTo || company?.email || ''),
    smtpHost: String(r.smtpHost || ''),
    smtpPort: Number(r.smtpPort) > 0 && Number(r.smtpPort) <= 65535 ? Number(r.smtpPort) : 587,
    smtpSecure: Boolean(r.smtpSecure),
    smtpUser: String(r.smtpUser || ''),
    smtpPassword: typeof r.smtpPassword === 'string' ? r.smtpPassword : '',
    apiKey: typeof r.apiKey === 'string' ? r.apiKey : '',
    mailgunDomain: String(r.mailgunDomain || ''),
    mailgunRegion: r.mailgunRegion === 'us' ? 'us' : 'eu',
    imapHost: typeof r.imapHost === 'string' ? r.imapHost : undefined,
    imapPort: typeof r.imapPort === 'number' ? r.imapPort : undefined,
    webmailUrl: typeof r.webmailUrl === 'string' ? r.webmailUrl : undefined,
    updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : undefined,
  };
}

function resolveEnvSmtpFallback(company?: { tradeName?: string; companyName?: string; email?: string } | null): StoredEmailConfig | null {
  const host = (process.env.SMTP_HOST || '').trim();
  if (!host) return null;
  const port = Number(process.env.SMTP_PORT || 587) || 587;
  const fromEmail = (process.env.SMTP_FROM || process.env.SMTP_USER || company?.email || '').trim();
  return {
    ...DEFAULT_EMAIL_CONFIG,
    provider: 'smtp',
    fromName: (process.env.SMTP_FROM_NAME || company?.tradeName || company?.companyName || 'Boutique').trim(),
    fromEmail,
    replyTo: (company?.email || fromEmail).trim(),
    smtpHost: host,
    smtpPort: port,
    smtpSecure: process.env.SMTP_SECURE === 'true' || port === 465,
    smtpUser: (process.env.SMTP_USER || '').trim(),
    smtpPassword: process.env.SMTP_PASS || '',
  };
}

export function isProviderReady(cfg: StoredEmailConfig): boolean {
  if (!cfg.fromEmail || !cfg.fromEmail.includes('@')) return false;
  if (cfg.provider === 'smtp') {
    return Boolean(cfg.smtpHost.trim() && isSafeSmtpHost(cfg.smtpHost) && cfg.smtpPort > 0);
  }
  if (cfg.provider === 'brevo' || cfg.provider === 'resend') {
    return Boolean(cfg.apiKey && cfg.apiKey.trim().length >= 8);
  }
  if (cfg.provider === 'mailgun') {
    return Boolean(
      cfg.apiKey &&
        cfg.apiKey.trim().length >= 8 &&
        cfg.mailgunDomain &&
        MAILGUN_DOMAIN_RE.test(cfg.mailgunDomain.trim())
    );
  }
  return false;
}

export async function loadActiveEmailConfig(): Promise<{
  config: StoredEmailConfig;
  isConfigured: boolean;
  envFallbackActive: boolean;
  company: typeof companySettings.$inferSelect | null;
  logs: EmailDeliveryLogEntry[];
}> {
  const [comp] = await db.select().from(companySettings).limit(1);
  const ws = (comp?.workspaceModulesConfig || {}) as Record<string, any>;
  const dbCfg = normalizeStoredConfig(ws.email, comp || null);
  const logs: EmailDeliveryLogEntry[] = Array.isArray(ws._emailLogs) ? ws._emailLogs : [];

  if (dbCfg.provider !== 'none' && isProviderReady(dbCfg)) {
    return { config: dbCfg, isConfigured: true, envFallbackActive: false, company: comp || null, logs };
  }

  const envCfg = resolveEnvSmtpFallback(comp || null);
  if (envCfg && isProviderReady(envCfg)) {
    return { config: envCfg, isConfigured: true, envFallbackActive: true, company: comp || null, logs };
  }

  return { config: dbCfg, isConfigured: false, envFallbackActive: false, company: comp || null, logs };
}

export async function isExternalEmailConfigured(): Promise<boolean> {
  const { isConfigured } = await loadActiveEmailConfig();
  return isConfigured;
}

export function sanitizeWorkspaceEmailForClient(rawWs: Record<string, any> | null | undefined): Record<string, any> {
  if (!rawWs || typeof rawWs !== 'object') return {};
  const {
    _menuNotificationsSeenByEmployee: _n,
    _customerEmailVerifications: _v,
    _customerPasswordResets: _p,
    _emailLogs: _l,
    _customerWishlists: _w,
    _stockAlerts: _sa,
    _abandonedCarts: _ac,
    _abandonedCartConfig: _acc,
    email,
    ...rest
  } = rawWs;

  if (!email || typeof email !== 'object') return rest;
  const { smtpPassword, apiKey, ...safeEmail } = email as Record<string, any>;
  return {
    ...rest,
    email: {
      ...safeEmail,
      hasSmtpPassword: Boolean(smtpPassword && String(smtpPassword).trim()),
      hasApiKey: Boolean(apiKey && String(apiKey).trim()),
    },
  };
}

async function appendEmailDeliveryLog(entry: EmailDeliveryLogEntry): Promise<void> {
  try {
    const [comp] = await db.select().from(companySettings).limit(1);
    if (!comp) return;
    const ws = (comp.workspaceModulesConfig || {}) as Record<string, any>;
    const existingLogs: EmailDeliveryLogEntry[] = Array.isArray(ws._emailLogs) ? ws._emailLogs : [];
    const nextLogs = [entry, ...existingLogs].slice(0, 80);
    await db
      .update(companySettings)
      .set({
        workspaceModulesConfig: {
          ...ws,
          _emailLogs: nextLogs,
        },
        updatedAt: new Date(),
      })
      .where(eq(companySettings.id, comp.id));
  } catch (err) {
    console.error('[EmailService] Impossible d’enregistrer le journal email:', err);
  }
}

async function sendViaSmtp(cfg: StoredEmailConfig, input: SendEmailInput, verifyFirst = false): Promise<{ messageId?: string }> {
  if (!isSafeSmtpHost(cfg.smtpHost)) {
    throw new Error('Hôte SMTP non autorisé ou invalide (les adresses locales/privées sont bloquées).');
  }
  const transporter = nodemailer.createTransport({
    host: cfg.smtpHost.trim(),
    port: cfg.smtpPort,
    secure: cfg.smtpSecure,
    requireTLS: !cfg.smtpSecure && cfg.smtpPort === 587,
    auth: cfg.smtpUser.trim()
      ? {
          user: cfg.smtpUser.trim(),
          pass: cfg.smtpPassword || '',
        }
      : undefined,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  });

  if (verifyFirst) {
    await transporter.verify();
  }

  const fromHeader = cfg.fromName.trim()
    ? `"${cfg.fromName.trim().replace(/"/g, '')}" <${cfg.fromEmail.trim()}>`
    : cfg.fromEmail.trim();

  const info = await transporter.sendMail({
    from: fromHeader,
    to: input.to.trim(),
    replyTo: (input.replyTo || cfg.replyTo || cfg.fromEmail).trim() || undefined,
    subject: input.subject,
    text: input.text,
    html: input.html,
  });

  return { messageId: info.messageId };
}

async function sendViaBrevo(cfg: StoredEmailConfig, input: SendEmailInput): Promise<{ messageId?: string }> {
  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'api-key': (cfg.apiKey || '').trim(),
    },
    body: JSON.stringify({
      sender: {
        name: cfg.fromName.trim() || 'Boutique',
        email: cfg.fromEmail.trim(),
      },
      to: [{ email: input.to.trim() }],
      replyTo: (input.replyTo || cfg.replyTo || cfg.fromEmail).trim()
        ? { email: (input.replyTo || cfg.replyTo || cfg.fromEmail).trim() }
        : undefined,
      subject: input.subject,
      textContent: input.text,
      htmlContent: input.html || `<pre style="font-family:sans-serif;white-space:pre-wrap">${escapeHtml(input.text)}</pre>`,
    }),
    signal: AbortSignal.timeout(15000),
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, any>;
  if (!res.ok) {
    throw new Error(`Brevo API (${res.status}): ${data.message || data.code || 'Erreur envoi Brevo'}`);
  }
  return { messageId: typeof data.messageId === 'string' ? data.messageId : undefined };
}

async function sendViaResend(cfg: StoredEmailConfig, input: SendEmailInput): Promise<{ messageId?: string }> {
  const fromHeader = cfg.fromName.trim()
    ? `${cfg.fromName.trim()} <${cfg.fromEmail.trim()}>`
    : cfg.fromEmail.trim();

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${(cfg.apiKey || '').trim()}`,
    },
    body: JSON.stringify({
      from: fromHeader,
      to: [input.to.trim()],
      reply_to: (input.replyTo || cfg.replyTo || '').trim() || undefined,
      subject: input.subject,
      text: input.text,
      html: input.html,
    }),
    signal: AbortSignal.timeout(15000),
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, any>;
  if (!res.ok) {
    throw new Error(`Resend API (${res.status}): ${data.message || data.name || 'Erreur envoi Resend'}`);
  }
  return { messageId: typeof data.id === 'string' ? data.id : undefined };
}

async function sendViaMailgun(cfg: StoredEmailConfig, input: SendEmailInput): Promise<{ messageId?: string }> {
  const domain = cfg.mailgunDomain.trim();
  if (!MAILGUN_DOMAIN_RE.test(domain)) {
    throw new Error('Domaine Mailgun invalide.');
  }
  const baseHost = cfg.mailgunRegion === 'us' ? 'https://api.mailgun.net' : 'https://api.eu.mailgun.net';
  const endpoint = `${baseHost}/v3/${encodeURIComponent(domain)}/messages`;

  const form = new URLSearchParams();
  form.set(
    'from',
    cfg.fromName.trim() ? `${cfg.fromName.trim()} <${cfg.fromEmail.trim()}>` : cfg.fromEmail.trim()
  );
  form.set('to', input.to.trim());
  if ((input.replyTo || cfg.replyTo || '').trim()) {
    form.set('h:Reply-To', (input.replyTo || cfg.replyTo || '').trim());
  }
  form.set('subject', input.subject);
  form.set('text', input.text);
  if (input.html) form.set('html', input.html);

  const authHeader = 'Basic ' + Buffer.from(`api:${(cfg.apiKey || '').trim()}`).toString('base64');
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: authHeader,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: form.toString(),
    signal: AbortSignal.timeout(15000),
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, any>;
  if (!res.ok) {
    throw new Error(`Mailgun API (${res.status}): ${data.message || 'Erreur envoi Mailgun'}`);
  }
  return { messageId: typeof data.id === 'string' ? data.id : undefined };
}

export async function sendTransactionalEmail(
  input: SendEmailInput,
  options?: { verifySmtpFirst?: boolean }
): Promise<SendEmailResult> {
  const recipient = (input.to || '').trim();
  if (!recipient || !recipient.includes('@')) {
    return { delivered: false, via: 'preview', error: 'Adresse destinataire invalide.' };
  }

  const { config, isConfigured, envFallbackActive } = await loadActiveEmailConfig();

  if (!isConfigured) {
    await appendEmailDeliveryLog({
      id: `mail_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      to: recipient,
      subject: input.subject,
      category: input.category,
      provider: 'none',
      status: 'preview',
      createdAt: new Date().toISOString(),
    });
    return { delivered: false, via: 'preview' };
  }

  try {
    let result: { messageId?: string } = {};
    if (config.provider === 'smtp') {
      result = await sendViaSmtp(config, input, Boolean(options?.verifySmtpFirst));
    } else if (config.provider === 'brevo') {
      result = await sendViaBrevo(config, input);
    } else if (config.provider === 'resend') {
      result = await sendViaResend(config, input);
    } else if (config.provider === 'mailgun') {
      result = await sendViaMailgun(config, input);
    } else {
      return { delivered: false, via: 'preview' };
    }

    await appendEmailDeliveryLog({
      id: `mail_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      to: recipient,
      subject: input.subject,
      category: input.category,
      provider: envFallbackActive ? 'env_smtp' : config.provider,
      status: 'sent',
      messageId: result.messageId,
      createdAt: new Date().toISOString(),
    });

    return {
      delivered: true,
      via: config.provider,
      messageId: result.messageId,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erreur inconnue lors de l’envoi de l’email.';
    console.error(`[EmailService:${config.provider}] Échec envoi vers ${recipient}:`, msg);
    await appendEmailDeliveryLog({
      id: `mail_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      to: recipient,
      subject: input.subject,
      category: input.category,
      provider: envFallbackActive ? 'env_smtp' : config.provider,
      status: 'failed',
      error: msg.slice(0, 300),
      createdAt: new Date().toISOString(),
    });
    return {
      delivered: false,
      via: config.provider === 'none' ? 'preview' : config.provider,
      error: msg,
    };
  }
}

// =========================================================================
// TEMPLATES HTML TRANSACTIONNELS (ÉCHAPPEMENT STRICT)
// =========================================================================

function wrapEmailLayout(params: {
  shopName: string;
  title: string;
  bodyHtml: string;
  footerNote?: string;
}): string {
  return `<!DOCTYPE html>
<html lang="fr">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:24px;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0f172a;">
  <div style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:10px;overflow:hidden;">
    <div style="background:#0f172a;color:#ffffff;padding:20px 24px;">
      <div style="font-size:12px;text-transform:uppercase;letter-spacing:0.08em;color:#94a3b8;">${escapeHtml(params.shopName)}</div>
      <h1 style="margin:6px 0 0;font-size:20px;font-weight:700;color:#ffffff;">${escapeHtml(params.title)}</h1>
    </div>
    <div style="padding:24px;font-size:14px;line-height:1.65;color:#1e293b;">
      ${params.bodyHtml}
    </div>
    <div style="padding:16px 24px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:12px;color:#64748b;">
      ${escapeHtml(params.footerNote || `Cet email a été envoyé automatiquement par ${params.shopName}.`)}
    </div>
  </div>
</body>
</html>`;
}

export function buildOrderConfirmationEmail(params: {
  shopName: string;
  customerName: string;
  reference: string;
  totalTtc: number;
  paymentMethodName: string;
  paymentStatusLabel: string;
  items: Array<{ productName: string; quantity: number; lineTotalTtc: number }>;
  offlineNote?: string;
}): { subject: string; text: string; html: string } {
  const subject = `Confirmation de votre commande ${params.reference} — ${params.shopName}`;
  const itemsText = params.items
    .map((i) => `- ${i.productName} × ${i.quantity} : ${i.lineTotalTtc.toFixed(2)} € TTC`)
    .join('\n');
  const text = [
    `Bonjour ${params.customerName || 'Client'},`,
    '',
    `Nous vous confirmons la prise en compte de votre commande ${params.reference} sur ${params.shopName}.`,
    '',
    `Moyen de paiement : ${params.paymentMethodName}`,
    `Statut du paiement : ${params.paymentStatusLabel}`,
    `Total TTC : ${params.totalTtc.toFixed(2)} €`,
    '',
    'Détail de votre commande :',
    itemsText,
    params.offlineNote ? `\nInstructions de règlement :\n${params.offlineNote}` : '',
    '',
    `Merci pour votre confiance,\nL’équipe ${params.shopName}`,
  ]
    .filter(Boolean)
    .join('\n');

  const rowsHtml = params.items
    .map(
      (i) =>
        `<tr>
          <td style="padding:8px 0;border-bottom:1px solid #e2e8f0;">${escapeHtml(i.productName)}</td>
          <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;text-align:center;">× ${Number(i.quantity)}</td>
          <td style="padding:8px 0;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:600;">${Number(i.lineTotalTtc).toFixed(2)} €</td>
        </tr>`
    )
    .join('');

  const bodyHtml = `
    <p>Bonjour <strong>${escapeHtml(params.customerName || 'Client')}</strong>,</p>
    <p>Nous vous confirmons la prise en compte de votre commande <strong>${escapeHtml(params.reference)}</strong>.</p>
    <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:14px 16px;margin:16px 0;">
      <div><strong>Moyen de paiement :</strong> ${escapeHtml(params.paymentMethodName)}</div>
      <div><strong>Statut du règlement :</strong> ${escapeHtml(params.paymentStatusLabel)}</div>
      <div style="margin-top:6px;font-size:16px;"><strong>Total TTC : ${params.totalTtc.toFixed(2)} €</strong></div>
    </div>
    <table style="width:100%;border-collapse:collapse;font-size:13px;margin:16px 0;">
      <thead>
        <tr>
          <th style="text-align:left;padding-bottom:8px;border-bottom:2px solid #cbd5e1;">Article</th>
          <th style="text-align:center;padding-bottom:8px;border-bottom:2px solid #cbd5e1;">Qté</th>
          <th style="text-align:right;padding-bottom:8px;border-bottom:2px solid #cbd5e1;">Total TTC</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>
    ${
      params.offlineNote
        ? `<div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;padding:12px 14px;margin:16px 0;white-space:pre-line;"><strong>Instructions de règlement :</strong><br>${escapeHtml(params.offlineNote)}</div>`
        : ''
    }
    <p>Merci pour votre confiance,<br>L’équipe <strong>${escapeHtml(params.shopName)}</strong></p>
  `;

  return {
    subject,
    text,
    html: wrapEmailLayout({
      shopName: params.shopName,
      title: `Commande ${params.reference}`,
      bodyHtml,
    }),
  };
}

export function buildOrderStatusUpdateEmail(params: {
  shopName: string;
  customerName: string;
  reference: string;
  statusName: string;
  comment?: string;
  trackingNumber?: string | null;
  carrierName?: string | null;
}): { subject: string; text: string; html: string } {
  const subject = `Mise à jour de votre commande ${params.reference} : ${params.statusName} — ${params.shopName}`;
  const text = [
    `Bonjour ${params.customerName || 'Client'},`,
    '',
    `Le statut de votre commande ${params.reference} vient d’être mis à jour : ${params.statusName}.`,
    params.carrierName ? `Transporteur : ${params.carrierName}` : '',
    params.trackingNumber ? `Numéro de suivi : ${params.trackingNumber}` : '',
    params.comment ? `\nMessage de notre équipe :\n${params.comment}` : '',
    '',
    `À bientôt,\nL’équipe ${params.shopName}`,
  ]
    .filter(Boolean)
    .join('\n');

  const bodyHtml = `
    <p>Bonjour <strong>${escapeHtml(params.customerName || 'Client')}</strong>,</p>
    <p>Le statut de votre commande <strong>${escapeHtml(params.reference)}</strong> vient d’être mis à jour :</p>
    <div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;padding:14px 16px;margin:16px 0;">
      <div style="font-size:16px;font-weight:700;color:#166534;">${escapeHtml(params.statusName)}</div>
      ${params.carrierName ? `<div style="margin-top:6px;">Transporteur : <strong>${escapeHtml(params.carrierName)}</strong></div>` : ''}
      ${params.trackingNumber ? `<div style="margin-top:4px;">Numéro de suivi : <strong style="font-family:monospace;">${escapeHtml(params.trackingNumber)}</strong></div>` : ''}
    </div>
    ${params.comment ? `<p style="white-space:pre-line;">${escapeHtml(params.comment)}</p>` : ''}
    <p>Cordialement,<br>L’équipe <strong>${escapeHtml(params.shopName)}</strong></p>
  `;

  return {
    subject,
    text,
    html: wrapEmailLayout({
      shopName: params.shopName,
      title: `Suivi commande ${params.reference}`,
      bodyHtml,
    }),
  };
}

export function buildVerificationOrResetEmailHtml(params: {
  shopName: string;
  title: string;
  bodyText: string;
  code: string;
  actionUrl: string;
  buttonLabel: string;
}): string {
  const safeHref = /^https?:\/\//i.test(params.actionUrl) || params.actionUrl.startsWith('/') ? params.actionUrl : '#';
  const bodyHtml = `
    <div style="white-space:pre-line;margin-bottom:16px;">${escapeHtml(params.bodyText)}</div>
    <div style="text-align:center;background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;padding:16px;margin:18px 0;">
      <div style="font-size:11px;text-transform:uppercase;color:#64748b;letter-spacing:0.08em;">Votre code de sécurité</div>
      <div style="font-size:28px;font-weight:800;letter-spacing:0.2em;font-family:monospace;color:#0f172a;margin-top:6px;">${escapeHtml(params.code)}</div>
    </div>
    <div style="text-align:center;margin:20px 0;">
      <a href="${escapeHtml(safeHref)}" style="display:inline-block;background:#0f172a;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 24px;border-radius:8px;">
        ${escapeHtml(params.buttonLabel)}
      </a>
    </div>
  `;
  return wrapEmailLayout({
    shopName: params.shopName,
    title: params.title,
    bodyHtml,
  });
}

export function buildSavReplyEmail(params: {
  shopName: string;
  customerName: string;
  ticketNumber: string;
  ticketSubject: string;
  agentName: string;
  replyBody: string;
}): { subject: string; text: string; html: string } {
  const subject = `[SAV ${params.ticketNumber}] Réponse à votre demande : ${params.ticketSubject}`;
  const text = [
    `Bonjour ${params.customerName || 'Client'},`,
    '',
    `${params.agentName} a répondu à votre ticket SAV ${params.ticketNumber} (${params.ticketSubject}) :`,
    '',
    params.replyBody,
    '',
    `Cordialement,\nLe Service Client ${params.shopName}`,
  ].join('\n');

  const bodyHtml = `
    <p>Bonjour <strong>${escapeHtml(params.customerName || 'Client')}</strong>,</p>
    <p><strong>${escapeHtml(params.agentName)}</strong> vient de répondre à votre ticket SAV <strong>${escapeHtml(params.ticketNumber)}</strong> (${escapeHtml(params.ticketSubject)}) :</p>
    <div style="background:#f8fafc;border-left:4px solid #0284c7;border-radius:4px;padding:14px 16px;margin:16px 0;white-space:pre-line;">
      ${escapeHtml(params.replyBody)}
    </div>
    <p>Cordialement,<br>Le Service Client <strong>${escapeHtml(params.shopName)}</strong></p>
  `;

  return {
    subject,
    text,
    html: wrapEmailLayout({
      shopName: params.shopName,
      title: `Réponse SAV — ${params.ticketNumber}`,
      bodyHtml,
    }),
  };
}

// =========================================================================
// ROUTES ADMIN : CONFIGURATION & TEST EMAIL TRANSACTIONNEL
// =========================================================================

const emailConfigSchema = z.object({
  provider: z.enum(['none', 'smtp', 'brevo', 'resend', 'mailgun']),
  fromName: z.string().max(120).default(''),
  fromEmail: z.string().max(180).default(''),
  replyTo: z.string().max(180).default(''),
  smtpHost: z.string().max(253).default(''),
  smtpPort: z.number().int().min(1).max(65535).default(587),
  smtpSecure: z.boolean().default(false),
  smtpUser: z.string().max(180).default(''),
  smtpPassword: z.string().max(500).optional(),
  clearSmtpPassword: z.boolean().optional(),
  apiKey: z.string().max(500).optional(),
  clearApiKey: z.boolean().optional(),
  mailgunDomain: z.string().max(253).default(''),
  mailgunRegion: z.enum(['eu', 'us']).default('eu'),
  imapHost: z.string().max(253).optional(),
  imapPort: z.number().int().min(1).max(65535).optional(),
  webmailUrl: z.string().max(500).optional(),
});

export function registerEmailSettingsRoutes(
  api: Router,
  enforcePermission: (req: AuthRequest, res: Response, moduleKey: string, action: 'read' | 'write') => boolean,
  logEmployeeAction: (req: AuthRequest, action: string, entity: string, detail: string) => Promise<void>
): void {
  api.get('/email/config', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'read')) return;
    try {
      const { config, isConfigured, envFallbackActive, logs } = await loadActiveEmailConfig();
      res.json({
        config: {
          provider: config.provider,
          fromName: config.fromName,
          fromEmail: config.fromEmail,
          replyTo: config.replyTo,
          smtpHost: config.smtpHost,
          smtpPort: config.smtpPort,
          smtpSecure: config.smtpSecure,
          smtpUser: config.smtpUser,
          hasSmtpPassword: Boolean(config.smtpPassword && config.smtpPassword.trim()),
          hasApiKey: Boolean(config.apiKey && config.apiKey.trim()),
          mailgunDomain: config.mailgunDomain,
          mailgunRegion: config.mailgunRegion,
          imapHost: config.imapHost || '',
          imapPort: config.imapPort || 993,
          webmailUrl: config.webmailUrl || '',
          updatedAt: config.updatedAt || null,
        },
        isConfigured,
        envFallbackActive,
        recentLogs: logs.slice(0, 40),
      });
    } catch (err) {
      console.error('[GET /api/email/config]', err);
      res.status(500).json({ error: 'Impossible de charger la configuration email.' });
    }
  });

  api.put('/email/config', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'write')) return;
    const parsed = emailConfigSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Paramètres serveur email invalides.' });
    }

    const d = parsed.data;
    if (d.provider === 'smtp' && d.smtpHost.trim() && !isSafeSmtpHost(d.smtpHost)) {
      return res.status(400).json({
        error: 'Hôte SMTP non autorisé : veuillez indiquer un serveur SMTP externe valide (ex. smtp.brevo.com, ssl0.ovh.net).',
      });
    }
    if (d.provider === 'mailgun' && d.mailgunDomain.trim() && !MAILGUN_DOMAIN_RE.test(d.mailgunDomain.trim())) {
      return res.status(400).json({ error: 'Format de domaine Mailgun invalide (ex. mg.votre-boutique.fr).' });
    }

    try {
      const [comp] = await db.select().from(companySettings).limit(1);
      if (!comp) return res.status(404).json({ error: 'Paramètres société introuvables.' });
      const ws = (comp.workspaceModulesConfig || {}) as Record<string, any>;
      const prevEmail = (ws.email || {}) as Record<string, any>;

      const nextSmtpPassword = d.clearSmtpPassword
        ? ''
        : d.smtpPassword && d.smtpPassword.trim()
          ? d.smtpPassword.trim()
          : String(prevEmail.smtpPassword || '');

      const nextApiKey = d.clearApiKey
        ? ''
        : d.apiKey && d.apiKey.trim()
          ? d.apiKey.trim()
          : String(prevEmail.apiKey || '');

      const nextEmail: StoredEmailConfig = {
        provider: d.provider,
        fromName: d.fromName.trim(),
        fromEmail: d.fromEmail.trim(),
        replyTo: d.replyTo.trim(),
        smtpHost: d.smtpHost.trim(),
        smtpPort: d.smtpPort,
        smtpSecure: d.smtpSecure,
        smtpUser: d.smtpUser.trim(),
        smtpPassword: nextSmtpPassword,
        apiKey: nextApiKey,
        mailgunDomain: d.mailgunDomain.trim(),
        mailgunRegion: d.mailgunRegion,
        imapHost: d.imapHost !== undefined ? d.imapHost.trim() : prevEmail.imapHost,
        imapPort: d.imapPort !== undefined ? d.imapPort : prevEmail.imapPort,
        webmailUrl: d.webmailUrl !== undefined ? d.webmailUrl.trim() : prevEmail.webmailUrl,
        updatedAt: new Date().toISOString(),
      };

      await db
        .update(companySettings)
        .set({
          workspaceModulesConfig: {
            ...ws,
            email: nextEmail,
          },
          updatedAt: new Date(),
        })
        .where(eq(companySettings.id, comp.id));

      await logEmployeeAction(
        req,
        'update',
        'email_config',
        `Serveur d’envoi emails mis à jour (fournisseur : ${d.provider})`
      );

      res.json({
        saved: true,
        isConfigured: isProviderReady(nextEmail),
        provider: nextEmail.provider,
        hasSmtpPassword: Boolean(nextEmail.smtpPassword),
        hasApiKey: Boolean(nextEmail.apiKey),
      });
    } catch (err) {
      console.error('[PUT /api/email/config]', err);
      res.status(500).json({ error: 'Erreur lors de l’enregistrement de la configuration email.' });
    }
  });

  api.post('/email/test', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'write')) return;
    const parsed = z.object({ to: z.string().email() }).safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Veuillez saisir une adresse email de destination valide pour le test.' });
    }

    try {
      const { config, isConfigured, company } = await loadActiveEmailConfig();
      if (!isConfigured) {
        return res.status(400).json({
          error:
            'Aucun fournisseur d’envoi (SMTP, Brevo, Resend ou Mailgun) n’est encore configuré avec un expéditeur valide. Enregistrez d’abord vos identifiants.',
        });
      }

      const shopName = company?.tradeName || company?.companyName || 'Votre Boutique';
      const nowStr = new Date().toLocaleString('fr-FR');
      const subject = `Test d’envoi email réussi — ${shopName}`;
      const text = `Bonjour,\n\nCet email confirme que le moteur d’envoi transactionnel (${config.provider.toUpperCase()}) de ${shopName} est opérationnel.\nDate du test : ${nowStr}.\n\nVos emails clients (confirmation de commande, suivi de colis, réinitialisation mot de passe, réponses SAV) seront désormais expédiés en réel.`;
      const html = wrapEmailLayout({
        shopName,
        title: 'Test d’envoi email réussi',
        bodyHtml: `
          <p>Bonjour,</p>
          <p>Cet email confirme que votre serveur d’envoi transactionnel (<strong>${escapeHtml(config.provider.toUpperCase())}</strong>) est correctement connecté et prêt pour la production.</p>
          <div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;padding:12px 16px;margin:16px 0;color:#166534;">
            <strong>Expéditeur :</strong> ${escapeHtml(config.fromName)} &lt;${escapeHtml(config.fromEmail)}&gt;<br>
            <strong>Date du test :</strong> ${escapeHtml(nowStr)}
          </div>
          <p>Tous vos emails automatiques (commandes, suivi transporteur, vérification compte, mot de passe oublié et réponses SAV) seront désormais acheminés en réel.</p>
        `,
      });

      const result = await sendTransactionalEmail(
        {
          to: parsed.data.to,
          subject,
          text,
          html,
          category: 'test',
        },
        { verifySmtpFirst: true }
      );

      if (!result.delivered) {
        return res.status(502).json({
          success: false,
          error: result.error || 'Échec de l’envoi de l’email de test.',
          via: result.via,
        });
      }

      await logEmployeeAction(req, 'test', 'email_config', `Email de test envoyé à ${parsed.data.to} via ${result.via}`);
      res.json({
        success: true,
        via: result.via,
        messageId: result.messageId || null,
        message: `Email de test envoyé avec succès à ${parsed.data.to} via ${result.via.toUpperCase()}.`,
      });
    } catch (err: unknown) {
      console.error('[POST /api/email/test]', err);
      res.status(500).json({
        success: false,
        error: err instanceof Error ? err.message : 'Erreur lors du test d’envoi.',
      });
    }
  });
}
