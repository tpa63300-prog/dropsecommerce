import React, { useEffect, useMemo, useState } from 'react';
import {
  ShoppingCart,
  Send,
  RefreshCw,
  Trash2,
  CheckCircle2,
  Clock,
  Mail,
  Save,
  Search,
  AlertTriangle,
  Link2,
  Sparkles,
  Settings2,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { formatEur, type BootstrapData } from '../types/erp.ts';
import type { DeleteRequest } from './ConfirmDeleteModal.tsx';

interface AbandonedCartItem {
  productId: number;
  variantId?: number | null;
  name: string;
  variantLabel?: string;
  sku?: string;
  quantity: number;
  unitPriceTtc: number;
  imageUrl?: string;
}

interface AbandonedCartRecord {
  id: string;
  recoveryToken: string;
  email: string;
  customerName: string;
  items: AbandonedCartItem[];
  totalTtc: number;
  currencyIso: string;
  status: 'abandoned' | 'reminded' | 'recovered';
  createdAt: string;
  updatedAt: string;
  remindedAt?: string | null;
  reminderCount: number;
  recoveredAt?: string | null;
  recoveredOrderRef?: string | null;
  deliveryVia?: string;
  lastError?: string;
}

interface AbandonedCartConfig {
  enabled: boolean;
  delayMinutes: number;
  promoCode: string;
  emailSubject: string;
  emailBody: string;
}

interface AbandonedCartsAdminPanelProps {
  data: BootstrapData;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  requestDelete: (req: DeleteRequest) => void;
  canWrite: boolean;
  canDelete: boolean;
}

function formatRelativeAge(isoDate: string): string {
  const diffMs = Math.max(0, Date.now() - new Date(isoDate).getTime());
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return 'À l’instant';
  if (mins < 60) return `Il y a ${mins} min`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `Il y a ${hours} h`;
  const days = Math.floor(hours / 24);
  return `Il y a ${days} j`;
}

export const AbandonedCartsAdminPanel: React.FC<AbandonedCartsAdminPanelProps> = ({
  data,
  onToast,
  requestDelete,
  canWrite,
  canDelete,
}) => {
  const [carts, setCarts] = useState<AbandonedCartRecord[]>([]);
  const [config, setConfig] = useState<AbandonedCartConfig>({
    enabled: true,
    delayMinutes: 60,
    promoCode: '',
    emailSubject: 'Vous avez oublié des articles dans votre panier — {boutique}',
    emailBody:
      'Bonjour {prenom},\n\nNous avons conservé votre panier d’un montant de {total} sur {boutique}.\n\nCliquez sur le lien ci-dessous pour retrouver immédiatement vos articles et finaliser votre commande :\n{lien_panier}\n\n{code_promo}\nÀ très bientôt,\nL’équipe {boutique}',
  });
  const [loading, setLoading] = useState(true);
  const [savingConfig, setSavingConfig] = useState(false);
  const [dispatching, setDispatching] = useState(false);
  const [remindingId, setRemindingId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | 'abandoned' | 'reminded' | 'recovered'>('all');
  const [search, setSearch] = useState('');
  const [showConfigPanel, setShowConfigPanel] = useState(true);

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ carts: AbandonedCartRecord[]; config: AbandonedCartConfig }>(
        '/api/abandoned-carts'
      );
      setCarts(Array.isArray(res.carts) ? res.carts : []);
      if (res.config) setConfig(res.config);
    } catch (err: any) {
      onToast(err?.message || 'Erreur lors du chargement des paniers abandonnés.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWrite) return;
    setSavingConfig(true);
    try {
      const res = await apiFetch<{ config: AbandonedCartConfig }>('/api/abandoned-carts/config', {
        method: 'PUT',
        body: JSON.stringify(config),
      });
      if (res.config) setConfig(res.config);
      onToast('Scénario de relance des paniers abandonnés enregistré.');
    } catch (err: any) {
      onToast(err?.message || 'Erreur lors de l’enregistrement.', 'error');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleDispatchEligible = async () => {
    if (!canWrite) return;
    setDispatching(true);
    try {
      const res = await apiFetch<{
        checked: number;
        sent: number;
        failed: number;
        pendingRemaining: number;
      }>('/api/abandoned-carts/dispatch', { method: 'POST' });
      if (res.checked === 0) {
        onToast(
          `Aucun panier éligible au délai de ${config.delayMinutes} min pour le moment (${res.pendingRemaining} en attente).`
        );
      } else if (res.sent > 0) {
        onToast(
          `${res.sent} email(s) de relance envoyé(s) avec succès${res.failed > 0 ? ` (${res.failed} échec(s) SMTP)` : ''}.`
        );
      } else {
        onToast(
          `Aucun email n’a pu être expédié (${res.failed} échec(s)). Vérifiez votre serveur SMTP/Brevo/Resend dans Paramétrage → Emails SMTP & Paiements.`,
          'error'
        );
      }
      await loadData();
    } catch (err: any) {
      onToast(err?.message || 'Erreur lors de la relance groupée.', 'error');
    } finally {
      setDispatching(false);
    }
  };

  const handleRemindOne = async (cart: AbandonedCartRecord) => {
    if (!canWrite) return;
    setRemindingId(cart.id);
    try {
      const res = await apiFetch<{
        ok: boolean;
        delivered: boolean;
        via: string;
        error?: string;
        cart: AbandonedCartRecord;
      }>(`/api/abandoned-carts/${encodeURIComponent(cart.id)}/remind`, { method: 'POST' });
      if (res.delivered) {
        onToast(`Email de relance envoyé à ${cart.email} via ${res.via.toUpperCase()}.`);
      } else {
        onToast(
          res.error ||
            'Serveur email non configuré. Configurez SMTP / Brevo / Resend dans Paramétrage → Emails SMTP & Paiements.',
          'error'
        );
      }
      await loadData();
    } catch (err: any) {
      onToast(err?.message || 'Erreur lors de l’envoi de la relance.', 'error');
    } finally {
      setRemindingId(null);
    }
  };

  const handleDeleteCart = (cart: AbandonedCartRecord) => {
    if (!canDelete) return;
    requestDelete({
      title: 'Supprimer ce panier abandonné',
      itemName: `${cart.email} (${formatEur(cart.totalTtc)})`,
      description: 'Cette entrée sera définitivement retirée du suivi des paniers abandonnés.',
      canDelete,
      onConfirm: async () => {
        await apiFetch(`/api/abandoned-carts/${encodeURIComponent(cart.id)}`, { method: 'DELETE' });
        onToast('Panier abandonné supprimé.');
        await loadData();
      },
    });
  };

  const handleCopyRecoveryLink = (cart: AbandonedCartRecord) => {
    const url = `${window.location.origin}/?view=store&recoverCart=${encodeURIComponent(cart.recoveryToken)}`;
    navigator.clipboard
      .writeText(url)
      .then(() => onToast('Lien de récupération du panier copié dans le presse-papiers.'))
      .catch(() => onToast('Impossible de copier automatiquement le lien.', 'error'));
  };

  const stats = useMemo(() => {
    let pendingCount = 0;
    let remindedCount = 0;
    let recoveredCount = 0;
    let potentialTtc = 0;
    let recoveredTtc = 0;
    for (const c of carts) {
      if (c.status === 'abandoned') {
        pendingCount += 1;
        potentialTtc += Number(c.totalTtc || 0);
      } else if (c.status === 'reminded') {
        remindedCount += 1;
        potentialTtc += Number(c.totalTtc || 0);
      } else if (c.status === 'recovered') {
        recoveredCount += 1;
        recoveredTtc += Number(c.totalTtc || 0);
      }
    }
    return { pendingCount, remindedCount, recoveredCount, potentialTtc, recoveredTtc };
  }, [carts]);

  const filteredCarts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return carts.filter((c) => {
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.email.toLowerCase().includes(q) ||
        (c.customerName || '').toLowerCase().includes(q) ||
        (c.recoveredOrderRef || '').toLowerCase().includes(q) ||
        c.items.some((i) => i.name.toLowerCase().includes(q) || (i.sku || '').toLowerCase().includes(q))
      );
    });
  }, [carts, statusFilter, search]);

  const activePromotions = useMemo(
    () => (data.promotions || []).filter((p) => p.isActive && p.code && p.code.trim()),
    [data.promotions]
  );

  return (
    <div className="space-y-4">
      {/* En-tête */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <ShoppingCart className="w-5 h-5 text-blue-700" />
            <span>Relance automatique des paniers abandonnés</span>
          </h2>
          <p className="text-xs text-slate-500">
            Capture en temps réel des paniers boutique avec email connu, relance automatique via CRON et lien de restauration 1 clic.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowConfigPanel((v) => !v)}
            className="px-3 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Settings2 className="w-3.5 h-3.5" />
            <span>Scénario &amp; Email</span>
            {showConfigPanel ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={loading}
            className="px-3 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Actualiser</span>
          </button>
          <button
            type="button"
            disabled={!canWrite || dispatching}
            onClick={handleDispatchEligible}
            className="px-3.5 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{dispatching ? 'Envoi en cours...' : 'Relancer les paniers éligibles'}</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">En attente de relance</div>
          <div className="mt-1 text-2xl font-bold text-amber-700 tabular-nums">{stats.pendingCount}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            CRON auto : <strong className={config.enabled ? 'text-emerald-700' : 'text-slate-600'}>{config.enabled ? 'Activé' : 'En pause'}</strong> ({config.delayMinutes} min)
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Montant potentiel TTC</div>
          <div className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">{formatEur(stats.potentialTtc)}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Paniers non encore convertis</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Clients relancés</div>
          <div className="mt-1 text-2xl font-bold text-blue-700 tabular-nums">{stats.remindedCount}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Email avec lien panier expédié</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Paniers récupérés</div>
          <div className="mt-1 text-2xl font-bold text-emerald-700 tabular-nums">
            {stats.recoveredCount}{' '}
            <span className="text-xs font-semibold text-emerald-600">({formatEur(stats.recoveredTtc)})</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Convertis en commandes réelles</div>
        </div>
      </div>

      {/* Panneau de configuration du scénario de relance */}
      {showConfigPanel && (
        <form onSubmit={handleSaveConfig} className="bg-white border border-slate-200 rounded-lg p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-blue-600" />
                <span>Paramètres de relance automatique (natif + CRON)</span>
              </h3>
              <p className="text-[11px] text-slate-500">
                Les emails sont expédiés en réel via votre moteur SMTP / Brevo / Resend / Mailgun configuré dans Paramétrage → Emails SMTP &amp; Paiements.
              </p>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={config.enabled}
                onChange={(e) => setConfig((c) => ({ ...c, enabled: e.target.checked }))}
                className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
              />
              <span>Activer l’envoi automatique via CRON</span>
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Délai d’inactivité avant relance (minutes)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={5}
                  max={10080}
                  value={config.delayMinutes}
                  onChange={(e) =>
                    setConfig((c) => ({ ...c, delayMinutes: Math.max(5, Number(e.target.value) || 60) }))
                  }
                  className="w-28 px-2.5 py-1.5 text-xs border border-slate-300 rounded-md"
                />
                <div className="flex flex-wrap gap-1">
                  {[
                    { label: '30m', v: 30 },
                    { label: '1h', v: 60 },
                    { label: '3h', v: 180 },
                    { label: '24h', v: 1440 },
                  ].map((preset) => (
                    <button
                      key={preset.v}
                      type="button"
                      onClick={() => setConfig((c) => ({ ...c, delayMinutes: preset.v }))}
                      className={`px-2 py-1 text-[11px] rounded border cursor-pointer ${
                        config.delayMinutes === preset.v
                          ? 'bg-blue-700 text-white border-blue-700 font-semibold'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Code promo incitatif (optionnel)
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={config.promoCode}
                  onChange={(e) => setConfig((c) => ({ ...c, promoCode: e.target.value.toUpperCase() }))}
                  placeholder="Ex: RETOUR10 (laisser vide si aucun)"
                  className="flex-1 px-2.5 py-1.5 text-xs border border-slate-300 rounded-md font-mono"
                />
                {activePromotions.length > 0 && (
                  <select
                    value=""
                    onChange={(e) => {
                      if (e.target.value) setConfig((c) => ({ ...c, promoCode: e.target.value }));
                    }}
                    className="px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-slate-50"
                    title="Choisir parmi vos promotions actives"
                  >
                    <option value="">Promos actives…</option>
                    {activePromotions.map((p) => (
                      <option key={p.id} value={p.code}>
                        {p.code} ({p.name})
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Objet de l’email</label>
              <input
                type="text"
                value={config.emailSubject}
                onChange={(e) => setConfig((c) => ({ ...c, emailSubject: e.target.value }))}
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Corps de l’email{' '}
              <span className="font-normal text-slate-400">
                (variables : {'{prenom}'}, {'{boutique}'}, {'{total}'}, {'{code_promo}'}, {'{lien_panier}'})
              </span>
            </label>
            <textarea
              rows={4}
              value={config.emailBody}
              onChange={(e) => setConfig((c) => ({ ...c, emailBody: e.target.value }))}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md font-sans"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={!canWrite || savingConfig}
              className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{savingConfig ? 'Enregistrement...' : 'Enregistrer le scénario'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Liste des paniers abandonnés */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="p-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: `Tous (${carts.length})` },
                { id: 'abandoned', label: `En attente (${stats.pendingCount})` },
                { id: 'reminded', label: `Relancés (${stats.remindedCount})` },
                { id: 'recovered', label: `Récupérés (${stats.recoveredCount})` },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id)}
                className={`px-2.5 py-1.5 text-xs rounded-md font-medium cursor-pointer transition-colors ${
                  statusFilter === f.id
                    ? 'bg-slate-900 text-white font-semibold'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
          <div className="relative min-w-[220px] flex-1 max-w-xs">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Email, nom, produit..."
              className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-md"
            />
          </div>
        </div>

        {loading ? (
          <div className="p-8 text-center text-xs text-slate-500">Chargement des paniers abandonnés…</div>
        ) : filteredCarts.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <ShoppingCart className="w-8 h-8 text-slate-300 mx-auto" />
            <div className="text-sm font-semibold text-slate-700">Aucun panier abandonné dans cette vue</div>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Dès qu’un visiteur connecté ou renseignant son email dans le tunnel de commande ajoute des articles sans finaliser, son panier apparaît automatiquement ici.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="text-left px-3.5 py-2.5 font-semibold">Client</th>
                  <th className="text-left px-3.5 py-2.5 font-semibold">Articles dans le panier</th>
                  <th className="text-right px-3.5 py-2.5 font-semibold">Montant TTC</th>
                  <th className="text-left px-3.5 py-2.5 font-semibold">Dernière activité</th>
                  <th className="text-left px-3.5 py-2.5 font-semibold">Statut</th>
                  <th className="text-right px-3.5 py-2.5 font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredCarts.map((c) => {
                  const ageMs = Date.now() - new Date(c.updatedAt || c.createdAt).getTime();
                  const isEligible = c.status === 'abandoned' && ageMs >= config.delayMinutes * 60_000;
                  return (
                    <tr key={c.id} className="hover:bg-slate-50/70 align-top">
                      <td className="px-3.5 py-3">
                        <div className="font-semibold text-slate-900">{c.customerName || 'Visiteur'}</div>
                        <div className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5">
                          <Mail className="w-3 h-3 shrink-0" />
                          <span className="break-all">{c.email}</span>
                        </div>
                      </td>
                      <td className="px-3.5 py-3 max-w-xs">
                        <ul className="space-y-0.5">
                          {c.items.slice(0, 3).map((item, i) => (
                            <li key={`${item.productId}-${item.variantId || 'b'}-${i}`} className="text-slate-700 truncate">
                              <span className="font-semibold">{item.quantity}×</span> {item.name}
                              {item.variantLabel ? (
                                <span className="text-slate-400"> ({item.variantLabel})</span>
                              ) : null}
                            </li>
                          ))}
                          {c.items.length > 3 && (
                            <li className="text-[11px] text-slate-400">
                              + {c.items.length - 3} autre(s) article(s)
                            </li>
                          )}
                        </ul>
                      </td>
                      <td className="px-3.5 py-3 text-right font-bold text-slate-900 whitespace-nowrap tabular-nums">
                        {formatEur(c.totalTtc)}
                      </td>
                      <td className="px-3.5 py-3 whitespace-nowrap">
                        <div className="text-slate-700 font-medium">{formatRelativeAge(c.updatedAt || c.createdAt)}</div>
                        <div className="text-[10.5px] text-slate-400">
                          {new Date(c.updatedAt || c.createdAt).toLocaleString('fr-FR', {
                            day: '2-digit',
                            month: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </div>
                        {isEligible && (
                          <span className="inline-block mt-1 px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 text-[10px] font-semibold">
                            Éligible CRON
                          </span>
                        )}
                      </td>
                      <td className="px-3.5 py-3">
                        {c.status === 'recovered' ? (
                          <div className="space-y-0.5">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 font-semibold text-[11px]">
                              <CheckCircle2 className="w-3 h-3" />
                              Récupéré
                            </span>
                            {c.recoveredOrderRef && (
                              <div className="text-[10.5px] font-mono text-emerald-700">{c.recoveredOrderRef}</div>
                            )}
                          </div>
                        ) : c.status === 'reminded' ? (
                          <div className="space-y-0.5">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-50 border border-blue-200 text-blue-700 font-semibold text-[11px]">
                              <Mail className="w-3 h-3" />
                              Relancé ({c.reminderCount || 1}×)
                            </span>
                            {c.remindedAt && (
                              <div className="text-[10.5px] text-slate-400">
                                {formatRelativeAge(c.remindedAt)}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 font-semibold text-[11px]">
                            <Clock className="w-3 h-3" />
                            En attente
                          </span>
                        )}
                        {c.lastError && (
                          <div
                            title={c.lastError}
                            className="mt-1 flex items-start gap-1 text-[10.5px] text-red-600 max-w-[200px]"
                          >
                            <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" />
                            <span className="line-clamp-2">{c.lastError}</span>
                          </div>
                        )}
                      </td>
                      <td className="px-3.5 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {c.status !== 'recovered' && (
                            <>
                              <button
                                type="button"
                                disabled={!canWrite || remindingId === c.id}
                                onClick={() => handleRemindOne(c)}
                                title="Envoyer l’email de relance maintenant"
                                className="px-2.5 py-1 bg-blue-700 hover:bg-blue-800 text-white rounded text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                              >
                                <Send className="w-3 h-3" />
                                <span>{remindingId === c.id ? 'Envoi...' : 'Relancer'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleCopyRecoveryLink(c)}
                                title="Copier le lien de restauration du panier"
                                className="p-1.5 border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 rounded cursor-pointer"
                              >
                                <Link2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => handleDeleteCart(c)}
                              title="Supprimer"
                              className="p-1.5 border border-red-200 bg-white hover:bg-red-50 text-red-600 rounded cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
