import React, { useMemo, useState } from 'react';
import {
  Calculator,
  Plus,
  Edit3,
  Trash2,
  Save,
  X,
  Globe,
  Sliders,
  Play,
  RefreshCw,
  CheckCircle2,
  XCircle,
  Clock,
  Sparkles,
  Copy,
  Layers,
  Filter,
} from 'lucide-react';
import type {
  BootstrapData,
  ExternalScrapeSite,
  ExternalSyncFrequency,
  MarginCalcType,
  MarginRoundingRule,
  MarginRule,
  MarginRuleSourceType,
  TriStateFlag,
} from '../types/erp.ts';
import { formatEur } from '../types/erp.ts';
import { apiFetch } from '../lib/api.ts';
import { getActiveDropshipSuppliers } from '../lib/activeSuppliers.ts';
import type { DeleteRequest } from './ConfirmDeleteModal.tsx';

interface Props {
  data: BootstrapData;
  initialSubTab?: 'rules' | 'external_scraping' | 'simulator';
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  requestDelete: (req: DeleteRequest) => void;
  canWrite: boolean;
  canDelete: boolean;
}

const SOURCE_LABELS: Record<MarginRuleSourceType, string> = {
  all: 'Toutes sources',
  dropshipping_supplier: 'Fournisseur Dropshipping',
  external_site: 'Scraping site externe',
  manual: 'Création manuelle',
};

const CALC_LABELS: Record<MarginCalcType, string> = {
  percentage: 'Pourcentage de marge (+%)',
  fixed: 'Montant fixe HT (+€)',
  coefficient: 'Coefficient multiplicateur (×)',
  target_margin_rate: 'Taux de marge cible nette (%)',
  percentage_plus_fixed: 'Hybride (% + frais fixes HT)',
};

const FREQ_OPTIONS: Array<{ value: ExternalSyncFrequency; label: string }> = [
  { value: '1h', label: 'Toutes les heures (1h)' },
  { value: '3h', label: 'Toutes les 3h' },
  { value: '6h', label: 'Toutes les 6h' },
  { value: '12h', label: 'Toutes les 12h' },
  { value: '24h', label: 'Quotidien (24h)' },
  { value: 'weekly', label: 'Hebdomadaire' },
  { value: 'manual', label: 'Manuel' },
];

const DEFAULT_NEW_RULE = (sourceType: MarginRuleSourceType = 'all'): Partial<MarginRule> => ({
  name: '',
  priority: 10,
  sourceType,
  conditionMatch: 'all',
  calcType: 'percentage',
  value: 45,
  extraFixedFeeHt: 0,
  marketplaceFeePercent: 0,
  minMarginAmountHt: 0,
  minSalePriceTtc: null,
  maxSalePriceTtc: null,
  minPurchaseHt: 0,
  maxPurchaseHt: 99999,
  categoryId: null,
  categoryOperator: 'is',
  subCategoryId: null,
  brandId: null,
  brandOperator: 'is',
  supplierId: null,
  supplierOperator: 'is',
  externalSiteDomain: '',
  externalSiteMatchMode: 'contains',
  onlyInStock: 'any',
  hasVariantsCondition: 'any',
  isPackCondition: 'any',
  hasShippingCondition: 'any',
  minShippingHt: 0,
  minStockQty: null,
  maxStockQty: null,
  minWeightKg: null,
  maxWeightKg: null,
  keywordContains: '',
  keywordExcludes: '',
  warehouseCountryIso: '',
  includeSupplierShipping: true,
  freeShippingByAddingCost: false,
  roundingRule: '0.90',
  notes: '',
  isActive: true,
});

export const MarginRulesManagerView: React.FC<Props> = ({
  data,
  initialSubTab = 'rules',
  onRefresh,
  onToast,
  requestDelete,
  canWrite,
  canDelete,
}) => {
  const [subTab, setSubTab] = useState<'rules' | 'external_scraping' | 'simulator'>(initialSubTab);
  const [sourceFilter, setSourceFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [ruleModal, setRuleModal] = useState<Partial<MarginRule> | null>(null);
  const [savingRule, setSavingRule] = useState(false);

  // External site inline frequency editing
  const [savingSiteId, setSavingSiteId] = useState<number | null>(null);
  const [syncingSiteId, setSyncingSiteId] = useState<number | null>(null);
  const [newSiteForm, setNewSiteForm] = useState({
    name: '',
    domain: '',
    priceSyncFrequency: '24h' as ExternalSyncFrequency,
    availabilitySyncFrequency: '6h' as ExternalSyncFrequency,
    stockQtySyncFrequency: '12h' as ExternalSyncFrequency,
  });

  // Simulator state
  const [sim, setSim] = useState({
    sourceType: 'dropshipping_supplier' as 'dropshipping_supplier' | 'external_site' | 'manual',
    purchasePriceHt: 25,
    supplierShippingCostHt: 4.5,
    taxRate: 20,
    supplierId: '' as string,
    externalSiteDomain: '',
    categoryId: '' as string,
    brandId: '' as string,
    inStock: true,
    stockQty: 15,
    hasVariants: false,
    isPack: false,
    weightKg: 0.6,
    productName: 'Produit test',
    sku: 'TEST-001',
    warehouseCountryIso: 'FR',
  });
  const [simRunning, setSimRunning] = useState(false);
  const [simResult, setSimResult] = useState<any>(null);

  // Bulk recalculation state
  const [recalcFilter, setRecalcFilter] = useState({
    sourceType: 'all' as MarginRuleSourceType,
    supplierId: '' as string,
    externalSiteDomain: '',
    categoryId: '' as string,
  });
  const [recalculating, setRecalculating] = useState(false);

  const sites = data.externalScrapeSites || [];

  const filteredRules = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.marginRules
      .filter((r) => {
        if (sourceFilter !== 'all' && (r.sourceType || 'all') !== sourceFilter) return false;
        if (!q) return true;
        return (
          r.name.toLowerCase().includes(q) ||
          (r.externalSiteDomain || '').toLowerCase().includes(q) ||
          (r.keywordContains || '').toLowerCase().includes(q) ||
          (r.notes || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.priority - b.priority || a.id - b.id);
  }, [data.marginRules, sourceFilter, search]);

  const externalSiteRules = useMemo(
    () =>
      data.marginRules
        .filter((r) => r.sourceType === 'external_site' || Boolean(r.externalSiteDomain?.trim()))
        .sort((a, b) => a.priority - b.priority || a.id - b.id),
    [data.marginRules]
  );

  const summarizeConditions = (r: MarginRule): string[] => {
    const parts: string[] = [];
    if (r.sourceType && r.sourceType !== 'all') {
      parts.push(`Source = ${SOURCE_LABELS[r.sourceType] || r.sourceType}`);
    }
    if (r.supplierId) {
      const sup = data.suppliers.find((s) => s.id === r.supplierId);
      parts.push(`Fournisseur ${r.supplierOperator === 'is_not' ? '≠' : '='} ${sup?.name || `#${r.supplierId}`}`);
    }
    if (r.externalSiteDomain?.trim()) {
      const op =
        r.externalSiteMatchMode === 'exact'
          ? '='
          : r.externalSiteMatchMode === 'not_equals'
            ? '≠'
            : 'contient';
      parts.push(`Site externe ${op} « ${r.externalSiteDomain} »`);
    }
    if (r.categoryId) {
      const cat = data.categories.find((c) => c.id === r.categoryId);
      parts.push(`Catégorie ${r.categoryOperator === 'is_not' ? '≠' : '='} ${cat?.name || `#${r.categoryId}`}`);
    }
    if (r.brandId) {
      const b = data.brands.find((br) => br.id === r.brandId);
      parts.push(`Marque ${r.brandOperator === 'is_not' ? '≠' : '='} ${b?.name || `#${r.brandId}`}`);
    }
    if (r.minPurchaseHt > 0 || r.maxPurchaseHt < 99999) {
      parts.push(`Achat HT ${r.minPurchaseHt}€ → ${r.maxPurchaseHt}€`);
    }
    if (r.onlyInStock && r.onlyInStock !== 'any') {
      parts.push(`En stock = ${r.onlyInStock === 'yes' ? 'Oui' : 'Non'}`);
    }
    if (r.hasVariantsCondition && r.hasVariantsCondition !== 'any') {
      parts.push(`Déclinaisons = ${r.hasVariantsCondition === 'yes' ? 'Oui' : 'Non'}`);
    }
    if (r.isPackCondition && r.isPackCondition !== 'any') {
      parts.push(`Pack = ${r.isPackCondition === 'yes' ? 'Oui' : 'Non'}`);
    }
    if (r.hasShippingCondition && r.hasShippingCondition !== 'any') {
      parts.push(`Port > 0€ = ${r.hasShippingCondition === 'yes' ? 'Oui' : 'Non'}`);
    }
    if ((r.minShippingHt || 0) > 0) parts.push(`Port ≥ ${r.minShippingHt}€`);
    if (r.minStockQty != null || r.maxStockQty != null) {
      parts.push(`Stock ${r.minStockQty ?? 0}..${r.maxStockQty ?? '∞'}`);
    }
    if (r.minWeightKg != null || r.maxWeightKg != null) {
      parts.push(`Poids ${r.minWeightKg ?? 0}..${r.maxWeightKg ?? '∞'} kg`);
    }
    if (r.keywordContains?.trim()) parts.push(`Mots-clés +« ${r.keywordContains} »`);
    if (r.keywordExcludes?.trim()) parts.push(`Exclut « ${r.keywordExcludes} »`);
    if (r.warehouseCountryIso?.trim()) parts.push(`Entrepôt ${r.warehouseCountryIso}`);
    return parts.length ? parts : ['Tous les produits'];
  };

  const summarizeFormula = (r: MarginRule): string => {
    let base = '';
    if (r.calcType === 'percentage') base = `+${r.value}%`;
    else if (r.calcType === 'fixed') base = `+${formatEur(r.value)} HT`;
    else if (r.calcType === 'coefficient') base = `×${r.value}`;
    else if (r.calcType === 'target_margin_rate') base = `Marge cible ${r.value}%`;
    else if (r.calcType === 'percentage_plus_fixed') base = `+${r.value}% + ${formatEur(r.extraFixedFeeHt || 0)} HT`;
    if (r.calcType !== 'percentage_plus_fixed' && (r.extraFixedFeeHt || 0) > 0) {
      base += ` + ${formatEur(r.extraFixedFeeHt || 0)}`;
    }
    if ((r.marketplaceFeePercent || 0) > 0) base += ` (com. ${r.marketplaceFeePercent}%)`;
    if ((r.minMarginAmountHt || 0) > 0) base += ` · Min ${formatEur(r.minMarginAmountHt || 0)}`;
    return base;
  };

  const handleSaveRule = async () => {
    if (!ruleModal || !ruleModal.name?.trim()) {
      onToast('Veuillez donner un nom à la règle de marge.', 'error');
      return;
    }
    setSavingRule(true);
    try {
      const payload = {
        name: ruleModal.name.trim(),
        priority: Number(ruleModal.priority) || 10,
        sourceType: ruleModal.sourceType || 'all',
        conditionMatch: ruleModal.conditionMatch || 'all',
        calcType: ruleModal.calcType || 'percentage',
        value: Number(ruleModal.value) || 0,
        extraFixedFeeHt: Number(ruleModal.extraFixedFeeHt) || 0,
        marketplaceFeePercent: Number(ruleModal.marketplaceFeePercent) || 0,
        minMarginAmountHt: Number(ruleModal.minMarginAmountHt) || 0,
        minSalePriceTtc: ruleModal.minSalePriceTtc ? Number(ruleModal.minSalePriceTtc) : null,
        maxSalePriceTtc: ruleModal.maxSalePriceTtc ? Number(ruleModal.maxSalePriceTtc) : null,
        minPurchaseHt: Number(ruleModal.minPurchaseHt) || 0,
        maxPurchaseHt: Number(ruleModal.maxPurchaseHt) || 99999,
        categoryId: ruleModal.categoryId ?? null,
        categoryOperator: ruleModal.categoryOperator || 'is',
        subCategoryId: ruleModal.subCategoryId ?? null,
        brandId: ruleModal.brandId ?? null,
        brandOperator: ruleModal.brandOperator || 'is',
        supplierId: ruleModal.supplierId ?? null,
        supplierOperator: ruleModal.supplierOperator || 'is',
        externalSiteDomain: (ruleModal.externalSiteDomain || '').trim(),
        externalSiteMatchMode: ruleModal.externalSiteMatchMode || 'contains',
        onlyInStock: ruleModal.onlyInStock || 'any',
        hasVariantsCondition: ruleModal.hasVariantsCondition || 'any',
        isPackCondition: ruleModal.isPackCondition || 'any',
        hasShippingCondition: ruleModal.hasShippingCondition || 'any',
        minShippingHt: Number(ruleModal.minShippingHt) || 0,
        minStockQty: ruleModal.minStockQty != null && ruleModal.minStockQty !== ('' as any) ? Number(ruleModal.minStockQty) : null,
        maxStockQty: ruleModal.maxStockQty != null && ruleModal.maxStockQty !== ('' as any) ? Number(ruleModal.maxStockQty) : null,
        minWeightKg: ruleModal.minWeightKg != null && ruleModal.minWeightKg !== ('' as any) ? Number(ruleModal.minWeightKg) : null,
        maxWeightKg: ruleModal.maxWeightKg != null && ruleModal.maxWeightKg !== ('' as any) ? Number(ruleModal.maxWeightKg) : null,
        keywordContains: (ruleModal.keywordContains || '').trim(),
        keywordExcludes: (ruleModal.keywordExcludes || '').trim(),
        warehouseCountryIso: (ruleModal.warehouseCountryIso || '').trim().toUpperCase(),
        includeSupplierShipping: ruleModal.includeSupplierShipping !== false,
        freeShippingByAddingCost: Boolean(ruleModal.freeShippingByAddingCost),
        roundingRule: ruleModal.roundingRule || '0.90',
        notes: (ruleModal.notes || '').trim(),
        isActive: ruleModal.isActive !== false,
      };

      if (ruleModal.id) {
        await apiFetch(`/api/margin-rules/${ruleModal.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        onToast(`Règle « ${payload.name} » mise à jour.`);
      } else {
        await apiFetch('/api/margin-rules', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onToast(`Règle « ${payload.name} » créée.`);
      }
      setRuleModal(null);
      await onRefresh();
    } catch (err: any) {
      onToast(err?.message || 'Erreur lors de la sauvegarde de la règle.', 'error');
    } finally {
      setSavingRule(false);
    }
  };

  const handleQuickUpdateSite = async (site: ExternalScrapeSite, patch: Partial<ExternalScrapeSite>) => {
    setSavingSiteId(site.id);
    try {
      await apiFetch(`/api/external-scraper/sites/${site.id}`, {
        method: 'PUT',
        body: JSON.stringify(patch),
      });
      onToast(`Fréquences / paramètres mis à jour pour ${site.name}.`);
      await onRefresh();
    } catch (err: any) {
      onToast(err?.message || 'Erreur mise à jour site externe.', 'error');
    } finally {
      setSavingSiteId(null);
    }
  };

  const handleAddExternalSiteQuick = async () => {
    if (!newSiteForm.name.trim() || !newSiteForm.domain.trim()) {
      onToast('Nom et domaine du site externe requis.', 'error');
      return;
    }
    try {
      await apiFetch('/api/external-scraper/sites', {
        method: 'POST',
        body: JSON.stringify({
          ...newSiteForm,
          syncEnabled: true,
          autoUpdateProductPrice: true,
          autoDisableOutOfStock: true,
        }),
      });
      setNewSiteForm({
        name: '',
        domain: '',
        priceSyncFrequency: '24h',
        availabilitySyncFrequency: '6h',
        stockQtySyncFrequency: '12h',
      });
      onToast('Site externe ajouté à la surveillance.');
      await onRefresh();
    } catch (err: any) {
      onToast(err?.message || 'Impossible d’ajouter ce site.', 'error');
    }
  };

  const handleSimulate = async () => {
    setSimRunning(true);
    try {
      const res = await apiFetch('/api/margin-rules/simulate', {
        method: 'POST',
        body: JSON.stringify({
          ...sim,
          supplierId: sim.supplierId ? Number(sim.supplierId) : null,
          categoryId: sim.categoryId ? Number(sim.categoryId) : null,
          brandId: sim.brandId ? Number(sim.brandId) : null,
        }),
      });
      setSimResult(res);
    } catch (err: any) {
      onToast(err?.message || 'Erreur de simulation.', 'error');
    } finally {
      setSimRunning(false);
    }
  };

  const handleRecalculateBulk = async () => {
    setRecalculating(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/margin-rules/recalculate', {
        method: 'POST',
        body: JSON.stringify({
          sourceType: recalcFilter.sourceType,
          supplierId: recalcFilter.supplierId ? Number(recalcFilter.supplierId) : null,
          externalSiteDomain: recalcFilter.externalSiteDomain.trim(),
          categoryId: recalcFilter.categoryId ? Number(recalcFilter.categoryId) : null,
        }),
      });
      onToast(res.message || 'Recalcul terminé.');
      await onRefresh();
    } catch (err: any) {
      onToast(err?.message || 'Erreur lors du recalcul en masse.', 'error');
    } finally {
      setRecalculating(false);
    }
  };

  const renderRulesTable = (list: MarginRule[]) => {
    if (list.length === 0) {
      return (
        <div className="p-8 text-center text-xs text-slate-500">
          Aucune règle de prix ne correspond à ce filtre. Créez votre première règle conditionnelle (SI / ALORS).
        </div>
      );
    }
    return (
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
            <tr>
              <th className="text-center px-2.5 py-2.5 font-semibold w-14">Prio</th>
              <th className="text-left px-3 py-2.5 font-semibold">Nom &amp; Source</th>
              <th className="text-left px-3 py-2.5 font-semibold">Conditions (SI…)</th>
              <th className="text-left px-3 py-2.5 font-semibold">Formule (ALORS…)</th>
              <th className="text-center px-3 py-2.5 font-semibold">Arrondi / Port</th>
              <th className="text-center px-2.5 py-2.5 font-semibold">Statut</th>
              <th className="text-right px-3 py-2.5 font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {list.map((r) => {
              const conds = summarizeConditions(r);
              const isExt = r.sourceType === 'external_site' || Boolean(r.externalSiteDomain?.trim());
              return (
                <tr key={r.id} className="hover:bg-slate-50/70 align-top">
                  <td className="px-2.5 py-2.5 text-center font-mono font-bold text-slate-700">#{r.priority}</td>
                  <td className="px-3 py-2.5">
                    <div className="font-bold text-slate-900">{r.name}</div>
                    <div className="flex flex-wrap items-center gap-1 mt-1">
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                          isExt
                            ? 'bg-cyan-100 text-cyan-800'
                            : r.sourceType === 'dropshipping_supplier'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {SOURCE_LABELS[(r.sourceType as MarginRuleSourceType) || 'all']}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-semibold">
                        Logique : {r.conditionMatch === 'any' ? 'OU (1 suffit)' : 'ET (toutes)'}
                      </span>
                    </div>
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="flex flex-wrap gap-1 max-w-md">
                      {conds.map((c, idx) => (
                        <span
                          key={idx}
                          className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-700 text-[10px] font-medium"
                        >
                          {c}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="font-bold text-blue-800">{summarizeFormula(r)}</div>
                    {(r.minSalePriceTtc || r.maxSalePriceTtc) && (
                      <div className="text-[10px] text-slate-500 mt-0.5">
                        Plancher/Plafond TTC : {r.minSalePriceTtc ? formatEur(r.minSalePriceTtc) : '—'} /{' '}
                        {r.maxSalePriceTtc ? formatEur(r.maxSalePriceTtc) : '—'}
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-center text-[11px] text-slate-600">
                    <div className="font-mono">{r.roundingRule}</div>
                    <div className="text-[10px]">
                      {r.includeSupplierShipping ? 'Port inclus' : 'Hors port'}
                      {r.freeShippingByAddingCost ? ' · Liv. offerte' : ''}
                    </div>
                  </td>
                  <td className="px-2.5 py-2.5 text-center">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        r.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {r.isActive ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      {canWrite && (
                        <>
                          <button
                            type="button"
                            onClick={() => setRuleModal({ ...r })}
                            className="p-1.5 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded cursor-pointer"
                            title="Éditer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const { id: _ignore, ...copy } = r;
                              setRuleModal({ ...copy, name: `${r.name} (copie)`, priority: r.priority + 1 });
                            }}
                            className="p-1.5 text-slate-600 hover:text-indigo-700 hover:bg-indigo-50 rounded cursor-pointer"
                            title="Dupliquer"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() =>
                            requestDelete({
                              title: 'Supprimer la règle de marge',
                              itemName: r.name,
                              canDelete,
                              roleName: data.currentEmployee?.roleName,
                              onConfirm: async () => {
                                await apiFetch(`/api/margin-rules/${r.id}`, { method: 'DELETE' });
                                onToast('Règle supprimée.');
                                await onRefresh();
                              },
                            })
                          }
                          className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded cursor-pointer"
                          title="Supprimer"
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
    );
  };

  return (
    <div className="space-y-4">
      {/* En-tête & Sous-onglets */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Calculator className="w-4 h-4 text-blue-700" />
              Règles de prix &amp; marges multi-conditions (SI / ALORS)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Définissez des règles avancées par fournisseur dropshipping, par site externe scrapé, catégorie, marque,
              tranche de prix, stock, déclinaisons, packs, frais de port, mots-clés et entrepôt.
            </p>
          </div>
          {canWrite && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setRuleModal(DEFAULT_NEW_RULE('external_site'))}
                className="px-3 py-1.5 bg-cyan-700 hover:bg-cyan-800 text-white text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Globe className="w-3.5 h-3.5" /> + Règle Site externe
              </button>
              <button
                type="button"
                onClick={() => setRuleModal(DEFAULT_NEW_RULE('dropshipping_supplier'))}
                className="px-3.5 py-1.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> + Nouvelle règle de marge
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setSubTab('rules')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer ${
                subTab === 'rules' ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              Toutes les règles (Fournisseurs &amp; Catalogue)
              <span className="px-1.5 py-0.5 rounded bg-black/15 text-[10px] font-mono">{data.marginRules.length}</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('external_scraping')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer ${
                subTab === 'external_scraping'
                  ? 'bg-cyan-700 text-white'
                  : 'bg-cyan-50 text-cyan-900 border border-cyan-200 hover:bg-cyan-100'
              }`}
            >
              <Globe className="w-3.5 h-3.5" />
              Scraping site externe (Règles &amp; Fréquences)
              <span className="px-1.5 py-0.5 rounded bg-black/10 text-[10px] font-mono">
                {externalSiteRules.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('simulator')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer ${
                subTab === 'simulator' ? 'bg-indigo-700 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <Play className="w-3.5 h-3.5" />
              Simulateur &amp; Recalcul en masse
            </button>
          </div>

          {subTab === 'rules' && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1 text-xs">
                <Filter className="w-3.5 h-3.5 text-slate-400" />
                <select
                  value={sourceFilter}
                  onChange={(e) => setSourceFilter(e.target.value)}
                  className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                >
                  <option value="all">Toutes sources</option>
                  <option value="dropshipping_supplier">Fournisseurs Dropshipping</option>
                  <option value="external_site">Scraping site externe</option>
                  <option value="manual">Produits manuels</option>
                </select>
              </div>
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filtrer par nom, domaine, mot-clé..."
                className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white w-52"
              />
            </div>
          )}
        </div>
      </div>

      {/* SOUS-ONGLET 1 : TOUTES LES RÈGLES */}
      {subTab === 'rules' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          {renderRulesTable(filteredRules)}
        </div>
      )}

      {/* SOUS-ONGLET 2 : SCRAPING SITE EXTERNE (RÈGLES PAR SITE + FRÉQUENCES DE MAJ) */}
      {subTab === 'external_scraping' && (
        <div className="space-y-4">
          <div className="bg-white border border-cyan-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 bg-cyan-50/60 border-b border-cyan-200 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-bold text-cyan-950 flex items-center gap-1.5">
                  <Globe className="w-4 h-4 text-cyan-700" />
                  Règles de prix dédiées aux sites externes scrapés ({externalSiteRules.length})
                </h4>
                <p className="text-[11px] text-cyan-900/80">
                  Ciblez directement un nom de domaine ou site externe (ex : <span className="font-mono">amazon.fr</span>,{' '}
                  <span className="font-mono">ikea.com</span>, <span className="font-mono">decathlon.fr</span>) exactement
                  comme un fournisseur dropshipping.
                </p>
              </div>
              {canWrite && (
                <button
                  type="button"
                  onClick={() => setRuleModal(DEFAULT_NEW_RULE('external_site'))}
                  className="px-3 py-1.5 bg-cyan-700 hover:bg-cyan-800 text-white text-xs font-semibold rounded-md inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Créer règle pour un site externe
                </button>
              )}
            </div>
            {renderRulesTable(externalSiteRules)}
          </div>

          {/* Fréquences de mise à jour par site externe scrapé */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-blue-700" />
                  Paramétrage &amp; Fréquences de mise à jour des sites externes (Prix, Disponibilité, Quantité)
                </h4>
                <p className="text-[11px] text-slate-500">
                  Définissez à quelle fréquence le logiciel vérifie les prix, la disponibilité et les quantités sur
                  chaque site externe où vous avez scrapé un ou plusieurs produits.
                </p>
              </div>
            </div>

            {canWrite && (
              <div className="p-3.5 bg-slate-50/50 border-b border-slate-200 grid grid-cols-1 sm:grid-cols-6 gap-2 items-end text-xs">
                <div>
                  <label className="block text-[10px] font-semibold text-slate-600 mb-1">Nom du site</label>
                  <input
                    type="text"
                    value={newSiteForm.name}
                    onChange={(e) => setNewSiteForm({ ...newSiteForm, name: e.target.value })}
                    placeholder="Ex: Boulanger"
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-600 mb-1">Domaine</label>
                  <input
                    type="text"
                    value={newSiteForm.domain}
                    onChange={(e) => setNewSiteForm({ ...newSiteForm, domain: e.target.value })}
                    placeholder="boulanger.com"
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-600 mb-1">Fréq. Prix</label>
                  <select
                    value={newSiteForm.priceSyncFrequency}
                    onChange={(e) =>
                      setNewSiteForm({ ...newSiteForm, priceSyncFrequency: e.target.value as ExternalSyncFrequency })
                    }
                    className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white"
                  >
                    {FREQ_OPTIONS.map((f) => (
                      <option key={f.value} value={f.value}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-600 mb-1">Fréq. Dispo</label>
                  <select
                    value={newSiteForm.availabilitySyncFrequency}
                    onChange={(e) =>
                      setNewSiteForm({
                        ...newSiteForm,
                        availabilitySyncFrequency: e.target.value as ExternalSyncFrequency,
                      })
                    }
                    className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white"
                  >
                    {FREQ_OPTIONS.map((f) => (
                      <option key={f.value} value={f.value}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-600 mb-1">Fréq. Quantité</label>
                  <select
                    value={newSiteForm.stockQtySyncFrequency}
                    onChange={(e) =>
                      setNewSiteForm({ ...newSiteForm, stockQtySyncFrequency: e.target.value as ExternalSyncFrequency })
                    }
                    className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white"
                  >
                    {FREQ_OPTIONS.map((f) => (
                      <option key={f.value} value={f.value}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="button"
                  onClick={handleAddExternalSiteQuick}
                  className="px-3 py-1.5 bg-blue-700 hover:bg-blue-800 text-white rounded font-semibold cursor-pointer"
                >
                  + Ajouter site
                </button>
              </div>
            )}

            {sites.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                Aucun site externe encore enregistré. Ajoutez un site ci-dessus ou scrapez votre premier produit.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="text-left px-3 py-2 font-semibold">Site externe</th>
                      <th className="text-left px-3 py-2 font-semibold">Fréq. MAJ Prix</th>
                      <th className="text-left px-3 py-2 font-semibold">Fréq. Dispo</th>
                      <th className="text-left px-3 py-2 font-semibold">Fréq. Quantité</th>
                      <th className="text-center px-3 py-2 font-semibold">MAJ PV Auto</th>
                      <th className="text-center px-3 py-2 font-semibold">Désact. Rupture</th>
                      <th className="text-right px-3 py-2 font-semibold">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {sites.map((s) => (
                      <tr key={s.id}>
                        <td className="px-3 py-2">
                          <div className="font-bold text-slate-900">{s.name}</div>
                          <div className="text-[11px] font-mono text-cyan-700">{s.domain}</div>
                        </td>
                        <td className="px-3 py-2">
                          <select
                            disabled={!canWrite || savingSiteId === s.id}
                            value={s.priceSyncFrequency}
                            onChange={(e) =>
                              handleQuickUpdateSite(s, {
                                priceSyncFrequency: e.target.value as ExternalSyncFrequency,
                              })
                            }
                            className="px-2 py-1 border border-slate-300 rounded bg-white text-[11px]"
                          >
                            {FREQ_OPTIONS.map((f) => (
                              <option key={f.value} value={f.value}>
                                {f.label}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-3 py-2">
                          <select
                            disabled={!canWrite || savingSiteId === s.id}
                            value={s.availabilitySyncFrequency}
                            onChange={(e) =>
                              handleQuickUpdateSite(s, {
                                availabilitySyncFrequency: e.target.value as ExternalSyncFrequency,
                              })
                            }
                            className="px-2 py-1 border border-slate-300 rounded bg-white text-[11px]"
                          >
                            {FREQ_OPTIONS.map((f) => (
                              <option key={f.value} value={f.value}>
                                {f.label}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-3 py-2">
                          <select
                            disabled={!canWrite || savingSiteId === s.id}
                            value={s.stockQtySyncFrequency}
                            onChange={(e) =>
                              handleQuickUpdateSite(s, {
                                stockQtySyncFrequency: e.target.value as ExternalSyncFrequency,
                              })
                            }
                            className="px-2 py-1 border border-slate-300 rounded bg-white text-[11px]"
                          >
                            {FREQ_OPTIONS.map((f) => (
                              <option key={f.value} value={f.value}>
                                {f.label}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-3 py-2 text-center">
                          <input
                            type="checkbox"
                            disabled={!canWrite}
                            checked={s.autoUpdateProductPrice}
                            onChange={(e) =>
                              handleQuickUpdateSite(s, { autoUpdateProductPrice: e.target.checked })
                            }
                          />
                        </td>
                        <td className="px-3 py-2 text-center">
                          <input
                            type="checkbox"
                            disabled={!canWrite}
                            checked={s.autoDisableOutOfStock}
                            onChange={(e) =>
                              handleQuickUpdateSite(s, { autoDisableOutOfStock: e.target.checked })
                            }
                          />
                        </td>
                        <td className="px-3 py-2 text-right">
                          <button
                            type="button"
                            disabled={!canWrite || syncingSiteId === s.id}
                            onClick={async () => {
                              setSyncingSiteId(s.id);
                              try {
                                const r = await apiFetch<{ message: string }>(
                                  `/api/external-scraper/sites/${s.id}/sync`,
                                  { method: 'POST' }
                                );
                                onToast(r.message || 'Synchronisé.');
                                await onRefresh();
                              } catch (err: any) {
                                onToast(err?.message || 'Erreur sync.', 'error');
                              } finally {
                                setSyncingSiteId(null);
                              }
                            }}
                            className="px-2.5 py-1 bg-cyan-700 hover:bg-cyan-800 text-white rounded text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <RefreshCw className={`w-3 h-3 ${syncingSiteId === s.id ? 'animate-spin' : ''}`} />
                            Sync
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SOUS-ONGLET 3 : SIMULATEUR & RECALCUL EN MASSE */}
      {subTab === 'simulator' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Simulateur */}
          <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3 text-xs">
            <h4 className="font-bold text-slate-900 flex items-center gap-2">
              <Play className="w-4 h-4 text-indigo-700" />
              Simulateur de règles (tester quelle règle gagne)
            </h4>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Source produit</label>
                <select
                  value={sim.sourceType}
                  onChange={(e) => setSim({ ...sim, sourceType: e.target.value as any })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                >
                  <option value="dropshipping_supplier">Fournisseur Dropshipping</option>
                  <option value="external_site">Scraping site externe</option>
                  <option value="manual">Création manuelle</option>
                </select>
              </div>
              {sim.sourceType === 'external_site' ? (
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Domaine site externe</label>
                  <input
                    type="text"
                    value={sim.externalSiteDomain}
                    onChange={(e) => setSim({ ...sim, externalSiteDomain: e.target.value })}
                    placeholder="Ex: amazon.fr, ikea.com..."
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono"
                  />
                </div>
              ) : (
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Fournisseur dropshipping</label>
                  <select
                    value={sim.supplierId}
                    onChange={(e) => setSim({ ...sim, supplierId: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                  >
                    <option value="">-- Aucun --</option>
                    {getActiveDropshipSuppliers(data.suppliers, data.modules).map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Prix achat HT (€)</label>
                <input
                  type="number"
                  step="0.01"
                  value={sim.purchasePriceHt}
                  onChange={(e) => setSim({ ...sim, purchasePriceHt: Number(e.target.value) || 0 })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Frais de port HT (€)</label>
                <input
                  type="number"
                  step="0.01"
                  value={sim.supplierShippingCostHt}
                  onChange={(e) => setSim({ ...sim, supplierShippingCostHt: Number(e.target.value) || 0 })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Catégorie</label>
                <select
                  value={sim.categoryId}
                  onChange={(e) => setSim({ ...sim, categoryId: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                >
                  <option value="">-- Aucune --</option>
                  {data.categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Marque</label>
                <select
                  value={sim.brandId}
                  onChange={(e) => setSim({ ...sim, brandId: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                >
                  <option value="">-- Aucune --</option>
                  {data.brands.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Nom produit (test mots-clés)</label>
                <input
                  type="text"
                  value={sim.productName}
                  onChange={(e) => setSim({ ...sim, productName: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Entrepôt pays (ISO)</label>
                <input
                  type="text"
                  value={sim.warehouseCountryIso}
                  onChange={(e) => setSim({ ...sim, warehouseCountryIso: e.target.value.toUpperCase() })}
                  placeholder="FR, DE, CN..."
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-4 pt-1">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={sim.inStock}
                  onChange={(e) => setSim({ ...sim, inStock: e.target.checked })}
                />
                En stock (Oui)
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={sim.hasVariants}
                  onChange={(e) => setSim({ ...sim, hasVariants: e.target.checked })}
                />
                Avec déclinaisons (Oui)
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={sim.isPack}
                  onChange={(e) => setSim({ ...sim, isPack: e.target.checked })}
                />
                Pack produit (Oui)
              </label>
            </div>

            <button
              type="button"
              disabled={simRunning}
              onClick={handleSimulate}
              className="w-full py-2 bg-indigo-700 hover:bg-indigo-800 text-white font-semibold rounded-md inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <Sparkles className="w-4 h-4" />
              {simRunning ? 'Simulation...' : 'Tester les règles maintenant'}
            </button>

            {simResult && (
              <div className="p-3.5 rounded-lg border border-indigo-200 bg-indigo-50/40 space-y-2.5">
                {simResult.winner ? (
                  <>
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-indigo-950 flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                        Règle gagnante : {simResult.winner.name} (Prio #{simResult.winner.priority})
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div className="p-2 rounded bg-white border border-slate-200">
                        <div className="text-[10px] text-slate-500">PV HT</div>
                        <div className="font-bold text-slate-900">{formatEur(simResult.pricing.salePriceHt)}</div>
                      </div>
                      <div className="p-2 rounded bg-emerald-50 border border-emerald-200">
                        <div className="text-[10px] text-emerald-700">PV TTC</div>
                        <div className="font-bold text-emerald-900 text-sm">
                          {formatEur(simResult.pricing.salePriceTtc)}
                        </div>
                      </div>
                      <div className="p-2 rounded bg-white border border-slate-200">
                        <div className="text-[10px] text-slate-500">Marge nette HT</div>
                        <div className="font-bold text-blue-700">
                          {formatEur(simResult.pricing.marginAmount)} ({simResult.pricing.marginPercent}%)
                        </div>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="flex items-center gap-2 text-amber-800 font-semibold">
                    <XCircle className="w-4 h-4" />
                    Aucune règle active ne correspond exactement à ce scénario.
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Recalcul en masse */}
          <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3 text-xs">
            <h4 className="font-bold text-slate-900 flex items-center gap-2">
              <RefreshCw className="w-4 h-4 text-emerald-700" />
              Appliquer / Recalculer les prix sur le Catalogue
            </h4>
            <p className="text-slate-600">
              Recalculez automatiquement les prix de vente HT/TTC et les marges de vos produits existants en appliquant
              la règle active la plus prioritaire correspondant à chaque fiche.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Filtrer par source</label>
                <select
                  value={recalcFilter.sourceType}
                  onChange={(e) =>
                    setRecalcFilter({ ...recalcFilter, sourceType: e.target.value as MarginRuleSourceType })
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                >
                  <option value="all">Tout le catalogue</option>
                  <option value="dropshipping_supplier">Fournisseurs Dropshipping uniquement</option>
                  <option value="external_site">Produits Scraping site externe uniquement</option>
                  <option value="manual">Produits créés manuellement</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Fournisseur dropshipping</label>
                <select
                  value={recalcFilter.supplierId}
                  onChange={(e) => setRecalcFilter({ ...recalcFilter, supplierId: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                >
                  <option value="">Tous les fournisseurs actifs</option>
                  {getActiveDropshipSuppliers(data.suppliers, data.modules).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Domaine site externe (optionnel)</label>
                <input
                  type="text"
                  value={recalcFilter.externalSiteDomain}
                  onChange={(e) => setRecalcFilter({ ...recalcFilter, externalSiteDomain: e.target.value })}
                  placeholder="Ex: amazon.fr"
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Catégorie (optionnel)</label>
                <select
                  value={recalcFilter.categoryId}
                  onChange={(e) => setRecalcFilter({ ...recalcFilter, categoryId: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                >
                  <option value="">Toutes les catégories</option>
                  {data.categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <button
              type="button"
              disabled={!canWrite || recalculating}
              onClick={handleRecalculateBulk}
              className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-md inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${recalculating ? 'animate-spin' : ''}`} />
              {recalculating ? 'Recalcul en cours...' : 'Lancer le recalcul des prix du Catalogue'}
            </button>
          </div>
        </div>
      )}

      {/* MODALE CRÉATION / ÉDITION RÈGLE MULTI-CONDITIONS */}
      {ruleModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-xl border border-slate-200 max-w-4xl w-full my-auto shadow-xl overflow-hidden">
            <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Layers className="w-4 h-4 text-blue-700" />
                {ruleModal.id ? `Modifier la règle « ${ruleModal.name} »` : 'Créer une règle de prix & marge conditionnelle'}
              </h3>
              <button
                type="button"
                onClick={() => setRuleModal(null)}
                className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 max-h-[78vh] overflow-y-auto space-y-4 text-xs">
              {/* Identité & Portée */}
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">Nom de la règle *</label>
                  <input
                    type="text"
                    value={ruleModal.name || ''}
                    onChange={(e) => setRuleModal({ ...ruleModal, name: e.target.value })}
                    placeholder="Ex: BigBuy High-Tech < 50€ (+60%) ou Scraping Amazon.fr (+40%)"
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Priorité (1 = plus haute)</label>
                  <input
                    type="number"
                    value={ruleModal.priority ?? 10}
                    onChange={(e) => setRuleModal({ ...ruleModal, priority: Number(e.target.value) || 10 })}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Portée / Source</label>
                  <select
                    value={ruleModal.sourceType || 'all'}
                    onChange={(e) =>
                      setRuleModal({ ...ruleModal, sourceType: e.target.value as MarginRuleSourceType })
                    }
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white font-semibold"
                  >
                    <option value="all">Toutes sources</option>
                    <option value="dropshipping_supplier">Fournisseur Dropshipping</option>
                    <option value="external_site">Scraping site externe</option>
                    <option value="manual">Création manuelle</option>
                  </select>
                </div>
              </div>

              {/* BLOC SI (CONDITIONS) */}
              <div className="p-4 rounded-lg border border-blue-200 bg-blue-50/30 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-blue-950 uppercase tracking-wide text-[11px]">
                    1. Conditions d&apos;application (SI…)
                  </span>
                  <div className="inline-flex items-center gap-2 text-[11px]">
                    <span className="text-slate-600 font-medium">Logique :</span>
                    <select
                      value={ruleModal.conditionMatch || 'all'}
                      onChange={(e) =>
                        setRuleModal({ ...ruleModal, conditionMatch: e.target.value as 'all' | 'any' })
                      }
                      className="px-2 py-1 border border-blue-300 rounded bg-white font-semibold text-blue-900"
                    >
                      <option value="all">ET — Toutes les conditions remplies</option>
                      <option value="any">OU — Au moins une condition remplie</option>
                    </select>
                  </div>
                </div>

                {/* Fournisseur Dropshipping & Site externe scrapé */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-2.5 rounded bg-white border border-slate-200 space-y-1.5">
                    <label className="block font-semibold text-slate-700">SI le fournisseur dropshipping</label>
                    <div className="flex gap-1.5">
                      <select
                        value={ruleModal.supplierOperator || 'is'}
                        onChange={(e) =>
                          setRuleModal({ ...ruleModal, supplierOperator: e.target.value as 'is' | 'is_not' })
                        }
                        className="px-2 py-1.5 border border-slate-300 rounded bg-slate-50 w-24"
                      >
                        <option value="is">Est</option>
                        <option value="is_not">N&apos;est pas</option>
                      </select>
                      <select
                        value={ruleModal.supplierId ?? ''}
                        onChange={(e) =>
                          setRuleModal({ ...ruleModal, supplierId: e.target.value ? Number(e.target.value) : null })
                        }
                        className="flex-1 px-2 py-1.5 border border-slate-300 rounded bg-white"
                      >
                        <option value="">-- Peu importe --</option>
                        {getActiveDropshipSuppliers(data.suppliers, data.modules).map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name} ({s.code})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="p-2.5 rounded bg-cyan-50/50 border border-cyan-200 space-y-1.5">
                    <label className="block font-semibold text-cyan-950">
                      SI le site externe scrapé (Scraping site externe)
                    </label>
                    <div className="flex gap-1.5">
                      <select
                        value={ruleModal.externalSiteMatchMode || 'contains'}
                        onChange={(e) =>
                          setRuleModal({
                            ...ruleModal,
                            externalSiteMatchMode: e.target.value as 'exact' | 'contains' | 'not_equals',
                          })
                        }
                        className="px-2 py-1.5 border border-cyan-300 rounded bg-white w-28"
                      >
                        <option value="contains">Contient</option>
                        <option value="exact">Est exactement</option>
                        <option value="not_equals">N&apos;est pas</option>
                      </select>
                      <input
                        type="text"
                        list="known-external-domains"
                        value={ruleModal.externalSiteDomain || ''}
                        onChange={(e) => setRuleModal({ ...ruleModal, externalSiteDomain: e.target.value })}
                        placeholder="Ex: amazon.fr, ikea.com, decathlon.fr"
                        className="flex-1 px-2.5 py-1.5 border border-cyan-300 rounded bg-white font-mono"
                      />
                      <datalist id="known-external-domains">
                        {sites.map((s) => (
                          <option key={s.id} value={s.domain}>
                            {s.name}
                          </option>
                        ))}
                      </datalist>
                    </div>
                  </div>
                </div>

                {/* Catégorie, Sous-catégorie, Marque */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">SI la catégorie</label>
                    <div className="flex gap-1">
                      <select
                        value={ruleModal.categoryOperator || 'is'}
                        onChange={(e) =>
                          setRuleModal({ ...ruleModal, categoryOperator: e.target.value as 'is' | 'is_not' })
                        }
                        className="px-1.5 py-1.5 border border-slate-300 rounded bg-white w-20"
                      >
                        <option value="is">Est</option>
                        <option value="is_not">≠</option>
                      </select>
                      <select
                        value={ruleModal.categoryId ?? ''}
                        onChange={(e) =>
                          setRuleModal({ ...ruleModal, categoryId: e.target.value ? Number(e.target.value) : null })
                        }
                        className="flex-1 px-2 py-1.5 border border-slate-300 rounded bg-white"
                      >
                        <option value="">Toutes</option>
                        {data.categories
                          .filter((c) => !c.parentId)
                          .map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">SI la sous-catégorie</label>
                    <select
                      value={ruleModal.subCategoryId ?? ''}
                      onChange={(e) =>
                        setRuleModal({ ...ruleModal, subCategoryId: e.target.value ? Number(e.target.value) : null })
                      }
                      className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white"
                    >
                      <option value="">Toutes</option>
                      {data.categories
                        .filter((c) => Boolean(c.parentId))
                        .map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">SI la marque</label>
                    <div className="flex gap-1">
                      <select
                        value={ruleModal.brandOperator || 'is'}
                        onChange={(e) =>
                          setRuleModal({ ...ruleModal, brandOperator: e.target.value as 'is' | 'is_not' })
                        }
                        className="px-1.5 py-1.5 border border-slate-300 rounded bg-white w-20"
                      >
                        <option value="is">Est</option>
                        <option value="is_not">≠</option>
                      </select>
                      <select
                        value={ruleModal.brandId ?? ''}
                        onChange={(e) =>
                          setRuleModal({ ...ruleModal, brandId: e.target.value ? Number(e.target.value) : null })
                        }
                        className="flex-1 px-2 py-1.5 border border-slate-300 rounded bg-white"
                      >
                        <option value="">Toutes</option>
                        {data.brands.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                {/* Conditions Oui / Non */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">SI Produit en stock</label>
                    <select
                      value={ruleModal.onlyInStock || 'any'}
                      onChange={(e) => setRuleModal({ ...ruleModal, onlyInStock: e.target.value as TriStateFlag })}
                      className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white"
                    >
                      <option value="any">Peu importe</option>
                      <option value="yes">Oui (en stock)</option>
                      <option value="no">Non (rupture)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">SI Déclinaisons</label>
                    <select
                      value={ruleModal.hasVariantsCondition || 'any'}
                      onChange={(e) =>
                        setRuleModal({ ...ruleModal, hasVariantsCondition: e.target.value as TriStateFlag })
                      }
                      className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white"
                    >
                      <option value="any">Peu importe</option>
                      <option value="yes">Oui (avec variantes)</option>
                      <option value="no">Non (produit simple)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">SI Pack produit</label>
                    <select
                      value={ruleModal.isPackCondition || 'any'}
                      onChange={(e) => setRuleModal({ ...ruleModal, isPackCondition: e.target.value as TriStateFlag })}
                      className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white"
                    >
                      <option value="any">Peu importe</option>
                      <option value="yes">Oui (Multipack)</option>
                      <option value="no">Non (Standard)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">SI Frais de port</label>
                    <select
                      value={ruleModal.hasShippingCondition || 'any'}
                      onChange={(e) =>
                        setRuleModal({ ...ruleModal, hasShippingCondition: e.target.value as TriStateFlag })
                      }
                      className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white"
                    >
                      <option value="any">Peu importe</option>
                      <option value="yes">Oui (port payant)</option>
                      <option value="no">Non (port gratuit)</option>
                    </select>
                  </div>
                </div>

                {/* Plages numériques & Mots-clés */}
                <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5">
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-1">Achat min HT (€)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={ruleModal.minPurchaseHt ?? 0}
                      onChange={(e) => setRuleModal({ ...ruleModal, minPurchaseHt: Number(e.target.value) || 0 })}
                      className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-1">Achat max HT (€)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={ruleModal.maxPurchaseHt ?? 99999}
                      onChange={(e) => setRuleModal({ ...ruleModal, maxPurchaseHt: Number(e.target.value) || 99999 })}
                      className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-1">Port min HT (€)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={ruleModal.minShippingHt ?? 0}
                      onChange={(e) => setRuleModal({ ...ruleModal, minShippingHt: Number(e.target.value) || 0 })}
                      className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-1">Stock min</label>
                    <input
                      type="number"
                      value={ruleModal.minStockQty ?? ''}
                      onChange={(e) =>
                        setRuleModal({ ...ruleModal, minStockQty: e.target.value ? Number(e.target.value) : null })
                      }
                      placeholder="—"
                      className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-1">Poids min (kg)</label>
                    <input
                      type="number"
                      step="0.1"
                      value={ruleModal.minWeightKg ?? ''}
                      onChange={(e) =>
                        setRuleModal({ ...ruleModal, minWeightKg: e.target.value ? Number(e.target.value) : null })
                      }
                      placeholder="—"
                      className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-1">Entrepôt (ISO)</label>
                    <input
                      type="text"
                      value={ruleModal.warehouseCountryIso || ''}
                      onChange={(e) =>
                        setRuleModal({ ...ruleModal, warehouseCountryIso: e.target.value.toUpperCase() })
                      }
                      placeholder="FR, DE, CN"
                      className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      SI le titre ou SKU contient (séparés par virgule)
                    </label>
                    <input
                      type="text"
                      value={ruleModal.keywordContains || ''}
                      onChange={(e) => setRuleModal({ ...ruleModal, keywordContains: e.target.value })}
                      placeholder="Ex: promo, bluetooth, pro"
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      SI le titre ou SKU NE contient PAS
                    </label>
                    <input
                      type="text"
                      value={ruleModal.keywordExcludes || ''}
                      onChange={(e) => setRuleModal({ ...ruleModal, keywordExcludes: e.target.value })}
                      placeholder="Ex: reconditionné, occasion"
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                    />
                  </div>
                </div>
              </div>

              {/* BLOC ALORS (FORMULE DE MARGE) */}
              <div className="p-4 rounded-lg border border-emerald-200 bg-emerald-50/30 space-y-3">
                <span className="font-bold text-emerald-950 uppercase tracking-wide text-[11px] block">
                  2. Action / Calcul du prix de vente (ALORS…)
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div className="col-span-2">
                    <label className="block font-semibold text-slate-700 mb-1">Mode de calcul</label>
                    <select
                      value={ruleModal.calcType || 'percentage'}
                      onChange={(e) => setRuleModal({ ...ruleModal, calcType: e.target.value as MarginCalcType })}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white font-semibold"
                    >
                      {Object.entries(CALC_LABELS).map(([k, lbl]) => (
                        <option key={k} value={k}>
                          {lbl}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Valeur principale</label>
                    <input
                      type="number"
                      step="0.01"
                      value={ruleModal.value ?? 45}
                      onChange={(e) => setRuleModal({ ...ruleModal, value: Number(e.target.value) || 0 })}
                      className="w-full px-2.5 py-1.5 border border-emerald-300 rounded bg-white font-bold"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Frais fixes additionnels HT (€)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={ruleModal.extraFixedFeeHt ?? 0}
                      onChange={(e) => setRuleModal({ ...ruleModal, extraFixedFeeHt: Number(e.target.value) || 0 })}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Commission marketplace (%)
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      value={ruleModal.marketplaceFeePercent ?? 0}
                      onChange={(e) =>
                        setRuleModal({ ...ruleModal, marketplaceFeePercent: Number(e.target.value) || 0 })
                      }
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Marge min garantie HT (€)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={ruleModal.minMarginAmountHt ?? 0}
                      onChange={(e) => setRuleModal({ ...ruleModal, minMarginAmountHt: Number(e.target.value) || 0 })}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">Prix plancher TTC (€)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={ruleModal.minSalePriceTtc ?? ''}
                      onChange={(e) =>
                        setRuleModal({ ...ruleModal, minSalePriceTtc: e.target.value ? Number(e.target.value) : null })
                      }
                      placeholder="Aucun"
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">Prix plafond TTC (€)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={ruleModal.maxSalePriceTtc ?? ''}
                      onChange={(e) =>
                        setRuleModal({ ...ruleModal, maxSalePriceTtc: e.target.value ? Number(e.target.value) : null })
                      }
                      placeholder="Aucun"
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center pt-1">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">Arrondi psychologique</label>
                    <select
                      value={ruleModal.roundingRule || '0.90'}
                      onChange={(e) =>
                        setRuleModal({ ...ruleModal, roundingRule: e.target.value as MarginRoundingRule })
                      }
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                    >
                      <option value="none">Aucun (centimes exacts)</option>
                      <option value="0.90">Finit par ,90 €</option>
                      <option value="0.95">Finit par ,95 €</option>
                      <option value="0.99">Finit par ,99 €</option>
                      <option value="integer">Entier supérieur (,00 €)</option>
                      <option value="nearest_5">Multiple de 5 € supérieur</option>
                    </select>
                  </div>
                  <label className="inline-flex items-center gap-2 cursor-pointer pt-4">
                    <input
                      type="checkbox"
                      checked={ruleModal.includeSupplierShipping !== false}
                      onChange={(e) => setRuleModal({ ...ruleModal, includeSupplierShipping: e.target.checked })}
                    />
                    <span>Inclure frais de port dans la base</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer pt-4">
                    <input
                      type="checkbox"
                      checked={Boolean(ruleModal.freeShippingByAddingCost)}
                      onChange={(e) => setRuleModal({ ...ruleModal, freeShippingByAddingCost: e.target.checked })}
                    />
                    <span>Offrir livraison (port intégré)</span>
                  </label>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-emerald-200/70">
                  <label className="inline-flex items-center gap-2 font-semibold text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={ruleModal.isActive !== false}
                      onChange={(e) => setRuleModal({ ...ruleModal, isActive: e.target.checked })}
                    />
                    Règle active
                  </label>
                  <input
                    type="text"
                    value={ruleModal.notes || ''}
                    onChange={(e) => setRuleModal({ ...ruleModal, notes: e.target.value })}
                    placeholder="Notes internes (optionnel)"
                    className="w-72 px-2.5 py-1 border border-slate-300 rounded bg-white text-[11px]"
                  />
                </div>
              </div>
            </div>

            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setRuleModal(null)}
                className="px-3.5 py-2 text-xs bg-white border border-slate-300 rounded-md cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={savingRule}
                onClick={handleSaveRule}
                className="px-4 py-2 text-xs bg-blue-700 hover:bg-blue-800 text-white font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                {savingRule ? 'Enregistrement...' : 'Enregistrer la règle'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
