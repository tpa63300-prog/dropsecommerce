import React, { useEffect, useState } from 'react';
import { AdminStickyActionBar } from './AdminStickyActionBar.tsx';
import {
  Mail,
  Send,
  Save,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  ShieldCheck,
  Copy,
  Check,
  CreditCard,
  Clock,
  Lock,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import type { DeleteRequest } from './ConfirmDeleteModal.tsx';
import { LogPeriodPurgeBar } from './LogPeriodPurgeBar.tsx';

type EmailProviderType = 'none' | 'smtp' | 'brevo' | 'resend' | 'mailgun';

interface EmailConfigState {
  provider: EmailProviderType;
  fromName: string;
  fromEmail: string;
  replyTo: string;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  smtpPassword: string;
  hasSmtpPassword: boolean;
  apiKey: string;
  hasApiKey: boolean;
  mailgunDomain: string;
  mailgunRegion: 'eu' | 'us';
  imapHost: string;
  imapPort: number;
  webmailUrl: string;
}

interface EmailLogItem {
  id: string;
  to: string;
  subject: string;
  category: string;
  provider: string;
  status: 'sent' | 'failed' | 'preview';
  messageId?: string;
  error?: string;
  createdAt: string;
}

interface GatewayStatusItem {
  code: string;
  name: string;
  isActive: boolean;
  version: string;
  configured: boolean;
  webhookSecured: boolean;
  mode: 'live' | 'sandbox' | 'unconfigured';
  webhookPath: string;
}

const CATEGORY_LABELS: Record<string, string> = {
  order_confirmation: 'Confirmation commande',
  order_status: 'Suivi / Statut commande',
  email_verification: 'Vérification email client',
  password_reset: 'Mot de passe oublié',
  sav_reply: 'Réponse SAV',
  test: 'Email de test',
  system: 'Système',
};

export const EmailSmtpSettingsPanel: React.FC<{
  defaultEmail?: string;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  canDelete?: boolean;
  requestDelete?: (req: DeleteRequest) => void;
}> = ({ defaultEmail = '', onToast, canDelete = true, requestDelete }) => {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [isConfigured, setIsConfigured] = useState(false);
  const [envFallbackActive, setEnvFallbackActive] = useState(false);
  const [logs, setLogs] = useState<EmailLogItem[]>([]);
  const [gateways, setGateways] = useState<GatewayStatusItem[]>([]);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [testRecipient, setTestRecipient] = useState(defaultEmail);
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null);

  const [cfg, setCfg] = useState<EmailConfigState>({
    provider: 'none',
    fromName: '',
    fromEmail: defaultEmail,
    replyTo: defaultEmail,
    smtpHost: '',
    smtpPort: 587,
    smtpSecure: false,
    smtpUser: '',
    smtpPassword: '',
    hasSmtpPassword: false,
    apiKey: '',
    hasApiKey: false,
    mailgunDomain: '',
    mailgunRegion: 'eu',
    imapHost: '',
    imapPort: 993,
    webmailUrl: '',
  });

  const loadData = async () => {
    setLoading(true);
    try {
      const [emailRes, gwRes] = await Promise.all([
        apiFetch<{
          config: Omit<EmailConfigState, 'smtpPassword' | 'apiKey'>;
          isConfigured: boolean;
          envFallbackActive: boolean;
          recentLogs: EmailLogItem[];
        }>('/email/config'),
        apiFetch<{ gateways: GatewayStatusItem[] }>('/payments/gateways/status').catch(() => ({ gateways: [] })),
      ]);

      setCfg({
        ...emailRes.config,
        smtpPassword: '',
        apiKey: '',
      });
      setIsConfigured(Boolean(emailRes.isConfigured));
      setEnvFallbackActive(Boolean(emailRes.envFallbackActive));
      setLogs(emailRes.recentLogs || []);
      setGateways(gwRes.gateways || []);
      if (!testRecipient && emailRes.config.fromEmail) {
        setTestRecipient(emailRes.config.fromEmail);
      }
    } catch (err: any) {
      onToast(err.message || 'Impossible de charger la configuration email.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const handleSave = async () => {
    setSaving(true);
    setTestResult(null);
    try {
      const payload = {
        provider: cfg.provider,
        fromName: cfg.fromName,
        fromEmail: cfg.fromEmail,
        replyTo: cfg.replyTo,
        smtpHost: cfg.smtpHost,
        smtpPort: Number(cfg.smtpPort) || 587,
        smtpSecure: cfg.smtpSecure,
        smtpUser: cfg.smtpUser,
        ...(cfg.smtpPassword.trim() ? { smtpPassword: cfg.smtpPassword.trim() } : {}),
        ...(cfg.apiKey.trim() ? { apiKey: cfg.apiKey.trim() } : {}),
        mailgunDomain: cfg.mailgunDomain,
        mailgunRegion: cfg.mailgunRegion,
        imapHost: cfg.imapHost,
        imapPort: Number(cfg.imapPort) || 993,
        webmailUrl: cfg.webmailUrl,
      };
      const res = await apiFetch<{
        saved: boolean;
        isConfigured: boolean;
        hasSmtpPassword: boolean;
        hasApiKey: boolean;
      }>('/email/config', {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      setIsConfigured(res.isConfigured);
      setCfg((prev) => ({
        ...prev,
        smtpPassword: '',
        apiKey: '',
        hasSmtpPassword: res.hasSmtpPassword,
        hasApiKey: res.hasApiKey,
      }));
      onToast('Configuration du serveur d’envoi emails enregistrée.');
      await loadData();
    } catch (err: any) {
      onToast(err.message || 'Erreur lors de la sauvegarde email.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSendTest = async () => {
    const recipient = testRecipient.trim();
    if (!recipient || !recipient.includes('@')) {
      onToast('Veuillez indiquer une adresse email de test valide.', 'error');
      return;
    }
    setTesting(true);
    setTestResult(null);
    try {
      const res = await apiFetch<{ success: boolean; message: string; via: string }>('/email/test', {
        method: 'POST',
        body: JSON.stringify({ to: recipient }),
      });
      setTestResult({ ok: true, text: res.message });
      onToast(res.message);
      await loadData();
    } catch (err: any) {
      const msg = err.message || 'Échec de l’envoi de l’email de test.';
      setTestResult({ ok: false, text: msg });
      onToast(msg, 'error');
      await loadData();
    } finally {
      setTesting(false);
    }
  };

  const copyWebhookUrl = (code: string, path: string) => {
    const fullUrl = `${window.location.origin}${path}`;
    void navigator.clipboard?.writeText(fullUrl);
    setCopiedCode(code);
    onToast('URL Webhook copiée dans le presse-papiers.');
    setTimeout(() => setCopiedCode(null), 2000);
  };

  if (loading) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-6 text-xs text-slate-500 flex items-center gap-2">
        <RefreshCw className="w-4 h-4 animate-spin text-slate-400" />
        <span>Chargement du moteur d’envoi emails et des passerelles de paiement...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* BLOC 1 : MOTEUR D'ENVOI EMAILS TRANSACTIONNELS */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-slate-900 text-white flex items-center justify-center">
              <Mail className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Moteur d’envoi d’emails transactionnels (SMTP & API)
              </h3>
              <p className="text-[11px] text-slate-500">
                Connecté aux confirmations de commande, suivis colis, vérifications compte, mots de passe oubliés et réponses SAV.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {isConfigured ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {envFallbackActive
                  ? 'Actif (Variables SMTP serveur)'
                  : `Envoi réel actif (${cfg.provider.toUpperCase()})`}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                <AlertTriangle className="w-3.5 h-3.5" />
                Mode aperçu local (non connecté)
              </span>
            )}
          </div>
        </div>

        <div className="p-5 space-y-5">
          {/* Choix fournisseur */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Fournisseur d’envoi transactionnel
              </label>
              <select
                value={cfg.provider}
                onChange={(e) => setCfg({ ...cfg, provider: e.target.value as EmailProviderType })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded bg-white font-medium"
              >
                <option value="none">Désactivé (Mode aperçu / journal local)</option>
                <option value="smtp">Serveur SMTP standard (OVH, Ionos, Gmail, Brevo SMTP, Infomaniak...)</option>
                <option value="brevo">API Brevo (Sendinblue) — Recommandé FR/UE</option>
                <option value="resend">API Resend — Haute délivrabilité</option>
                <option value="mailgun">API Mailgun (EU / US)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nom de l’expéditeur affiché
              </label>
              <input
                type="text"
                value={cfg.fromName}
                onChange={(e) => setCfg({ ...cfg, fromName: e.target.value })}
                placeholder="Ex: Ma Boutique Officielle"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Adresse email d’expédition (From) *
              </label>
              <input
                type="email"
                value={cfg.fromEmail}
                onChange={(e) => setCfg({ ...cfg, fromEmail: e.target.value })}
                placeholder="commandes@votredomaine.fr"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Adresse de réponse (Reply-To)
              </label>
              <input
                type="email"
                value={cfg.replyTo}
                onChange={(e) => setCfg({ ...cfg, replyTo: e.target.value })}
                placeholder="sav@votredomaine.fr"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded font-mono"
              />
            </div>
          </div>

          {/* Paramètres SMTP */}
          {cfg.provider === 'smtp' && (
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-3">
              <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-slate-600" />
                <span>Identifiants Serveur SMTP (TLS / STARTTLS)</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="md:col-span-2">
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">Hôte SMTP *</label>
                  <input
                    type="text"
                    value={cfg.smtpHost}
                    onChange={(e) => setCfg({ ...cfg, smtpHost: e.target.value })}
                    placeholder="ssl0.ovh.net ou smtp-relay.brevo.com"
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded bg-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">Port SMTP *</label>
                  <input
                    type="number"
                    value={cfg.smtpPort}
                    onChange={(e) => {
                      const p = Number(e.target.value) || 587;
                      setCfg({ ...cfg, smtpPort: p, smtpSecure: p === 465 });
                    }}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded bg-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">Identifiant / Login SMTP</label>
                  <input
                    type="text"
                    value={cfg.smtpUser}
                    onChange={(e) => setCfg({ ...cfg, smtpUser: e.target.value })}
                    placeholder="contact@votredomaine.fr"
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded bg-white font-mono"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Mot de passe SMTP{' '}
                    {cfg.hasSmtpPassword && (
                      <span className="text-emerald-700 font-semibold">(Enregistré côté serveur — laisser vide pour conserver)</span>
                    )}
                  </label>
                  <input
                    type="password"
                    value={cfg.smtpPassword}
                    onChange={(e) => setCfg({ ...cfg, smtpPassword: e.target.value })}
                    placeholder={cfg.hasSmtpPassword ? '•••••••••••• (inchangé si vide)' : 'Mot de passe SMTP ou mot de passe d’application'}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded bg-white font-mono"
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={cfg.smtpSecure}
                  onChange={(e) => setCfg({ ...cfg, smtpSecure: e.target.checked })}
                />
                <span>Forcer SSL/TLS direct (coché pour le port 465, décoché pour STARTTLS port 587)</span>
              </label>
            </div>
          )}

          {/* Paramètres API Brevo / Resend / Mailgun */}
          {(cfg.provider === 'brevo' || cfg.provider === 'resend' || cfg.provider === 'mailgun') && (
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-3">
              <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-slate-600" />
                <span>Clé API {cfg.provider.toUpperCase()} (stockée côté serveur uniquement)</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className={cfg.provider === 'mailgun' ? '' : 'md:col-span-2'}>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Clé API secrète{' '}
                    {cfg.hasApiKey && (
                      <span className="text-emerald-700 font-semibold">(Enregistrée — laisser vide pour conserver)</span>
                    )}
                  </label>
                  <input
                    type="password"
                    value={cfg.apiKey}
                    onChange={(e) => setCfg({ ...cfg, apiKey: e.target.value })}
                    placeholder={
                      cfg.hasApiKey
                        ? '•••••••••••• (inchangée si vide)'
                        : cfg.provider === 'brevo'
                          ? 'xkeysib-...'
                          : cfg.provider === 'resend'
                            ? 're_...'
                            : 'key-...'
                    }
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded bg-white font-mono"
                  />
                </div>
                {cfg.provider === 'mailgun' && (
                  <>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">Domaine d’envoi Mailgun *</label>
                      <input
                        type="text"
                        value={cfg.mailgunDomain}
                        onChange={(e) => setCfg({ ...cfg, mailgunDomain: e.target.value })}
                        placeholder="mg.votredomaine.fr"
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded bg-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">Région API Mailgun</label>
                      <select
                        value={cfg.mailgunRegion}
                        onChange={(e) => setCfg({ ...cfg, mailgunRegion: e.target.value === 'us' ? 'us' : 'eu' })}
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded bg-white"
                      >
                        <option value="eu">Europe (api.eu.mailgun.net — RGPD UE)</option>
                        <option value="us">États-Unis (api.mailgun.net)</option>
                      </select>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Test réel */}
          <div className="flex flex-wrap items-center justify-end gap-4 pt-2 border-t border-slate-100">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="email"
                value={testRecipient}
                onChange={(e) => setTestRecipient(e.target.value)}
                placeholder="Destinataire du test..."
                className="px-3 py-2 text-xs border border-slate-300 rounded font-mono w-56"
              />
              <button
                type="button"
                onClick={handleSendTest}
                disabled={testing || !isConfigured}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                {testing ? 'Envoi en cours...' : 'Envoyer un email de test'}
              </button>
            </div>
          </div>

          {testResult && (
            <div
              className={`p-3 rounded text-xs border flex items-start gap-2 ${
                testResult.ok
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-red-50 border-red-200 text-red-800'
              }`}
            >
              {testResult.ok ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <span>{testResult.text}</span>
            </div>
          )}

          {/* Historique des derniers envois */}
          <div className="pt-2">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <h4 className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-slate-500" />
                <span>Journal des derniers emails transactionnels ({logs.length})</span>
              </h4>
              <div className="flex flex-wrap items-center gap-2">
                <LogPeriodPurgeBar
                  section="email_logs"
                  sectionLabel="Journal d’envoi des Emails"
                  onPurged={loadData}
                  onToast={onToast}
                  canDelete={canDelete}
                  requestDelete={requestDelete}
                  compact
                />
                <button
                  type="button"
                  onClick={() => void loadData()}
                  className="text-[11px] text-slate-500 hover:text-slate-900 inline-flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  Actualiser
                </button>
              </div>
            </div>
            {logs.length === 0 ? (
              <div className="text-xs text-slate-400 italic p-3 bg-slate-50 rounded border border-slate-100">
                Aucun email enregistré pour le moment. Envoyez un test ci-dessus pour vérifier la connexion.
              </div>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded">
                <table className="w-full text-[11px] text-left">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="py-2 px-3">Date</th>
                      <th className="py-2 px-3">Destinataire</th>
                      <th className="py-2 px-3">Type</th>
                      <th className="py-2 px-3">Sujet</th>
                      <th className="py-2 px-3">Statut</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {logs.slice(0, 12).map((l) => (
                      <tr key={l.id} className="hover:bg-slate-50">
                        <td className="py-1.5 px-3 font-mono text-slate-500 whitespace-nowrap">
                          {new Date(l.createdAt).toLocaleString('fr-FR')}
                        </td>
                        <td className="py-1.5 px-3 font-mono text-slate-800">{l.to}</td>
                        <td className="py-1.5 px-3 text-slate-600">{CATEGORY_LABELS[l.category] || l.category}</td>
                        <td className="py-1.5 px-3 text-slate-700 max-w-xs truncate" title={l.error || l.subject}>
                          {l.subject}
                          {l.error && <div className="text-[10px] text-red-600 truncate">{l.error}</div>}
                        </td>
                        <td className="py-1.5 px-3 whitespace-nowrap">
                          {l.status === 'sent' ? (
                            <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 font-semibold border border-emerald-200">
                              Envoyé ({l.provider})
                            </span>
                          ) : l.status === 'failed' ? (
                            <span className="px-2 py-0.5 rounded bg-red-50 text-red-700 font-semibold border border-red-200">
                              Échec
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 font-medium border border-slate-200">
                              Aperçu local
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* BLOC 2 : PASSERELLES DE PAIEMENT RÉELLES & ENDPOINTS WEBHOOKS SIGNÉS */}
      {gateways.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-emerald-700 text-white flex items-center justify-center">
                <CreditCard className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Passerelles de paiement réelles & Webhooks sécurisés
                </h3>
                <p className="text-[11px] text-slate-500">
                  Copiez l’URL Webhook ci-dessous dans votre tableau de bord Stripe, PayPal, Mollie ou myPOS. Les clés API se configurent dans <strong>Modules</strong>.
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded">
              <ShieldCheck className="w-3.5 h-3.5" />
              Signatures vérifiées côté serveur
            </span>
          </div>

          <div className="divide-y divide-slate-100">
            {gateways.map((gw) => {
              const fullWebhookUrl =
                typeof window !== 'undefined' ? `${window.location.origin}${gw.webhookPath}` : gw.webhookPath;
              return (
                <div key={gw.code} className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-slate-900">{gw.name}</span>
                      <span className="text-[10px] font-mono text-slate-500">v{gw.version}</span>
                      <span
                        className={`text-[10px] px-2 py-0.5 rounded font-semibold border ${
                          gw.isActive
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-slate-100 text-slate-500 border-slate-200'
                        }`}
                      >
                        {gw.isActive ? 'Activé en boutique' : 'Désactivé'}
                      </span>
                      <span
                        className={`text-[10px] px-2 py-0.5 rounded font-semibold border ${
                          gw.mode === 'live'
                            ? 'bg-blue-50 text-blue-700 border-blue-200'
                            : gw.mode === 'sandbox'
                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                              : 'bg-red-50 text-red-700 border-red-200'
                        }`}
                      >
                        {gw.mode === 'live'
                          ? 'Mode Live'
                          : gw.mode === 'sandbox'
                            ? 'Mode Test / Sandbox'
                            : 'Clés API à renseigner'}
                      </span>
                      {gw.webhookSecured && (
                        <span className="text-[10px] px-2 py-0.5 rounded font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          Webhook sécurisé
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] font-mono text-slate-600 break-all">{fullWebhookUrl}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyWebhookUrl(gw.code, gw.webhookPath)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded hover:bg-slate-50 text-slate-700 shrink-0 cursor-pointer"
                  >
                    {copiedCode === gw.code ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        Copié
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        Copier l’URL Webhook
                      </>
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <AdminStickyActionBar
        title="Paiements, Taxes & Emails"
        subtitle="Serveur Email SMTP / Brevo & Passerelles de paiement actives"
        badge={
          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
            Emails & Paiements
          </span>
        }
        groups={[
          {
            key: 'save',
            label: 'Enregistrer la configuration Email',
            content: (
              <button
                type="button"
                onClick={handleSave}
                disabled={saving}
                className="px-4 py-1.5 text-xs font-bold rounded-md bg-blue-700 hover:bg-blue-800 text-white inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer whitespace-nowrap shadow-xs"
              >
                <Save className="w-3.5 h-3.5 shrink-0" />
                <span>{saving ? 'Enregistrement...' : 'Enregistrer la configuration Email'}</span>
              </button>
            ),
          },
        ]}
      />
    </div>
  );
};
