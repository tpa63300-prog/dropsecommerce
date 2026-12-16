import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BellRing, CheckCircle2, Clock, Mail, RefreshCw, Send, Trash2, AlertCircle } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import type { DeleteRequest } from './ConfirmDeleteModal.tsx';

export interface AdminStockAlertItem {
  id: string;
  productId: number;
  productSku: string;
  productName: string;
  variantId?: number | null;
  variantLabel?: string;
  email: string;
  customerName?: string;
  status: 'pending' | 'notified';
  createdAt: string;
  notifiedAt?: string | null;
  deliveryVia?: string;
  lastError?: string;
  liveStock: number;
  productActive: boolean;
  isEligibleToNotify: boolean;
}

interface StockAlertsAdminPanelProps {
  canWrite: boolean;
  canDelete: boolean;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  requestDelete: (req: DeleteRequest) => void;
}

export const StockAlertsAdminPanel: React.FC<StockAlertsAdminPanelProps> = ({
  canWrite,
  canDelete,
  onToast,
  requestDelete,
}) => {
  const [alerts, setAlerts] = useState<AdminStockAlertItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'pending' | 'eligible' | 'notified'>('all');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [dispatchingAll, setDispatchingAll] = useState(false);

  const loadAlerts = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ alerts: AdminStockAlertItem[] }>('/api/stock-alerts');
      setAlerts(Array.isArray(res.alerts) ? res.alerts : []);
    } catch (err: any) {
      onToast(err?.message || 'Erreur chargement des alertes retour en stock.', 'error');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    void loadAlerts();
  }, [loadAlerts]);

  const stats = useMemo(() => {
    const pending = alerts.filter((a) => a.status === 'pending').length;
    const eligible = alerts.filter((a) => a.isEligibleToNotify).length;
    const notified = alerts.filter((a) => a.status === 'notified').length;
    return { total: alerts.length, pending, eligible, notified };
  }, [alerts]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return alerts.filter((a) => {
      if (filter === 'pending' && a.status !== 'pending') return false;
      if (filter === 'eligible' && !a.isEligibleToNotify) return false;
      if (filter === 'notified' && a.status !== 'notified') return false;
      if (q) {
        const hay = `${a.productName} ${a.productSku} ${a.variantLabel || ''} ${a.email} ${a.customerName || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [alerts, filter, search]);

  const handleDispatchAll = async () => {
    setDispatchingAll(true);
    try {
      const res = await apiFetch<{
        checked: number;
        sent: number;
        failed: number;
        pendingRemaining: number;
      }>('/api/stock-alerts/dispatch-all', { method: 'POST' });
      await loadAlerts();
      if (res.sent > 0) {
        onToast(`${res.sent} email(s) d’alerte retour en stock envoyé(s) avec succès.`);
      } else if (res.failed > 0) {
        onToast(
          `${res.failed} envoi(s) non abouti(s) : vérifiez votre configuration SMTP / Brevo / Resend dans Paramétrage → Emails SMTP & Paiements.`,
          'error'
        );
      } else {
        onToast('Aucune alerte éligible à envoyer (produits encore en rupture).');
      }
    } catch (err: any) {
      onToast(err?.message || 'Erreur lors de l’envoi groupé.', 'error');
    } finally {
      setDispatchingAll(false);
    }
  };

  const handleNotifyOne = async (alert: AdminStockAlertItem) => {
    setBusyId(alert.id);
    try {
      const res = await apiFetch<{ delivered: boolean; error?: string }>(
        `/api/stock-alerts/${encodeURIComponent(alert.id)}/notify`,
        { method: 'POST' }
      );
      await loadAlerts();
      if (res.delivered) {
        onToast(`Email de retour en stock envoyé à ${alert.email}.`);
      } else {
        onToast(
          res.error || 'Envoi impossible : configurez un fournisseur email dans Paramétrage → Emails SMTP & Paiements.',
          'error'
        );
      }
    } catch (err: any) {
      onToast(err?.message || 'Erreur lors de l’envoi de l’alerte.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = (alert: AdminStockAlertItem) => {
    requestDelete({
      title: 'Supprimer cette alerte retour en stock ?',
      itemName: `${alert.email} — ${alert.productName}`,
      canDelete,
      onConfirm: async () => {
        await apiFetch(`/api/stock-alerts/${encodeURIComponent(alert.id)}`, { method: 'DELETE' });
        await loadAlerts();
        onToast('Alerte retour en stock supprimée.');
      },
    });
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 flex items-center justify-center shrink-0">
            <BellRing className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900">Alertes retour en stock (Clients vitrine)</h3>
            <p className="text-xs text-slate-500 mt-0.5 max-w-2xl">
              Chaque client inscrit via « Prévenez-moi dès le retour en stock » sur un produit en rupture apparaît ici.
              Les emails partent <strong>automatiquement</strong> dès qu’un produit repasse en stock (ou via la tâche CRON),
              et vous pouvez aussi déclencher un envoi manuel ci-dessous.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadAlerts()}
            disabled={loading}
            className="px-3 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Actualiser</span>
          </button>
          {canWrite && (
            <button
              type="button"
              onClick={handleDispatchAll}
              disabled={dispatchingAll || stats.eligible === 0}
              className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              <span>
                {dispatchingAll
                  ? 'Envoi en cours...'
                  : `Envoyer les alertes éligibles (${stats.eligible})`}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-[11px] font-medium text-slate-500">Total inscriptions</div>
          <div className="text-xl font-bold text-slate-900 mt-1 tabular-nums">{stats.total}</div>
        </div>
        <div className="bg-amber-50/70 border border-amber-200 rounded-lg p-3.5">
          <div className="text-[11px] font-medium text-amber-800">En attente de stock</div>
          <div className="text-xl font-bold text-amber-900 mt-1 tabular-nums">{stats.pending}</div>
        </div>
        <div className="bg-blue-50/70 border border-blue-200 rounded-lg p-3.5">
          <div className="text-[11px] font-medium text-blue-800">Prêtes à notifier (en stock)</div>
          <div className="text-xl font-bold text-blue-900 mt-1 tabular-nums">{stats.eligible}</div>
        </div>
        <div className="bg-emerald-50/70 border border-emerald-200 rounded-lg p-3.5">
          <div className="text-[11px] font-medium text-emerald-800">Clients déjà notifiés</div>
          <div className="text-xl font-bold text-emerald-900 mt-1 tabular-nums">{stats.notified}</div>
        </div>
      </div>

      {/* Filtres */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['all', `Toutes (${stats.total})`],
                ['pending', `En attente (${stats.pending})`],
                ['eligible', `En stock / prêtes (${stats.eligible})`],
                ['notified', `Notifiées (${stats.notified})`],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setFilter(k)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                  filter === k
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher un produit, SKU ou email..."
            className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg w-full sm:w-64"
          />
        </div>

        {loading ? (
          <div className="p-8 text-center text-xs text-slate-500">Chargement des alertes...</div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <BellRing className="w-8 h-8 text-slate-300 mx-auto" />
            <div className="text-sm font-semibold text-slate-700">Aucune alerte retour en stock</div>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Dès qu’un visiteur laisse son email sur un produit en rupture de stock en vitrine, sa demande s’affiche ici.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="py-2.5 px-4 font-semibold">Produit / Variante</th>
                  <th className="py-2.5 px-4 font-semibold">Client</th>
                  <th className="py-2.5 px-4 font-semibold">Stock actuel</th>
                  <th className="py-2.5 px-4 font-semibold">Statut</th>
                  <th className="py-2.5 px-4 font-semibold">Date</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{a.productName}</div>
                      <div className="text-[11px] text-slate-500 font-mono">
                        {a.productSku}
                        {a.variantLabel ? ` · ${a.variantLabel}` : ''}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-800 inline-flex items-center gap-1.5">
                        <Mail className="w-3.5 h-3.5 text-slate-400" />
                        <span>{a.email}</span>
                      </div>
                      {a.customerName && <div className="text-[11px] text-slate-500">{a.customerName}</div>}
                    </td>
                    <td className="py-3 px-4">
                      {a.liveStock > 0 ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[11px] tabular-nums">
                          En stock ({a.liveStock})
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-100 text-red-700 font-semibold text-[11px]">
                          Rupture (0)
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      {a.status === 'notified' ? (
                        <div>
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold text-[11px]">
                            <CheckCircle2 className="w-3 h-3" />
                            Notifié
                          </span>
                          {a.notifiedAt && (
                            <div className="text-[10px] text-slate-500 mt-0.5">
                              {new Date(a.notifiedAt).toLocaleString('fr-FR')}
                            </div>
                          )}
                        </div>
                      ) : (
                        <div>
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 font-semibold text-[11px]">
                            <Clock className="w-3 h-3" />
                            En attente
                          </span>
                          {a.lastError && (
                            <div className="text-[10px] text-red-600 mt-1 flex items-center gap-1 max-w-[240px]">
                              <AlertCircle className="w-3 h-3 shrink-0" />
                              <span className="truncate" title={a.lastError}>
                                {a.lastError}
                              </span>
                            </div>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                      {new Date(a.createdAt).toLocaleDateString('fr-FR')}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {canWrite && (
                          <button
                            type="button"
                            onClick={() => handleNotifyOne(a)}
                            disabled={busyId === a.id}
                            className="px-2.5 py-1.5 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <Send className="w-3 h-3" />
                            <span>{busyId === a.id ? 'Envoi...' : a.status === 'notified' ? 'Renvoyer' : 'Notifier'}</span>
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => handleDelete(a)}
                            title="Supprimer l'alerte"
                            className="p-1.5 rounded-md border border-slate-200 hover:bg-red-50 hover:border-red-200 text-slate-500 hover:text-red-700 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
