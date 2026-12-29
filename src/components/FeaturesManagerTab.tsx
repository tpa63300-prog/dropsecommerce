import React, { useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../lib/api.ts';
import type { BootstrapData, ProductFeature, ProductFeatureValue } from '../types/erp.ts';
import type { DeleteRequest } from './ConfirmDeleteModal.tsx';
import { AdminPaginationBar } from './AdminPaginationBar.tsx';
import { SortableTh, useTableSort } from './SortableTableHeader.tsx';
import { resolveListColumns } from '../lib/listColumns.ts';
import {
  Plus,
  Pencil,
  Trash2,
  SlidersHorizontal,
  Search,
  Check,
  X,
  Power,
  Save,
  Eye,
  Filter,
  RotateCcw,
  ListChecks,
} from 'lucide-react';

interface Props {
  data: BootstrapData;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  requestDelete: (req: DeleteRequest) => void;
  canWrite: boolean;
  canDelete: boolean;
  onOpenColumnsModal?: () => void;
  onFilterProducts?: (searchTerm: string) => void;
}

export function FeaturesManagerTab({
  data,
  onRefresh,
  onToast,
  requestDelete,
  canWrite,
  canDelete,
  onOpenColumnsModal,
  onFilterProducts,
}: Props) {
  const features = data.productFeatures || [];
  const activeLangs = data.languages.filter((l) => l.isActive);

  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [sheetFilter, setSheetFilter] = useState<'all' | 'yes' | 'no'>('all');
  const [storeFilter, setStoreFilter] = useState<'all' | 'yes' | 'no'>('all');
  const [valuesFilter, setValuesFilter] = useState<'all' | 'with_values' | 'empty'>('all');
  const [unitFilter, setUnitFilter] = useState<string>('all');
  const [usageFilter, setUsageFilter] = useState<'all' | 'used' | 'unused'>('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [busy, setBusy] = useState(false);

  // Values management modal
  const [valuesModalFeatureId, setValuesModalFeatureId] = useState<number | null>(null);
  const [valueSearch, setValueSearch] = useState('');
  const [valuePage, setValuePage] = useState(1);
  const [valuePageSize, setValuePageSize] = useState(50);

  const [featureModal, setFeatureModal] = useState<{
    id?: number;
    name: string;
    publicName: string;
    unit: string;
    showInProductSheet: boolean;
    showInFilters: boolean;
    sortOrder: number;
    isActive: boolean;
    translations: Record<string, { name: string; publicName: string }>;
  } | null>(null);

  const [valueModal, setValueModal] = useState<{
    id?: number;
    featureId: number;
    value: string;
    sortOrder: number;
    isActive: boolean;
    translations: Record<string, string>;
  } | null>(null);

  const featureUsageMap = useMemo(() => {
    const map = new Map<number, number>();
    for (const p of data.products) {
      if (p.isDraft) continue;
      const usedIds = new Set<number>();
      for (const fa of p.features || []) {
        if (fa.featureId) usedIds.add(fa.featureId);
      }
      for (const fid of usedIds) {
        map.set(fid, (map.get(fid) || 0) + 1);
      }
    }
    return map;
  }, [data.products]);

  const distinctUnits = useMemo(() => {
    const set = new Set<string>();
    for (const f of features) {
      if (f.unit && f.unit.trim()) set.add(f.unit.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'fr'));
  }, [features]);

  const filteredFeatures = useMemo(() => {
    const q = search.trim().toLowerCase();
    return features.filter((f) => {
      if (statusFilter === 'active' && !f.isActive) return false;
      if (statusFilter === 'inactive' && f.isActive) return false;
      if (sheetFilter === 'yes' && !f.showInProductSheet) return false;
      if (sheetFilter === 'no' && f.showInProductSheet) return false;
      if (storeFilter === 'yes' && !f.showInFilters) return false;
      if (storeFilter === 'no' && f.showInFilters) return false;

      const valCount = f.values?.length || 0;
      if (valuesFilter === 'with_values' && valCount === 0) return false;
      if (valuesFilter === 'empty' && valCount > 0) return false;

      if (unitFilter === 'none' && (f.unit || '').trim() !== '') return false;
      if (unitFilter !== 'all' && unitFilter !== 'none' && (f.unit || '').trim() !== unitFilter) {
        return false;
      }

      const prodCount = featureUsageMap.get(f.id) || 0;
      if (usageFilter === 'used' && prodCount === 0) return false;
      if (usageFilter === 'unused' && prodCount > 0) return false;

      if (!q) return true;
      const transText = Object.values(f.translations || {})
        .map((t) => `${t.name || ''} ${t.publicName || ''}`)
        .join(' ')
        .toLowerCase();
      return (
        f.name.toLowerCase().includes(q) ||
        f.publicName.toLowerCase().includes(q) ||
        (f.unit || '').toLowerCase().includes(q) ||
        transText.includes(q) ||
        (f.values || []).some((v) => v.value.toLowerCase().includes(q))
      );
    });
  }, [
    features,
    search,
    statusFilter,
    sheetFilter,
    storeFilter,
    valuesFilter,
    unitFilter,
    usageFilter,
    featureUsageMap,
  ]);

  useEffect(() => {
    setPage(1);
  }, [search, statusFilter, sheetFilter, storeFilter, valuesFilter, unitFilter, usageFilter]);

  const featSort = useTableSort<ProductFeature, string>(
    filteredFeatures,
    useMemo(
      () => ({
        item_name: (f: ProductFeature) => f.name,
        kind_display: (f: ProductFeature) => `${f.showInProductSheet ? 1 : 0}_${f.showInFilters ? 1 : 0}_${f.unit || ''}`,
        values_preview: (f: ProductFeature) => f.values?.length || 0,
        products_usage: (f: ProductFeature) => featureUsageMap.get(f.id) || 0,
        translations_info: (f: ProductFeature) => Object.keys(f.translations || {}).length,
        sort_order: (f: ProductFeature) => f.sortOrder,
        status: (f: ProductFeature) => (f.isActive ? 1 : 0),
      }),
      [featureUsageMap]
    ),
    { key: 'sort_order', dir: 'asc' }
  );

  const paginatedFeatures = useMemo(() => {
    const start = (page - 1) * pageSize;
    return featSort.sortedItems.slice(start, start + pageSize);
  }, [featSort.sortedItems, page, pageSize]);

  const activeCols = useMemo(
    () =>
      resolveListColumns('combinations', data.company?.adminUiConfig?.listColumnsConfig).filter(
        (c) => c.visible
      ),
    [data.company?.adminUiConfig?.listColumnsConfig]
  );

  const totalValues = useMemo(
    () => features.reduce((sum, f) => sum + (f.values?.length || 0), 0),
    [features]
  );

  const drawerFeature = useMemo(
    () => features.find((f) => f.id === valuesModalFeatureId) || null,
    [features, valuesModalFeatureId]
  );

  const filteredDrawerValues = useMemo(() => {
    if (!drawerFeature) return [];
    const q = valueSearch.trim().toLowerCase();
    const list = drawerFeature.values || [];
    if (!q) return list;
    return list.filter(
      (v) =>
        v.value.toLowerCase().includes(q) ||
        Object.values(v.translations || {}).some((t) => String(t).toLowerCase().includes(q))
    );
  }, [drawerFeature, valueSearch]);

  const paginatedDrawerValues = useMemo(() => {
    const start = (valuePage - 1) * valuePageSize;
    return filteredDrawerValues.slice(start, start + valuePageSize);
  }, [filteredDrawerValues, valuePage, valuePageSize]);

  const hasFilters =
    search.trim() !== '' ||
    statusFilter !== 'all' ||
    sheetFilter !== 'all' ||
    storeFilter !== 'all' ||
    valuesFilter !== 'all' ||
    unitFilter !== 'all' ||
    usageFilter !== 'all';

  const resetFilters = () => {
    setSearch('');
    setStatusFilter('all');
    setSheetFilter('all');
    setStoreFilter('all');
    setValuesFilter('all');
    setUnitFilter('all');
    setUsageFilter('all');
  };

  const saveFeature = async () => {
    if (!featureModal || !featureModal.name.trim()) {
      onToast('Le nom de la caractéristique est requis.', 'error');
      return;
    }
    setBusy(true);
    try {
      const payload = {
        name: featureModal.name.trim(),
        publicName: featureModal.publicName.trim() || featureModal.name.trim(),
        unit: featureModal.unit.trim(),
        showInProductSheet: featureModal.showInProductSheet,
        showInFilters: featureModal.showInFilters,
        sortOrder: Number(featureModal.sortOrder || 0),
        isActive: featureModal.isActive,
        translations: featureModal.translations,
      };
      if (featureModal.id) {
        await apiFetch(`/api/features/${featureModal.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        onToast('Caractéristique mise à jour.');
      } else {
        const created = await apiFetch<ProductFeature>('/api/features', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setValuesModalFeatureId(created.id);
        onToast('Nouvelle caractéristique créée.');
      }
      setFeatureModal(null);
      await onRefresh();
    } catch (e: unknown) {
      onToast(e instanceof Error ? e.message : 'Erreur sauvegarde caractéristique.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const toggleFeature = async (f: ProductFeature) => {
    if (!canWrite) return onToast('Droits insuffisants.', 'error');
    try {
      await apiFetch(`/api/features/${f.id}`, {
        method: 'PUT',
        body: JSON.stringify({ isActive: !f.isActive }),
      });
      await onRefresh();
      onToast(`Caractéristique « ${f.name} » ${!f.isActive ? 'activée' : 'désactivée'}.`);
    } catch (e: unknown) {
      onToast(e instanceof Error ? e.message : 'Erreur.', 'error');
    }
  };

  const saveValue = async () => {
    if (!valueModal || !valueModal.value.trim()) {
      onToast('La valeur prédéfinie est requise.', 'error');
      return;
    }
    setBusy(true);
    try {
      const payload = {
        featureId: valueModal.featureId,
        value: valueModal.value.trim(),
        sortOrder: Number(valueModal.sortOrder || 0),
        isActive: valueModal.isActive,
        translations: valueModal.translations,
      };
      if (valueModal.id) {
        await apiFetch(`/api/features/values/${valueModal.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        onToast('Valeur de caractéristique mise à jour.');
      } else {
        await apiFetch('/api/features/values', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onToast('Valeur ajoutée à la caractéristique.');
      }
      setValueModal(null);
      await onRefresh();
    } catch (e: unknown) {
      onToast(e instanceof Error ? e.message : 'Erreur sauvegarde valeur.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const toggleValue = async (v: ProductFeatureValue) => {
    if (!canWrite) return onToast('Droits insuffisants.', 'error');
    try {
      await apiFetch(`/api/features/values/${v.id}`, {
        method: 'PUT',
        body: JSON.stringify({ isActive: !v.isActive }),
      });
      await onRefresh();
    } catch (e: unknown) {
      onToast(e instanceof Error ? e.message : 'Erreur.', 'error');
    }
  };

  const openFeatureEdit = (f: ProductFeature) => {
    setFeatureModal({
      id: f.id,
      name: f.name,
      publicName: f.publicName,
      unit: f.unit || '',
      showInProductSheet: f.showInProductSheet,
      showInFilters: f.showInFilters,
      sortOrder: f.sortOrder,
      isActive: f.isActive,
      translations: f.translations || {},
    });
  };

  const handleCellAction = (action: string, f: ProductFeature) => {
    if (action === 'none') return;
    if (action === 'open_combination_modal') {
      openFeatureEdit(f);
    } else if (action === 'copy_value') {
      navigator.clipboard?.writeText(f.name);
      onToast(`Nom copié : ${f.name}`);
    } else if (action === 'filter_by_value') {
      if (f.unit) setUnitFilter(f.unit);
      else setSheetFilter(f.showInProductSheet ? 'yes' : 'no');
    } else if (action === 'go_to_products_filtered' && onFilterProducts) {
      onFilterProducts(f.name);
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      {/* Header + barre de recherche et filtres complets façon liste Produits */}
      <div className="p-4 border-b border-slate-200 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-[#1D4ED8]" />
              <span>Caractéristiques techniques ({features.length}) · {totalValues} valeur(s) prédéfinie(s)</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Affichées sur la fiche technique vitrine et utilisables dans les filtres multi-critères.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {onOpenColumnsModal && (
              <button
                type="button"
                onClick={onOpenColumnsModal}
                className="px-3 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Colonnes &amp; Liens</span>
              </button>
            )}
            {canWrite && (
              <button
                type="button"
                onClick={() =>
                  setFeatureModal({
                    name: '',
                    publicName: '',
                    unit: '',
                    showInProductSheet: true,
                    showInFilters: true,
                    sortOrder: (features.length + 1) * 10,
                    isActive: true,
                    translations: {},
                  })
                }
                className="px-3.5 py-2 bg-[#1D4ED8] text-white text-xs font-semibold rounded-md hover:bg-blue-700 flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Nouvelle caractéristique</span>
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[230px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher caractéristique, nom public, unité, valeur ou traduction..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as any)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white text-slate-700"
          >
            <option value="all">Tous statuts</option>
            <option value="active">Actives uniquement</option>
            <option value="inactive">Désactivées uniquement</option>
          </select>
          <select
            value={sheetFilter}
            onChange={(e) => setSheetFilter(e.target.value as any)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white text-slate-700"
          >
            <option value="all">Fiche technique (toutes)</option>
            <option value="yes">Affichée fiche technique</option>
            <option value="no">Masquée fiche technique</option>
          </select>
          <select
            value={storeFilter}
            onChange={(e) => setStoreFilter(e.target.value as any)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white text-slate-700"
          >
            <option value="all">Filtre vitrine (tous)</option>
            <option value="yes">Utilisée en filtre vitrine</option>
            <option value="no">Hors filtre vitrine</option>
          </select>
          <select
            value={valuesFilter}
            onChange={(e) => setValuesFilter(e.target.value as any)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white text-slate-700"
          >
            <option value="all">Valeurs (toutes)</option>
            <option value="with_values">Avec valeurs (&gt; 0)</option>
            <option value="empty">Sans valeur prédéfinie</option>
          </select>
          <select
            value={unitFilter}
            onChange={(e) => setUnitFilter(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white text-slate-700"
          >
            <option value="all">Unités (toutes)</option>
            <option value="none">Sans unité</option>
            {distinctUnits.map((u) => (
              <option key={u} value={u}>
                Unité : {u}
              </option>
            ))}
          </select>
          <select
            value={usageFilter}
            onChange={(e) => setUsageFilter(e.target.value as any)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white text-slate-700"
          >
            <option value="all">Usage produits (tous)</option>
            <option value="used">Affectées à un produit</option>
            <option value="unused">Non affectées</option>
          </select>
          {hasFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="px-3 py-2 border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Réinitialiser</span>
            </button>
          )}
        </div>
      </div>

      {/* Tableau style liste Produits */}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
              {activeCols.map((col) => {
                const label = col.customLabel?.trim() || col.def.label;
                const align =
                  col.id === 'products_usage' || col.id === 'sort_order' || col.id === 'status'
                    ? 'center'
                    : 'left';
                return (
                  <SortableTh
                    key={col.id}
                    label={label}
                    sortKey={col.id}
                    sort={featSort.sort}
                    onSort={featSort.toggleSort}
                    align={align}
                    className="py-2.5 px-4"
                  />
                );
              })}
              <th className="py-2.5 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm">
            {paginatedFeatures.length === 0 ? (
              <tr>
                <td colSpan={activeCols.length + 1} className="py-10 text-center text-slate-400 text-xs">
                  Aucune caractéristique ne correspond aux filtres sélectionnés.
                </td>
              </tr>
            ) : (
              paginatedFeatures.map((f) => {
                const usedCount = featureUsageMap.get(f.id) || 0;
                const vals = f.values || [];
                const transEntries = Object.entries(f.translations || {}).filter(([, t]) =>
                  Boolean(t?.name || t?.publicName)
                );

                return (
                  <tr key={f.id} className="hover:bg-slate-50">
                    {activeCols.map((col) => {
                      const detailed = col.detailLevel === 'detailed';
                      if (col.id === 'item_name') {
                        return (
                          <td key={col.id} className="py-3 px-4">
                            <button
                              type="button"
                              onClick={() => handleCellAction(col.clickAction, f)}
                              className={`text-left ${col.clickAction !== 'none' ? 'hover:text-blue-700 cursor-pointer' : ''}`}
                            >
                              <div className="flex items-center gap-2">
                                <span className={`font-semibold ${f.isActive ? 'text-slate-900' : 'text-slate-400 line-through'}`}>
                                  {f.name}
                                </span>
                                {f.unit && (
                                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                                    {f.unit}
                                  </span>
                                )}
                              </div>
                              {detailed && (
                                <div className="text-[11px] text-slate-500 mt-0.5">
                                  Public : <span className="font-medium text-slate-700">{f.publicName}</span>
                                </div>
                              )}
                            </button>
                          </td>
                        );
                      }
                      if (col.id === 'kind_display') {
                        return (
                          <td key={col.id} className="py-3 px-4 text-xs">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {f.showInProductSheet ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-medium">
                                  <Eye className="w-3 h-3" /> Fiche tech.
                                </span>
                              ) : (
                                <span className="inline-flex items-center px-2 py-0.5 rounded bg-slate-100 text-slate-500 text-[11px]">
                                  Hors fiche
                                </span>
                              )}
                              {detailed && f.showInFilters && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 text-[11px] font-medium">
                                  <Filter className="w-3 h-3" /> Filtre vitrine
                                </span>
                              )}
                            </div>
                          </td>
                        );
                      }
                      if (col.id === 'values_preview') {
                        return (
                          <td key={col.id} className="py-3 px-4 text-xs">
                            <button
                              type="button"
                              onClick={() => {
                                setValuesModalFeatureId(f.id);
                                setValueSearch('');
                                setValuePage(1);
                              }}
                              className="text-left group cursor-pointer"
                              title="Cliquer pour gérer les valeurs prédéfinies"
                            >
                              <div className="inline-flex items-center gap-1.5 font-semibold text-blue-700 group-hover:underline">
                                <ListChecks className="w-3.5 h-3.5" />
                                <span>{vals.length} valeur(s)</span>
                              </div>
                              {detailed && vals.length > 0 && (
                                <div className="flex flex-wrap gap-1 mt-1 max-w-md">
                                  {vals.slice(0, 6).map((v) => (
                                    <span
                                      key={v.id}
                                      className={`px-1.5 py-0.5 rounded text-[10px] border ${
                                        v.isActive
                                          ? 'bg-slate-50 text-slate-700 border-slate-200'
                                          : 'bg-slate-100 text-slate-400 border-slate-200 line-through'
                                      }`}
                                    >
                                      {v.value}{f.unit ? ` ${f.unit}` : ''}
                                    </span>
                                  ))}
                                  {vals.length > 6 && (
                                    <span className="px-1.5 py-0.5 rounded text-[10px] bg-blue-50 text-blue-700 font-semibold">
                                      +{vals.length - 6}
                                    </span>
                                  )}
                                </div>
                              )}
                            </button>
                          </td>
                        );
                      }
                      if (col.id === 'products_usage') {
                        return (
                          <td key={col.id} className="py-3 px-4 text-center font-mono text-xs font-semibold text-slate-700">
                            {usedCount > 0 ? (
                              <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                                {usedCount} produit(s)
                              </span>
                            ) : (
                              <span className="text-slate-400">0</span>
                            )}
                          </td>
                        );
                      }
                      if (col.id === 'translations_info') {
                        return (
                          <td key={col.id} className="py-3 px-4 text-xs text-slate-500">
                            {transEntries.length === 0 ? (
                              '—'
                            ) : detailed ? (
                              <span className="line-clamp-1">
                                {transEntries.map(([iso, t]) => `${iso.toUpperCase()}: ${t.name || t.publicName}`).join(' · ')}
                              </span>
                            ) : (
                              <span>{transEntries.map(([iso]) => iso.toUpperCase()).join(', ')}</span>
                            )}
                          </td>
                        );
                      }
                      if (col.id === 'sort_order') {
                        return (
                          <td key={col.id} className="py-3 px-4 text-center font-mono text-xs text-slate-600">
                            {f.sortOrder}
                          </td>
                        );
                      }
                      if (col.id === 'status') {
                        return (
                          <td key={col.id} className="py-3 px-4 text-center">
                            <button
                              type="button"
                              disabled={!canWrite}
                              onClick={() => toggleFeature(f)}
                              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium cursor-pointer disabled:opacity-50 ${
                                f.isActive
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : 'bg-slate-100 text-slate-500 border border-slate-200'
                              }`}
                            >
                              <Power className="w-3 h-3" />
                              {f.isActive ? 'Active' : 'Inactive'}
                            </button>
                          </td>
                        );
                      }
                      return <td key={col.id} className="py-3 px-4 text-xs text-slate-400">—</td>;
                    })}
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        {canWrite && (
                          <button
                            type="button"
                            onClick={() =>
                              setValueModal({
                                featureId: f.id,
                                value: '',
                                sortOrder: ((f.values?.length || 0) + 1) * 10,
                                isActive: true,
                                translations: {},
                              })
                            }
                            className="px-2 py-1 text-[11px] font-semibold bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded cursor-pointer"
                            title="Ajouter une valeur prédéfinie"
                          >
                            + Valeur
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setValuesModalFeatureId(f.id);
                            setValueSearch('');
                            setValuePage(1);
                          }}
                          className="p-1.5 rounded text-blue-600 hover:bg-blue-50 cursor-pointer"
                          title={`Gérer les ${vals.length} valeur(s)`}
                        >
                          <ListChecks className="w-4 h-4" />
                        </button>
                        {canWrite && (
                          <button
                            type="button"
                            onClick={() => openFeatureEdit(f)}
                            title="Modifier la caractéristique"
                            className="p-1.5 rounded text-slate-600 hover:bg-slate-100 cursor-pointer"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={!canDelete}
                          onClick={() =>
                            requestDelete({
                              title: 'Supprimer la caractéristique',
                              itemName: f.name,
                              description: `Cette caractéristique et ses ${f.values?.length || 0} valeur(s) prédéfinie(s) seront supprimées.`,
                              canDelete,
                              onConfirm: async () => {
                                await apiFetch(`/api/features/${f.id}`, { method: 'DELETE' });
                                if (valuesModalFeatureId === f.id) setValuesModalFeatureId(null);
                                await onRefresh();
                                onToast('Caractéristique supprimée.');
                              },
                            })
                          }
                          title="Supprimer"
                          className="p-1.5 rounded text-red-600 hover:bg-red-50 cursor-pointer disabled:opacity-40"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <AdminPaginationBar
        totalItems={featSort.sortedItems.length}
        page={page}
        pageSize={pageSize}
        onPageChange={setPage}
        onPageSizeChange={setPageSize}
        pageSizeOptions={[50, 100, 250, 500, 1000]}
        itemLabel="caractéristiques"
      />

      {/* Modale de gestion des valeurs d'une caractéristique */}
      {drawerFeature && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl border border-slate-200 w-full max-w-4xl max-h-[88vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Valeurs prédéfinies de « {drawerFeature.name} » ({drawerFeature.values?.length || 0})
                </h3>
                <p className="text-xs text-slate-500">
                  Public : {drawerFeature.publicName}
                  {drawerFeature.unit ? ` · Unité : ${drawerFeature.unit}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {canWrite && (
                  <button
                    type="button"
                    onClick={() =>
                      setValueModal({
                        featureId: drawerFeature.id,
                        value: '',
                        sortOrder: ((drawerFeature.values?.length || 0) + 1) * 10,
                        isActive: true,
                        translations: {},
                      })
                    }
                    className="px-3 py-1.5 bg-[#1D4ED8] text-white text-xs font-semibold rounded-md hover:bg-blue-700 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Ajouter une valeur</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setValuesModalFeatureId(null)}
                  className="p-1.5 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-3 border-b border-slate-200 bg-white">
              <div className="relative max-w-sm">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={valueSearch}
                  onChange={(e) => {
                    setValueSearch(e.target.value);
                    setValuePage(1);
                  }}
                  placeholder="Filtrer les valeurs ou traductions..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-md"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 sticky top-0">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Ordre</th>
                    <th className="px-4 py-2.5 font-semibold">Valeur prédéfinie (FR)</th>
                    <th className="px-4 py-2.5 font-semibold">Traductions</th>
                    <th className="px-4 py-2.5 font-semibold text-center">Actif</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {paginatedDrawerValues.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-10 text-center text-slate-400">
                        Aucune valeur prédéfinie trouvée.
                      </td>
                    </tr>
                  ) : (
                    paginatedDrawerValues.map((v) => (
                      <tr key={v.id} className="hover:bg-slate-50">
                        <td className="px-4 py-2.5 text-slate-500 font-mono">{v.sortOrder}</td>
                        <td className="px-4 py-2.5 font-semibold text-slate-900">
                          {v.value}
                          {drawerFeature.unit ? (
                            <span className="ml-1 text-slate-400 font-normal">{drawerFeature.unit}</span>
                          ) : null}
                        </td>
                        <td className="px-4 py-2.5 text-slate-500">
                          {Object.entries(v.translations || {})
                            .filter(([, val]) => Boolean(val))
                            .map(([iso, val]) => `${iso.toUpperCase()}: ${val}`)
                            .join(' · ') || '—'}
                        </td>
                        <td className="px-4 py-2.5 text-center">
                          <button
                            type="button"
                            onClick={() => toggleValue(v)}
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer ${
                              v.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'
                            }`}
                          >
                            {v.isActive ? <Check className="w-3 h-3" /> : <X className="w-3 h-3" />}
                            {v.isActive ? 'Actif' : 'Inactif'}
                          </button>
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <div className="inline-flex items-center gap-1">
                            {canWrite && (
                              <button
                                type="button"
                                onClick={() =>
                                  setValueModal({
                                    id: v.id,
                                    featureId: v.featureId,
                                    value: v.value,
                                    sortOrder: v.sortOrder,
                                    isActive: v.isActive,
                                    translations: v.translations || {},
                                  })
                                }
                                className="p-1.5 rounded text-slate-600 hover:bg-slate-100 cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={!canDelete}
                              onClick={() =>
                                requestDelete({
                                  title: 'Supprimer la valeur prédéfinie',
                                  itemName: v.value,
                                  description: 'Cette valeur ne sera plus proposée dans la liste des valeurs prédéfinies.',
                                  canDelete,
                                  onConfirm: async () => {
                                    await apiFetch(`/api/features/values/${v.id}`, { method: 'DELETE' });
                                    await onRefresh();
                                    onToast('Valeur de caractéristique supprimée.');
                                  },
                                })
                              }
                              className="p-1.5 rounded text-red-600 hover:bg-red-50 cursor-pointer disabled:opacity-40"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <AdminPaginationBar
              totalItems={filteredDrawerValues.length}
              page={valuePage}
              pageSize={valuePageSize}
              onPageChange={setValuePage}
              onPageSizeChange={setValuePageSize}
              pageSizeOptions={[50, 100, 250, 500, 1000]}
              itemLabel="valeurs"
            />
          </div>
        </div>
      )}

      {/* Feature Modal */}
      {featureModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl border border-slate-200 w-full max-w-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <h3 className="text-sm font-bold text-slate-900">
                {featureModal.id ? 'Modifier la caractéristique' : 'Nouvelle caractéristique produit'}
              </h3>
              <button type="button" onClick={() => setFeatureModal(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 max-h-[75vh] overflow-y-auto text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Nom interne (Back-office) *</label>
                  <input
                    type="text"
                    value={featureModal.name}
                    onChange={(e) => setFeatureModal({ ...featureModal, name: e.target.value })}
                    placeholder="ex: Matière, Puissance, Origine..."
                    className="w-full px-3 py-2 border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Nom public (Fiche vitrine) *</label>
                  <input
                    type="text"
                    value={featureModal.publicName}
                    onChange={(e) => setFeatureModal({ ...featureModal, publicName: e.target.value })}
                    placeholder="ex: Matière principale"
                    className="w-full px-3 py-2 border border-slate-300 rounded-md"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Unité (optionnel)</label>
                  <input
                    type="text"
                    value={featureModal.unit}
                    onChange={(e) => setFeatureModal({ ...featureModal, unit: e.target.value })}
                    placeholder="ex: W, cm, kg, mAh, dB..."
                    className="w-full px-3 py-2 border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Ordre d’affichage</label>
                  <input
                    type="number"
                    value={featureModal.sortOrder}
                    onChange={(e) => setFeatureModal({ ...featureModal, sortOrder: Number(e.target.value) })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md"
                  />
                </div>
              </div>
              <div className="flex flex-wrap gap-4 pt-1">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={featureModal.showInProductSheet}
                    onChange={(e) => setFeatureModal({ ...featureModal, showInProductSheet: e.target.checked })}
                  />
                  <span className="font-medium text-slate-700">Afficher dans la fiche technique vitrine</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={featureModal.showInFilters}
                    onChange={(e) => setFeatureModal({ ...featureModal, showInFilters: e.target.checked })}
                  />
                  <span className="font-medium text-slate-700">Utilisable dans les filtres vitrine</span>
                </label>
              </div>
              {activeLangs.filter((l) => l.isoCode !== 'fr').length > 0 && (
                <div className="border-t border-slate-200 pt-3">
                  <div className="font-semibold text-slate-700 mb-2">Traductions (langues actives)</div>
                  <div className="space-y-2">
                    {activeLangs
                      .filter((l) => l.isoCode !== 'fr')
                      .slice(0, 6)
                      .map((l) => (
                        <div key={l.isoCode} className="grid grid-cols-5 gap-2 items-center">
                          <span className="font-mono text-[11px] uppercase text-slate-500">{l.isoCode}</span>
                          <input
                            type="text"
                            placeholder={`Nom (${l.name})`}
                            value={featureModal.translations[l.isoCode]?.name || ''}
                            onChange={(e) =>
                              setFeatureModal({
                                ...featureModal,
                                translations: {
                                  ...featureModal.translations,
                                  [l.isoCode]: {
                                    name: e.target.value,
                                    publicName: featureModal.translations[l.isoCode]?.publicName || e.target.value,
                                  },
                                },
                              })
                            }
                            className="col-span-2 px-2.5 py-1.5 border border-slate-300 rounded"
                          />
                          <input
                            type="text"
                            placeholder="Nom public"
                            value={featureModal.translations[l.isoCode]?.publicName || ''}
                            onChange={(e) =>
                              setFeatureModal({
                                ...featureModal,
                                translations: {
                                  ...featureModal.translations,
                                  [l.isoCode]: {
                                    name: featureModal.translations[l.isoCode]?.name || '',
                                    publicName: e.target.value,
                                  },
                                },
                              })
                            }
                            className="col-span-2 px-2.5 py-1.5 border border-slate-300 rounded"
                          />
                        </div>
                      ))}
                  </div>
                </div>
              )}
              <label className="flex items-center gap-2 pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={featureModal.isActive}
                  onChange={(e) => setFeatureModal({ ...featureModal, isActive: e.target.checked })}
                />
                <span className="font-medium text-slate-700">Caractéristique active</span>
              </label>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button type="button" onClick={() => setFeatureModal(null)} className="px-3 py-1.5 text-xs border border-slate-300 rounded-md bg-white cursor-pointer">
                Annuler
              </button>
              <button
                type="button"
                onClick={saveFeature}
                disabled={busy}
                className="px-4 py-1.5 text-xs font-semibold bg-[#1D4ED8] text-white rounded-md hover:bg-blue-700 flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                Enregistrer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Feature Value Modal */}
      {valueModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl border border-slate-200 w-full max-w-md overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <h3 className="text-sm font-bold text-slate-900">
                {valueModal.id ? 'Modifier la valeur prédéfinie' : 'Nouvelle valeur prédéfinie'}
              </h3>
              <button type="button" onClick={() => setValueModal(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs max-h-[75vh] overflow-y-auto">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Valeur (FR) *</label>
                <input
                  type="text"
                  value={valueModal.value}
                  onChange={(e) => setValueModal({ ...valueModal, value: e.target.value })}
                  placeholder="ex: Aluminium anodisé, France, USB-C, IP67..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Ordre</label>
                <input
                  type="number"
                  value={valueModal.sortOrder}
                  onChange={(e) => setValueModal({ ...valueModal, sortOrder: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                />
              </div>
              {activeLangs.filter((l) => l.isoCode !== 'fr').length > 0 && (
                <div className="border-t border-slate-200 pt-3">
                  <div className="font-semibold text-slate-700 mb-2">Traductions</div>
                  <div className="space-y-1.5">
                    {activeLangs
                      .filter((l) => l.isoCode !== 'fr')
                      .slice(0, 6)
                      .map((l) => (
                        <div key={l.isoCode} className="flex items-center gap-2">
                          <span className="w-8 font-mono uppercase text-slate-500">{l.isoCode}</span>
                          <input
                            type="text"
                            value={valueModal.translations[l.isoCode] || ''}
                            onChange={(e) =>
                              setValueModal({
                                ...valueModal,
                                translations: { ...valueModal.translations, [l.isoCode]: e.target.value },
                              })
                            }
                            placeholder={l.name}
                            className="flex-1 px-2.5 py-1.5 border border-slate-300 rounded"
                          />
                        </div>
                      ))}
                  </div>
                </div>
              )}
              <label className="flex items-center gap-2 pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={valueModal.isActive}
                  onChange={(e) => setValueModal({ ...valueModal, isActive: e.target.checked })}
                />
                <span className="font-medium text-slate-700">Valeur active</span>
              </label>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button type="button" onClick={() => setValueModal(null)} className="px-3 py-1.5 text-xs border border-slate-300 rounded-md bg-white cursor-pointer">
                Annuler
              </button>
              <button
                type="button"
                onClick={saveValue}
                disabled={busy}
                className="px-4 py-1.5 text-xs font-semibold bg-emerald-600 text-white rounded-md hover:bg-emerald-700 flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                Enregistrer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
