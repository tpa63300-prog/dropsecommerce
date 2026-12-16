import React from 'react';
import { BootstrapData, ProductCarrierOverride, formatEur } from '../types/erp.ts';
import { Truck, Check, Sparkles, Package } from 'lucide-react';

interface ProductTransportTabProps {
  data: BootstrapData;
  form: {
    weightKg: number;
    lengthCm: number;
    widthCm: number;
    heightCm: number;
    defaultSupplierId: number | null;
    categoryId: number | null;
    shippingRuleId: number | null;
    selectedCarrierIds: number[];
    freeShipping: boolean;
    additionalShippingCostHt: number;
    carrierPriceOverrides: ProductCarrierOverride[];
  };
  onChange: (patch: Partial<ProductTransportTabProps['form']>) => void;
}

export const ProductTransportTab: React.FC<ProductTransportTabProps> = ({
  data,
  form,
  onChange,
}) => {
  const shippingRules = data.shippingRules || [];
  const activeRules = shippingRules.filter((r) => r.isActive);

  // Règle auto-détectée selon fournisseur / catégorie
  const suggestedRule =
    activeRules.find(
      (r) =>
        r.supplierId === form.defaultSupplierId &&
        form.defaultSupplierId !== null &&
        (r.categoryId === null || r.categoryId === form.categoryId)
    ) ||
    activeRules.find((r) => r.supplierId === null && r.categoryId === form.categoryId && form.categoryId !== null) ||
    null;

  const selectedRule = shippingRules.find((r) => r.id === form.shippingRuleId) || null;

  const applyRule = (ruleId: number | null) => {
    const rule = shippingRules.find((r) => r.id === ruleId);
    if (!rule) {
      onChange({ shippingRuleId: null });
      return;
    }
    onChange({
      shippingRuleId: rule.id,
      selectedCarrierIds: Array.isArray(rule.carrierIds) ? [...rule.carrierIds] : [],
      freeShipping: Boolean(rule.freeShipping),
      additionalShippingCostHt: Number(rule.additionalShippingCostHt || 0),
    });
  };

  const toggleCarrier = (carrierId: number) => {
    const exists = form.selectedCarrierIds.includes(carrierId);
    onChange({
      selectedCarrierIds: exists
        ? form.selectedCarrierIds.filter((id) => id !== carrierId)
        : [...form.selectedCarrierIds, carrierId],
    });
  };

  const getOverride = (carrierId: number): ProductCarrierOverride => {
    return (
      form.carrierPriceOverrides.find((o) => o.carrierId === carrierId) || {
        carrierId,
        customPriceHt: null,
        freeShipping: false,
        enabled: true,
      }
    );
  };

  const updateOverride = (carrierId: number, patch: Partial<ProductCarrierOverride>) => {
    const existing = form.carrierPriceOverrides.find((o) => o.carrierId === carrierId);
    if (existing) {
      onChange({
        carrierPriceOverrides: form.carrierPriceOverrides.map((o) =>
          o.carrierId === carrierId ? { ...o, ...patch } : o
        ),
      });
    } else {
      onChange({
        carrierPriceOverrides: [
          ...form.carrierPriceOverrides,
          { carrierId, customPriceHt: null, freeShipping: false, enabled: true, ...patch },
        ],
      });
    }
  };

  return (
    <div className="space-y-6 text-xs">
      {/* Dimensions et poids (style PrestaShop) */}
      <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-3">
        <h4 className="font-bold text-slate-900 flex items-center gap-1.5">
          <Package className="w-4 h-4 text-blue-700" />
          <span>Dimensions & poids du colis (calcul tranches transporteurs)</span>
        </h4>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Poids (kg)</label>
            <input
              type="number"
              step="0.05"
              min={0}
              value={form.weightKg}
              onChange={(e) => onChange({ weightKg: Number(e.target.value) || 0 })}
              className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white font-mono"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Longueur (cm)</label>
            <input
              type="number"
              step="0.5"
              min={0}
              value={form.lengthCm}
              onChange={(e) => onChange({ lengthCm: Number(e.target.value) || 0 })}
              className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white font-mono"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Largeur (cm)</label>
            <input
              type="number"
              step="0.5"
              min={0}
              value={form.widthCm}
              onChange={(e) => onChange({ widthCm: Number(e.target.value) || 0 })}
              className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white font-mono"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Hauteur (cm)</label>
            <input
              type="number"
              step="0.5"
              min={0}
              value={form.heightCm}
              onChange={(e) => onChange({ heightCm: Number(e.target.value) || 0 })}
              className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white font-mono"
            />
          </div>
        </div>
      </div>

      {/* Règle de transport automatique par fournisseur */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h4 className="font-bold text-slate-900 flex items-center gap-1.5">
              <Truck className="w-4 h-4 text-blue-700" />
              <span>Règle de transport (paramétrée dans Livraisons & Transporteurs)</span>
            </h4>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Sélectionnez une règle de transport pour pré-remplir automatiquement les transporteurs autorisés, ou personnalisez manuellement ci-dessous.
            </p>
          </div>
          {suggestedRule && suggestedRule.id !== form.shippingRuleId && (
            <button
              type="button"
              onClick={() => applyRule(suggestedRule.id)}
              className="px-3 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 rounded-md font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Appliquer la règle recommandée : {suggestedRule.name}</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Règle de transport active</label>
            <select
              value={form.shippingRuleId ?? ''}
              onChange={(e) => applyRule(e.target.value ? Number(e.target.value) : null)}
              className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
            >
              <option value="">— Sélection manuelle (aucune règle forcée) —</option>
              {shippingRules.map((r) => {
                const supName = r.supplierId ? data.suppliers.find((s) => s.id === r.supplierId)?.name : 'Tous fournisseurs';
                return (
                  <option key={r.id} value={r.id}>
                    {r.name} ({supName})
                  </option>
                );
              })}
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Frais de port supplémentaires (€ HT / unité)</label>
            <input
              type="number"
              step="0.1"
              min={0}
              value={form.additionalShippingCostHt}
              onChange={(e) => onChange({ additionalShippingCostHt: Number(e.target.value) || 0 })}
              className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
            />
          </div>
          <label className="flex items-center gap-2 p-2.5 rounded-md border border-emerald-200 bg-emerald-50/70 text-emerald-900 font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={form.freeShipping}
              onChange={(e) => onChange({ freeShipping: e.target.checked })}
            />
            <span>Offrir la livraison gratuite sur ce produit</span>
          </label>
        </div>

        {selectedRule && (
          <div className="text-[11px] text-blue-800 bg-blue-50 border border-blue-200 rounded px-3 py-2 flex items-center gap-2">
            <Check className="w-3.5 h-3.5 shrink-0" />
            <span>
              Règle appliquée : <strong>{selectedRule.name}</strong> ({selectedRule.carrierIds.length} transporteur(s) lié(s)). Vous pouvez affiner la liste ou les tarifs ci-dessous.
            </span>
          </div>
        )}
      </div>

      {/* Sélection des transporteurs boutique & surcharges tarifaires */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="font-bold text-slate-900">
              Transporteurs disponibles pour ce produit ({form.selectedCarrierIds.length === 0 ? 'Tous les transporteurs actifs' : `${form.selectedCarrierIds.length} sélectionné(s)`})
            </h4>
            <p className="text-[11px] text-slate-500">
              Si aucun transporteur n’est coché, tous les transporteurs actifs de la boutique seront proposés (comportement PrestaShop). Vous pouvez aussi forcer un prix HT spécifique ou la gratuité par transporteur.
            </p>
          </div>
          <div className="flex items-center gap-3 text-[11px]">
            <button
              type="button"
              onClick={() => onChange({ selectedCarrierIds: data.carriers.filter((c) => c.isActive).map((c) => c.id) })}
              className="text-blue-700 hover:underline font-medium cursor-pointer"
            >
              Tout sélectionner (actifs)
            </button>
            <button
              type="button"
              onClick={() => onChange({ selectedCarrierIds: [] })}
              className="text-slate-500 hover:underline cursor-pointer"
            >
              Réinitialiser (tous par défaut)
            </button>
          </div>
        </div>

        <div className="overflow-x-auto border border-slate-200 rounded-md">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                <th className="py-2 px-3 w-10 text-center">Actif</th>
                <th className="py-2 px-3">Transporteur boutique</th>
                <th className="py-2 px-3">Délai & TVA</th>
                <th className="py-2 px-3">Tarif grille min.</th>
                <th className="py-2 px-3">Prix HT forcé (optionnel)</th>
                <th className="py-2 px-3 text-center">Gratuit sur ce transporteur</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.carriers.map((c) => {
                const isSelected = form.selectedCarrierIds.includes(c.id);
                const ov = getOverride(c.id);
                const minPrice = c.ranges.length > 0 ? Math.min(...c.ranges.map((r) => r.priceHt)) : 0;
                const taxRule = c.applyTax !== false && c.taxRuleId
                  ? data.taxRules.find((t) => t.id === c.taxRuleId)
                  : null;
                return (
                  <tr key={c.id} className={isSelected ? 'bg-blue-50/40' : 'hover:bg-slate-50'}>
                    <td className="py-2 px-3 text-center">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleCarrier(c.id)}
                      />
                    </td>
                    <td className="py-2 px-3">
                      <div className="font-semibold text-slate-900">
                        {c.name}{' '}
                        {!c.isActive && <span className="text-[10px] text-slate-400 font-normal">(Désactivé)</span>}
                      </div>
                      <div className="text-[10px] font-mono text-slate-400">{c.code}</div>
                    </td>
                    <td className="py-2 px-3 text-[11px] text-slate-600">
                      <div>{c.delayText}</div>
                      <div className="text-[10px] text-slate-400">
                        {c.applyTax === false
                          ? 'Exonéré TVA (0%)'
                          : taxRule
                            ? `TVA ${taxRule.rate}% (${taxRule.countryIso})`
                            : 'TVA standard'}
                      </div>
                    </td>
                    <td className="py-2 px-3 font-mono text-slate-700">{formatEur(minPrice)} HT</td>
                    <td className="py-2 px-3">
                      <input
                        type="number"
                        step="0.1"
                        min={0}
                        placeholder="Grille défaut"
                        value={ov.customPriceHt ?? ''}
                        onChange={(e) =>
                          updateOverride(c.id, {
                            customPriceHt: e.target.value === '' ? null : Number(e.target.value),
                          })
                        }
                        className="w-28 px-2 py-1 border border-slate-300 rounded bg-white font-mono text-xs"
                      />
                    </td>
                    <td className="py-2 px-3 text-center">
                      <input
                        type="checkbox"
                        checked={Boolean(ov.freeShipping)}
                        onChange={(e) => updateOverride(c.id, { freeShipping: e.target.checked })}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
