import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { BootstrapData, ErpModule, MarketplacePushJob } from '../types/erp.ts';
import { apiFetch } from '../lib/api.ts';
import { getMarketplaceVisualMeta } from '../lib/marketplaceMeta.ts';
import {
  Store,
  UploadCloud,
  RefreshCw,
  Tag,
  Boxes,
  Download,
  GitCompareArrows,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Search,
  Layers,
} from 'lucide-react';

interface Props {
  data: BootstrapData;
  initialModuleCode?: string;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  onOpenMatching?: () => void;
  canWrite: boolean;
}

interface OverviewPayload {
  module: ErpModule;
  stats: {
    eligibleProducts: number;
    eligibleVariants: number;
    withValidEan: number;
    withoutValidEan: number;
    mappedCategories: number;
    mappedAttributes: number;
    mappedCarriers: number;
  };
  jobs: MarketplacePushJob[];
}

export const MarketplacePushView: React.FC<Props> = ({
  data,
  initialModuleCode,
  onRefresh,
  onToast,
  onOpenMatching,
  canWrite,
}) => {
  const activeMarketplaces = useMemo(
    () => data.modules.filter((m) => m.category === 'marketplace_connector' && m.isEnabled),
    [data.modules]
  );

  const [selectedCode, setSelectedCode] = useState<string>(
    initialModuleCode || activeMarketplaces[0]?.code || ''
  );

  useEffect(() => {
    if (initialModuleCode) {
      setSelectedCode(initialModuleCode);
    } else if (!activeMarketplaces.some((m) => m.code === selectedCode) && activeMarketplaces[0]) {
      setSelectedCode(activeMarketplaces[0].code);
    }
  }, [initialModuleCode, activeMarketplaces, selectedCode]);

  const [overview, setOverview] = useState<OverviewPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [pushingAction, setPushingAction] = useState<string | null>(null);

  // Paramètres d'envoi
  const [scopeType, setScopeType] = useState<'all' | 'categories' | 'products'>('all');
  const [selectedCatIds, setSelectedCatIds] = useState<number[]>([]);
  const [selectedProdIds, setSelectedProdIds] = useState<number[]>([]);
  const [prodSearch, setProdSearch] = useState('');
  const [includeVariants, setIncludeVariants] = useState(true);
  const [priceMarkupPercent, setPriceMarkupPercent] = useState(0);
  const [requireValidEan, setRequireValidEan] = useState(false);
  const [lastReport, setLastReport] = useState<
    Array<{ sku: string; name: string; status: 'ok' | 'warning' | 'error'; priceTtc: number; stock: number; message: string }>
  >([]);

  const loadOverview = useCallback(async () => {
    if (!selectedCode) return;
    setLoading(true);
    try {
      const res = await apiFetch<OverviewPayload>(`/api/marketplaces/${selectedCode}/overview`);
      setOverview(res);
    } catch (e: any) {
      onToast(e.message || 'Impossible de charger les données de cette marketplace.', 'error');
    } finally {
      setLoading(false);
    }
  }, [selectedCode, onToast]);

  useEffect(() => {
    loadOverview();
    setLastReport([]);
  }, [loadOverview]);

  const publishedProducts = useMemo(() => {
    const q = prodSearch.trim().toLowerCase();
    return data.products.filter(
      (p) =>
        !p.isDraft &&
        p.isActive &&
        (!q || p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q) || (p.ean13 || '').includes(q))
    );
  }, [data.products, prodSearch]);

  const handlePush = async (actionType: 'create_products' | 'update_stock' | 'update_prices' | 'full_sync') => {
    if (!canWrite) return onToast('Droits insuffisants.', 'error');
    if (!selectedCode) return;
    if (scopeType === 'categories' && selectedCatIds.length === 0) {
      return onToast('Sélectionnez au moins une catégorie.', 'error');
    }
    if (scopeType === 'products' && selectedProdIds.length === 0) {
      return onToast('Sélectionnez au moins un produit.', 'error');
    }
    setPushingAction(actionType);
    try {
      const res = await apiFetch<{
        job: MarketplacePushJob;
        reportLines: typeof lastReport;
      }>(`/api/marketplaces/${selectedCode}/push`, {
        method: 'POST',
        body: JSON.stringify({
          actionType,
          scopeType,
          categoryIds: selectedCatIds,
          productIds: selectedProdIds,
          includeVariants,
          priceMarkupPercent,
          requireValidEan,
        }),
      });
      setLastReport(res.reportLines || []);
      onToast(res.job.summary);
      await Promise.all([loadOverview(), onRefresh()]);
    } catch (e: any) {
      onToast(e.message || 'Erreur lors de l’envoi vers la marketplace.', 'error');
    } finally {
      setPushingAction(null);
    }
  };

  const handleExportCsv = async () => {
    if (!selectedCode) return;
    try {
      const res = await apiFetch<{ filename: string; csv: string }>(`/api/marketplaces/${selectedCode}/export-csv`);
      const blob = new Blob([res.csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = res.filename || `flux-${selectedCode}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      onToast(`Flux CSV « ${res.filename} » téléchargé.`);
    } catch (e: any) {
      onToast(e.message || 'Erreur export CSV.', 'error');
    }
  };

  if (activeMarketplaces.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-10 text-center space-y-2">
        <Store className="w-8 h-8 text-slate-300 mx-auto" />
        <h3 className="text-sm font-bold text-slate-800">Aucune marketplace activée</h3>
        <p className="text-xs text-slate-500 max-w-md mx-auto">
          Activez une ou plusieurs marketplaces dans le menu <strong>Modules</strong> (Amazon, Cdiscount, eBay, Fnac, Temu, AliExpress…) pour créer vos produits, déclinaisons, prix et stocks en lot ici.
        </p>
      </div>
    );
  }

  const currentMod = activeMarketplaces.find((m) => m.code === selectedCode) || activeMarketplaces[0];
  const visual = getMarketplaceVisualMeta(currentMod.code);

  return (
    <div className="space-y-5">
      {/* Sélecteur de Marketplace active (Mise à jour / Création <Marketplace>) */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <UploadCloud className="w-5 h-5 text-blue-700" />
              Mise à jour / Création — {currentMod.name}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Créez vos produits & déclinaisons en lot ou par catégorie, mettez à jour vos stocks et ajustez vos prix sur chaque marketplace activée.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {onOpenMatching && (
              <button
                type="button"
                onClick={onOpenMatching}
                className="px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-xs font-semibold rounded-md flex items-center gap-1.5 cursor-pointer"
              >
                <GitCompareArrows className="w-3.5 h-3.5" />
                <span>Matching {currentMod.name}</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleExportCsv}
              className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 text-xs font-semibold rounded-md flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Télécharger flux CSV</span>
            </button>
          </div>
        </div>

        {/* Onglets dédiés par Marketplace active */}
        <div className="flex flex-wrap gap-1.5 pt-2 border-t border-slate-100">
          {activeMarketplaces.map((mp) => {
            const meta = getMarketplaceVisualMeta(mp.code);
            const active = mp.code === currentMod.code;
            return (
              <button
                key={mp.code}
                type="button"
                onClick={() => setSelectedCode(mp.code)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-2 border transition cursor-pointer ${
                  active
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <span
                  className="w-5 h-5 rounded text-[9px] font-extrabold flex items-center justify-center shrink-0 border"
                  style={{ backgroundColor: meta.bgColor, color: meta.textColor, borderColor: meta.borderColor }}
                >
                  {meta.shortTag}
                </span>
                <span>MAJ / Création {mp.name}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* KPIs de préparation */}
      {overview && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <div className="text-[11px] font-semibold uppercase text-slate-500">Produits & Déclinaisons</div>
            <div className="text-2xl font-extrabold text-slate-900 mt-1">{overview.stats.eligibleProducts}</div>
            <div className="text-xs text-slate-500">+ {overview.stats.eligibleVariants} déclinaison(s) active(s)</div>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <div className="text-[11px] font-semibold uppercase text-slate-500">Conformité EAN-13</div>
            <div className="text-2xl font-extrabold text-emerald-700 mt-1">{overview.stats.withValidEan}</div>
            <div className="text-xs text-amber-700">{overview.stats.withoutValidEan} produit(s) sans EAN-13 valide</div>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <div className="text-[11px] font-semibold uppercase text-slate-500">Catégories mappées</div>
            <div className="text-2xl font-extrabold text-blue-700 mt-1">{overview.stats.mappedCategories}</div>
            <div className="text-xs text-slate-500">{overview.stats.mappedAttributes} attribut(s) · {overview.stats.mappedCarriers} transporteur(s)</div>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-4 flex items-center gap-3">
            <div
              className="w-11 h-11 rounded-lg font-extrabold text-xs flex items-center justify-center shrink-0 border"
              style={{ backgroundColor: visual.bgColor, color: visual.textColor, borderColor: visual.borderColor }}
            >
              {visual.shortTag}
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-900 truncate">{currentMod.name}</div>
              <div className="text-[11px] text-slate-500">
                {overview.jobs.length} envoi(s) historisé(s)
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Panneau de sélection & Lancement */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <h3 className="text-sm font-bold text-slate-900">1. Sélection des produits à créer ou mettre à jour</h3>

        <div className="flex flex-wrap gap-2">
          {([
            ['all', `Tout le catalogue actif (${publishedProducts.length})`],
            ['categories', 'Par catégories sélectionnées'],
            ['products', 'Sélection manuelle de produits'],
          ] as [typeof scopeType, string][]).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setScopeType(val)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md border cursor-pointer ${
                scopeType === val
                  ? 'bg-blue-700 text-white border-blue-700'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {scopeType === 'categories' && (
          <div className="border border-slate-200 rounded-md p-3 max-h-48 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {data.categories.map((cat) => (
              <label key={cat.id} className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={selectedCatIds.includes(cat.id)}
                  onChange={() =>
                    setSelectedCatIds((prev) =>
                      prev.includes(cat.id) ? prev.filter((x) => x !== cat.id) : [...prev, cat.id]
                    )
                  }
                />
                <span className="truncate">{cat.name}</span>
              </label>
            ))}
          </div>
        )}

        {scopeType === 'products' && (
          <div className="space-y-2">
            <div className="relative w-72">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={prodSearch}
                onChange={(e) => setProdSearch(e.target.value)}
                placeholder="Rechercher produit, SKU, EAN..."
                className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-md"
              />
            </div>
            <div className="border border-slate-200 rounded-md p-3 max-h-52 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-2">
              {publishedProducts.map((p) => (
                <label key={p.id} className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selectedProdIds.includes(p.id)}
                    onChange={() =>
                      setSelectedProdIds((prev) =>
                        prev.includes(p.id) ? prev.filter((x) => x !== p.id) : [...prev, p.id]
                      )
                    }
                  />
                  <span className="truncate font-medium">{p.name}</span>
                  <span className="text-[10px] font-mono text-slate-400">({p.sku})</span>
                </label>
              ))}
            </div>
          </div>
        )}

        {/* Options de prix & déclinaisons */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-slate-100">
          <label className="flex items-center gap-2 text-xs font-medium text-slate-700 p-2.5 rounded border border-slate-200 cursor-pointer">
            <input type="checkbox" checked={includeVariants} onChange={(e) => setIncludeVariants(e.target.checked)} />
            <span>Inclure déclinaisons / combinaisons</span>
          </label>
          <label className="flex items-center gap-2 text-xs font-medium text-slate-700 p-2.5 rounded border border-slate-200 cursor-pointer">
            <input type="checkbox" checked={requireValidEan} onChange={(e) => setRequireValidEan(e.target.checked)} />
            <span>Exiger EAN-13 valide en création</span>
          </label>
          <div className="flex items-center gap-2 p-2.5 rounded border border-slate-200">
            <span className="text-xs font-medium text-slate-700 whitespace-nowrap">Ajustement prix (%) :</span>
            <input
              type="number"
              step="0.5"
              value={priceMarkupPercent}
              onChange={(e) => setPriceMarkupPercent(Number(e.target.value))}
              className="w-20 px-2 py-1 text-xs border border-slate-300 rounded font-mono"
            />
          </div>
        </div>

        {/* 4 Actions de synchronisation */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-2">
          <button
            type="button"
            disabled={Boolean(pushingAction) || !canWrite}
            onClick={() => handlePush('create_products')}
            className="px-3 py-2.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-md flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Layers className="w-4 h-4" />
            <span>{pushingAction === 'create_products' ? 'Création...' : 'Créer produits & déclinaisons'}</span>
          </button>
          <button
            type="button"
            disabled={Boolean(pushingAction) || !canWrite}
            onClick={() => handlePush('update_stock')}
            className="px-3 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-md flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Boxes className="w-4 h-4" />
            <span>{pushingAction === 'update_stock' ? 'Synchro...' : 'Mettre à jour les stocks'}</span>
          </button>
          <button
            type="button"
            disabled={Boolean(pushingAction) || !canWrite}
            onClick={() => handlePush('update_prices')}
            className="px-3 py-2.5 bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold rounded-md flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Tag className="w-4 h-4" />
            <span>{pushingAction === 'update_prices' ? 'Mise à jour...' : 'Mettre à jour les prix'}</span>
          </button>
          <button
            type="button"
            disabled={Boolean(pushingAction) || !canWrite}
            onClick={() => handlePush('full_sync')}
            className="px-3 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-md flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${pushingAction === 'full_sync' ? 'animate-spin' : ''}`} />
            <span>{pushingAction === 'full_sync' ? 'Synchro...' : 'Synchronisation complète'}</span>
          </button>
        </div>
      </div>

      {/* Rapport détaillé du dernier envoi */}
      {lastReport.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 text-xs font-bold text-slate-900">
            Rapport détaillé de l’envoi vers {currentMod.name} ({lastReport.length} produit(s))
          </div>
          <div className="overflow-x-auto max-h-64 overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500 uppercase">
                <tr>
                  <th className="py-2 px-3">SKU</th>
                  <th className="py-2 px-3">Produit</th>
                  <th className="py-2 px-3 text-right">Prix TTC</th>
                  <th className="py-2 px-3 text-right">Stock</th>
                  <th className="py-2 px-3">Résultat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {lastReport.map((line, i) => (
                  <tr key={`${line.sku}-${i}`}>
                    <td className="py-2 px-3 font-mono text-slate-700">{line.sku}</td>
                    <td className="py-2 px-3 font-medium text-slate-900 max-w-[220px] truncate">{line.name}</td>
                    <td className="py-2 px-3 text-right font-mono">{line.priceTtc.toFixed(2)} €</td>
                    <td className="py-2 px-3 text-right font-mono">{line.stock}</td>
                    <td className="py-2 px-3">
                      <span
                        className={`inline-flex items-center gap-1 ${
                          line.status === 'ok'
                            ? 'text-emerald-700'
                            : line.status === 'warning'
                              ? 'text-amber-700'
                              : 'text-red-600 font-semibold'
                        }`}
                      >
                        {line.status === 'ok' ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : line.status === 'warning' ? (
                          <AlertTriangle className="w-3.5 h-3.5" />
                        ) : (
                          <XCircle className="w-3.5 h-3.5" />
                        )}
                        <span>{line.message}</span>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Historique des jobs */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
          <span className="text-xs font-bold text-slate-800">
            Historique des synchronisations {currentMod.name} ({overview?.jobs.length ?? 0})
          </span>
          <button
            type="button"
            onClick={loadOverview}
            disabled={loading}
            className="text-xs text-blue-700 hover:underline flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} /> Actualiser
          </button>
        </div>
        <div className="divide-y divide-slate-100 text-xs max-h-60 overflow-y-auto">
          {(overview?.jobs || []).length === 0 ? (
            <div className="p-6 text-center text-slate-400">Aucune opération lancée pour cette marketplace.</div>
          ) : (
            (overview?.jobs || []).map((j) => (
              <div key={j.id} className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-semibold text-slate-900">{j.summary}</span>
                  <div className="text-[11px] text-slate-500">Par {j.triggeredBy}</div>
                </div>
                <div className="flex items-center gap-2 text-[11px]">
                  <span
                    className={`px-2 py-0.5 rounded font-semibold ${
                      j.status === 'completed'
                        ? 'bg-emerald-50 text-emerald-700'
                        : j.status === 'partial'
                          ? 'bg-amber-50 text-amber-800'
                          : 'bg-red-50 text-red-700'
                    }`}
                  >
                    {j.successCount} OK · {j.errorCount} err.
                  </span>
                  <span className="font-mono text-slate-400">{new Date(j.createdAt).toLocaleString('fr-FR')}</span>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
