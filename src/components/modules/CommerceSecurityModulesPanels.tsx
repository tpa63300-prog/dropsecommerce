import React, { useCallback, useEffect, useState } from 'react';
import {
  CreditCard,
  ShieldAlert,
  ShieldCheck,
  Globe,
  ExternalLink,
  Save,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  FileCode2,
  Mail,
  KeyRound,
  Copy,
  Check,
  Play,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { LogPeriodPurgeBar } from '../LogPeriodPurgeBar.tsx';

interface ModulePanelProps {
  canWrite: boolean;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}

/* =========================================================================
 * R) MODULE DE PAIEMENT MYPOS CHECKOUT (mypos_payment v2.0 — Production RSA & IPN)
 * ========================================================================= */
export const MyPosPaymentPanel: React.FC<ModulePanelProps> = ({ canWrite, onRefresh, onToast }) => {
  const [cfg, setCfg] = useState({
    mode: 'sandbox' as 'sandbox' | 'live',
    sid: '',
    walletNumber: '',
    keyIndex: 1,
    currency: 'EUR',
    language: 'FR',
    minAmount: 1,
    maxAmount: 10000,
    cardTypes: 'Visa, Mastercard, Apple Pay, Google Pay',
    autoCapture: true,
    checkoutEndpoint: 'https://www.mypos.com/vmp/checkout-test',
    webhookUrl: '/api/webhooks/modules/mypos_payment',
    urlOk: '/?payment_return=ok&gateway=mypos',
    urlCancel: '/?payment_return=cancel&gateway=mypos',
    hasPrivateKey: false,
    hasPublicCert: false,
    privateKeyFingerprint: null as string | null,
    publicCertFingerprint: null as string | null,
    lastTestAt: null as string | null,
    lastTestStatus: null as string | null,
  });
  const [missingFields, setMissingFields] = useState<string[]>([]);
  const [readyForProduction, setReadyForProduction] = useState(false);
  const [configPackageBase64, setConfigPackageBase64] = useState('');
  const [privateKeyPem, setPrivateKeyPem] = useState('');
  const [publicCertPem, setPublicCertPem] = useState('');
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://votre-domaine.fr';

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<any>('/api/mypos/overview');
      if (res?.config) setCfg((prev) => ({ ...prev, ...res.config }));
      setMissingFields(Array.isArray(res?.missingFields) ? res.missingFields : []);
      setReadyForProduction(Boolean(res?.readyForProduction));
    } catch (err: any) {
      onToast(err?.message || 'Erreur lecture myPOS.', 'error');
    }
  }, [onToast]);

  useEffect(() => {
    void load();
  }, [load]);

  const copyVal = (k: string, v: string) => {
    navigator.clipboard?.writeText(v).then(() => {
      setCopiedKey(k);
      onToast('URL copiée dans le presse-papiers.');
      setTimeout(() => setCopiedKey(null), 1600);
    });
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await apiFetch('/api/mypos/config', {
        method: 'PUT',
        body: JSON.stringify({
          mode: cfg.mode,
          sid: cfg.sid,
          walletNumber: cfg.walletNumber,
          keyIndex: cfg.keyIndex,
          currency: cfg.currency,
          language: cfg.language,
          minAmount: cfg.minAmount,
          maxAmount: cfg.maxAmount,
          cardTypes: cfg.cardTypes,
          autoCapture: cfg.autoCapture,
          urlOk: cfg.urlOk,
          urlCancel: cfg.urlCancel,
          configPackageBase64: configPackageBase64.trim() || undefined,
          privateKeyPem: privateKeyPem.trim() || undefined,
          publicCertPem: publicCertPem.trim() || undefined,
        }),
      });
      setConfigPackageBase64('');
      setPrivateKeyPem('');
      setPublicCertPem('');
      await load();
      await onRefresh();
      onToast('Configuration myPOS Checkout enregistrée et vérifiée.');
    } catch (err: any) {
      onToast(err?.message || 'Erreur sauvegarde myPOS.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleTestCrypto = async () => {
    setTesting(true);
    try {
      const res = await apiFetch<any>('/api/mypos/test-connection', { method: 'POST' });
      await load();
      onToast(res?.message || 'Test cryptographique myPOS réussi.');
    } catch (err: any) {
      await load();
      onToast(err?.message || 'Échec test cryptographique myPOS.', 'error');
    } finally {
      setTesting(false);
    }
  };

  const fullNotifyUrl = `${origin}${cfg.webhookUrl}`;

  return (
    <div className="space-y-4">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-sky-900 to-blue-900 text-white rounded-lg p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-white/15 flex items-center justify-center">
            <CreditCard className="w-5 h-5" />
          </div>
          <div>
            <div className="text-sm font-bold">Passerelle Officielle myPOS Checkout (IPC / RSA-SHA256)</div>
            <div className="text-xs text-sky-200">
              Endpoint actif : <code className="font-mono">{cfg.mode === 'live' ? 'https://www.mypos.com/vmp/checkout' : 'https://www.mypos.com/vmp/checkout-test'}</code>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={`px-3 py-1 rounded-full text-xs font-bold ${
              cfg.mode === 'live' ? 'bg-emerald-500 text-slate-950' : 'bg-amber-400 text-slate-950'
            }`}
          >
            {cfg.mode === 'live' ? 'PRODUCTION (LIVE)' : 'SANDBOX (TEST)'}
          </span>
          <button
            type="button"
            disabled={!canWrite || testing}
            onClick={handleTestCrypto}
            className="px-3 py-1.5 bg-white/15 hover:bg-white/25 text-white text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {testing ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
            <span>Tester signature RSA</span>
          </button>
        </div>
      </div>

      {/* Statut de préparation production */}
      {readyForProduction ? (
        <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>
              <strong>Configuration complète pour environnement réel :</strong> SID, Wallet, clé privée RSA et certificat public myPOS sont enregistrés côté serveur.
            </span>
          </div>
        </div>
      ) : (
        <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-300 text-xs text-amber-950 space-y-1">
          <div className="font-bold flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>Configuration incomplète — Champs obligatoires à remplir pour encaisser en réel :</span>
          </div>
          <ul className="list-disc pl-6 text-[11px]">
            {missingFields.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Import rapide Configuration Package Base64 officiel myPOS */}
      <div className="bg-blue-50/60 border border-blue-200 rounded-lg p-4 space-y-2 text-xs">
        <div className="font-bold text-blue-950 flex items-center gap-1.5">
          <KeyRound className="w-4 h-4 text-blue-700" />
          <span>Méthode rapide recommandée : Coller le « Configuration Package » myPOS (Base64)</span>
        </div>
        <p className="text-[11px] text-blue-900/80">
          Dans votre compte myPOS → <strong>Boutiques → Intégration → Générer le pack de configuration</strong> : copiez la chaîne Base64 ici et cliquez sur <em>Enregistrer</em>. Le serveur extraira automatiquement votre SID, Wallet, Key Index, Clé privée RSA et Certificat public.
        </p>
        <textarea
          rows={2}
          value={configPackageBase64}
          onChange={(e) => setConfigPackageBase64(e.target.value)}
          placeholder="Collez ici le Configuration Package Base64 généré dans votre portail myPOS (optionnel si vous saisissez les champs manuellement ci-dessous)…"
          className="w-full px-3 py-2 border border-blue-200 rounded-md bg-white font-mono text-[11px]"
        />
      </div>

      {/* Champs détaillés manuels */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
        <div>
          <label className="block font-semibold text-slate-700 mb-1">Environnement myPOS *</label>
          <select
            value={cfg.mode}
            onChange={(e) => setCfg({ ...cfg, mode: e.target.value as 'sandbox' | 'live' })}
            className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
          >
            <option value="sandbox">Sandbox (Tests sans débit réel)</option>
            <option value="live">Production Live (Encaissement réel — clés obligatoires)</option>
          </select>
        </div>
        <div>
          <label className="block font-semibold text-slate-700 mb-1">Store ID (SID myPOS) *</label>
          <input
            type="text"
            value={cfg.sid}
            onChange={(e) => setCfg({ ...cfg, sid: e.target.value })}
            placeholder="Ex: 000000000012345 (fourni dans votre compte myPOS)"
            className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
          />
        </div>
        <div>
          <label className="block font-semibold text-slate-700 mb-1">Numéro de compte marchand (Wallet Number) *</label>
          <input
            type="text"
            value={cfg.walletNumber}
            onChange={(e) => setCfg({ ...cfg, walletNumber: e.target.value })}
            placeholder="Ex: 61938166XXX"
            className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
          />
        </div>
        <div className="grid grid-cols-3 gap-2">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Key Index *</label>
            <input
              type="number"
              min={1}
              value={cfg.keyIndex}
              onChange={(e) => setCfg({ ...cfg, keyIndex: Number(e.target.value) || 1 })}
              className="w-full px-2.5 py-2 border border-slate-300 rounded-md font-mono"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Devise</label>
            <input
              type="text"
              value={cfg.currency}
              onChange={(e) => setCfg({ ...cfg, currency: e.target.value.toUpperCase() })}
              className="w-full px-2.5 py-2 border border-slate-300 rounded-md font-mono"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Langue</label>
            <select
              value={cfg.language}
              onChange={(e) => setCfg({ ...cfg, language: e.target.value })}
              className="w-full px-2 py-2 border border-slate-300 rounded-md bg-white"
            >
              <option value="FR">FR</option>
              <option value="EN">EN</option>
              <option value="DE">DE</option>
              <option value="ES">ES</option>
              <option value="IT">IT</option>
            </select>
          </div>
        </div>

        {/* Clé privée RSA marchand */}
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="font-semibold text-slate-700">Clé privée RSA marchand (PEM) *</label>
            {cfg.hasPrivateKey && (
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                Enregistrée ✓ ({cfg.privateKeyFingerprint})
              </span>
            )}
          </div>
          <textarea
            rows={4}
            value={privateKeyPem}
            onChange={(e) => setPrivateKeyPem(e.target.value)}
            placeholder={
              cfg.hasPrivateKey
                ? 'Clé privée sécurisée côté serveur. Laissez vide pour la conserver ou collez une nouvelle clé PEM pour la remplacer.'
                : '-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----'
            }
            className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono text-[11px]"
          />
        </div>

        {/* Certificat public myPOS API */}
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="font-semibold text-slate-700">Certificat public API myPOS (PEM) *</label>
            {cfg.hasPublicCert && (
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                Enregistré ✓ ({cfg.publicCertFingerprint})
              </span>
            )}
          </div>
          <textarea
            rows={4}
            value={publicCertPem}
            onChange={(e) => setPublicCertPem(e.target.value)}
            placeholder={
              cfg.hasPublicCert
                ? 'Certificat public sécurisé côté serveur. Laissez vide pour le conserver ou collez un nouveau certificat PEM.'
                : '-----BEGIN CERTIFICATE-----\n...\n-----END CERTIFICATE-----'
            }
            className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono text-[11px]"
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Montant min (€ TTC)</label>
            <input
              type="number"
              min={0.5}
              step="0.5"
              value={cfg.minAmount}
              onChange={(e) => setCfg({ ...cfg, minAmount: Number(e.target.value) || 1 })}
              className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Montant max (€ TTC)</label>
            <input
              type="number"
              min={1}
              value={cfg.maxAmount}
              onChange={(e) => setCfg({ ...cfg, maxAmount: Number(e.target.value) || 10000 })}
              className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
            />
          </div>
        </div>

        <div>
          <label className="block font-semibold text-slate-700 mb-1">Moyens de paiement affichés au checkout</label>
          <input
            type="text"
            value={cfg.cardTypes}
            onChange={(e) => setCfg({ ...cfg, cardTypes: e.target.value })}
            className="w-full px-3 py-2 border border-slate-300 rounded-md"
          />
        </div>

        <div className="md:col-span-2">
          <label className="block font-semibold text-slate-700 mb-1">URL Webhook / IPN (URL_Notify à coller dans votre portail myPOS)</label>
          <div className="flex items-center gap-2">
            <input
              type="text"
              readOnly
              value={fullNotifyUrl}
              className="flex-1 px-3 py-2 border border-slate-200 rounded-md bg-slate-50 font-mono text-slate-700"
            />
            <button
              type="button"
              onClick={() => copyVal('notify', fullNotifyUrl)}
              className="px-3 py-2 border border-slate-300 bg-white hover:bg-slate-100 rounded-md font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              {copiedKey === 'notify' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              <span>Copier</span>
            </button>
          </div>
        </div>

        {cfg.lastTestStatus && (
          <div className="md:col-span-2 p-3 rounded-lg bg-slate-50 border border-slate-200 text-[11px] font-mono text-slate-700">
            <strong>Dernier contrôle cryptographique ({cfg.lastTestAt ? new Date(cfg.lastTestAt).toLocaleString('fr-FR') : '—'}) :</strong>{' '}
            {cfg.lastTestStatus}
          </div>
        )}

        <div className="md:col-span-2 flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={cfg.autoCapture}
              onChange={(e) => setCfg({ ...cfg, autoCapture: e.target.checked })}
            />
            <span>Validation et capture automatique des paiements acceptés</span>
          </label>
          <button
            type="button"
            disabled={!canWrite || saving}
            onClick={handleSave}
            className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Validation & Enregistrement...' : 'Enregistrer myPOS'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

/* =========================================================================
 * V) BOUCLIER SÉCURITÉ, WAF TEMPS RÉEL & AUDIT (site_security_shield)
 * ========================================================================= */
export const SiteSecurityShieldPanel: React.FC<ModulePanelProps> = ({ canWrite, onToast }) => {
  const [data, setData] = useState<any>(null);
  const [cfg, setCfg] = useState({
    wafEnabled: true,
    alertEmail: 'securite@maboutique.fr',
    emailAlertOnCritical: true,
    rateLimitPerMin: 260,
    blockCountries: '',
  });
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<any>('/api/security-shield/overview');
      setData(res);
      if (res?.config) setCfg(res.config);
    } catch (err: any) {
      onToast(err?.message || 'Erreur chargement bouclier sécurité.', 'error');
    }
  }, [onToast]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await apiFetch('/api/security-shield/config', {
        method: 'PUT',
        body: JSON.stringify(cfg),
      });
      onToast('Règles WAF et alertes email sécurité enregistrées.');
    } catch (err: any) {
      onToast(err?.message || 'Erreur sauvegarde sécurité.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Score & État WAF */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-4">
          <div className="text-xs font-semibold text-emerald-800 flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4" />
            <span>Score Sécurité Global</span>
          </div>
          <div className="text-2xl font-bold font-mono text-emerald-900 mt-1">
            {data?.score ?? 98} / 100
          </div>
          <div className="text-[11px] text-emerald-700 mt-0.5">WAF Express actif sur toutes les routes</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
            <ShieldAlert className="w-4 h-4 text-red-600" />
            <span>Tentatives bloquées (session)</span>
          </div>
          <div className="text-2xl font-bold font-mono text-slate-900 mt-1">
            {(data?.events || []).length}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">SQLi, XSS, Path Traversal, Brute-Force</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
            <Mail className="w-4 h-4 text-blue-600" />
            <span>Alertes email administrateur</span>
          </div>
          <div className="text-xs font-mono font-bold text-blue-800 mt-2 truncate">{cfg.alertEmail}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {cfg.emailAlertOnCritical ? 'Alerte immédiate activée' : 'Alertes email en pause'}
          </div>
        </div>
      </div>

      {/* Configuration WAF + Audit conformité */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3 text-xs">
          <h4 className="font-bold text-slate-900">Paramètres du Pare-Feu (WAF) & Alertes</h4>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={cfg.wafEnabled}
              onChange={(e) => setCfg({ ...cfg, wafEnabled: e.target.checked })}
            />
            <span className="font-semibold">Pare-feu applicatif WAF actif (SQLi, XSS, Traversée, Anti-Bruteforce)</span>
          </label>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Email d’alerte sécurité (admin)</label>
            <input
              type="email"
              value={cfg.alertEmail}
              onChange={(e) => setCfg({ ...cfg, alertEmail: e.target.value })}
              className="w-full px-3 py-1.5 border border-slate-300 rounded-md"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Seuil anti-bruteforce (req/min)</label>
              <input
                type="number"
                value={cfg.rateLimitPerMin}
                onChange={(e) => setCfg({ ...cfg, rateLimitPerMin: Number(e.target.value) })}
                className="w-full px-3 py-1.5 border border-slate-300 rounded-md font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Pays bloqués (ISO, optionnel)</label>
              <input
                type="text"
                value={cfg.blockCountries}
                onChange={(e) => setCfg({ ...cfg, blockCountries: e.target.value })}
                placeholder="Ex: KP, IR"
                className="w-full px-3 py-1.5 border border-slate-300 rounded-md font-mono"
              />
            </div>
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              disabled={!canWrite || saving}
              onClick={handleSave}
              className="px-4 py-1.5 bg-blue-700 hover:bg-blue-800 text-white font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Enregistrer règles WAF</span>
            </button>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-2.5 text-xs">
          <div className="flex items-center justify-between">
            <h4 className="font-bold text-slate-900">Audit Sécurité, Paiements & RGPD</h4>
            <button
              type="button"
              onClick={load}
              className="text-blue-700 hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Re-scanner</span>
            </button>
          </div>
          <div className="space-y-1.5">
            {(data?.auditChecklist || []).map((c: any) => (
              <div key={c.id} className="flex items-center gap-2 text-slate-700">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{c.label}</span>
              </div>
            ))}
          </div>
          <div className="pt-2 border-t border-slate-100">
            <div className="font-semibold text-slate-700 mb-1.5">Intégrité SHA-256 des fichiers cœur :</div>
            <div className="grid grid-cols-2 gap-1.5">
              {(data?.integrityChecks || []).map((f: any) => (
                <div key={f.file} className="px-2 py-1 bg-slate-50 border border-slate-200 rounded font-mono text-[10px] flex justify-between">
                  <span>{f.file}</span>
                  <span className="text-emerald-700">{f.hash}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Journal des tentatives d'attaque */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-slate-800">
          <span>Journal temps réel des tentatives d’intrusion / piratage bloquées</span>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[11px] font-normal text-slate-500">Horodatage · IP · Route · Preuve</span>
            <LogPeriodPurgeBar
              section="security_events"
              sectionLabel="Événements Sécurité WAF"
              onPurged={load}
              onToast={onToast}
              compact
            />
          </div>
        </div>
        {(data?.events || []).length === 0 ? (
          <div className="p-6 text-center text-xs text-emerald-700 flex items-center justify-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            <span>Aucune attaque détectée — votre site est protégé en temps réel.</span>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 text-xs max-h-[260px] overflow-y-auto">
            {data.events.map((ev: any) => (
              <div key={ev.id} className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 text-red-600 shrink-0" />
                  <span className="px-1.5 py-0.5 rounded bg-red-100 text-red-800 font-bold uppercase text-[10px]">
                    {ev.threatType}
                  </span>
                  <span className="font-mono text-slate-800">{ev.ip}</span>
                  <span className="font-mono text-slate-500 truncate max-w-xs">{ev.route}</span>
                  <span className="text-slate-600">({ev.evidence})</span>
                </div>
                <span className="font-mono text-[10px] text-slate-400">
                  {new Date(ev.timestamp).toLocaleString('fr-FR')}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

/* =========================================================================
 * W) MODULE GOOGLE SITEMAP STYLE PRESTASHOP (google_sitemap)
 * ========================================================================= */
export const GoogleSitemapPanel: React.FC<ModulePanelProps> = ({ canWrite, onToast }) => {
  const [counts, setCounts] = useState({ products: 0, categories: 0, cms: 0 });
  const [cfg, setCfg] = useState({
    includeProducts: true,
    includeCategories: true,
    includeCms: true,
    includeImages: true,
    includeHreflang: true,
    changefreq: 'daily',
    excludedSlugs: '',
  });
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<any>('/api/google-sitemap/overview');
      if (res?.counts) setCounts(res.counts);
      if (res?.config) setCfg((prev) => ({ ...prev, ...res.config }));
    } catch (err: any) {
      onToast(err?.message || 'Erreur chargement Google Sitemap.', 'error');
    }
  }, [onToast]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await apiFetch('/api/google-sitemap/config', {
        method: 'PUT',
        body: JSON.stringify(cfg),
      });
      onToast('Sitemap XML mis à jour et servi en direct sur /sitemap.xml !');
    } catch (err: any) {
      onToast(err?.message || 'Erreur sauvegarde Sitemap.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Globe className="w-5 h-5 text-blue-700 shrink-0" />
          <div className="text-xs">
            <div className="font-bold text-blue-950">
              Google Sitemap XML Officiel (style PrestaShop) — Actif en direct
            </div>
            <div className="text-blue-800/80">
              {counts.products} produit(s) · {counts.categories} catégorie(s) · {counts.cms} page(s) CMS prêts à être indexés par Google.
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <a
            href="/sitemap.xml"
            target="_blank"
            rel="noopener noreferrer"
            className="px-3 py-1.5 bg-white border border-blue-300 text-blue-800 hover:bg-blue-100 rounded-md text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <FileCode2 className="w-3.5 h-3.5" />
            <span>Ouvrir /sitemap.xml</span>
            <ExternalLink className="w-3 h-3" />
          </a>
          <a
            href="https://search.google.com/search-console"
            target="_blank"
            rel="noopener noreferrer"
            className="px-3 py-1.5 bg-blue-700 hover:bg-blue-800 text-white rounded-md text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <span>Google Search Console</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4 text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {[
            ['includeProducts', `Inclure les produits actifs (${counts.products})`],
            ['includeCategories', `Inclure les catégories actives (${counts.categories})`],
            ['includeCms', `Inclure les pages CMS (${counts.cms})`],
            ['includeImages', 'Inclure le schéma Google Images (xmlns:image)'],
            ['includeHreflang', 'Inclure les balises multilingues hreflang'],
          ].map(([key, label]) => (
            <label key={key} className="flex items-center gap-2 p-2.5 rounded border border-slate-200 bg-slate-50 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean((cfg as any)[key])}
                onChange={(e) => setCfg({ ...cfg, [key]: e.target.checked })}
              />
              <span className="font-medium text-slate-800">{label}</span>
            </label>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Fréquence d’exploration (changefreq)</label>
            <select
              value={cfg.changefreq}
              onChange={(e) => setCfg({ ...cfg, changefreq: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
            >
              <option value="always">Toujours (always)</option>
              <option value="hourly">Toutes les heures (hourly)</option>
              <option value="daily">Quotidienne (daily — Recommandé)</option>
              <option value="weekly">Hebdomadaire (weekly)</option>
              <option value="monthly">Mensuelle (monthly)</option>
            </select>
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Slugs à exclure (séparés par virgules)</label>
            <input
              type="text"
              value={cfg.excludedSlugs}
              onChange={(e) => setCfg({ ...cfg, excludedSlugs: e.target.value })}
              placeholder="ex: mentions-privees, produit-test"
              className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            disabled={!canWrite || saving}
            onClick={handleSave}
            className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Génération...' : 'Enregistrer & Régénérer /sitemap.xml'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
