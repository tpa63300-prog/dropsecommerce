import type { Express, Request, Response, Router } from 'express';
import crypto from 'crypto';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  companySettings,
  customers,
  moduleLogs,
  modules,
  orderHistory,
  orderItems,
  orderStatuses,
  orders,
} from '../db/schema.ts';
import { ensureOrderDocumentFromTemplate } from './documentHelpers.ts';
import { buildOrderConfirmationEmail, sendTransactionalEmail } from './emailService.ts';
import { checkAndRecordIdempotency } from './enterpriseScaleRoutes.ts';
import type { AuthRequest } from '../middleware/auth.ts';

export type RealGatewayCode = 'pay_stripe' | 'pay_paypal' | 'pay_mollie';

export function isRealPaymentGatewayCode(code: string): code is RealGatewayCode {
  return code === 'pay_stripe' || code === 'pay_paypal' || code === 'pay_mollie';
}

interface RawBodyRequest extends Request {
  rawBody?: Buffer;
}

export interface CreateGatewaySessionParams {
  moduleRow: typeof modules.$inferSelect;
  orderId: number;
  reference: string;
  totalTtc: number;
  itemsCount: number;
  customerEmail: string;
  customerName: string;
  baseUrl: string;
}

export interface CreateGatewaySessionResult {
  checkoutUrl: string;
  providerSessionId: string;
  gatewayMode: 'live_api';
  environment: 'sandbox' | 'production';
}

function getSafeReturnBaseUrl(baseUrl: string): string {
  const candidate = (baseUrl || process.env.APP_URL || 'http://localhost:3000').trim().replace(/\/+$/, '');
  if (/^https?:\/\//i.test(candidate)) return candidate;
  return 'http://localhost:3000';
}

function getPaypalApiBase(config: Record<string, any>): { base: string; env: 'sandbox' | 'production' } {
  const env = String(config.environment || 'sandbox').toLowerCase() === 'production' ? 'production' : 'sandbox';
  return {
    env,
    base: env === 'production' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com',
  };
}

async function fetchPaypalAccessToken(config: Record<string, any>): Promise<{ accessToken: string; base: string; env: 'sandbox' | 'production' }> {
  const clientId = String(config.clientId || '').trim();
  const clientSecret = String(config.clientSecret || '').trim();
  if (!clientId || !clientSecret) {
    throw new Error('Identifiants PayPal manquants : configurez Client ID et Client Secret dans Administration → Modules.');
  }
  const { base, env } = getPaypalApiBase(config);
  const auth = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
  const res = await fetch(`${base}/v1/oauth2/token`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    },
    body: 'grant_type=client_credentials',
    signal: AbortSignal.timeout(15000),
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, any>;
  if (!res.ok || !data.access_token) {
    throw new Error(`Authentification PayPal (${env}) refusée : ${data.error_description || data.error || `HTTP ${res.status}`}`);
  }
  return { accessToken: String(data.access_token), base, env };
}

async function logGatewayEvent(moduleCode: string, action: string, level: 'info' | 'success' | 'error' | 'warning', message: string, details?: Record<string, any>) {
  try {
    await db.insert(moduleLogs).values({
      moduleCode,
      action,
      level,
      message: message.slice(0, 500),
      details: details || {},
    });
  } catch (err) {
    console.error('[PaymentGateways] Impossible d’écrire moduleLogs:', err);
  }
}

// =========================================================================
// 1. CRÉATION DE SESSION RÉELLE (STRIPE / PAYPAL / MOLLIE)
// =========================================================================

export async function createRealGatewaySession(params: CreateGatewaySessionParams): Promise<CreateGatewaySessionResult> {
  const cfg = (params.moduleRow.config || {}) as Record<string, any>;
  const safeBase = getSafeReturnBaseUrl(params.baseUrl);
  const amountCents = Math.max(50, Math.round(params.totalTtc * 100));
  const amountStr = params.totalTtc.toFixed(2);
  const [comp] = await db.select().from(companySettings).limit(1);
  const shopName = comp?.tradeName || comp?.companyName || 'Boutique';

  // ---- STRIPE CHECKOUT SESSION ----
  if (params.moduleRow.code === 'pay_stripe') {
    const secretKey = String(cfg.secretKey || '').trim();
    if (!secretKey || !secretKey.startsWith('sk_')) {
      throw new Error(
        'Passerelle Stripe non configurée : renseignez votre Clé secrète API Stripe (sk_test_... ou sk_live_...) dans Administration → Modules → Stripe Payments.'
      );
    }
    const env: 'sandbox' | 'production' = secretKey.startsWith('sk_live_') ? 'production' : 'sandbox';
    const form = new URLSearchParams();
    form.set('mode', 'payment');
    form.set('client_reference_id', params.reference);
    if (params.customerEmail && params.customerEmail.includes('@')) {
      form.set('customer_email', params.customerEmail);
    }
    form.set('metadata[order_id]', String(params.orderId));
    form.set('metadata[order_ref]', params.reference);
    form.set(
      'success_url',
      `${safeBase}/?payment_return=success&provider=pay_stripe&order=${encodeURIComponent(params.reference)}&session_id={CHECKOUT_SESSION_ID}`
    );
    form.set(
      'cancel_url',
      `${safeBase}/?payment_return=cancel&provider=pay_stripe&order=${encodeURIComponent(params.reference)}`
    );
    form.set('line_items[0][price_data][currency]', 'eur');
    form.set('line_items[0][price_data][unit_amount]', String(amountCents));
    form.set(
      'line_items[0][price_data][product_data][name]',
      `Commande ${params.reference} (${params.itemsCount} article${params.itemsCount > 1 ? 's' : ''}) — ${shopName}`
    );
    form.set('line_items[0][quantity]', '1');

    const res = await fetch('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: form.toString(),
      signal: AbortSignal.timeout(15000),
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, any>;
    if (!res.ok || !data.url || !data.id) {
      const errMsg = data?.error?.message || `Erreur Stripe HTTP ${res.status}`;
      await logGatewayEvent('pay_stripe', 'create_checkout_session', 'error', `Échec création session ${params.reference}: ${errMsg}`);
      throw new Error(`Stripe : ${errMsg}`);
    }

    await logGatewayEvent('pay_stripe', 'create_checkout_session', 'success', `Session Stripe Checkout créée (${data.id}) pour ${params.reference}`, {
      orderId: params.orderId,
      sessionId: data.id,
      amountEur: amountStr,
      environment: env,
    });
    return {
      checkoutUrl: String(data.url),
      providerSessionId: String(data.id),
      gatewayMode: 'live_api',
      environment: env,
    };
  }

  // ---- PAYPAL REST ORDERS v2 ----
  if (params.moduleRow.code === 'pay_paypal') {
    const { accessToken, base, env } = await fetchPaypalAccessToken(cfg);
    const intent = String(cfg.intent || 'CAPTURE').toUpperCase() === 'AUTHORIZE' ? 'AUTHORIZE' : 'CAPTURE';
    const res = await fetch(`${base}/v2/checkout/orders`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        Prefer: 'return=representation',
      },
      body: JSON.stringify({
        intent,
        purchase_units: [
          {
            reference_id: params.reference,
            invoice_id: params.reference,
            custom_id: String(params.orderId),
            description: `Commande ${params.reference} — ${shopName}`.slice(0, 127),
            amount: {
              currency_code: 'EUR',
              value: amountStr,
            },
          },
        ],
        application_context: {
          brand_name: shopName.slice(0, 127),
          locale: 'fr-FR',
          user_action: 'PAY_NOW',
          return_url: `${safeBase}/?payment_return=success&provider=pay_paypal&order=${encodeURIComponent(params.reference)}`,
          cancel_url: `${safeBase}/?payment_return=cancel&provider=pay_paypal&order=${encodeURIComponent(params.reference)}`,
        },
      }),
      signal: AbortSignal.timeout(15000),
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, any>;
    const approveLink = Array.isArray(data.links)
      ? data.links.find((l: any) => l && (l.rel === 'approve' || l.rel === 'payer-action'))?.href
      : null;

    if (!res.ok || !data.id || !approveLink) {
      const errMsg = data?.details?.[0]?.description || data?.message || `Erreur PayPal HTTP ${res.status}`;
      await logGatewayEvent('pay_paypal', 'create_order', 'error', `Échec création commande PayPal ${params.reference}: ${errMsg}`);
      throw new Error(`PayPal : ${errMsg}`);
    }

    await logGatewayEvent('pay_paypal', 'create_order', 'success', `Commande PayPal créée (${data.id}) pour ${params.reference}`, {
      orderId: params.orderId,
      paypalOrderId: data.id,
      amountEur: amountStr,
      environment: env,
    });
    return {
      checkoutUrl: String(approveLink),
      providerSessionId: String(data.id),
      gatewayMode: 'live_api',
      environment: env,
    };
  }

  // ---- MOLLIE PAYMENTS v2 ----
  if (params.moduleRow.code === 'pay_mollie') {
    const apiKey = String(cfg.apiKey || '').trim();
    if (!apiKey || (!apiKey.startsWith('test_') && !apiKey.startsWith('live_'))) {
      throw new Error(
        'Passerelle Mollie non configurée : renseignez votre Clé API Mollie (test_... ou live_...) dans Administration → Modules → Mollie Europe.'
      );
    }
    const env: 'sandbox' | 'production' = apiKey.startsWith('live_') ? 'production' : 'sandbox';
    const isPublicHttps = safeBase.startsWith('https://') && !safeBase.includes('localhost') && !safeBase.includes('127.0.0.1');
    const bodyPayload: Record<string, any> = {
      amount: {
        currency: 'EUR',
        value: amountStr,
      },
      description: `Commande ${params.reference} — ${shopName}`.slice(0, 255),
      redirectUrl: `${safeBase}/?payment_return=success&provider=pay_mollie&order=${encodeURIComponent(params.reference)}`,
      cancelUrl: `${safeBase}/?payment_return=cancel&provider=pay_mollie&order=${encodeURIComponent(params.reference)}`,
      metadata: {
        orderId: params.orderId,
        reference: params.reference,
      },
    };
    if (isPublicHttps) {
      bodyPayload.webhookUrl = `${safeBase}/api/webhooks/modules/pay_mollie`;
    }
    if (cfg.profileId && String(cfg.profileId).trim()) {
      bodyPayload.profileId = String(cfg.profileId).trim();
    }

    const res = await fetch('https://api.mollie.com/v2/payments', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(bodyPayload),
      signal: AbortSignal.timeout(15000),
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, any>;
    const checkoutHref = data?._links?.checkout?.href;
    if (!res.ok || !data.id || !checkoutHref) {
      const errMsg = data?.detail || data?.title || `Erreur Mollie HTTP ${res.status}`;
      await logGatewayEvent('pay_mollie', 'create_payment', 'error', `Échec création paiement Mollie ${params.reference}: ${errMsg}`);
      throw new Error(`Mollie : ${errMsg}`);
    }

    await logGatewayEvent('pay_mollie', 'create_payment', 'success', `Paiement Mollie créé (${data.id}) pour ${params.reference}`, {
      orderId: params.orderId,
      molliePaymentId: data.id,
      amountEur: amountStr,
      environment: env,
    });
    return {
      checkoutUrl: String(checkoutHref),
      providerSessionId: String(data.id),
      gatewayMode: 'live_api',
      environment: env,
    };
  }

  throw new Error(`Passerelle de paiement non prise en charge : ${params.moduleRow.code}`);
}

// =========================================================================
// 2. FINALISATION IDEMPOTENTE APRÈS PREUVE BANCAIRE SERVEUR
// =========================================================================

export async function finalizeVerifiedOrderPayment(params: {
  orderId: number;
  providerCode: string;
  externalTransactionId: string;
  verificationSource: string;
  note?: string;
}): Promise<{ alreadyPaid: boolean; order: typeof orders.$inferSelect | null }> {
  const [order] = await db.select().from(orders).where(eq(orders.id, params.orderId)).limit(1);
  if (!order) return { alreadyPaid: false, order: null };

  if (order.paymentStatus === 'paye') {
    return { alreadyPaid: true, order };
  }

  const statuses = await db.select().from(orderStatuses).orderBy(orderStatuses.sortOrder);
  const paidStatus = statuses.find((st) => st.code === 'payment_accepted') || statuses.find((st) => st.isPaid) || statuses[0];

  const prevDetails = (order.paymentDetails || {}) as Record<string, any>;
  const nextDetails = {
    ...prevDetails,
    transactionId: params.externalTransactionId || order.paymentTransactionId,
    paidAt: new Date().toISOString(),
    verifiedByServer: true,
    verificationSource: params.verificationSource,
  };

  const [updatedOrder] = await db
    .update(orders)
    .set({
      statusId: paidStatus?.id ?? order.statusId,
      paymentStatus: 'paye',
      paymentTransactionId: params.externalTransactionId || order.paymentTransactionId,
      paymentDetails: nextDetails as any,
      updatedAt: new Date(),
    })
    .where(eq(orders.id, order.id))
    .returning();

  // Envoyer l'email réel de confirmation de commande au client
  let emailDelivered = false;
  try {
    const [cust] = order.customerId
      ? await db.select().from(customers).where(eq(customers.id, order.customerId)).limit(1)
      : [];
    if (cust?.email) {
      const [comp] = await db.select().from(companySettings).limit(1);
      const items = await db.select().from(orderItems).where(eq(orderItems.orderId, order.id));
      const shopName = comp?.tradeName || comp?.companyName || 'Boutique';
      const tpl = buildOrderConfirmationEmail({
        shopName,
        customerName: `${cust.firstName || ''} ${cust.lastName || ''}`.trim() || cust.email,
        reference: order.reference,
        totalTtc: order.totalTtc,
        paymentMethodName: order.paymentMethodName || params.providerCode,
        paymentStatusLabel: 'Payé et vérifié',
        items: items.map((i) => ({
          productName: i.productName,
          quantity: i.quantity,
          lineTotalTtc: Number((i.unitPriceTtc * i.quantity).toFixed(2)),
        })),
      });
      const mailRes = await sendTransactionalEmail({
        to: cust.email,
        subject: tpl.subject,
        text: tpl.text,
        html: tpl.html,
        category: 'order_confirmation',
      });
      emailDelivered = mailRes.delivered;
    }
  } catch (mailErr) {
    console.error('[PaymentGateways] Erreur envoi email confirmation commande:', mailErr);
  }

  if (paidStatus) {
    await db.insert(orderHistory).values({
      orderId: order.id,
      statusId: paidStatus.id,
      statusName: paidStatus.name,
      comment: `${params.verificationSource} — TX ${params.externalTransactionId}.${params.note ? ` ${params.note}` : ''}`,
      emailSent: emailDelivered,
      pdfAttached: paidStatus.pdfTemplateType,
      createdBy: params.verificationSource,
    });

    await ensureOrderDocumentFromTemplate({
      orderId: order.id,
      customerId: order.customerId,
      type: 'invoice',
      totalHt: order.subtotalHt + order.shippingHt,
      taxTotal: order.taxTotal,
      totalTtc: order.totalTtc,
      status: 'payee',
      notes: `Facture émise automatiquement après paiement (${params.verificationSource} — TX ${params.externalTransactionId})`,
    });
  }

  await logGatewayEvent(
    params.providerCode,
    'payment_confirmed',
    'success',
    `Commande ${order.reference} validée (${params.verificationSource}, TX ${params.externalTransactionId})`,
    { orderId: order.id, reference: order.reference, emailDelivered }
  );

  return { alreadyPaid: false, order: updatedOrder || order };
}

async function markOrderCancelledOrRefunded(params: {
  orderId: number;
  providerCode: string;
  externalTransactionId: string;
  nextPaymentStatus: 'annule' | 'rembourse';
  sourceLabel: string;
  note: string;
}) {
  const [order] = await db.select().from(orders).where(eq(orders.id, params.orderId)).limit(1);
  if (!order) return;
  if (order.paymentStatus === params.nextPaymentStatus) return;

  const statuses = await db.select().from(orderStatuses).orderBy(orderStatuses.sortOrder);
  const targetStatus =
    params.nextPaymentStatus === 'rembourse'
      ? statuses.find((st) => st.code.includes('refund') || st.code.includes('rembours'))
      : statuses.find((st) => st.code === 'cancelled' || st.code.includes('annul'));

  await db
    .update(orders)
    .set({
      statusId: targetStatus?.id ?? order.statusId,
      paymentStatus: params.nextPaymentStatus,
      updatedAt: new Date(),
    })
    .where(eq(orders.id, order.id));

  if (targetStatus) {
    await db.insert(orderHistory).values({
      orderId: order.id,
      statusId: targetStatus.id,
      statusName: targetStatus.name,
      comment: `${params.sourceLabel} — ${params.note} (TX ${params.externalTransactionId})`,
      emailSent: false,
      pdfAttached: 'none',
      createdBy: params.sourceLabel,
    });
  }

  await logGatewayEvent(
    params.providerCode,
    params.nextPaymentStatus === 'rembourse' ? 'payment_refunded' : 'payment_cancelled',
    'warning',
    `Commande ${order.reference} passée en ${params.nextPaymentStatus} (${params.note})`
  );
}

// =========================================================================
// 3. VÉRIFICATION RÉELLE AU RETOUR CLIENT (?payment_return=success)
// =========================================================================

export async function verifyAndFinalizeGatewayReturn(params: {
  provider: RealGatewayCode;
  orderRef: string;
  sessionId?: string;
  paypalToken?: string;
  outcome?: 'success' | 'cancel';
}): Promise<{
  verified: boolean;
  paymentStatus: string;
  orderId: number;
  reference: string;
  totalTtc: number;
  paymentMethodName: string;
  message: string;
}> {
  const [order] = await db.select().from(orders).where(eq(orders.reference, params.orderRef)).limit(1);
  if (!order) {
    throw new Error('Commande introuvable pour cette référence.');
  }
  if (order.paymentMethodCode !== params.provider) {
    throw new Error('La passerelle de retour ne correspond pas au moyen de paiement de la commande.');
  }

  if (params.outcome === 'cancel') {
    if (order.paymentStatus !== 'paye') {
      await markOrderCancelledOrRefunded({
        orderId: order.id,
        providerCode: params.provider,
        externalTransactionId: order.paymentTransactionId || '',
        nextPaymentStatus: 'annule',
        sourceLabel: `Retour ${params.provider}`,
        note: 'Paiement annulé par le client sur la page bancaire.',
      });
    }
    return {
      verified: false,
      paymentStatus: order.paymentStatus === 'paye' ? 'paye' : 'annule',
      orderId: order.id,
      reference: order.reference,
      totalTtc: order.totalTtc,
      paymentMethodName: order.paymentMethodName,
      message: 'Le paiement a été annulé sur la passerelle partenaire.',
    };
  }

  if (order.paymentStatus === 'paye') {
    return {
      verified: true,
      paymentStatus: 'paye',
      orderId: order.id,
      reference: order.reference,
      totalTtc: order.totalTtc,
      paymentMethodName: order.paymentMethodName,
      message: 'Paiement déjà confirmé et vérifié.',
    };
  }

  const [modRow] = await db.select().from(modules).where(eq(modules.code, params.provider)).limit(1);
  const cfg = (modRow?.config || {}) as Record<string, any>;

  // ---- VERIFY STRIPE SESSION ----
  if (params.provider === 'pay_stripe') {
    const secretKey = String(cfg.secretKey || '').trim();
    const sid = (params.sessionId || order.paymentTransactionId || '').trim();
    if (!secretKey || !sid) {
      throw new Error('Impossible de vérifier la session Stripe (clé ou identifiant manquant).');
    }
    const res = await fetch(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sid)}`, {
      headers: { Authorization: `Bearer ${secretKey}` },
      signal: AbortSignal.timeout(15000),
    });
    const session = (await res.json().catch(() => ({}))) as Record<string, any>;
    if (!res.ok) {
      throw new Error(`Vérification Stripe impossible : ${session?.error?.message || `HTTP ${res.status}`}`);
    }
    const matchesOrder =
      session.client_reference_id === order.reference ||
      String(session?.metadata?.order_id || '') === String(order.id);
    if (!matchesOrder) {
      throw new Error('La session Stripe ne correspond pas à cette commande.');
    }
    if (session.payment_status === 'paid') {
      await finalizeVerifiedOrderPayment({
        orderId: order.id,
        providerCode: 'pay_stripe',
        externalTransactionId: String(session.payment_intent || session.id),
        verificationSource: 'Stripe API vérifiée (retour Checkout)',
      });
      return {
        verified: true,
        paymentStatus: 'paye',
        orderId: order.id,
        reference: order.reference,
        totalTtc: order.totalTtc,
        paymentMethodName: order.paymentMethodName,
        message: 'Paiement Stripe vérifié et confirmé !',
      };
    }
    return {
      verified: false,
      paymentStatus: order.paymentStatus,
      orderId: order.id,
      reference: order.reference,
      totalTtc: order.totalTtc,
      paymentMethodName: order.paymentMethodName,
      message: `Statut Stripe actuel : ${String(session.payment_status || 'en attente')}. Confirmation automatique dès réception du webhook.`,
    };
  }

  // ---- VERIFY & CAPTURE PAYPAL ORDER ----
  if (params.provider === 'pay_paypal') {
    const paypalOrderId = (params.paypalToken || order.paymentTransactionId || '').trim();
    if (!paypalOrderId) {
      throw new Error('Identifiant de commande PayPal manquant.');
    }
    const { accessToken, base } = await fetchPaypalAccessToken(cfg);
    const getRes = await fetch(`${base}/v2/checkout/orders/${encodeURIComponent(paypalOrderId)}`, {
      headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(15000),
    });
    let ppData = (await getRes.json().catch(() => ({}))) as Record<string, any>;
    if (!getRes.ok) {
      throw new Error(`Vérification PayPal impossible : ${ppData.message || `HTTP ${getRes.status}`}`);
    }
    const pu = Array.isArray(ppData.purchase_units) ? ppData.purchase_units[0] : null;
    if (pu && pu.custom_id && String(pu.custom_id) !== String(order.id)) {
      throw new Error('La transaction PayPal ne correspond pas à cette commande.');
    }

    // Si approuvée par l'acheteur mais pas encore capturée, lancer la capture API serveur
    if (ppData.status === 'APPROVED') {
      const capRes = await fetch(`${base}/v2/checkout/orders/${encodeURIComponent(paypalOrderId)}/capture`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(15000),
      });
      const capData = (await capRes.json().catch(() => ({}))) as Record<string, any>;
      if (capRes.ok) ppData = capData;
    }

    if (ppData.status === 'COMPLETED') {
      const captureId = ppData?.purchase_units?.[0]?.payments?.captures?.[0]?.id || paypalOrderId;
      await finalizeVerifiedOrderPayment({
        orderId: order.id,
        providerCode: 'pay_paypal',
        externalTransactionId: String(captureId),
        verificationSource: 'PayPal REST API vérifiée (capture confirmée)',
      });
      return {
        verified: true,
        paymentStatus: 'paye',
        orderId: order.id,
        reference: order.reference,
        totalTtc: order.totalTtc,
        paymentMethodName: order.paymentMethodName,
        message: 'Paiement PayPal capturé et confirmé !',
      };
    }

    return {
      verified: false,
      paymentStatus: order.paymentStatus,
      orderId: order.id,
      reference: order.reference,
      totalTtc: order.totalTtc,
      paymentMethodName: order.paymentMethodName,
      message: `Statut PayPal actuel : ${String(ppData.status || 'en attente')}.`,
    };
  }

  // ---- VERIFY MOLLIE PAYMENT ----
  if (params.provider === 'pay_mollie') {
    const apiKey = String(cfg.apiKey || '').trim();
    const mollieId = (order.paymentTransactionId || '').trim();
    if (!apiKey || !mollieId) {
      throw new Error('Impossible de vérifier le paiement Mollie (clé ou transaction manquante).');
    }
    const res = await fetch(`https://api.mollie.com/v2/payments/${encodeURIComponent(mollieId)}`, {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(15000),
    });
    const mData = (await res.json().catch(() => ({}))) as Record<string, any>;
    if (!res.ok) {
      throw new Error(`Vérification Mollie impossible : ${mData.detail || `HTTP ${res.status}`}`);
    }
    if (mData.status === 'paid') {
      await finalizeVerifiedOrderPayment({
        orderId: order.id,
        providerCode: 'pay_mollie',
        externalTransactionId: String(mData.id),
        verificationSource: 'Mollie API v2 vérifiée (statut paid)',
      });
      return {
        verified: true,
        paymentStatus: 'paye',
        orderId: order.id,
        reference: order.reference,
        totalTtc: order.totalTtc,
        paymentMethodName: order.paymentMethodName,
        message: 'Paiement Mollie vérifié et confirmé !',
      };
    }
    return {
      verified: false,
      paymentStatus: order.paymentStatus,
      orderId: order.id,
      reference: order.reference,
      totalTtc: order.totalTtc,
      paymentMethodName: order.paymentMethodName,
      message: `Statut Mollie actuel : ${String(mData.status || 'open')}.`,
    };
  }

  throw new Error('Passerelle non reconnue.');
}

// =========================================================================
// 4. TEST RÉEL DE CONNEXION API (BOUTON ADMIN → MODULES)
// =========================================================================

export async function testRealGatewayConnection(
  code: RealGatewayCode,
  config: Record<string, any>
): Promise<{ success: boolean; message: string; stats: Record<string, string | number> }> {
  try {
    if (code === 'pay_stripe') {
      const secretKey = String(config.secretKey || '').trim();
      if (!secretKey) {
        return {
          success: false,
          message: 'Clé secrète Stripe (sk_test_... / sk_live_...) manquante.',
          stats: { ready: 'Non' },
        };
      }
      const res = await fetch('https://api.stripe.com/v1/balance', {
        headers: { Authorization: `Bearer ${secretKey}` },
        signal: AbortSignal.timeout(12000),
      });
      const data = (await res.json().catch(() => ({}))) as Record<string, any>;
      if (!res.ok) {
        return {
          success: false,
          message: `Connexion Stripe refusée : ${data?.error?.message || `HTTP ${res.status}`}`,
          stats: { ready: 'Non', httpStatus: res.status },
        };
      }
      const mode = secretKey.startsWith('sk_live_') ? 'Live (Production)' : 'Test (Sandbox)';
      const hasWebhookSecret = Boolean(String(config.webhookSecret || '').trim().startsWith('whsec_'));
      return {
        success: true,
        message: `Connexion réelle API Stripe validée (${mode})${hasWebhookSecret ? ' — Secret Webhook HMAC configuré' : ' — Pensez à renseigner whsec_... pour vérifier les webhooks'}.`,
        stats: {
          mode,
          webhookHmac: hasWebhookSecret ? 'Actif' : 'À renseigner',
          webhookUrl: '/api/webhooks/modules/pay_stripe',
          ready: 'Oui',
        },
      };
    }

    if (code === 'pay_paypal') {
      const { env } = await fetchPaypalAccessToken(config);
      const hasWebhookId = Boolean(String(config.webhookId || '').trim());
      return {
        success: true,
        message: `Authentification OAuth2 PayPal réelle validée (${env === 'production' ? 'Live' : 'Sandbox'})${hasWebhookId ? ' — Webhook ID configuré' : ' — Pensez à renseigner votre Webhook ID pour vérifier les IPN'}.`,
        stats: {
          environment: env,
          webhookVerify: hasWebhookId ? 'Actif' : 'À renseigner',
          webhookUrl: '/api/webhooks/modules/pay_paypal',
          ready: 'Oui',
        },
      };
    }

    if (code === 'pay_mollie') {
      const apiKey = String(config.apiKey || '').trim();
      if (!apiKey) {
        return {
          success: false,
          message: 'Clé API Mollie (test_... / live_...) manquante.',
          stats: { ready: 'Non' },
        };
      }
      const res = await fetch('https://api.mollie.com/v2/methods', {
        headers: { Authorization: `Bearer ${apiKey}` },
        signal: AbortSignal.timeout(12000),
      });
      const data = (await res.json().catch(() => ({}))) as Record<string, any>;
      if (!res.ok) {
        return {
          success: false,
          message: `Connexion Mollie refusée : ${data?.detail || data?.title || `HTTP ${res.status}`}`,
          stats: { ready: 'Non', httpStatus: res.status },
        };
      }
      const methodsCount = Array.isArray(data?._embedded?.methods) ? data._embedded.methods.length : 0;
      const mode = apiKey.startsWith('live_') ? 'Live (Production)' : 'Test (Sandbox)';
      return {
        success: true,
        message: `Connexion réelle API Mollie validée (${mode}) — ${methodsCount} moyen(s) de paiement actif(s) sur votre profil.`,
        stats: {
          mode,
          activeMethods: methodsCount,
          webhookUrl: '/api/webhooks/modules/pay_mollie',
          ready: 'Oui',
        },
      };
    }

    return { success: false, message: 'Passerelle inconnue.', stats: { ready: 'Non' } };
  } catch (err: unknown) {
    return {
      success: false,
      message: `Erreur réseau/API : ${err instanceof Error ? err.message : 'Erreur inconnue'}`,
      stats: { ready: 'Non' },
    };
  }
}

// =========================================================================
// 5. WEBHOOKS CRYPTOGRAPHIQUEMENT VÉRIFIÉS + ROUTE RETOUR STOREFRONT
// =========================================================================

function verifyStripeSignatureHeader(rawBody: Buffer, sigHeader: string, webhookSecret: string): boolean {
  if (!rawBody || rawBody.length === 0 || !sigHeader || !webhookSecret) return false;
  const parts = sigHeader.split(',').map((p) => p.trim());
  let timestamp = '';
  const signatures: string[] = [];
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx);
    const v = part.slice(idx + 1);
    if (k === 't') timestamp = v;
    if (k === 'v1') signatures.push(v);
  }
  const tsNum = Number(timestamp);
  if (!timestamp || !Number.isFinite(tsNum) || signatures.length === 0) return false;
  // Anti-replay : fenêtre de ±5 minutes (300 secondes)
  const nowSec = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSec - tsNum) > 300) return false;

  const signedPayload = `${timestamp}.${rawBody.toString('utf8')}`;
  const expectedHex = crypto.createHmac('sha256', webhookSecret).update(signedPayload, 'utf8').digest('hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');

  return signatures.some((sig) => {
    if (!/^[0-9a-f]+$/i.test(sig) || sig.length !== expectedHex.length) return false;
    const sigBuf = Buffer.from(sig, 'hex');
    return sigBuf.length === expectedBuf.length && crypto.timingSafeEqual(sigBuf, expectedBuf);
  });
}

export function registerPaymentWebhookRoutes(
  app: Express,
  api: Router,
  enforcePermission: (req: AuthRequest, res: Response, moduleKey: string, action: 'read' | 'write') => boolean
): void {
  // ---- STRIPE WEBHOOK (HMAC-SHA256 sur rawBody + anti-replay) ----
  app.post('/api/webhooks/modules/pay_stripe', async (req: RawBodyRequest, res) => {
    try {
      const [modRow] = await db.select().from(modules).where(eq(modules.code, 'pay_stripe')).limit(1);
      const cfg = (modRow?.config || {}) as Record<string, any>;
      const webhookSecret = String(cfg.webhookSecret || '').trim();
      if (!webhookSecret) {
        await logGatewayEvent('pay_stripe', 'webhook', 'error', 'Webhook Stripe rejeté : webhookSecret (whsec_...) non configuré.');
        return res.status(400).json({ error: 'Secret Webhook Stripe non configuré.' });
      }

      const sigHeader = String(req.headers['stripe-signature'] || '');
      const rawBody = req.rawBody;
      if (!rawBody || !verifyStripeSignatureHeader(rawBody, sigHeader, webhookSecret)) {
        await logGatewayEvent('pay_stripe', 'webhook', 'error', 'Signature HMAC Stripe-Signature invalide ou expirée.');
        return res.status(400).json({ error: 'Signature Stripe invalide.' });
      }

      const event = JSON.parse(rawBody.toString('utf8')) as Record<string, any>;
      const eventType = String(event.type || '');
      const obj = (event?.data?.object || {}) as Record<string, any>;

      // Idempotence & déduplication anti-doublon PostgreSQL (Point 6)
      const stripeEventId = String(event.id || `${eventType}:${obj.id || ''}`);
      const idemp = await checkAndRecordIdempotency('stripe', stripeEventId, eventType || 'stripe.event', rawBody.toString('utf8'));
      if (idemp.isDuplicate) {
        return res.json({ received: true, deduplicated: true });
      }

      if (eventType === 'checkout.session.completed' && obj.payment_status === 'paid') {
        const orderId = Number(obj?.metadata?.order_id || 0);
        const orderRef = String(obj.client_reference_id || obj?.metadata?.order_ref || '');
        const target = orderId > 0
          ? (await db.select().from(orders).where(eq(orders.id, orderId)).limit(1))[0]
          : orderRef
            ? (await db.select().from(orders).where(eq(orders.reference, orderRef)).limit(1))[0]
            : undefined;

        if (target) {
          await finalizeVerifiedOrderPayment({
            orderId: target.id,
            providerCode: 'pay_stripe',
            externalTransactionId: String(obj.payment_intent || obj.id || ''),
            verificationSource: 'Webhook Stripe (signature HMAC-SHA256 vérifiée)',
          });
        }
      } else if (eventType === 'charge.refunded') {
        const pi = String(obj.payment_intent || '');
        if (pi) {
          const [target] = await db.select().from(orders).where(eq(orders.paymentTransactionId, pi)).limit(1);
          if (target) {
            await markOrderCancelledOrRefunded({
              orderId: target.id,
              providerCode: 'pay_stripe',
              externalTransactionId: pi,
              nextPaymentStatus: 'rembourse',
              sourceLabel: 'Webhook Stripe vérifié',
              note: 'Remboursement signalé par Stripe (charge.refunded).',
            });
          }
        }
      } else {
        await logGatewayEvent('pay_stripe', 'webhook', 'success', `Événement Stripe reçu et vérifié : ${eventType}`);
      }

      res.json({ received: true });
    } catch (err) {
      console.error('[Webhook Stripe]', err);
      res.status(400).json({ error: 'Traitement webhook Stripe impossible.' });
    }
  });

  // ---- PAYPAL WEBHOOK (Vérification officielle API /v1/notifications/verify-webhook-signature) ----
  app.post('/api/webhooks/modules/pay_paypal', async (req: Request, res) => {
    try {
      const [modRow] = await db.select().from(modules).where(eq(modules.code, 'pay_paypal')).limit(1);
      const cfg = (modRow?.config || {}) as Record<string, any>;
      const webhookId = String(cfg.webhookId || '').trim();
      if (!webhookId) {
        await logGatewayEvent('pay_paypal', 'webhook', 'error', 'Webhook PayPal rejeté : webhookId non configuré.');
        return res.status(400).json({ error: 'Webhook ID PayPal non configuré.' });
      }

      const authAlgo = String(req.headers['paypal-auth-algo'] || '');
      const certUrl = String(req.headers['paypal-cert-url'] || '');
      const transmissionId = String(req.headers['paypal-transmission-id'] || '');
      const transmissionSig = String(req.headers['paypal-transmission-sig'] || '');
      const transmissionTime = String(req.headers['paypal-transmission-time'] || '');
      if (!authAlgo || !certUrl || !transmissionId || !transmissionSig || !transmissionTime) {
        return res.status(400).json({ error: 'En-têtes de signature PayPal manquants.' });
      }

      const { accessToken, base } = await fetchPaypalAccessToken(cfg);
      const verifyRes = await fetch(`${base}/v1/notifications/verify-webhook-signature`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          auth_algo: authAlgo,
          cert_url: certUrl,
          transmission_id: transmissionId,
          transmission_sig: transmissionSig,
          transmission_time: transmissionTime,
          webhook_id: webhookId,
          webhook_event: req.body,
        }),
        signal: AbortSignal.timeout(15000),
      });
      const verifyData = (await verifyRes.json().catch(() => ({}))) as Record<string, any>;
      if (!verifyRes.ok || verifyData.verification_status !== 'SUCCESS') {
        await logGatewayEvent('pay_paypal', 'webhook', 'error', `Signature Webhook PayPal refusée (${verifyData.verification_status || verifyRes.status}).`);
        return res.status(400).json({ error: 'Signature PayPal invalide.' });
      }

      const eventType = String(req.body?.event_type || '');
      const resource = (req.body?.resource || {}) as Record<string, any>;

      // Idempotence & déduplication anti-doublon PostgreSQL (Point 6)
      const ppEventId = String(req.body?.id || transmissionId || `${eventType}:${resource.id || ''}`);
      const idemp = await checkAndRecordIdempotency('paypal', ppEventId, eventType || 'paypal.event', JSON.stringify(req.body || {}));
      if (idemp.isDuplicate) {
        return res.json({ received: true, deduplicated: true });
      }
      const customId = Number(resource.custom_id || resource?.purchase_units?.[0]?.custom_id || 0);
      const invoiceId = String(resource.invoice_id || resource?.purchase_units?.[0]?.invoice_id || '');

      const target = customId > 0
        ? (await db.select().from(orders).where(eq(orders.id, customId)).limit(1))[0]
        : invoiceId
          ? (await db.select().from(orders).where(eq(orders.reference, invoiceId)).limit(1))[0]
          : undefined;

      if (target && (eventType === 'PAYMENT.CAPTURE.COMPLETED' || eventType === 'CHECKOUT.ORDER.COMPLETED')) {
        await finalizeVerifiedOrderPayment({
          orderId: target.id,
          providerCode: 'pay_paypal',
          externalTransactionId: String(resource.id || target.paymentTransactionId || ''),
          verificationSource: 'Webhook PayPal vérifié (signature certifiée)',
        });
      } else if (target && eventType === 'PAYMENT.CAPTURE.REFUNDED') {
        await markOrderCancelledOrRefunded({
          orderId: target.id,
          providerCode: 'pay_paypal',
          externalTransactionId: String(resource.id || ''),
          nextPaymentStatus: 'rembourse',
          sourceLabel: 'Webhook PayPal vérifié',
          note: 'Remboursement capturé via PayPal.',
        });
      } else {
        await logGatewayEvent('pay_paypal', 'webhook', 'success', `Événement PayPal vérifié : ${eventType}`);
      }

      res.json({ received: true });
    } catch (err) {
      console.error('[Webhook PayPal]', err);
      res.status(400).json({ error: 'Traitement webhook PayPal impossible.' });
    }
  });

  // ---- MOLLIE WEBHOOK (Pull-Verification officielle GET /v2/payments/:id) ----
  app.post('/api/webhooks/modules/pay_mollie', async (req: Request, res) => {
    try {
      const paymentId = String(req.body?.id || '').trim();
      if (!/^tr_[A-Za-z0-9]{4,40}$/.test(paymentId)) {
        return res.status(400).json({ error: 'Identifiant paiement Mollie invalide.' });
      }
      const [modRow] = await db.select().from(modules).where(eq(modules.code, 'pay_mollie')).limit(1);
      const cfg = (modRow?.config || {}) as Record<string, any>;
      const apiKey = String(cfg.apiKey || '').trim();
      if (!apiKey) {
        await logGatewayEvent('pay_mollie', 'webhook', 'error', 'Webhook Mollie rejeté : clé API Mollie non configurée.');
        return res.status(400).json({ error: 'Clé API Mollie non configurée.' });
      }

      const fetchRes = await fetch(`https://api.mollie.com/v2/payments/${encodeURIComponent(paymentId)}`, {
        headers: { Authorization: `Bearer ${apiKey}` },
        signal: AbortSignal.timeout(15000),
      });
      const mData = (await fetchRes.json().catch(() => ({}))) as Record<string, any>;
      if (!fetchRes.ok || !mData.id) {
        await logGatewayEvent('pay_mollie', 'webhook', 'error', `Échec vérification serveur Mollie pour ${paymentId} (HTTP ${fetchRes.status}).`);
        return res.status(400).json({ error: 'Paiement introuvable sur Mollie.' });
      }

      // Idempotence & déduplication anti-doublon PostgreSQL (Point 6)
      const mollieEventKey = `${paymentId}:${String(mData.status || 'unknown')}`;
      const idemp = await checkAndRecordIdempotency('mollie', mollieEventKey, `mollie.${String(mData.status || 'update')}`, JSON.stringify(mData));
      if (idemp.isDuplicate) {
        return res.status(200).send('OK');
      }

      const orderId = Number(mData?.metadata?.orderId || 0);
      const ref = String(mData?.metadata?.reference || '');
      const target = orderId > 0
        ? (await db.select().from(orders).where(eq(orders.id, orderId)).limit(1))[0]
        : ref
          ? (await db.select().from(orders).where(eq(orders.reference, ref)).limit(1))[0]
          : undefined;

      if (target) {
        if (mData.status === 'paid') {
          await finalizeVerifiedOrderPayment({
            orderId: target.id,
            providerCode: 'pay_mollie',
            externalTransactionId: String(mData.id),
            verificationSource: 'Webhook Mollie (vérification API serveur)',
          });
        } else if (mData.status === 'canceled' || mData.status === 'expired' || mData.status === 'failed') {
          await markOrderCancelledOrRefunded({
            orderId: target.id,
            providerCode: 'pay_mollie',
            externalTransactionId: String(mData.id),
            nextPaymentStatus: 'annule',
            sourceLabel: 'Webhook Mollie vérifié',
            note: `Statut Mollie : ${String(mData.status)}.`,
          });
        }
      }

      res.status(200).send('OK');
    } catch (err) {
      console.error('[Webhook Mollie]', err);
      res.status(400).json({ error: 'Traitement webhook Mollie impossible.' });
    }
  });

  // ---- ROUTE PUBLIQUE RETOUR PAIEMENT STOREFRONT ----
  app.post('/api/storefront/payments/verify-return', async (req: Request, res) => {
    const parsed = z.object({
      provider: z.enum(['pay_stripe', 'pay_paypal', 'pay_mollie']),
      orderRef: z.string().min(3).max(80),
      sessionId: z.string().max(255).optional(),
      paypalToken: z.string().max(255).optional(),
      outcome: z.enum(['success', 'cancel']).default('success'),
    }).safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Paramètres de retour paiement invalides.' });
    }
    try {
      const result = await verifyAndFinalizeGatewayReturn(parsed.data);
      res.json(result);
    } catch (err: unknown) {
      console.error('[POST /api/storefront/payments/verify-return]', err);
      res.status(400).json({ error: err instanceof Error ? err.message : 'Vérification du paiement impossible.' });
    }
  });

  // ---- ROUTE ADMIN : ÉTAT DES PASSERELLES & URLS WEBHOOK ----
  api.get('/payments/gateways/status', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'read')) return;
    try {
      const allMods = await db.select().from(modules);
      const gatewayCodes = ['pay_stripe', 'pay_paypal', 'pay_mollie', 'mypos_payment'];
      const items = gatewayCodes.map((code) => {
        const row = allMods.find((m) => m.code === code);
        const cfg = (row?.config || {}) as Record<string, any>;
        let configured = false;
        let webhookSecured = false;
        let mode: 'live' | 'sandbox' | 'unconfigured' = 'unconfigured';

        if (code === 'pay_stripe') {
          const sk = String(cfg.secretKey || '').trim();
          configured = sk.startsWith('sk_');
          webhookSecured = String(cfg.webhookSecret || '').trim().startsWith('whsec_');
          mode = sk.startsWith('sk_live_') ? 'live' : configured ? 'sandbox' : 'unconfigured';
        } else if (code === 'pay_paypal') {
          configured = Boolean(String(cfg.clientId || '').trim() && String(cfg.clientSecret || '').trim());
          webhookSecured = Boolean(String(cfg.webhookId || '').trim());
          mode = configured ? (String(cfg.environment || 'sandbox') === 'production' ? 'live' : 'sandbox') : 'unconfigured';
        } else if (code === 'pay_mollie') {
          const ak = String(cfg.apiKey || '').trim();
          configured = ak.startsWith('test_') || ak.startsWith('live_');
          webhookSecured = configured; // Pull-verification native Mollie via clé API
          mode = ak.startsWith('live_') ? 'live' : configured ? 'sandbox' : 'unconfigured';
        } else if (code === 'mypos_payment') {
          configured = Boolean(String(cfg.sid || '').trim() && String(cfg.walletNumber || '').trim() && String(cfg.privateKey || '').trim());
          webhookSecured = Boolean(String(cfg.myposPublicKey || '').trim());
          mode = configured ? (String(cfg.environment || 'sandbox') === 'production' ? 'live' : 'sandbox') : 'unconfigured';
        }

        return {
          code,
          name: row?.name || code,
          isActive: Boolean(row?.isEnabled),
          version: row?.version || '1.0.0',
          configured,
          webhookSecured,
          mode,
          webhookPath: `/api/webhooks/modules/${code}`,
        };
      });
      res.json({ gateways: items });
    } catch (err) {
      console.error('[GET /api/payments/gateways/status]', err);
      res.status(500).json({ error: 'Erreur chargement statut passerelles.' });
    }
  });
}
