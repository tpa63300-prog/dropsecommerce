import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CalendarDays,
  CheckCircle2,
  Eye,
  FlaskConical,
  GitMerge,
  Plus,
  RefreshCw,
  Save,
  Server,
  ShieldAlert,
  Trash2,
  TrendingUp,
  Zap,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { formatDateFr, formatDateTimeFr } from '../lib/dateFormat.ts';
import type { BootstrapData } from '../types/erp.ts';

type ToolTab =
  | 'ean_dedup'
  | 'scoring'
  | 'silent_watch'
  | 'holidays'
  | 'vero'
  | 'cost_history'
  | 'auto_orders'
  | 'samples'
  | 'feeds';

interface Props {
  data: BootstrapData;
  initialToolTab?: ToolTab | null;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  canWrite: boolean;
}

export const NativeDropshipToolsPanel: React.FC<Props> = ({
  data,
  initialToolTab,
  onRefresh,
  onToast,
  canWrite,
}) => {
  const [activeTab, setActiveTab] = useState<ToolTab>(initialToolTab || 'ean_dedup');
  const [payload, setPayload] = useState<any>(null);
  const [cfg, setCfg] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyAction, setBusyAction] = useState(false);

  // Petits états de création pour Jours fériés, Échantillons, Flux FTP/XML/CSV
  const [newHoliday, setNewHoliday] = useState({
    name: '',
    region: 'EU' as 'CN' | 'EU' | 'UK',
    startDate: '',
    endDate: '',
    extraDays: 2,
    notes: '',
  });
  const [newSample, setNewSample] = useState({
    supplierName: '',
    productTitle: '',
    supplierSku: '',
    costEur: 15,
    status: 'ordered' as const,
    qualityScore: 8,
    notes: '',
  });
  const [newFeed, setNewFeed] = useState({
    name: '',
    protocol: 'http_csv' as 'http_xml' | 'http_csv' | 'http_json' | 'ftp' | 'sftp',
    urlOrHost: '',
    port: 22,
    username: '',
    password: '',
    remotePath: '/catalogue.csv',
    delimiter: ';',
    syncIntervalHours: 6,
  });

  useEffect(() => {
    if (initialToolTab) setActiveTab(initialToolTab);
  }, [initialToolTab]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<any>('/api/native-dropship-tools');
      setPayload(res);
      setCfg(res.config);
    } catch (err: any) {
      onToast(err?.message || 'Erreur chargement outils dropshipping natifs.', 'error');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    load();
  }, [load]);

  const saveConfig = async (nextCfg?: any, toastMsg = 'Réglages dropshipping enregistrés.') => {
    if (!canWrite) return;
    setSaving(true);
    try {
      const toSend = nextCfg || cfg;
      const res = await apiFetch<any>('/api/native-dropship-tools', {
        method: 'PUT',
        body: JSON.stringify(toSend),
      });
      setCfg(res.config);
      onToast(toastMsg);
      await load();
    } catch (err: any) {
      onToast(err?.message || 'Erreur sauvegarde réglages.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const applyCheapestSourcing = async () => {
    if (!canWrite) return;
    setBusyAction(true);
    try {
      const res = await apiFetch<{ switchedCount: number; totalEstimatedSavings: number }>(
        '/api/native-dropship-tools/apply-cheapest-sourcing',
        { method: 'POST' }
      );
      onToast(
        res.switchedCount > 0
          ? `${res.switchedCount} produit(s) basculé(s) sur le fournisseur le moins cher en stock (-${res.totalEstimatedSavings.toFixed(2)} € HT cumulés).`
          : 'Tous vos produits multi-fournisseurs utilisent déjà la source la moins chère en stock.'
      );
      await Promise.all([load(), onRefresh()]);
    } catch (err: any) {
      onToast(err?.message || 'Erreur bascule sourcing.', 'error');
    } finally {
      setBusyAction(false);
    }
  };

  const captureCostSnapshot = async () => {
    if (!canWrite) return;
    setBusyAction(true);
    try {
      await apiFetch('/api/native-dropship-tools/snapshot-costs', { method: 'POST' });
      onToast('Instantané des prix d’achat fournisseurs archivé dans l’historique 12 mois.');
      await load();
    } catch (err: any) {
      onToast(err?.message || 'Erreur capture des prix.', 'error');
    } finally {
      setBusyAction(false);
    }
  };

  const testFeedConnection = async (feed: any) => {
    setBusyAction(true);
    try {
      const res = await apiFetch<{ ok: boolean; message: string }>('/api/native-dropship-tools/test-feed', {
        method: 'POST',
        body: JSON.stringify(feed),
      });
      onToast(res.message, res.ok ? 'success' : 'error');
      const nextFeeds = (cfg.universalFeedBridge.feeds || []).map((f: any) =>
        f.id === feed.id
          ? { ...f, lastTestedAt: new Date().toISOString(), lastTestStatus: res.ok ? 'OK' : 'Erreur' }
          : f
      );
      await saveConfig(
        { ...cfg, universalFeedBridge: { ...cfg.universalFeedBridge, feeds: nextFeeds } },
        res.message
      );
    } catch (err: any) {
      onToast(err?.message || 'Erreur test flux.', 'error');
    } finally {
      setBusyAction(false);
    }
  };

  if (loading || !cfg || !payload) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-8 text-center text-xs text-slate-500">
        Chargement des outils & contrôles dropshipping natifs…
      </div>
    );
  }

  const live = payload.live || {};
  const tabs: Array<{ id: ToolTab; label: string; icon: React.ReactNode; badge?: number }> = [
    {
      id: 'ean_dedup',
      label: 'Doublons EAN & Sourcing',
      icon: <GitMerge className="w-3.5 h-3.5" />,
      badge: (live.duplicateEanGroups?.length || 0) + (live.multiSupplierProducts?.length || 0),
    },
    {
      id: 'scoring',
      label: 'Scoring Fiabilité',
      icon: <Award className="w-3.5 h-3.5" />,
      badge: live.supplierScores?.length || 0,
    },
    {
      id: 'silent_watch',
      label: 'Veille Changements',
      icon: <Eye className="w-3.5 h-3.5" />,
    },
    {
      id: 'holidays',
      label: 'Jours Fériés (CN/UE)',
      icon: <CalendarDays className="w-3.5 h-3.5" />,
      badge: cfg.holidayCalendar?.events?.length || 0,
    },
    {
      id: 'vero',
      label: 'Anti-VeRO & Marques',
      icon: <ShieldAlert className="w-3.5 h-3.5" />,
      badge: live.veroAlerts?.length || 0,
    },
    {
      id: 'cost_history',
      label: 'Historique Prix (12m)',
      icon: <TrendingUp className="w-3.5 h-3.5" />,
      badge: cfg.costHistory?.snapshots?.length || 0,
    },
    {
      id: 'auto_orders',
      label: 'Auto-Commandes',
      icon: <Zap className="w-3.5 h-3.5" />,
    },
    {
      id: 'samples',
      label: 'Échantillons & QC',
      icon: <FlaskConical className="w-3.5 h-3.5" />,
      badge: cfg.samplesTracker?.samples?.length || 0,
    },
    {
      id: 'feeds',
      label: 'Flux FTP / XML / CSV',
      icon: <Server className="w-3.5 h-3.5" />,
      badge: cfg.universalFeedBridge?.feeds?.length || 0,
    },
  ];

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Outils & Contrôles Dropshipping (Natif)
            </h3>
            <p className="text-xs text-slate-500">
              Suite complète intégrée en natif : déduplication EAN multi-fournisseurs, scoring fiabilité, veille flux, jours fériés CN/UE, bouclier Anti-VeRO, historique des coûts, validation auto commandes, échantillons et flux FTP/XML/CSV.
            </p>
          </div>
          <button
            type="button"
            onClick={load}
            className="px-2.5 py-1.5 text-xs font-semibold border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 rounded-md inline-flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Actualiser</span>
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5 pt-2 border-t border-slate-100">
          {tabs.map((t) => {
            const isAct = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`px-2.5 py-1.5 text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer transition ${
                  isAct
                    ? 'bg-blue-700 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
                {typeof t.badge === 'number' && t.badge > 0 && (
                  <span
                    className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
                      isAct ? 'bg-white/20 text-white' : 'bg-white text-slate-700'
                    }`}
                  >
                    {t.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* 1. DOUBLONS EAN & SOURCING MULTI-FOURNISSEURS */}
      {activeTab === 'ean_dedup' && (
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h4 className="text-sm font-bold text-slate-900">
                Détecteur & fusionneur de doublons EAN / SKU multi-fournisseurs
              </h4>
              <p className="text-slate-500">
                Bascule automatiquement chaque fiche multi-sources vers le fournisseur le moins cher en stock.
              </p>
            </div>
            {canWrite && (
              <button
                type="button"
                disabled={busyAction}
                onClick={applyCheapestSourcing}
                className="px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <GitMerge className="w-3.5 h-3.5" />
                <span>{busyAction ? 'Optimisation...' : 'Basculer sur le fournisseur le moins cher en stock'}</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <label className="flex items-center gap-2 p-2.5 border border-slate-200 rounded-md cursor-pointer">
              <input
                type="checkbox"
                disabled={!canWrite}
                checked={Boolean(cfg.eanDuplicateMerger.enabled)}
                onChange={(e) =>
                  setCfg({ ...cfg, eanDuplicateMerger: { ...cfg.eanDuplicateMerger, enabled: e.target.checked } })
                }
              />
              <span className="font-semibold">Détection EAN active</span>
            </label>
            <label className="flex items-center gap-2 p-2.5 border border-slate-200 rounded-md cursor-pointer">
              <input
                type="checkbox"
                disabled={!canWrite}
                checked={Boolean(cfg.eanDuplicateMerger.autoSwitchCheapestInStock)}
                onChange={(e) =>
                  setCfg({
                    ...cfg,
                    eanDuplicateMerger: { ...cfg.eanDuplicateMerger, autoSwitchCheapestInStock: e.target.checked },
                  })
                }
              />
              <span className="font-semibold">Bascule auto moins cher</span>
            </label>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Gain minimum (€ HT)</label>
              <input
                type="number"
                step="0.1"
                disabled={!canWrite}
                value={cfg.eanDuplicateMerger.minSavingsEur}
                onChange={(e) =>
                  setCfg({
                    ...cfg,
                    eanDuplicateMerger: { ...cfg.eanDuplicateMerger, minSavingsEur: Number(e.target.value) },
                  })
                }
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Stock mini fournisseur</label>
              <input
                type="number"
                disabled={!canWrite}
                value={cfg.eanDuplicateMerger.requireMinStock}
                onChange={(e) =>
                  setCfg({
                    ...cfg,
                    eanDuplicateMerger: { ...cfg.eanDuplicateMerger, requireMinStock: Number(e.target.value) },
                  })
                }
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="font-bold text-slate-800">
              Produits multi-fournisseurs détectés ({live.multiSupplierProducts?.length || 0})
            </div>
            {(live.multiSupplierProducts || []).length === 0 ? (
              <div className="p-4 rounded-md bg-slate-50 border border-slate-200 text-slate-500">
                Aucun produit rattaché à plusieurs fournisseurs simultanément pour le moment.
              </div>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-md">
                <table className="w-full text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-600">
                    <tr>
                      <th className="px-3 py-2">Produit / SKU</th>
                      <th className="px-3 py-2">Sources</th>
                      <th className="px-3 py-2">Fournisseur actuel</th>
                      <th className="px-3 py-2">Meilleur fournisseur</th>
                      <th className="px-3 py-2">Économie</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {live.multiSupplierProducts.map((row: any) => (
                      <tr key={row.productId}>
                        <td className="px-3 py-2 font-medium text-slate-900">
                          {row.name} <span className="font-mono text-[10px] text-slate-500">({row.sku})</span>
                        </td>
                        <td className="px-3 py-2 font-mono">{row.suppliersCount}</td>
                        <td className="px-3 py-2">
                          {row.currentSupplierName} · <strong>{row.currentLandedHt.toFixed(2)} €</strong>
                        </td>
                        <td className="px-3 py-2 text-emerald-700 font-semibold">
                          {row.bestSupplierName} · {row.bestLandedHt.toFixed(2)} €
                        </td>
                        <td className="px-3 py-2 font-mono font-bold text-emerald-700">
                          {row.potentialSavingsEur > 0 ? `-${row.potentialSavingsEur.toFixed(2)} €` : 'Optimal'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {(live.duplicateEanGroups || []).length > 0 && (
            <div className="space-y-2">
              <div className="font-bold text-amber-800">
                Doublons EAN-13 identiques détectés ({live.duplicateEanGroups.length} groupe(s))
              </div>
              {live.duplicateEanGroups.map((g: any) => (
                <div key={g.ean13} className="p-3 rounded-md bg-amber-50 border border-amber-200 space-y-1">
                  <div className="font-mono font-bold text-amber-900">
                    EAN {g.ean13} ({g.count} fiches en doublon)
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {g.products.map((p: any) => (
                      <span key={p.id} className="px-2 py-1 bg-white border border-amber-200 rounded text-[11px]">
                        {p.sku} — {p.name} ({p.supplierName}, achat {p.purchasePriceHt.toFixed(2)} €)
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {canWrite && (
            <div className="flex justify-end">
              <button
                type="button"
                disabled={saving}
                onClick={() => saveConfig()}
                className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Enregistrer les règles EAN & Sourcing</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* 2. SCORING FIABILITÉ FOURNISSEURS */}
      {activeTab === 'scoring' && (
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4 text-xs">
          <div className="border-b border-slate-100 pb-3">
            <h4 className="text-sm font-bold text-slate-900">
              Contrôleur de fiabilité fournisseurs (Scoring interne temps réel)
            </h4>
            <p className="text-slate-500">
              Classe vos fournisseurs actifs sur /100 selon les délais d’expédition, taux de disponibilité stock, coût port et volume traité.
            </p>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            {[
              { key: 'weightLeadTime', label: 'Poids Délais (%)' },
              { key: 'weightStockRate', label: 'Poids Dispo Stock (%)' },
              { key: 'weightShippingCost', label: 'Poids Port (%)' },
              { key: 'weightCatalogDepth', label: 'Poids Volume (%)' },
              { key: 'alertThresholdScore', label: 'Seuil alerte (/100)' },
            ].map((f) => (
              <div key={f.key}>
                <label className="block font-semibold text-slate-700 mb-1">{f.label}</label>
                <input
                  type="number"
                  disabled={!canWrite}
                  value={cfg.reliabilityScoring[f.key]}
                  onChange={(e) =>
                    setCfg({
                      ...cfg,
                      reliabilityScoring: { ...cfg.reliabilityScoring, [f.key]: Number(e.target.value) },
                    })
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
                />
              </div>
            ))}
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-md max-h-80 overflow-y-auto">
            <table className="w-full text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-600 sticky top-0">
                <tr>
                  <th className="px-3 py-2">Fournisseur</th>
                  <th className="px-3 py-2">Note</th>
                  <th className="px-3 py-2">Délai moy.</th>
                  <th className="px-3 py-2">Port HT</th>
                  <th className="px-3 py-2">Dispo stock</th>
                  <th className="px-3 py-2">Produits / Commandes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(live.supplierScores || []).slice(0, 35).map((s: any) => (
                  <tr key={s.supplierId} className={s.belowAlert ? 'bg-red-50/50' : ''}>
                    <td className="px-3 py-2 font-semibold text-slate-900">{s.name}</td>
                    <td className="px-3 py-2">
                      <span
                        className={`px-2 py-0.5 rounded font-mono font-bold text-[11px] ${
                          s.score >= 85
                            ? 'bg-emerald-100 text-emerald-800'
                            : s.score >= 70
                              ? 'bg-blue-100 text-blue-800'
                              : s.score >= 55
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-red-100 text-red-800'
                        }`}
                      >
                        {s.grade} · {s.score}/100
                      </span>
                    </td>
                    <td className="px-3 py-2 font-mono">{s.leadTimeDays} j</td>
                    <td className="px-3 py-2 font-mono">{Number(s.defaultShippingCostHt).toFixed(2)} €</td>
                    <td className="px-3 py-2 font-mono">{s.stockRatePct}%</td>
                    <td className="px-3 py-2 font-mono text-slate-600">
                      {s.productsCount} prod. / {s.ordersFulfilled} cmd
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {canWrite && (
            <div className="flex justify-end">
              <button
                type="button"
                disabled={saving}
                onClick={() => saveConfig()}
                className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Enregistrer la pondération du scoring</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* 3. VEILLE CHANGEMENTS SILENCIEUX FOURNISSEUR */}
      {activeTab === 'silent_watch' && (
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4 text-xs">
          <div className="border-b border-slate-100 pb-3">
            <h4 className="text-sm font-bold text-slate-900">
              Détecteur de changements silencieux fournisseur
            </h4>
            <p className="text-slate-500">
              Surveille {live.monitoredProductsCount || 0} produit(s) actif(s) lors des synchronisations CRON / API et déclenche une alerte dès qu’un attribut critique change discrètement.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {[
              { key: 'enabled', label: 'Activer la surveillance des flux' },
              { key: 'watchWeight', label: 'Surveiller les changements de poids' },
              { key: 'watchImages', label: 'Surveiller la modification des photos' },
              { key: 'watchVariants', label: 'Surveiller les déclinaisons ajoutées / supprimées' },
              { key: 'watchTitle', label: 'Surveiller les changements de titre' },
              { key: 'watchVat', label: 'Surveiller les changements de TVA / prix' },
              { key: 'autoDraftOnCriticalChange', label: 'Passer automatiquement en brouillon si alerte critique' },
            ].map((item) => (
              <label
                key={item.key}
                className="flex items-center gap-2 p-2.5 border border-slate-200 rounded-md cursor-pointer"
              >
                <input
                  type="checkbox"
                  disabled={!canWrite}
                  checked={Boolean(cfg.silentChangeWatch[item.key])}
                  onChange={(e) =>
                    setCfg({
                      ...cfg,
                      silentChangeWatch: { ...cfg.silentChangeWatch, [item.key]: e.target.checked },
                    })
                  }
                />
                <span className="font-medium text-slate-800">{item.label}</span>
              </label>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Seuil d’alerte hausse de prix d’achat (%)
              </label>
              <input
                type="number"
                disabled={!canWrite}
                value={cfg.silentChangeWatch.watchPriceIncreasePct}
                onChange={(e) =>
                  setCfg({
                    ...cfg,
                    silentChangeWatch: { ...cfg.silentChangeWatch, watchPriceIncreasePct: Number(e.target.value) },
                  })
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Email de notification d’anomalies</label>
              <input
                type="email"
                disabled={!canWrite}
                value={cfg.silentChangeWatch.alertEmail || ''}
                onChange={(e) =>
                  setCfg({
                    ...cfg,
                    silentChangeWatch: { ...cfg.silentChangeWatch, alertEmail: e.target.value },
                  })
                }
                placeholder="achat@votreboutique.fr"
                className="w-full px-3 py-2 border border-slate-300 rounded-md"
              />
            </div>
          </div>

          {canWrite && (
            <div className="flex justify-end">
              <button
                type="button"
                disabled={saving}
                onClick={() => saveConfig()}
                className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Enregistrer la veille fournisseur</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* 4. CALENDRIER JOURS FÉRIÉS FOURNISSEURS (CHINE & UE) */}
      {activeTab === 'holidays' && (
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h4 className="text-sm font-bold text-slate-900">
                Calendrier jours fériés fournisseurs (Chine, UE, UK)
              </h4>
              <p className="text-slate-500">
                Ajoute automatiquement des jours ouvrés aux délais affichés côté boutique pendant les fermetures d’entrepôts.
              </p>
            </div>
            <div className="flex items-center gap-3">
              <label className="inline-flex items-center gap-1.5 font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!canWrite}
                  checked={Boolean(cfg.holidayCalendar.autoExtendStorefrontEta)}
                  onChange={(e) =>
                    setCfg({
                      ...cfg,
                      holidayCalendar: { ...cfg.holidayCalendar, autoExtendStorefrontEta: e.target.checked },
                    })
                  }
                />
                <span>Ajuster délais vitrine auto</span>
              </label>
            </div>
          </div>

          {(live.activeHolidaysNow || []).length > 0 ? (
            <div className="p-3 rounded-md bg-amber-50 border border-amber-300 text-amber-950 font-semibold">
              Fermeture active aujourd’hui : +{live.extraDaysCnNow}j entrepôts CN · +{live.extraDaysEuNow}j entrepôts UE
            </div>
          ) : (
            <div className="p-3 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-900">
              Aucune fermeture fournisseur active aujourd’hui — délais d’expédition normaux.
            </div>
          )}

          <div className="space-y-2">
            {(cfg.holidayCalendar.events || []).map((ev: any) => (
              <div
                key={ev.id}
                className="p-3 rounded-md border border-slate-200 flex flex-wrap items-center justify-between gap-2"
              >
                <div className="space-y-0.5">
                  <div className="font-bold text-slate-900 flex items-center gap-2">
                    <span className="px-1.5 py-0.5 rounded bg-slate-100 font-mono text-[10px]">{ev.region}</span>
                    <span>{ev.name}</span>
                  </div>
                  <div className="text-slate-500">
                    Du <strong className="font-mono">{formatDateFr(ev.startDate)}</strong> au{' '}
                    <strong className="font-mono">{formatDateFr(ev.endDate)}</strong> · <strong>+{ev.extraDays} jour(s)</strong>
                    {ev.notes ? ` · ${ev.notes}` : ''}
                  </div>
                </div>
                {canWrite && (
                  <button
                    type="button"
                    onClick={() => {
                      const nextEvents = cfg.holidayCalendar.events.filter((x: any) => x.id !== ev.id);
                      setCfg({ ...cfg, holidayCalendar: { ...cfg.holidayCalendar, events: nextEvents } });
                    }}
                    className="p-1.5 text-red-600 hover:bg-red-50 rounded cursor-pointer"
                    title="Supprimer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>

          {canWrite && (
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-md space-y-2.5">
              <div className="font-bold text-slate-800">Ajouter une période de fermeture fournisseur</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
                <input
                  type="text"
                  placeholder="Nom (ex: Inventaire DE)"
                  value={newHoliday.name}
                  onChange={(e) => setNewHoliday({ ...newHoliday, name: e.target.value })}
                  className="px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                />
                <select
                  value={newHoliday.region}
                  onChange={(e) => setNewHoliday({ ...newHoliday, region: e.target.value as 'CN' | 'EU' | 'UK' })}
                  className="px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                >
                  <option value="EU">Entrepôts UE</option>
                  <option value="CN">Entrepôts Chine</option>
                  <option value="UK">Entrepôts UK</option>
                </select>
                <input
                  type="date"
                  value={newHoliday.startDate}
                  onChange={(e) => setNewHoliday({ ...newHoliday, startDate: e.target.value })}
                  className="px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                />
                <input
                  type="date"
                  value={newHoliday.endDate}
                  onChange={(e) => setNewHoliday({ ...newHoliday, endDate: e.target.value })}
                  className="px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                />
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={newHoliday.extraDays}
                  onChange={(e) => setNewHoliday({ ...newHoliday, extraDays: Number(e.target.value) })}
                  placeholder="+jours"
                  className="px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (!newHoliday.name.trim() || !newHoliday.startDate || !newHoliday.endDate) {
                      return onToast('Renseignez le nom et les dates début/fin.', 'error');
                    }
                    const nextEvents = [
                      ...cfg.holidayCalendar.events,
                      { ...newHoliday, id: `hol_${Date.now()}`, active: true },
                    ];
                    setCfg({ ...cfg, holidayCalendar: { ...cfg.holidayCalendar, events: nextEvents } });
                    setNewHoliday({ name: '', region: 'EU', startDate: '', endDate: '', extraDays: 2, notes: '' });
                  }}
                  className="px-3 py-1.5 bg-slate-800 hover:bg-slate-900 text-white font-semibold rounded-md inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Ajouter au calendrier</span>
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => saveConfig()}
                  className="px-4 py-1.5 bg-blue-700 hover:bg-blue-800 text-white font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Enregistrer le calendrier</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 5. BLACKLIST MARQUES PROTÉGÉES & ANTI-VERO */}
      {activeTab === 'vero' && (
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h4 className="text-sm font-bold text-slate-900">
                Blacklist marques protégées & Bouclier Anti-VeRO / Contrefaçon
              </h4>
              <p className="text-slate-500">
                Protège vos comptes Google Merchant, Amazon, eBay et Stripe en détectant automatiquement les marques déposées ou mots-clés à risque.
              </p>
            </div>
            <label className="inline-flex items-center gap-1.5 font-semibold cursor-pointer">
              <input
                type="checkbox"
                disabled={!canWrite}
                checked={Boolean(cfg.brandVeroShield.blockOnImport)}
                onChange={(e) =>
                  setCfg({ ...cfg, brandVeroShield: { ...cfg.brandVeroShield, blockOnImport: e.target.checked } })
                }
              />
              <span>Bloquer automatiquement à l’import</span>
            </label>
          </div>

          {(live.veroAlerts || []).length > 0 ? (
            <div className="p-3 rounded-md bg-red-50 border border-red-200 space-y-1.5">
              <div className="font-bold text-red-900 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4" />
                <span>{live.veroAlerts.length} alerte(s) détectée(s) dans votre catalogue / brouillons</span>
              </div>
              <div className="space-y-1 max-h-40 overflow-y-auto">
                {live.veroAlerts.map((al: any, idx: number) => (
                  <div key={idx} className="text-[11px] bg-white border border-red-200 rounded px-2.5 py-1.5 flex items-center justify-between gap-2">
                    <span>
                      <strong>[{al.source === 'product' ? 'Catalogue' : 'Brouillon'}]</strong> {al.title} ({al.sku})
                    </span>
                    <span className="font-mono font-bold text-red-700">Terme : {al.matchedTerm}</span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="p-3 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-900 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-700" />
              <span>Catalogue et brouillons sains : aucune marque protégée ou mot-clé contrefait détecté.</span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Marques protégées (1 par ligne ou virgules)
              </label>
              <textarea
                rows={5}
                disabled={!canWrite}
                value={(cfg.brandVeroShield.protectedBrands || []).join(', ')}
                onChange={(e) =>
                  setCfg({
                    ...cfg,
                    brandVeroShield: {
                      ...cfg.brandVeroShield,
                      protectedBrands: e.target.value
                        .split(/[,\n]+/)
                        .map((s) => s.trim())
                        .filter(Boolean),
                    },
                  })
                }
                className="w-full p-2.5 border border-slate-300 rounded-md font-mono text-[11px]"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Mots-clés contrefaçon / à risque
              </label>
              <textarea
                rows={5}
                disabled={!canWrite}
                value={(cfg.brandVeroShield.riskyKeywords || []).join(', ')}
                onChange={(e) =>
                  setCfg({
                    ...cfg,
                    brandVeroShield: {
                      ...cfg.brandVeroShield,
                      riskyKeywords: e.target.value
                        .split(/[,\n]+/)
                        .map((s) => s.trim())
                        .filter(Boolean),
                    },
                  })
                }
                className="w-full p-2.5 border border-slate-300 rounded-md font-mono text-[11px]"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Liste blanche autorisée (si vous êtes revendeur officiel)
              </label>
              <textarea
                rows={5}
                disabled={!canWrite}
                value={(cfg.brandVeroShield.customWhitelist || []).join(', ')}
                onChange={(e) =>
                  setCfg({
                    ...cfg,
                    brandVeroShield: {
                      ...cfg.brandVeroShield,
                      customWhitelist: e.target.value
                        .split(/[,\n]+/)
                        .map((s) => s.trim())
                        .filter(Boolean),
                    },
                  })
                }
                placeholder="Ex: Sony, Xiaomi (si contrat distributeur)"
                className="w-full p-2.5 border border-slate-300 rounded-md font-mono text-[11px]"
              />
            </div>
          </div>

          {canWrite && (
            <div className="flex justify-end">
              <button
                type="button"
                disabled={saving}
                onClick={() => saveConfig()}
                className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Enregistrer la blacklist Anti-VeRO</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* 6. HISTORIQUE DES PRIX D'ACHAT FOURNISSEURS (12 MOIS) */}
      {activeTab === 'cost_history' && (
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h4 className="text-sm font-bold text-slate-900">
                Historique & suivi des prix d’achat fournisseurs (12 mois)
              </h4>
              <p className="text-slate-500">
                Archivez les tarifs d’achat de votre catalogue pour détecter toute dérive tarifaire fournisseur et renégocier vos marges.
              </p>
            </div>
            {canWrite && (
              <button
                type="button"
                disabled={busyAction}
                onClick={captureCostSnapshot}
                className="px-3.5 py-2 bg-indigo-700 hover:bg-indigo-800 text-white font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <TrendingUp className="w-3.5 h-3.5" />
                <span>{busyAction ? 'Capture...' : 'Capturer un instantané des coûts'}</span>
              </button>
            )}
          </div>

          {(cfg.costHistory.snapshots || []).length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              {cfg.costHistory.snapshots.slice(0, 6).map((sn: any) => (
                <div key={sn.id} className="p-3 rounded-md bg-slate-50 border border-slate-200">
                  <div className="text-[11px] font-mono text-slate-500">
                    {formatDateTimeFr(sn.capturedAt)}
                  </div>
                  <div className="text-sm font-extrabold text-slate-900 mt-0.5">
                    Achat moy. {Number(sn.avgPurchaseHt).toFixed(2)} € HT
                  </div>
                  <div className="text-[11px] text-emerald-700 font-semibold">
                    Marge moy. {Number(sn.avgMarginPercent).toFixed(1)}% · {sn.productsCount} produits
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="overflow-x-auto border border-slate-200 rounded-md max-h-72 overflow-y-auto">
            <table className="w-full text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-600 sticky top-0">
                <tr>
                  <th className="px-3 py-2">Produit</th>
                  <th className="px-3 py-2">Fournisseur</th>
                  <th className="px-3 py-2">Achat HT</th>
                  <th className="px-3 py-2">Port HT</th>
                  <th className="px-3 py-2">Vente TTC</th>
                  <th className="px-3 py-2">Marge</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(live.costMonitorItems || []).map((item: any) => (
                  <tr key={item.productId}>
                    <td className="px-3 py-2 font-medium text-slate-900">{item.name}</td>
                    <td className="px-3 py-2 text-slate-600">{item.supplierName}</td>
                    <td className="px-3 py-2 font-mono">{item.purchasePriceHt.toFixed(2)} €</td>
                    <td className="px-3 py-2 font-mono">{item.supplierShippingCostHt.toFixed(2)} €</td>
                    <td className="px-3 py-2 font-mono font-semibold">{item.salePriceTtc.toFixed(2)} €</td>
                    <td className="px-3 py-2 font-mono font-bold text-emerald-700">{item.marginPercent.toFixed(1)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 7. VALIDATION AUTOMATIQUE DES COMMANDES FOURNISSEURS */}
      {activeTab === 'auto_orders' && (
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4 text-xs">
          <div className="border-b border-slate-100 pb-3">
            <h4 className="text-sm font-bold text-slate-900">
              Validation automatique des commandes fournisseurs par règles
            </h4>
            <p className="text-slate-500">
              Transmet automatiquement les commandes sûres aux fournisseurs API et retient les commandes à risque pour contrôle humain.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <label className="flex items-center gap-2 p-2.5 border border-slate-200 rounded-md cursor-pointer">
              <input
                type="checkbox"
                disabled={!canWrite}
                checked={Boolean(cfg.autoOrderRules.enabled)}
                onChange={(e) =>
                  setCfg({ ...cfg, autoOrderRules: { ...cfg.autoOrderRules, enabled: e.target.checked } })
                }
              />
              <span className="font-semibold">Activer l’envoi auto</span>
            </label>
            <label className="flex items-center gap-2 p-2.5 border border-slate-200 rounded-md cursor-pointer">
              <input
                type="checkbox"
                disabled={!canWrite}
                checked={Boolean(cfg.autoOrderRules.requirePaidStatus)}
                onChange={(e) =>
                  setCfg({ ...cfg, autoOrderRules: { ...cfg.autoOrderRules, requirePaidStatus: e.target.checked } })
                }
              />
              <span className="font-semibold">Paiement encaissé obligatoire</span>
            </label>
            <label className="flex items-center gap-2 p-2.5 border border-slate-200 rounded-md cursor-pointer">
              <input
                type="checkbox"
                disabled={!canWrite}
                checked={Boolean(cfg.autoOrderRules.holdHighRiskFraudScore)}
                onChange={(e) =>
                  setCfg({
                    ...cfg,
                    autoOrderRules: { ...cfg.autoOrderRules, holdHighRiskFraudScore: e.target.checked },
                  })
                }
              />
              <span className="font-semibold">Retenir si risque fraude élevé</span>
            </label>
            <label className="flex items-center gap-2 p-2.5 border border-slate-200 rounded-md cursor-pointer">
              <input
                type="checkbox"
                disabled={!canWrite}
                checked={Boolean(cfg.autoOrderRules.requireActiveSupplierApi)}
                onChange={(e) =>
                  setCfg({
                    ...cfg,
                    autoOrderRules: { ...cfg.autoOrderRules, requireActiveSupplierApi: e.target.checked },
                  })
                }
              />
              <span className="font-semibold">Uniquement fournisseurs API ON</span>
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Plafond auto-envoi (€ TTC)</label>
              <input
                type="number"
                disabled={!canWrite}
                value={cfg.autoOrderRules.maxAutoPushAmountEur}
                onChange={(e) =>
                  setCfg({
                    ...cfg,
                    autoOrderRules: { ...cfg.autoOrderRules, maxAutoPushAmountEur: Number(e.target.value) },
                  })
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Marge nette minimale requise (%)</label>
              <input
                type="number"
                disabled={!canWrite}
                value={cfg.autoOrderRules.minMarginPercent}
                onChange={(e) =>
                  setCfg({
                    ...cfg,
                    autoOrderRules: { ...cfg.autoOrderRules, minMarginPercent: Number(e.target.value) },
                  })
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Retenir 1re commande client au-dessus de (€)
              </label>
              <input
                type="number"
                disabled={!canWrite}
                value={cfg.autoOrderRules.holdFirstTimeCustomerAboveEur}
                onChange={(e) =>
                  setCfg({
                    ...cfg,
                    autoOrderRules: {
                      ...cfg.autoOrderRules,
                      holdFirstTimeCustomerAboveEur: Number(e.target.value),
                    },
                  })
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-md"
              />
            </div>
          </div>

          {canWrite && (
            <div className="flex justify-end">
              <button
                type="button"
                disabled={saving}
                onClick={() => saveConfig()}
                className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Enregistrer les règles d’auto-validation</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* 8. GESTION DES ÉCHANTILLONS PRODUITS (SAMPLES & QC) */}
      {activeTab === 'samples' && (
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4 text-xs">
          <div className="border-b border-slate-100 pb-3">
            <h4 className="text-sm font-bold text-slate-900">
              Gestion des échantillons produits (Samples & Tests qualité Go / No-Go)
            </h4>
            <p className="text-slate-500">
              Suivez les échantillons commandés auprès de vos fournisseurs avant mise en ligne dans votre boutique.
            </p>
          </div>

          {canWrite && (
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-md grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2 items-end">
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Fournisseur</label>
                <input
                  type="text"
                  list="native-suppliers-datalist"
                  value={newSample.supplierName}
                  onChange={(e) => setNewSample({ ...newSample, supplierName: e.target.value })}
                  placeholder="Ex: BigBuy, Sunsky..."
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                />
                <datalist id="native-suppliers-datalist">
                  {data.suppliers.map((s) => (
                    <option key={s.id} value={s.name} />
                  ))}
                </datalist>
              </div>
              <div className="lg:col-span-2">
                <label className="block font-semibold text-slate-600 mb-1">Produit testé</label>
                <input
                  type="text"
                  value={newSample.productTitle}
                  onChange={(e) => setNewSample({ ...newSample, productTitle: e.target.value })}
                  placeholder="Nom de l’article échantillon"
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">SKU fournisseur</label>
                <input
                  type="text"
                  value={newSample.supplierSku}
                  onChange={(e) => setNewSample({ ...newSample, supplierSku: e.target.value })}
                  placeholder="REF-123"
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Coût (€)</label>
                <input
                  type="number"
                  step="0.5"
                  value={newSample.costEur}
                  onChange={(e) => setNewSample({ ...newSample, costEur: Number(e.target.value) })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!newSample.productTitle.trim()) return onToast('Renseignez le nom du produit.', 'error');
                  const item = {
                    id: `smp_${Date.now()}`,
                    supplierId: null,
                    supplierName: newSample.supplierName || 'Fournisseur',
                    productTitle: newSample.productTitle.trim(),
                    supplierSku: newSample.supplierSku.trim(),
                    status: 'ordered',
                    costEur: Number(newSample.costEur || 0),
                    orderedAt: new Date().toISOString().slice(0, 10),
                    qualityScore: Number(newSample.qualityScore || 8),
                    packagingOk: true,
                    photosDone: false,
                    decision: 'pending',
                    notes: newSample.notes,
                  };
                  const nextCfg = {
                    ...cfg,
                    samplesTracker: { samples: [item, ...(cfg.samplesTracker.samples || [])] },
                  };
                  setCfg(nextCfg);
                  setNewSample({
                    supplierName: '',
                    productTitle: '',
                    supplierSku: '',
                    costEur: 15,
                    status: 'ordered',
                    qualityScore: 8,
                    notes: '',
                  });
                  saveConfig(nextCfg, 'Échantillon ajouté au suivi qualité.');
                }}
                className="px-3 py-1.5 bg-blue-700 hover:bg-blue-800 text-white font-semibold rounded-md inline-flex items-center justify-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Ajouter</span>
              </button>
            </div>
          )}

          {(cfg.samplesTracker.samples || []).length === 0 ? (
            <div className="p-4 rounded-md bg-slate-50 border border-slate-200 text-slate-500">
              Aucun échantillon enregistré pour le moment.
            </div>
          ) : (
            <div className="space-y-2">
              {cfg.samplesTracker.samples.map((s: any) => (
                <div
                  key={s.id}
                  className="p-3 rounded-md border border-slate-200 flex flex-wrap items-center justify-between gap-2"
                >
                  <div>
                    <div className="font-bold text-slate-900">
                      {s.productTitle}{' '}
                      {s.supplierSku && <span className="font-mono text-[10px] text-slate-500">({s.supplierSku})</span>}
                    </div>
                    <div className="text-slate-500">
                      {s.supplierName} · Commandé le {formatDateFr(s.orderedAt)} · {Number(s.costEur).toFixed(2)} € · Note qualité {s.qualityScore}/10
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      disabled={!canWrite}
                      value={s.decision}
                      onChange={(e) => {
                        const nextSamples = cfg.samplesTracker.samples.map((x: any) =>
                          x.id === s.id ? { ...x, decision: e.target.value } : x
                        );
                        const nextCfg = { ...cfg, samplesTracker: { samples: nextSamples } };
                        setCfg(nextCfg);
                        saveConfig(nextCfg, 'Décision échantillon mise à jour.');
                      }}
                      className="px-2 py-1 border border-slate-300 rounded bg-white font-semibold"
                    >
                      <option value="pending">En cours de test</option>
                      <option value="go">GO — Validé pour vente</option>
                      <option value="no_go">NO-GO — Refusé</option>
                    </select>
                    {canWrite && (
                      <button
                        type="button"
                        onClick={() => {
                          const nextSamples = cfg.samplesTracker.samples.filter((x: any) => x.id !== s.id);
                          const nextCfg = { ...cfg, samplesTracker: { samples: nextSamples } };
                          setCfg(nextCfg);
                          saveConfig(nextCfg, 'Échantillon supprimé.');
                        }}
                        className="p-1.5 text-red-600 hover:bg-red-50 rounded cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 9. PASSERELLE FLUX UNIVERSELLE FTP / SFTP / XML / CSV / JSON */}
      {activeTab === 'feeds' && (
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4 text-xs">
          <div className="border-b border-slate-100 pb-3">
            <h4 className="text-sm font-bold text-slate-900">
              Connecteur flux universel FTP / SFTP / XML / CSV / JSON (Grossistes sans API)
            </h4>
            <p className="text-slate-500">
              Connectez n’importe quel grossiste traditionnel français ou européen fournissant un fichier CSV, XML ou JSON par HTTP, FTP ou SFTP.
            </p>
          </div>

          {canWrite && (
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-md space-y-2.5">
              <div className="font-bold text-slate-800">Ajouter un flux fournisseur (CSV / XML / JSON / FTP)</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                <input
                  type="text"
                  placeholder="Nom du grossiste"
                  value={newFeed.name}
                  onChange={(e) => setNewFeed({ ...newFeed, name: e.target.value })}
                  className="px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                />
                <select
                  value={newFeed.protocol}
                  onChange={(e) =>
                    setNewFeed({
                      ...newFeed,
                      protocol: e.target.value as any,
                      port: e.target.value === 'ftp' ? 21 : 22,
                    })
                  }
                  className="px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                >
                  <option value="http_csv">HTTP / HTTPS CSV</option>
                  <option value="http_xml">HTTP / HTTPS XML</option>
                  <option value="http_json">HTTP / HTTPS JSON</option>
                  <option value="sftp">SFTP (port 22)</option>
                  <option value="ftp">FTP / FTPS (port 21)</option>
                </select>
                <input
                  type="text"
                  placeholder={newFeed.protocol.startsWith('http_') ? 'https://grossiste.fr/flux.csv' : 'sftp.grossiste.fr'}
                  value={newFeed.urlOrHost}
                  onChange={(e) => setNewFeed({ ...newFeed, urlOrHost: e.target.value })}
                  className="px-2.5 py-1.5 border border-slate-300 rounded bg-white font-mono lg:col-span-2"
                />
                <input
                  type="text"
                  placeholder="Identifiant (optionnel)"
                  value={newFeed.username}
                  onChange={(e) => setNewFeed({ ...newFeed, username: e.target.value })}
                  className="px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                />
                <input
                  type="password"
                  placeholder="Mot de passe / Token"
                  value={newFeed.password}
                  onChange={(e) => setNewFeed({ ...newFeed, password: e.target.value })}
                  className="px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                />
                <input
                  type="text"
                  placeholder="Chemin fichier (si FTP/SFTP)"
                  value={newFeed.remotePath}
                  onChange={(e) => setNewFeed({ ...newFeed, remotePath: e.target.value })}
                  className="px-2.5 py-1.5 border border-slate-300 rounded bg-white font-mono"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!newFeed.name.trim() || !newFeed.urlOrHost.trim()) {
                      return onToast('Renseignez le nom et l’URL ou hôte du flux.', 'error');
                    }
                    const feedObj = {
                      ...newFeed,
                      id: `feed_${Date.now()}`,
                      enabled: true,
                      columnMapping: {
                        sku: 'sku',
                        title: 'name',
                        ean13: 'ean13',
                        priceHt: 'price_ht',
                        stock: 'stock',
                        imageUrl: 'image_url',
                        category: 'category',
                      },
                      lastTestedAt: '',
                      lastTestStatus: '',
                    };
                    const nextCfg = {
                      ...cfg,
                      universalFeedBridge: { feeds: [feedObj, ...(cfg.universalFeedBridge.feeds || [])] },
                    };
                    setCfg(nextCfg);
                    setNewFeed({
                      name: '',
                      protocol: 'http_csv',
                      urlOrHost: '',
                      port: 22,
                      username: '',
                      password: '',
                      remotePath: '/catalogue.csv',
                      delimiter: ';',
                      syncIntervalHours: 6,
                    });
                    saveConfig(nextCfg, 'Flux universel ajouté.');
                  }}
                  className="px-3 py-1.5 bg-blue-700 hover:bg-blue-800 text-white font-semibold rounded-md inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Ajouter ce flux</span>
                </button>
              </div>
            </div>
          )}

          {(cfg.universalFeedBridge.feeds || []).length === 0 ? (
            <div className="p-4 rounded-md bg-slate-50 border border-slate-200 text-slate-500">
              Aucun flux universel FTP/XML/CSV configuré pour le moment.
            </div>
          ) : (
            <div className="space-y-2">
              {cfg.universalFeedBridge.feeds.map((f: any) => (
                <div
                  key={f.id}
                  className="p-3 rounded-md border border-slate-200 flex flex-wrap items-center justify-between gap-2"
                >
                  <div>
                    <div className="font-bold text-slate-900 flex items-center gap-2">
                      <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800 font-mono text-[10px] uppercase">
                        {f.protocol}
                      </span>
                      <span>{f.name}</span>
                      {f.lastTestStatus && (
                        <span
                          className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                            f.lastTestStatus === 'OK'
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-red-50 text-red-700'
                          }`}
                        >
                          {f.lastTestStatus}
                        </span>
                      )}
                    </div>
                    <div className="text-slate-500 font-mono text-[11px]">{f.urlOrHost}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() => testFeedConnection(f)}
                      className="px-2.5 py-1.5 border border-slate-300 bg-white hover:bg-slate-50 rounded font-semibold cursor-pointer"
                    >
                      Tester le flux
                    </button>
                    {canWrite && (
                      <button
                        type="button"
                        onClick={() => {
                          const nextFeeds = cfg.universalFeedBridge.feeds.filter((x: any) => x.id !== f.id);
                          const nextCfg = { ...cfg, universalFeedBridge: { feeds: nextFeeds } };
                          setCfg(nextCfg);
                          saveConfig(nextCfg, 'Flux supprimé.');
                        }}
                        className="p-1.5 text-red-600 hover:bg-red-50 rounded cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
