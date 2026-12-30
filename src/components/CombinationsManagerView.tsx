import React, { useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../lib/api.ts';
import type { BootstrapData, AttributeGroup, AttributeValue, Product, ProductVariant } from '../types/erp.ts';
import { formatEur } from '../types/erp.ts';
import type { DeleteRequest } from './ConfirmDeleteModal.tsx';
import { AdminPaginationBar } from './AdminPaginationBar.tsx';
import { ListColumnsConfigModal } from './ListColumnsConfigModal.tsx';
import { SortableTh, useTableSort } from './SortableTableHeader.tsx';
import { resolveListColumns } from '../lib/listColumns.ts';
import { getActiveDropshipSuppliers } from '../lib/activeSuppliers.ts';
import {
  Plus,
  Pencil,
  Trash2,
  Palette,
  Layers,
  Search,
  Check,
  X,
  Power,
  Save,
  SlidersHorizontal,
  RotateCcw,
  Package,
  ListChecks,
  Edit3,
} from 'lucide-react';
import { FeaturesManagerTab } from './FeaturesManagerTab.tsx';
import { HighlightText } from './HighlightText.tsx';

interface Props {
  data: BootstrapData;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  requestDelete: (req: DeleteRequest) => void;
  canWrite: boolean;
  canDelete: boolean;
  onEditProduct?: (productId: number) => void;
  onFilterProducts?: (searchTerm: string) => void;
}

const GROUP_TYPE_LABELS: Record<AttributeGroup['groupType'], string> = {
  select: 'Liste déroulante',
  color: 'Nuancier couleur (hex)',
  radio: 'Boutons radio / tuiles',
};

interface FlattenedVariantRow {
  uid: string;
  product: Product;
  variant: ProductVariant;
  categoryName: string;
  supplierName: string;
  attrSummary: string;
  totalStock: number;
  netVirtual: number;
}

export function CombinationsManagerView({
  data,
  onRefresh,
  onToast,
  requestDelete,
  canWrite,
  canDelete,
  onEditProduct,
  onFilterProducts,
}: Props) {
  const groups = data.attributeGroups || [];
  const features = data.productFeatures || [];
  const activeLangs = data.languages.filter((l) => l.isActive);
  const activeDropshipSuppliers = useMemo(() => getActiveDropshipSuppliers(data.suppliers, data.modules), [data.suppliers, data.modules]);
  const categoryMap = useMemo(() => new Map(data.categories.map((c) => [c.id, c])), [data.categories]);
  const supplierMap = useMemo(() => new Map(data.suppliers.map((s) => [s.id, s])), [data.suppliers]);

  const [subTab, setSubTab] = useState<'attributes' | 'features' | 'variants'>('attributes');
  const [showColumnsModal, setShowColumnsModal] = useState(false);

  // Filtres Attributs & Groupes
  const [rayonFilter, setRayonFilter] = useState<string>('all');
  const [groupTypeFilter, setGroupTypeFilter] = useState<'all' | AttributeGroup['groupType']>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [valuesFilter, setValuesFilter] = useState<'all' | 'with_values' | 'empty'>('all');
  const [usageFilter, setUsageFilter] = useState<'all' | 'used' | 'unused'>('all');
  const [search, setSearch] = useState('');
  const [attrPage, setAttrPage] = useState(1);
  const [attrPageSize, setAttrPageSize] = useState(50);

  // Modale Valeurs d'un groupe
  const [valuesModalGroupId, setValuesModalGroupId] = useState<number | null>(null);
  const [valSearch, setValSearch] = useState('');
  const [valPage, setValPage] = useState(1);
  const [valPageSize, setValPageSize] = useState(50);

  // Filtres Déclinaisons Produits
  const [variantSearch, setVariantSearch] = useState('');
  const [variantCatFilter, setVariantCatFilter] = useState<string>('all');
  const [variantSupFilter, setVariantSupFilter] = useState<string>('all');
  const [variantStockFilter, setVariantStockFilter] = useState<
    'all' | 'in_stock' | 'out_of_stock' | 'internal_gt_0' | 'virtual_gt_0'
  >('all');
  const [variantMetaFilter, setVariantMetaFilter] = useState<
    'all' | 'active_only' | 'inactive_only' | 'missing_ean' | 'missing_mpn' | 'has_mpn'
  >('all');
  const [variantAttrGroupFilter, setVariantAttrGroupFilter] = useState<string>('all');
  const [variantPage, setVariantPage] = useState(1);
  const [variantPageSize, setVariantPageSize] = useState(50);

  const [busy, setBusy] = useState(false);

  // Group modal
  const [groupModal, setGroupModal] = useState<{
    id?: number;
    name: string;
    publicName: string;
    groupType: AttributeGroup['groupType'];
    sortOrder: number;
    isActive: boolean;
    translations: Record<string, { name: string; publicName: string }>;
  } | null>(null);

  // Value modal
  const [valueModal, setValueModal] = useState<{
    id?: number;
    groupId: number;
    name: string;
    colorHex: string;
    sortOrder: number;
    isActive: boolean;
    translations: Record<string, string>;
  } | null>(null);

  const flattenedVariants = useMemo<FlattenedVariantRow[]>(() => {
    const out: FlattenedVariantRow[] = [];
    for (const p of data.products) {
      if (p.isDraft) continue;
      const catName = p.categoryId ? categoryMap.get(p.categoryId)?.name || '—' : '—';
      const supName = p.defaultSupplierId ? supplierMap.get(p.defaultSupplierId)?.name || '—' : 'Interne';
      for (const v of p.variants || []) {
        const netV = Math.max(0, (v.virtualStock || 0) - (v.bufferStock || 0));
        const attrs = Object.entries(v.attributes || {})
          .map(([k, val]) => `${k}: ${val}`)
          .join(' · ');
        out.push({
          uid: `${p.id}-${v.id}`,
          product: p,
          variant: v,
          categoryName: catName,
          supplierName: supName,
          attrSummary: attrs || v.sku,
          totalStock: Math.max(0, v.internalStock || 0) + netV,
          netVirtual: netV,
        });
      }
    }
    return out;
  }, [data.products, categoryMap, supplierMap]);

  // Comptage d'usage de chaque groupe d'attributs dans les produits/variantes
  const groupUsageMap = useMemo(() => {
    const map = new Map<number, { products: number; variants: number }>();
    for (const g of groups) {
      const gNameLower = g.name.toLowerCase();
      const gPublicLower = g.publicName.toLowerCase();
      const valueNames = new Set((g.values || []).map((v) => v.name.toLowerCase()));
      const prodIds = new Set<number>();
      let variantCount = 0;

      for (const row of flattenedVariants) {
        const entries = Object.entries(row.variant.attributes || {});
        const matched = entries.some(([k, val]) => {
          const kl = k.toLowerCase();
          const vl = String(val).toLowerCase();
          return kl === gNameLower || kl === gPublicLower || (valueNames.size > 0 && valueNames.has(vl));
        });
        if (matched) {
          prodIds.add(row.product.id);
          variantCount += 1;
        }
      }
      map.set(g.id, { products: prodIds.size, variants: variantCount });
    }
    return map;
  }, [groups, flattenedVariants]);

  const filteredGroups = useMemo(() => {
    const q = search.trim().toLowerCase();
    return groups.filter((g) => {
      if (rayonFilter !== 'all' && String(g.id) !== rayonFilter) return false;
      if (groupTypeFilter !== 'all' && g.groupType !== groupTypeFilter) return false;
      if (statusFilter === 'active' && !g.isActive) return false;
      if (statusFilter === 'inactive' && g.isActive) return false;

      const valCount = g.values?.length || 0;
      if (valuesFilter === 'with_values' && valCount === 0) return false;
      if (valuesFilter === 'empty' && valCount > 0) return false;

      const usage = groupUsageMap.get(g.id) || { products: 0, variants: 0 };
      if (usageFilter === 'used' && usage.products === 0) return false;
      if (usageFilter === 'unused' && usage.products > 0) return false;

      if (!q) return true;
      const transText = Object.values(g.translations || {})
        .map((t) => `${t.name || ''} ${t.publicName || ''}`)
        .join(' ')
        .toLowerCase();
      return (
        g.name.toLowerCase().includes(q) ||
        g.publicName.toLowerCase().includes(q) ||
        transText.includes(q) ||
        (g.values || []).some((v) => v.name.toLowerCase().includes(q))
      );
    });
  }, [groups, search, rayonFilter, groupTypeFilter, statusFilter, valuesFilter, usageFilter, groupUsageMap]);

  useEffect(() => {
    setAttrPage(1);
  }, [search, rayonFilter, groupTypeFilter, statusFilter, valuesFilter, usageFilter]);

  const attrSort = useTableSort<AttributeGroup, string>(
    filteredGroups,
    useMemo(
      () => ({
        item_name: (g: AttributeGroup) => g.name,
        kind_display: (g: AttributeGroup) => g.groupType,
        values_preview: (g: AttributeGroup) => g.values?.length || 0,
        products_usage: (g: AttributeGroup) => groupUsageMap.get(g.id)?.products || 0,
        translations_info: (g: AttributeGroup) => Object.keys(g.translations || {}).length,
        sort_order: (g: AttributeGroup) => g.sortOrder,
        status: (g: AttributeGroup) => (g.isActive ? 1 : 0),
      }),
      [groupUsageMap]
    ),
    { key: 'sort_order', dir: 'asc' }
  );

  const paginatedGroups = useMemo(() => {
    const start = (attrPage - 1) * attrPageSize;
    return attrSort.sortedItems.slice(start, start + attrPageSize);
  }, [attrSort.sortedItems, attrPage, attrPageSize]);

  // Variants filtering & sorting
  const filteredVariants = useMemo(() => {
    const q = variantSearch.trim().toLowerCase();
    return flattenedVariants.filter((row) => {
      const { product: p, variant: v } = row;
      if (variantCatFilter !== 'all') {
        const matchCat =
          String(p.categoryId) === variantCatFilter ||
          String(p.subCategoryId) === variantCatFilter ||
          (p.categoryIds || []).some((cid) => String(cid) === variantCatFilter);
        if (!matchCat) return false;
      }
      if (variantSupFilter !== 'all') {
        const matchSup =
          String(p.defaultSupplierId ?? '') === variantSupFilter ||
          (p.supplierLinks || []).some((sl) => String(sl.supplierId) === variantSupFilter);
        if (!matchSup) return false;
      }
      if (variantStockFilter === 'in_stock' && row.totalStock <= 0) return false;
      if (variantStockFilter === 'out_of_stock' && row.totalStock > 0) return false;
      if (variantStockFilter === 'internal_gt_0' && (v.internalStock || 0) <= 0) return false;
      if (variantStockFilter === 'virtual_gt_0' && row.netVirtual <= 0) return false;

      if (variantMetaFilter === 'active_only' && (!v.isActive || !p.isActive)) return false;
      if (variantMetaFilter === 'inactive_only' && v.isActive && p.isActive) return false;
      if (variantMetaFilter === 'missing_ean' && Boolean((v.ean13 || '').trim())) return false;
      if (variantMetaFilter === 'missing_mpn' && Boolean((v.manufacturerCode || '').trim())) return false;
      if (variantMetaFilter === 'has_mpn' && !Boolean((v.manufacturerCode || '').trim())) return false;

      if (variantAttrGroupFilter !== 'all') {
        const grp = groups.find((g) => String(g.id) === variantAttrGroupFilter);
        if (grp) {
          const gn = grp.name.toLowerCase();
          const gp = grp.publicName.toLowerCase();
          const gvals = new Set((grp.values || []).map((val) => val.name.toLowerCase()));
          const hasAttr = Object.entries(v.attributes || {}).some(
            ([k, val]) =>
              k.toLowerCase() === gn ||
              k.toLowerCase() === gp ||
              gvals.has(String(val).toLowerCase())
          );
          if (!hasAttr) return false;
        }
      }

      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.ean13 || '').toLowerCase().includes(q) ||
        (p.supplierSku || '').toLowerCase().includes(q) ||
        (p.supplierEan13 || '').toLowerCase().includes(q) ||
        (p.supplierMpn || '').toLowerCase().includes(q) ||
        v.sku.toLowerCase().includes(q) ||
        (v.ean13 || '').toLowerCase().includes(q) ||
        (v.manufacturerCode || '').toLowerCase().includes(q) ||
        (v.supplierSku || '').toLowerCase().includes(q) ||
        (v.supplierEan13 || '').toLowerCase().includes(q) ||
        (v.supplierMpn || '').toLowerCase().includes(q) ||
        row.attrSummary.toLowerCase().includes(q)
      );
    });
  }, [
    flattenedVariants,
    variantSearch,
    variantCatFilter,
    variantSupFilter,
    variantStockFilter,
    variantMetaFilter,
    variantAttrGroupFilter,
    groups,
  ]);

  useEffect(() => {
    setVariantPage(1);
  }, [
    variantSearch,
    variantCatFilter,
    variantSupFilter,
    variantStockFilter,
    variantMetaFilter,
    variantAttrGroupFilter,
  ]);

  const variantSort = useTableSort<FlattenedVariantRow, string>(
    filteredVariants,
    useMemo(
      () => ({
        item_name: (r: FlattenedVariantRow) => `${r.product.name} ${r.variant.sku}`,
        kind_display: (r: FlattenedVariantRow) => r.attrSummary,
        values_preview: (r: FlattenedVariantRow) => `${r.categoryName} ${r.supplierName}`,
        products_usage: (r: FlattenedVariantRow) => r.totalStock,
        translations_info: (r: FlattenedVariantRow) => r.variant.ean13 || '',
        sort_order: (r: FlattenedVariantRow) => r.variant.salePriceTtc ?? r.product.salePriceTtc,
        status: (r: FlattenedVariantRow) => (r.variant.isActive && r.product.isActive ? 1 : 0),
      }),
      []
    ),
    { key: 'item_name', dir: 'asc' }
  );

  const paginatedVariants = useMemo(() => {
    const start = (variantPage - 1) * variantPageSize;
    return variantSort.sortedItems.slice(start, start + variantPageSize);
  }, [variantSort.sortedItems, variantPage, variantPageSize]);

  const activeCols = useMemo(
    () =>
      resolveListColumns('combinations', data.company?.adminUiConfig?.listColumnsConfig).filter(
        (c) => c.visible
      ),
    [data.company?.adminUiConfig?.listColumnsConfig]
  );

  const totalValues = useMemo(
    () => groups.reduce((sum, g) => sum + (g.values?.length || 0), 0),
    [groups]
  );

  const drawerGroup = useMemo(
    () => groups.find((g) => g.id === valuesModalGroupId) || null,
    [groups, valuesModalGroupId]
  );

  const valueModalGroup = useMemo(
    () => (valueModal ? groups.find((g) => g.id === valueModal.groupId) || null : null),
    [groups, valueModal]
  );

  const filteredDrawerValues = useMemo(() => {
    if (!drawerGroup) return [];
    const q = valSearch.trim().toLowerCase();
    const list = drawerGroup.values || [];
    if (!q) return list;
    return list.filter(
      (v) =>
        v.name.toLowerCase().includes(q) ||
        (v.colorHex || '').toLowerCase().includes(q) ||
        Object.values(v.translations || {}).some((t) => String(t).toLowerCase().includes(q))
    );
  }, [drawerGroup, valSearch]);

  const paginatedDrawerValues = useMemo(() => {
    const start = (valPage - 1) * valPageSize;
    return filteredDrawerValues.slice(start, start + valPageSize);
  }, [filteredDrawerValues, valPage, valPageSize]);

  const hasAttrFilters =
    search.trim() !== '' ||
    rayonFilter !== 'all' ||
    groupTypeFilter !== 'all' ||
    statusFilter !== 'all' ||
    valuesFilter !== 'all' ||
    usageFilter !== 'all';

  const resetAttrFilters = () => {
    setSearch('');
    setRayonFilter('all');
    setGroupTypeFilter('all');
    setStatusFilter('all');
    setValuesFilter('all');
    setUsageFilter('all');
  };

  const hasVariantFilters =
    variantSearch.trim() !== '' ||
    variantCatFilter !== 'all' ||
    variantSupFilter !== 'all' ||
    variantStockFilter !== 'all' ||
    variantMetaFilter !== 'all' ||
    variantAttrGroupFilter !== 'all';

  const resetVariantFilters = () => {
    setVariantSearch('');
    setVariantCatFilter('all');
    setVariantSupFilter('all');
    setVariantStockFilter('all');
    setVariantMetaFilter('all');
    setVariantAttrGroupFilter('all');
  };

  const saveGroup = async () => {
    if (!groupModal || !groupModal.name.trim()) {
      onToast('Le nom du groupe d’attributs est requis.', 'error');
      return;
    }
    setBusy(true);
    try {
      const payload = {
        name: groupModal.name.trim(),
        publicName: groupModal.publicName.trim() || groupModal.name.trim(),
        groupType: groupModal.groupType,
        isColorGroup: groupModal.groupType === 'color',
        sortOrder: Number(groupModal.sortOrder || 0),
        isActive: groupModal.isActive,
        translations: groupModal.translations,
      };
      if (groupModal.id) {
        await apiFetch(`/api/attributes/groups/${groupModal.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        onToast('Groupe d’attributs mis à jour.');
      } else {
        const created = await apiFetch<AttributeGroup>('/api/attributes/groups', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setValuesModalGroupId(created.id);
        onToast('Nouveau groupe d’attributs créé.');
      }
      setGroupModal(null);
      await onRefresh();
    } catch (e: unknown) {
      onToast(e instanceof Error ? e.message : 'Erreur sauvegarde groupe.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const toggleGroup = async (g: AttributeGroup) => {
    if (!canWrite) return onToast('Droits insuffisants.', 'error');
    try {
      await apiFetch(`/api/attributes/groups/${g.id}`, {
        method: 'PUT',
        body: JSON.stringify({ isActive: !g.isActive }),
      });
      await onRefresh();
      onToast(`Groupe « ${g.name} » ${!g.isActive ? 'activé' : 'désactivé'}.`);
    } catch (e: unknown) {
      onToast(e instanceof Error ? e.message : 'Erreur.', 'error');
    }
  };

  const saveValue = async () => {
    if (!valueModal || !valueModal.name.trim()) {
      onToast('Le nom de la valeur est requis.', 'error');
      return;
    }
    setBusy(true);
    try {
      const payload = {
        groupId: valueModal.groupId,
        name: valueModal.name.trim(),
        colorHex: valueModal.colorHex,
        sortOrder: Number(valueModal.sortOrder || 0),
        isActive: valueModal.isActive,
        translations: valueModal.translations,
      };
      if (valueModal.id) {
        await apiFetch(`/api/attributes/values/${valueModal.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        onToast('Valeur mise à jour.');
      } else {
        await apiFetch('/api/attributes/values', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onToast('Valeur ajoutée au groupe.');
      }
      setValueModal(null);
      await onRefresh();
    } catch (e: unknown) {
      onToast(e instanceof Error ? e.message : 'Erreur sauvegarde valeur.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const toggleValue = async (v: AttributeValue) => {
    if (!canWrite) return onToast('Droits insuffisants.', 'error');
    try {
      await apiFetch(`/api/attributes/values/${v.id}`, {
        method: 'PUT',
        body: JSON.stringify({ isActive: !v.isActive }),
      });
      await onRefresh();
    } catch (e: unknown) {
      onToast(e instanceof Error ? e.message : 'Erreur.', 'error');
    }
  };

  const openGroupEdit = (g: AttributeGroup) => {
    setGroupModal({
      id: g.id,
      name: g.name,
      publicName: g.publicName,
      groupType: g.groupType,
      sortOrder: g.sortOrder,
      isActive: g.isActive,
      translations: g.translations || {},
    });
  };

  const handleGroupCellAction = (action: string, g: AttributeGroup) => {
    if (action === 'none') return;
    if (action === 'open_combination_modal') {
      openGroupEdit(g);
    } else if (action === 'copy_value') {
      navigator.clipboard?.writeText(g.name);
      onToast(`Groupe copié : ${g.name}`);
    } else if (action === 'filter_by_value') {
      setGroupTypeFilter(g.groupType);
    } else if (action === 'go_to_products_filtered') {
      setVariantAttrGroupFilter(String(g.id));
      setSubTab('variants');
    }
  };

  return (
    <div className="space-y-4">
      {/* Sous-onglets : Attributs & Groupes | Caractéristiques | Variantes / Déclinaisons Produits */}
      <div className="bg-white border border-slate-200 rounded-lg p-1.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSubTab('attributes')}
            className={`px-3.5 py-2 rounded-md text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition ${
              subTab === 'attributes'
                ? 'bg-[#1D4ED8] text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Attributs &amp; Groupes</span>
            <span
              className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                subTab === 'attributes' ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700'
              }`}
            >
              {groups.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('features')}
            className={`px-3.5 py-2 rounded-md text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition ${
              subTab === 'features'
                ? 'bg-[#1D4ED8] text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Caractéristiques</span>
            <span
              className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                subTab === 'features' ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700'
              }`}
            >
              {features.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('variants')}
            className={`px-3.5 py-2 rounded-md text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition ${
              subTab === 'variants'
                ? 'bg-[#1D4ED8] text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <Package className="w-3.5 h-3.5" />
            <span>Variantes / Déclinaisons Produits</span>
            <span
              className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                subTab === 'variants' ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700'
              }`}
            >
              {flattenedVariants.length}
            </span>
          </button>
        </div>
        <div className="text-[11px] text-slate-500 px-2 hidden lg:block">
          {subTab === 'attributes' && 'Groupes d’attributs & valeurs pour créer vos déclinaisons (Couleur, Taille, Capacité…)'}
          {subTab === 'features' && 'Caractéristiques techniques fixes du produit (Matière, Origine, Puissance…)'}
          {subTab === 'variants' && 'Vue consolidée de toutes les déclinaisons produits avec stock, SKU, EAN-13 et fournisseur'}
        </div>
      </div>

      {subTab === 'features' ? (
        <FeaturesManagerTab
          data={data}
          onRefresh={onRefresh}
          onToast={onToast}
          requestDelete={requestDelete}
          canWrite={canWrite}
          canDelete={canDelete}
          onOpenColumnsModal={() => setShowColumnsModal(true)}
          onFilterProducts={onFilterProducts}
        />
      ) : subTab === 'variants' ? (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="p-4 border-b border-slate-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Package className="w-4 h-4 text-[#1D4ED8]" />
                  <span>Toutes les variantes &amp; déclinaisons produits ({flattenedVariants.length})</span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Filtrez vos déclinaisons par attribut, catégorie, fournisseur, niveau de stock, EAN ou photo manquante.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowColumnsModal(true)}
                className="px-3 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Colonnes &amp; Liens</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative flex-1 min-w-[230px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={variantSearch}
                  onChange={(e) => setVariantSearch(e.target.value)}
                  placeholder="Rechercher produit, SKU variante, EAN-13, MPN ou valeur d'attribut..."
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <select
                value={variantAttrGroupFilter}
                onChange={(e) => setVariantAttrGroupFilter(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white text-slate-700"
              >
                <option value="all">Tous groupes d’attributs</option>
                {groups.map((g) => (
                  <option key={g.id} value={String(g.id)}>
                    Attribut : {g.name}
                  </option>
                ))}
              </select>
              <select
                value={variantCatFilter}
                onChange={(e) => setVariantCatFilter(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white text-slate-700"
              >
                <option value="all">Toutes catégories</option>
                {data.categories.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.parentId ? `↳ ${c.name}` : c.name}
                  </option>
                ))}
              </select>
              <select
                value={variantSupFilter}
                onChange={(e) => setVariantSupFilter(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white text-slate-700"
              >
                <option value="all">Tous fournisseurs</option>
                {activeDropshipSuppliers.map((sup) => (
                  <option key={sup.id} value={String(sup.id)}>
                    {sup.name}
                  </option>
                ))}
              </select>
              <select
                value={variantStockFilter}
                onChange={(e) => setVariantStockFilter(e.target.value as any)}
                className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white text-slate-700"
              >
                <option value="all">Tous niveaux de stock</option>
                <option value="in_stock">En stock (&gt; 0)</option>
                <option value="out_of_stock">En rupture (0)</option>
                <option value="internal_gt_0">Stock interne &gt; 0</option>
                <option value="virtual_gt_0">Stock fournisseur &gt; 0</option>
              </select>
              <select
                value={variantMetaFilter}
                onChange={(e) => setVariantMetaFilter(e.target.value as any)}
                className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white text-slate-700"
              >
                <option value="all">Tous états &amp; codes</option>
                <option value="active_only">Actives uniquement</option>
                <option value="inactive_only">Désactivées uniquement</option>
                <option value="missing_ean">Sans EAN-13</option>
                <option value="missing_mpn">Sans code fabricant (MPN)</option>
                <option value="has_mpn">Avec code fabricant (MPN)</option>
              </select>
              {hasVariantFilters && (
                <button
                  type="button"
                  onClick={resetVariantFilters}
                  className="px-3 py-2 border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Réinitialiser</span>
                </button>
              )}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                  {activeCols.map((col) => {
                    const labelMap: Record<string, string> = {
                      item_name: 'Produit & SKU variante',
                      kind_display: 'Combinaison / Attributs',
                      values_preview: 'Catégorie & Fournisseur',
                      products_usage: 'Stocks (Int / Virt)',
                      translations_info: 'EAN-13 & MPN',
                      sort_order: 'Prix TTC',
                      status: 'Statut',
                    };
                    const label = col.customLabel?.trim() || labelMap[col.id] || col.def.label;
                    const align =
                      col.id === 'products_usage' || col.id === 'sort_order' || col.id === 'status'
                        ? 'center'
                        : 'left';
                    return (
                      <SortableTh
                        key={col.id}
                        label={label}
                        sortKey={col.id}
                        sort={variantSort.sort}
                        onSort={variantSort.toggleSort}
                        align={align}
                        className="py-2.5 px-4"
                      />
                    );
                  })}
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {paginatedVariants.length === 0 ? (
                  <tr>
                    <td colSpan={activeCols.length + 1} className="py-10 text-center text-slate-400 text-xs">
                      Aucune déclinaison produit ne correspond aux filtres sélectionnés.
                    </td>
                  </tr>
                ) : (
                  paginatedVariants.map((row) => {
                    const { product: p, variant: v } = row;
                    const priceTtc = v.salePriceTtc ?? p.salePriceTtc;
                    const thumb = p.images?.find((img) => img.isCover)?.url || p.images?.[0]?.url || '';
                    return (
                      <tr key={row.uid} className="hover:bg-slate-50">
                        {activeCols.map((col) => {
                          const detailed = col.detailLevel === 'detailed';
                          if (col.id === 'item_name') {
                            return (
                              <td key={col.id} className="py-3 px-4">
                                <div className="flex items-center gap-3 min-w-[220px]">
                                  {thumb ? (
                                    <img
                                      src={thumb}
                                      alt={v.sku}
                                      referrerPolicy="no-referrer"
                                      className="w-10 h-10 rounded object-cover border border-slate-200 shrink-0 bg-slate-50"
                                    />
                                  ) : (
                                    <div className="w-10 h-10 rounded bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 shrink-0">
                                      <Package className="w-4 h-4" />
                                    </div>
                                  )}
                                  <div className="min-w-0">
                                    <button
                                      type="button"
                                      onClick={() => onEditProduct?.(p.id)}
                                      className="font-semibold text-slate-900 hover:text-blue-700 text-left line-clamp-1 cursor-pointer"
                                    >
                                      <HighlightText text={p.name} query={variantSearch} />
                                    </button>
                                    {detailed && (
                                      <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                                        Var: <span className="font-semibold text-slate-700"><HighlightText text={v.sku} query={variantSearch} /></span> · Parent: <HighlightText text={p.sku} query={variantSearch} />
                                      </div>
                                    )}
                                    {variantSearch.trim() && (() => {
                                      const ql = variantSearch.trim().toLowerCase();
                                      const supHits: Array<{ label: string; value: string }> = [];
                                      if (v.supplierSku && v.supplierSku.toLowerCase().includes(ql)) supHits.push({ label: 'SKU Fourn.', value: v.supplierSku });
                                      if (v.supplierEan13 && v.supplierEan13.toLowerCase().includes(ql)) supHits.push({ label: 'EAN Fourn.', value: v.supplierEan13 });
                                      if (v.supplierMpn && v.supplierMpn.toLowerCase().includes(ql)) supHits.push({ label: 'MPN Fourn.', value: v.supplierMpn });
                                      if (supHits.length === 0) return null;
                                      return (
                                        <div className="flex flex-wrap gap-1 mt-0.5">
                                          {supHits.map((h, hi) => (
                                            <span key={hi} className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded bg-yellow-100 border border-yellow-300 text-[9px] font-mono text-slate-800">
                                              {h.label}: <HighlightText text={h.value} query={variantSearch} />
                                            </span>
                                          ))}
                                        </div>
                                      );
                                    })()}
                                  </div>
                                </div>
                              </td>
                            );
                          }
                          if (col.id === 'kind_display') {
                            return (
                              <td key={col.id} className="py-3 px-4 text-xs">
                                <div className="flex flex-wrap gap-1">
                                  {Object.entries(v.attributes || {}).map(([k, val]) => (
                                    <span
                                      key={k}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200 text-[11px] font-medium"
                                    >
                                      <span className="text-blue-500">{k}:</span>
                                      <span>{val}</span>
                                    </span>
                                  ))}
                                </div>
                              </td>
                            );
                          }
                          if (col.id === 'values_preview') {
                            return (
                              <td key={col.id} className="py-3 px-4 text-xs">
                                <div className="font-medium text-slate-800">{row.categoryName}</div>
                                {detailed && <div className="text-[11px] text-slate-500">{row.supplierName}</div>}
                              </td>
                            );
                          }
                          if (col.id === 'products_usage') {
                            return (
                              <td key={col.id} className="py-3 px-4 text-center text-xs font-mono">
                                <span
                                  className={`px-2 py-0.5 rounded font-semibold ${
                                    row.totalStock > 0
                                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                      : 'bg-red-50 text-red-700 border border-red-200'
                                  }`}
                                >
                                  {row.totalStock} disp.
                                </span>
                                {detailed && (
                                  <div className="text-[10px] text-slate-500 mt-0.5">
                                    Int: {v.internalStock || 0} | Virt: {row.netVirtual}
                                  </div>
                                )}
                              </td>
                            );
                          }
                          if (col.id === 'translations_info') {
                            return (
                              <td key={col.id} className="py-3 px-4 text-xs font-mono text-slate-600">
                                <div>{v.ean13 || <span className="text-amber-600">Sans EAN</span>}</div>
                                {detailed && v.manufacturerCode && <div className="text-[10px] text-slate-400">MPN: {v.manufacturerCode}</div>}
                              </td>
                            );
                          }
                          if (col.id === 'sort_order') {
                            return (
                              <td key={col.id} className="py-3 px-4 text-center font-mono text-xs font-semibold text-slate-800 tabular-nums">
                                {formatEur(priceTtc)}
                              </td>
                            );
                          }
                          if (col.id === 'status') {
                            const isAct = v.isActive && p.isActive;
                            return (
                              <td key={col.id} className="py-3 px-4 text-center">
                                <span
                                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium border ${
                                    isAct
                                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                      : 'bg-slate-100 text-slate-500 border-slate-200'
                                  }`}
                                >
                                  {isAct ? 'Active' : 'Inactive'}
                                </span>
                              </td>
                            );
                          }
                          return <td key={col.id} className="py-3 px-4 text-xs text-slate-400">—</td>;
                        })}
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          {onEditProduct && (
                            <button
                              type="button"
                              onClick={() => onEditProduct(p.id)}
                              className="px-2.5 py-1 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>Ouvrir fiche</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <AdminPaginationBar
            totalItems={variantSort.sortedItems.length}
            page={variantPage}
            pageSize={variantPageSize}
            onPageChange={setVariantPage}
            onPageSizeChange={setVariantPageSize}
            pageSizeOptions={[50, 100, 250, 500, 1000]}
            itemLabel="déclinaisons"
          />
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          {/* Header + barre de filtres complète façon liste Produits */}
          <div className="p-4 border-b border-slate-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Layers className="w-4 h-4 text-[#1D4ED8]" />
                  <span>Groupes d’attributs ({groups.length}) · {totalValues} valeur(s)</span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Utilisables pour la création de produits avec déclinaisons, l’import dropshipping et le matching des marketplaces.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowColumnsModal(true)}
                  className="px-3 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>Colonnes &amp; Liens</span>
                </button>
                {canWrite && (
                  <button
                    type="button"
                    onClick={() =>
                      setGroupModal({
                        name: '',
                        publicName: '',
                        groupType: 'select',
                        sortOrder: (groups.length + 1) * 10,
                        isActive: true,
                        translations: {},
                      })
                    }
                    className="px-3.5 py-2 bg-[#1D4ED8] text-white text-xs font-semibold rounded-md hover:bg-blue-700 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Nouveau rayon / groupe</span>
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
                  placeholder="Rechercher rayon, nom public, valeur ou traduction..."
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <select
                value={rayonFilter}
                onChange={(e) => setRayonFilter(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white text-slate-700"
              >
                <option value="all">Tous les rayons ({groups.length})</option>
                {groups.map((g) => (
                  <option key={g.id} value={String(g.id)}>
                    {g.name} ({g.values?.length || 0})
                  </option>
                ))}
              </select>
              <select
                value={groupTypeFilter}
                onChange={(e) => setGroupTypeFilter(e.target.value as any)}
                className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white text-slate-700"
              >
                <option value="all">Tous types d’affichage</option>
                <option value="select">Liste déroulante</option>
                <option value="color">Nuancier couleur</option>
                <option value="radio">Boutons radio / tuiles</option>
              </select>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as any)}
                className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white text-slate-700"
              >
                <option value="all">Tous statuts</option>
                <option value="active">Actifs uniquement</option>
                <option value="inactive">Désactivés uniquement</option>
              </select>
              <select
                value={valuesFilter}
                onChange={(e) => setValuesFilter(e.target.value as any)}
                className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white text-slate-700"
              >
                <option value="all">Valeurs (toutes)</option>
                <option value="with_values">Avec valeurs (&gt; 0)</option>
                <option value="empty">Vides (0 valeur)</option>
              </select>
              <select
                value={usageFilter}
                onChange={(e) => setUsageFilter(e.target.value as any)}
                className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white text-slate-700"
              >
                <option value="all">Usage produits (tous)</option>
                <option value="used">Utilisés sur produits</option>
                <option value="unused">Non utilisés</option>
              </select>
              {hasAttrFilters && (
                <button
                  type="button"
                  onClick={resetAttrFilters}
                  className="px-3 py-2 border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Réinitialiser</span>
                </button>
              )}
            </div>
          </div>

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
                        sort={attrSort.sort}
                        onSort={attrSort.toggleSort}
                        align={align}
                        className="py-2.5 px-4"
                      />
                    );
                  })}
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {paginatedGroups.length === 0 ? (
                  <tr>
                    <td colSpan={activeCols.length + 1} className="py-10 text-center text-slate-400 text-xs">
                      Aucun groupe d’attributs ne correspond aux filtres sélectionnés.
                    </td>
                  </tr>
                ) : (
                  paginatedGroups.map((g) => {
                    const vals = g.values || [];
                    const usage = groupUsageMap.get(g.id) || { products: 0, variants: 0 };
                    const transEntries = Object.entries(g.translations || {}).filter(([, t]) =>
                      Boolean(t?.name || t?.publicName)
                    );

                    return (
                      <tr key={g.id} className="hover:bg-slate-50">
                        {activeCols.map((col) => {
                          const detailed = col.detailLevel === 'detailed';
                          if (col.id === 'item_name') {
                            return (
                              <td key={col.id} className="py-3 px-4">
                                <button
                                  type="button"
                                  onClick={() => handleGroupCellAction(col.clickAction, g)}
                                  className={`text-left ${col.clickAction !== 'none' ? 'hover:text-blue-700 cursor-pointer' : ''}`}
                                >
                                  <div className="flex items-center gap-2">
                                    {g.isColorGroup && <Palette className="w-3.5 h-3.5 text-pink-600 shrink-0" />}
                                    <span className={`font-semibold ${g.isActive ? 'text-slate-900' : 'text-slate-400 line-through'}`}>
                                      {g.name}
                                    </span>
                                  </div>
                                  {detailed && (
                                    <div className="text-[11px] text-slate-500 mt-0.5">
                                      Public : <span className="font-medium text-slate-700">{g.publicName}</span>
                                    </div>
                                  )}
                                </button>
                              </td>
                            );
                          }
                          if (col.id === 'kind_display') {
                            return (
                              <td key={col.id} className="py-3 px-4 text-xs">
                                <button
                                  type="button"
                                  onClick={() => handleGroupCellAction(col.clickAction, g)}
                                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border font-medium ${
                                    g.groupType === 'color'
                                      ? 'bg-pink-50 text-pink-700 border-pink-200'
                                      : g.groupType === 'radio'
                                        ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                                        : 'bg-slate-50 text-slate-700 border-slate-200'
                                  } ${col.clickAction !== 'none' ? 'cursor-pointer hover:opacity-80' : ''}`}
                                >
                                  {GROUP_TYPE_LABELS[g.groupType]}
                                </button>
                              </td>
                            );
                          }
                          if (col.id === 'values_preview') {
                            return (
                              <td key={col.id} className="py-3 px-4 text-xs">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setValuesModalGroupId(g.id);
                                    setValSearch('');
                                    setValPage(1);
                                  }}
                                  className="text-left group cursor-pointer"
                                  title="Cliquer pour gérer toutes les valeurs de ce groupe"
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
                                          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] border ${
                                            v.isActive
                                              ? 'bg-slate-50 text-slate-700 border-slate-200'
                                              : 'bg-slate-100 text-slate-400 border-slate-200 line-through'
                                          }`}
                                        >
                                          {g.isColorGroup && v.colorHex && (
                                            <span
                                              className="w-2.5 h-2.5 rounded-full border border-slate-300 shrink-0"
                                              style={{ backgroundColor: v.colorHex }}
                                            />
                                          )}
                                          <span>{v.name}</span>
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
                              <td key={col.id} className="py-3 px-4 text-center text-xs font-mono">
                                {usage.products > 0 ? (
                                  <button
                                    type="button"
                                    onClick={() => handleGroupCellAction('go_to_products_filtered', g)}
                                    className="inline-flex flex-col items-center cursor-pointer hover:opacity-80"
                                    title="Voir les déclinaisons produits associées"
                                  >
                                    <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 font-semibold">
                                      {usage.products} prod.
                                    </span>
                                    {detailed && (
                                      <span className="text-[10px] text-slate-400 font-sans mt-0.5">
                                        {usage.variants} déclinaison(s)
                                      </span>
                                    )}
                                  </button>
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
                                {g.sortOrder}
                              </td>
                            );
                          }
                          if (col.id === 'status') {
                            return (
                              <td key={col.id} className="py-3 px-4 text-center">
                                <button
                                  type="button"
                                  disabled={!canWrite}
                                  onClick={() => toggleGroup(g)}
                                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium cursor-pointer disabled:opacity-50 ${
                                    g.isActive
                                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                      : 'bg-slate-100 text-slate-500 border border-slate-200'
                                  }`}
                                >
                                  <Power className="w-3 h-3" />
                                  {g.isActive ? 'Actif' : 'Désactivé'}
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
                                    groupId: g.id,
                                    name: '',
                                    colorHex: g.isColorGroup ? '#1D4ED8' : '',
                                    sortOrder: ((g.values?.length || 0) + 1) * 10,
                                    isActive: true,
                                    translations: {},
                                  })
                                }
                                className="px-2 py-1 text-[11px] font-semibold bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded cursor-pointer"
                                title="Ajouter une valeur"
                              >
                                + Valeur
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setValuesModalGroupId(g.id);
                                setValSearch('');
                                setValPage(1);
                              }}
                              className="p-1.5 rounded text-blue-600 hover:bg-blue-50 cursor-pointer"
                              title={`Gérer les ${vals.length} valeur(s)`}
                            >
                              <ListChecks className="w-4 h-4" />
                            </button>
                            {canWrite && (
                              <button
                                type="button"
                                onClick={() => openGroupEdit(g)}
                                title="Modifier le groupe"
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
                                  title: 'Supprimer le groupe d’attributs',
                                  itemName: g.name,
                                  description: `Ce groupe et ses ${g.values?.length || 0} valeur(s) seront définitivement supprimés.`,
                                  canDelete,
                                  onConfirm: async () => {
                                    await apiFetch(`/api/attributes/groups/${g.id}`, { method: 'DELETE' });
                                    if (valuesModalGroupId === g.id) setValuesModalGroupId(null);
                                    await onRefresh();
                                    onToast('Groupe d’attributs supprimé.');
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
            totalItems={attrSort.sortedItems.length}
            page={attrPage}
            pageSize={attrPageSize}
            onPageChange={setAttrPage}
            onPageSizeChange={setAttrPageSize}
            pageSizeOptions={[50, 100, 250, 500, 1000]}
            itemLabel="groupes d'attributs"
          />
        </div>
      )}

      {/* Modale de gestion des valeurs d'un groupe d'attributs */}
      {drawerGroup && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl border border-slate-200 w-full max-w-4xl max-h-[88vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Valeurs de « {drawerGroup.name} » ({drawerGroup.values?.length || 0})
                </h3>
                <p className="text-xs text-slate-500">
                  Public : {drawerGroup.publicName} · Type : {GROUP_TYPE_LABELS[drawerGroup.groupType]}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {canWrite && (
                  <button
                    type="button"
                    onClick={() =>
                      setValueModal({
                        groupId: drawerGroup.id,
                        name: '',
                        colorHex: drawerGroup.isColorGroup ? '#0F172A' : '',
                        sortOrder: ((drawerGroup.values?.length || 0) + 1) * 10,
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
                  onClick={() => setValuesModalGroupId(null)}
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
                  value={valSearch}
                  onChange={(e) => {
                    setValSearch(e.target.value);
                    setValPage(1);
                  }}
                  placeholder="Filtrer les valeurs, hex couleur ou traductions..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-md"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 sticky top-0">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Ordre</th>
                    {drawerGroup.isColorGroup && <th className="px-3 py-2.5 font-semibold">Couleur</th>}
                    <th className="px-3 py-2.5 font-semibold">Nom (FR)</th>
                    <th className="px-3 py-2.5 font-semibold">Traductions</th>
                    <th className="px-3 py-2.5 font-semibold text-center">Actif</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {paginatedDrawerValues.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-slate-400">
                        Aucune valeur trouvée dans ce groupe.
                      </td>
                    </tr>
                  ) : (
                    paginatedDrawerValues.map((v) => (
                      <tr key={v.id} className="hover:bg-slate-50">
                        <td className="px-4 py-2.5 text-slate-500 font-mono">{v.sortOrder}</td>
                        {drawerGroup.isColorGroup && (
                          <td className="px-3 py-2.5">
                            <div className="flex items-center gap-2">
                              <span
                                className="w-5 h-5 rounded border border-slate-300 inline-block shrink-0"
                                style={{ backgroundColor: v.colorHex || '#E2E8F0' }}
                              />
                              <span className="font-mono text-[11px] text-slate-600">{v.colorHex || '—'}</span>
                            </div>
                          </td>
                        )}
                        <td className="px-3 py-2.5 font-semibold text-slate-900">{v.name}</td>
                        <td className="px-3 py-2.5 text-slate-500">
                          {Object.entries(v.translations || {})
                            .filter(([, val]) => Boolean(val))
                            .map(([iso, val]) => `${iso.toUpperCase()}: ${val}`)
                            .join(' · ') || '—'}
                        </td>
                        <td className="px-3 py-2.5 text-center">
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
                                    groupId: v.groupId,
                                    name: v.name,
                                    colorHex: v.colorHex || '',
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
                                  title: 'Supprimer la valeur d’attribut',
                                  itemName: v.name,
                                  description: 'Cette valeur ne sera plus proposée pour les nouvelles combinaisons.',
                                  canDelete,
                                  onConfirm: async () => {
                                    await apiFetch(`/api/attributes/values/${v.id}`, { method: 'DELETE' });
                                    await onRefresh();
                                    onToast('Valeur supprimée.');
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
              page={valPage}
              pageSize={valPageSize}
              onPageChange={setValPage}
              onPageSizeChange={setValPageSize}
              pageSizeOptions={[50, 100, 250, 500, 1000]}
              itemLabel="valeurs"
            />
          </div>
        </div>
      )}

      {/* Group Modal */}
      {groupModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl border border-slate-200 w-full max-w-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <h3 className="text-sm font-bold text-slate-900">
                {groupModal.id ? 'Modifier le groupe d’attributs' : 'Nouveau groupe d’attributs'}
              </h3>
              <button type="button" onClick={() => setGroupModal(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 max-h-[75vh] overflow-y-auto text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Nom interne (Back-office) *</label>
                  <input
                    type="text"
                    value={groupModal.name}
                    onChange={(e) => setGroupModal({ ...groupModal, name: e.target.value })}
                    placeholder="ex: Couleur, Modèle, Taille..."
                    className="w-full px-3 py-2 border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Nom public (Site vitrine) *</label>
                  <input
                    type="text"
                    value={groupModal.publicName}
                    onChange={(e) => setGroupModal({ ...groupModal, publicName: e.target.value })}
                    placeholder="ex: Choisissez votre couleur"
                    className="w-full px-3 py-2 border border-slate-300 rounded-md"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Type d’affichage</label>
                  <select
                    value={groupModal.groupType}
                    onChange={(e) =>
                      setGroupModal({ ...groupModal, groupType: e.target.value as AttributeGroup['groupType'] })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-md"
                  >
                    <option value="select">Liste déroulante</option>
                    <option value="color">Couleur (nuancier hex)</option>
                    <option value="radio">Boutons radio / tuiles</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Ordre d’affichage</label>
                  <input
                    type="number"
                    value={groupModal.sortOrder}
                    onChange={(e) => setGroupModal({ ...groupModal, sortOrder: Number(e.target.value) })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md"
                  />
                </div>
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
                            value={groupModal.translations[l.isoCode]?.name || ''}
                            onChange={(e) =>
                              setGroupModal({
                                ...groupModal,
                                translations: {
                                  ...groupModal.translations,
                                  [l.isoCode]: {
                                    name: e.target.value,
                                    publicName: groupModal.translations[l.isoCode]?.publicName || e.target.value,
                                  },
                                },
                              })
                            }
                            className="col-span-2 px-2.5 py-1.5 border border-slate-300 rounded"
                          />
                          <input
                            type="text"
                            placeholder="Nom public"
                            value={groupModal.translations[l.isoCode]?.publicName || ''}
                            onChange={(e) =>
                              setGroupModal({
                                ...groupModal,
                                translations: {
                                  ...groupModal.translations,
                                  [l.isoCode]: {
                                    name: groupModal.translations[l.isoCode]?.name || '',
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
                  checked={groupModal.isActive}
                  onChange={(e) => setGroupModal({ ...groupModal, isActive: e.target.checked })}
                />
                <span className="font-medium text-slate-700">Groupe actif</span>
              </label>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button type="button" onClick={() => setGroupModal(null)} className="px-3 py-1.5 text-xs border border-slate-300 rounded-md bg-white cursor-pointer">
                Annuler
              </button>
              <button
                type="button"
                onClick={saveGroup}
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

      {/* Value Modal */}
      {valueModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl border border-slate-200 w-full max-w-md overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <h3 className="text-sm font-bold text-slate-900">
                {valueModal.id ? 'Modifier la valeur' : 'Nouvelle valeur d’attribut'}
              </h3>
              <button type="button" onClick={() => setValueModal(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs max-h-[75vh] overflow-y-auto">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Nom de la valeur (FR) *</label>
                <input
                  type="text"
                  value={valueModal.name}
                  onChange={(e) => setValueModal({ ...valueModal, name: e.target.value })}
                  placeholder="ex: Noir Titane, XL, 256 Go, iPhone 16 Pro..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                />
              </div>
              {valueModalGroup?.isColorGroup && (
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Code couleur (Hex)</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={/^#[0-9A-Fa-f]{6}$/.test(valueModal.colorHex) ? valueModal.colorHex : '#1D4ED8'}
                      onChange={(e) => setValueModal({ ...valueModal, colorHex: e.target.value.toUpperCase() })}
                      className="w-10 h-9 border border-slate-300 rounded cursor-pointer"
                    />
                    <input
                      type="text"
                      value={valueModal.colorHex}
                      onChange={(e) => setValueModal({ ...valueModal, colorHex: e.target.value })}
                      placeholder="#1D4ED8"
                      className="flex-1 px-3 py-2 border border-slate-300 rounded-md font-mono"
                    />
                  </div>
                </div>
              )}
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

      <ListColumnsConfigModal
        isOpen={showColumnsModal}
        onClose={() => setShowColumnsModal(false)}
        initialListKey="combinations"
        data={data}
        onRefresh={onRefresh}
        onToast={onToast}
      />
    </div>
  );
}
