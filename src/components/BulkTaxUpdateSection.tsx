import React, { useMemo, useState } from 'react';
import { CheckCircle2, Layers, RefreshCw, Search, AlertTriangle } from 'lucide-react';
import { BootstrapData } from '../types/erp.ts';
import { apiFetch } from '../lib/api.ts';

interface BulkTaxUpdateSectionProps {
  data: BootstrapData;
  onRefresh: () => Promise<void>;
  onToast: (message: string) => void;
  canWrite: boolean;
}

type StatusFilter = 'all' | 'active' | 'inactive' | 'draft' | 'published';
type RecalcMode = 'keep_ttc' | 'keep_ht';

const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

export function BulkTaxUpdateSection({ data, onRefresh, onToast, canWrite }: BulkTaxUpdateSectionProps) {
  const [supplierId, setSupplierId] = useState<string>('');
  const [categoryId, setCategoryId] = useState<string>('');
  const [subCategoryId, setSubCategoryId] = useState<string>('');
  const [brandId, setBrandId] = useState<string>('');
  const [currentTaxFilter, setCurrentTaxFilter] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [search, setSearch] = useState<string>('');

  const defaultRule = data.taxRules.find((t) => t.isDefault && t.isActive) || data.taxRules[0];
  const [targetTaxRuleId, setTargetTaxRuleId] = useState<string>(defaultRule ? String(defaultRule.id) : '');
  const [recalcMode, setRecalcMode] = useState<RecalcMode>('keep_ttc');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const rootCategories = useMemo(
    () => data.categories.filter((c) => !c.parentId),
    [data.categories]
  );

  const subCategories = useMemo(() => {
    if (!categoryId) return data.categories.filter((c) => Boolean(c.parentId));
    return data.categories.filter((c) => String(c.parentId) === categoryId);
  }, [data.categories, categoryId]);

  const taxRuleById = useMemo(() => {
    const map = new Map<number, (typeof data.taxRules)[number]>();
    for (const t of data.taxRules) map.set(t.id, t);
    return map;
  }, [data.taxRules]);

  const targetRule = useMemo(
    () => data.taxRules.find((t) => String(t.id) === targetTaxRuleId) || null,
    [data.taxRules, targetTaxRuleId]
  );

  const matchedProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.products.filter((p) => {
      if (supplierId && String(p.defaultSupplierId || '') !== supplierId) return false;
      if (categoryId && String(p.categoryId || '') !== categoryId) return false;
      if (subCategoryId && String(p.subCategoryId || '') !== subCategoryId) return false;
      if (brandId && String(p.brandId || '') !== brandId) return false;
      if (currentTaxFilter === 'none') {
        if (p.taxRuleId !== null) return false;
      } else if (currentTaxFilter) {
        if (String(p.taxRuleId || '') !== currentTaxFilter) return false;
      }
      if (statusFilter === 'active' && (!p.isActive || p.isDraft)) return false;
      if (statusFilter === 'inactive' && (p.isActive || p.isDraft)) return false;
      if (statusFilter === 'draft' && !p.isDraft) return false;
      if (statusFilter === 'published' && p.isDraft) return false;
      if (q) {
        const hay = `${p.name} ${p.sku} ${p.ean13}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data.products, supplierId, categoryId, subCategoryId, brandId, currentTaxFilter, statusFilter, search]);

  const previewRows = matchedProducts.slice(0, 8);
  const targetFactor = targetRule ? 1 + (Number(targetRule.rate) || 0) / 100 : 1;

  const resetFilters = () => {
    setSupplierId('');
    setCategoryId('');
    setSubCategoryId('');
    setBrandId('');
    setCurrentTaxFilter('');
    setStatusFilter('all');
    setSearch('');
    setConfirming(false);
    setErrorMsg('');
  };

  const handleApplyBulk = async () => {
    if (!targetRule || matchedProducts.length === 0) return;
    setBusy(true);
    setErrorMsg('');
    try {
      const payload = {
        targetTaxRuleId: targetRule.id,
        recalcMode,
        filters: {
          supplierId: supplierId ? Number(supplierId) : null,
          categoryId: categoryId ? Number(categoryId) : null,
          subCategoryId: subCategoryId ? Number(subCategoryId) : null,
          brandId: brandId ? Number(brandId) : null,
          currentTaxRuleId:
            currentTaxFilter === 'none'
              ? 'none'
              : currentTaxFilter
              ? Number(currentTaxFilter)
              : null,
          status: statusFilter,
          search: search.trim() || undefined,
        },
      };
      const res = await apiFetch<{
        updatedCount: number;
        variantUpdatedCount: number;
      }>('/api/products/bulk-tax', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setConfirming(false);
      const vMsg =
        res.variantUpdatedCount > 0 ? ` et ${res.variantUpdatedCount} déclinaison(s)` : '';
      onToast(
        `TVA « ${targetRule.name} » (${targetRule.rate.toFixed(1)}%) appliquée à ${res.updatedCount} produit(s)${vMsg}.`
      );
      await onRefresh();
    } catch (e: any) {
      setErrorMsg(e?.message || 'Erreur lors de la mise à jour en lot de la TVA.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
        <div className="flex items-start gap-2.5">
          <div className="p-2 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200">
            <Layers className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Modification en masse de la TVA sur les produits existants
            </h3>
            <p className="text-xs text-slate-500">
              Filtrez vos fiches produits (fournisseur, catégorie, marque, statut, TVA actuelle…) puis appliquez un nouveau taux de TVA en un clic avec recalcul automatique HT / TTC et marges.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={resetFilters}
          className="text-xs font-medium text-slate-600 hover:text-slate-900 flex items-center gap-1 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Réinitialiser les filtres</span>
        </button>
      </div>

      {/* Filtres */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div>
          <label className="block text-[11px] font-medium text-slate-600 mb-1">Fournisseur</label>
          <select
            value={supplierId}
            onChange={(e) => {
              setSupplierId(e.target.value);
              setConfirming(false);
            }}
            className="w-full px-2.5 py-2 border border-slate-300 rounded-md text-xs bg-white"
          >
            <option value="">Tous les fournisseurs</option>
            {data.suppliers.map((s) => (
              <option key={s.id} value={String(s.id)}>
                {s.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-slate-600 mb-1">Catégorie</label>
          <select
            value={categoryId}
            onChange={(e) => {
              setCategoryId(e.target.value);
              setSubCategoryId('');
              setConfirming(false);
            }}
            className="w-full px-2.5 py-2 border border-slate-300 rounded-md text-xs bg-white"
          >
            <option value="">Toutes les catégories</option>
            {rootCategories.map((c) => (
              <option key={c.id} value={String(c.id)}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-slate-600 mb-1">Sous-catégorie</label>
          <select
            value={subCategoryId}
            onChange={(e) => {
              setSubCategoryId(e.target.value);
              setConfirming(false);
            }}
            className="w-full px-2.5 py-2 border border-slate-300 rounded-md text-xs bg-white"
          >
            <option value="">Toutes les sous-catégories</option>
            {subCategories.map((c) => (
              <option key={c.id} value={String(c.id)}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-slate-600 mb-1">Marque</label>
          <select
            value={brandId}
            onChange={(e) => {
              setBrandId(e.target.value);
              setConfirming(false);
            }}
            className="w-full px-2.5 py-2 border border-slate-300 rounded-md text-xs bg-white"
          >
            <option value="">Toutes les marques</option>
            {data.brands.map((b) => (
              <option key={b.id} value={String(b.id)}>
                {b.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-slate-600 mb-1">Statut du produit</label>
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as StatusFilter);
              setConfirming(false);
            }}
            className="w-full px-2.5 py-2 border border-slate-300 rounded-md text-xs bg-white"
          >
            <option value="all">Tous (actifs, inactifs & brouillons)</option>
            <option value="active">Actifs uniquement (hors brouillons)</option>
            <option value="inactive">Inactifs uniquement (hors brouillons)</option>
            <option value="draft">Brouillons uniquement</option>
            <option value="published">Hors brouillons (actifs + inactifs)</option>
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-slate-600 mb-1">Règle TVA actuelle</label>
          <select
            value={currentTaxFilter}
            onChange={(e) => {
              setCurrentTaxFilter(e.target.value);
              setConfirming(false);
            }}
            className="w-full px-2.5 py-2 border border-slate-300 rounded-md text-xs bg-white"
          >
            <option value="">Toutes les règles TVA</option>
            <option value="none">Aucune règle TVA affectée</option>
            {data.taxRules.map((t) => (
              <option key={t.id} value={String(t.id)}>
                {t.name} ({t.rate.toFixed(1)}%)
              </option>
            ))}
          </select>
        </div>

        <div className="sm:col-span-2">
          <label className="block text-[11px] font-medium text-slate-600 mb-1">
            Recherche rapide (nom, SKU, EAN-13)
          </label>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setConfirming(false);
              }}
              placeholder="Filtrer par nom de produit, SKU ou EAN…"
              className="w-full pl-8 pr-3 py-2 border border-slate-300 rounded-md text-xs"
            />
          </div>
        </div>
      </div>

      {/* Paramètres cible */}
      <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
        <div className="lg:col-span-4">
          <label className="block text-xs font-semibold text-slate-800 mb-1">
            Nouvelle règle de TVA à appliquer
          </label>
          <select
            value={targetTaxRuleId}
            onChange={(e) => {
              setTargetTaxRuleId(e.target.value);
              setConfirming(false);
            }}
            className="w-full px-3 py-2 border border-slate-300 rounded-md text-xs font-medium bg-white"
          >
            <option value="">— Choisir une règle TVA —</option>
            {data.taxRules.map((t) => (
              <option key={t.id} value={String(t.id)}>
                {t.name} — {t.rate.toFixed(1)}% ({t.countryIso}){!t.isActive ? ' [Inactive]' : ''}
              </option>
            ))}
          </select>
        </div>

        <div className="lg:col-span-5">
          <span className="block text-xs font-semibold text-slate-800 mb-1.5">
            Mode de recalcul des prix (produits & déclinaisons)
          </span>
          <div className="flex flex-wrap gap-3 text-xs">
            <label className="flex items-center gap-1.5 cursor-pointer bg-white border border-slate-200 rounded-md px-2.5 py-1.5">
              <input
                type="radio"
                name="bulkTaxRecalcMode"
                checked={recalcMode === 'keep_ttc'}
                onChange={() => setRecalcMode('keep_ttc')}
              />
              <span>Conserver le prix TTC (recalculer HT)</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer bg-white border border-slate-200 rounded-md px-2.5 py-1.5">
              <input
                type="radio"
                name="bulkTaxRecalcMode"
                checked={recalcMode === 'keep_ht'}
                onChange={() => setRecalcMode('keep_ht')}
              />
              <span>Conserver le prix HT (recalculer TTC)</span>
            </label>
          </div>
        </div>

        <div className="lg:col-span-3 flex flex-col items-stretch gap-1.5">
          <div className="text-[11px] font-medium text-slate-600 text-center lg:text-right">
            Produits ciblés :{' '}
            <span className="font-bold text-indigo-700">{matchedProducts.length}</span> / {data.products.length}
          </div>
          {canWrite && !confirming && (
            <button
              type="button"
              disabled={!targetRule || matchedProducts.length === 0 || busy}
              onClick={() => setConfirming(true)}
              className="px-3.5 py-2 bg-indigo-700 hover:bg-indigo-800 disabled:bg-slate-300 text-white text-xs font-semibold rounded-md cursor-pointer disabled:cursor-not-allowed"
            >
              Appliquer à {matchedProducts.length} produit(s)
            </button>
          )}
          {canWrite && confirming && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={busy}
                onClick={handleApplyBulk}
                className="flex-1 px-3 py-2 bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-300 text-white text-xs font-semibold rounded-md flex items-center justify-center gap-1 cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{busy ? 'Application…' : 'Confirmer'}</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirming(false)}
                className="px-2.5 py-2 border border-slate-300 bg-white text-slate-700 text-xs font-medium rounded-md cursor-pointer"
              >
                Annuler
              </button>
            </div>
          )}
        </div>
      </div>

      {confirming && targetRule && (
        <div className="flex items-center gap-2 text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
          <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
          <span>
            Vous allez affecter la TVA <strong>{targetRule.name} ({targetRule.rate.toFixed(1)}%)</strong> à{' '}
            <strong>{matchedProducts.length} produit(s)</strong> (mode{' '}
            <strong>{recalcMode === 'keep_ttc' ? 'TTC conservé' : 'HT conservé'}</strong>). Cliquez sur{' '}
            <strong>Confirmer</strong> pour exécuter.
          </span>
        </div>
      )}

      {errorMsg && (
        <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">
          {errorMsg}
        </div>
      )}

      {/* Aperçu */}
      <div className="border border-slate-200 rounded-lg overflow-x-auto">
        <div className="bg-slate-50 px-3 py-2 border-b border-slate-200 flex items-center justify-between text-[11px] font-medium text-slate-600">
          <span>
            Aperçu ({previewRows.length} affiché{previewRows.length > 1 ? 's' : ''} sur{' '}
            {matchedProducts.length} correspondant{matchedProducts.length > 1 ? 's' : ''})
          </span>
          {targetRule && (
            <span className="text-indigo-700 font-semibold">
              Cible : {targetRule.name} ({targetRule.rate.toFixed(1)}%)
            </span>
          )}
        </div>
        {previewRows.length === 0 ? (
          <div className="p-4 text-center text-xs text-slate-500">
            Aucun produit ne correspond aux filtres sélectionnés.
          </div>
        ) : (
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-100 text-slate-500 font-medium">
                <th className="py-2 px-3">SKU</th>
                <th className="py-2 px-3">Produit</th>
                <th className="py-2 px-3">Statut</th>
                <th className="py-2 px-3">TVA actuelle</th>
                <th className="py-2 px-3 text-right">Actuel (HT / TTC)</th>
                <th className="py-2 px-3 text-right">Après (HT / TTC)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {previewRows.map((p) => {
                const curRule = p.taxRuleId ? taxRuleById.get(p.taxRuleId) : null;
                const nextHt =
                  recalcMode === 'keep_ttc'
                    ? round2(p.salePriceTtc / targetFactor)
                    : round2(p.salePriceHt);
                const nextTtc =
                  recalcMode === 'keep_ttc'
                    ? round2(p.salePriceTtc)
                    : round2(p.salePriceHt * targetFactor);
                return (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="py-2 px-3 font-mono text-[11px] text-slate-600">{p.sku}</td>
                    <td className="py-2 px-3 text-slate-900 font-medium max-w-xs truncate">
                      {p.name}
                    </td>
                    <td className="py-2 px-3">
                      {p.isDraft ? (
                        <span className="text-[11px] font-medium text-amber-700">Brouillon</span>
                      ) : p.isActive ? (
                        <span className="text-[11px] font-medium text-emerald-700">Actif</span>
                      ) : (
                        <span className="text-[11px] font-medium text-slate-400">Inactif</span>
                      )}
                    </td>
                    <td className="py-2 px-3 text-slate-600">
                      {curRule ? `${curRule.name} (${curRule.rate.toFixed(1)}%)` : 'Aucune'}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-600">
                      {p.salePriceHt.toFixed(2)} € / {p.salePriceTtc.toFixed(2)} €
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-indigo-700">
                      {targetRule ? `${nextHt.toFixed(2)} € / ${nextTtc.toFixed(2)} €` : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
