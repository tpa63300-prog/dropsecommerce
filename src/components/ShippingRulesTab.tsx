import React, { useState } from 'react';
import { BootstrapData, ShippingRule } from '../types/erp.ts';
import { apiFetch } from '../lib/api.ts';
import { getActiveDropshipSuppliers } from '../lib/activeSuppliers.ts';
import { DeleteRequest } from './ConfirmDeleteModal.tsx';
import { Plus, Save, Trash2, Truck, Edit3, X, Check } from 'lucide-react';

interface ShippingRulesTabProps {
  data: BootstrapData;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  requestDelete: (req: DeleteRequest) => void;
  canWrite: boolean;
  canDelete: boolean;
}

interface RuleFormState {
  id: number | null;
  name: string;
  notes: string;
  supplierId: number | null;
  categoryId: number | null;
  carrierIds: number[];
  freeShipping: boolean;
  additionalShippingCostHt: number;
  priority: number;
  isActive: boolean;
}

const EMPTY_FORM: RuleFormState = {
  id: null,
  name: '',
  notes: '',
  supplierId: null,
  categoryId: null,
  carrierIds: [],
  freeShipping: false,
  additionalShippingCostHt: 0,
  priority: 10,
  isActive: true,
};

export const ShippingRulesTab: React.FC<ShippingRulesTabProps> = ({
  data,
  onRefresh,
  onToast,
  requestDelete,
  canWrite,
  canDelete,
}) => {
  const [form, setForm] = useState<RuleFormState | null>(null);
  const [saving, setSaving] = useState(false);

  const rules = data.shippingRules || [];
  const activeCarriers = data.carriers.filter((c) => c.isActive);

  const openCreate = () => {
    setForm({
      ...EMPTY_FORM,
      carrierIds: activeCarriers.slice(0, 2).map((c) => c.id),
    });
  };

  const openEdit = (r: ShippingRule) => {
    setForm({
      id: r.id,
      name: r.name,
      notes: r.notes || '',
      supplierId: r.supplierId ?? null,
      categoryId: r.categoryId ?? null,
      carrierIds: Array.isArray(r.carrierIds) ? [...r.carrierIds] : [],
      freeShipping: Boolean(r.freeShipping),
      additionalShippingCostHt: Number(r.additionalShippingCostHt || 0),
      priority: Number(r.priority || 10),
      isActive: r.isActive !== false,
    });
  };

  const toggleCarrier = (carrierId: number) => {
    if (!form) return;
    const exists = form.carrierIds.includes(carrierId);
    setForm({
      ...form,
      carrierIds: exists
        ? form.carrierIds.filter((id) => id !== carrierId)
        : [...form.carrierIds, carrierId],
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    if (!form.name.trim()) {
      onToast('Veuillez donner un nom à cette règle de transport.', 'error');
      return;
    }
    setSaving(true);
    try {
      if (form.id) {
        await apiFetch(`/api/settings/shipping-rules/${form.id}`, {
          method: 'PUT',
          body: JSON.stringify(form),
        });
        onToast(`Règle de transport « ${form.name} » mise à jour.`);
      } else {
        await apiFetch('/api/settings/shipping-rules', {
          method: 'POST',
          body: JSON.stringify(form),
        });
        onToast(`Règle de transport « ${form.name} » créée.`);
      }
      setForm(null);
      await onRefresh();
    } catch (err: any) {
      onToast(err.message || 'Erreur lors de l’enregistrement.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Truck className="w-4 h-4 text-blue-700" />
              <span>Règles de transport automatiques par fournisseur & catégorie ({rules.length})</span>
            </h3>
            <p className="text-xs text-slate-500 mt-1 max-w-3xl">
              Définissez quels transporteurs de la boutique sont attribués automatiquement aux produits d’un fournisseur dropshipping ou d’une catégorie (livraison gratuite, frais supplémentaires HT, priorité). Dès qu’un produit est créé ou édité dans l’onglet « Transport », la règle correspondante est automatiquement proposée.
            </p>
          </div>
          {canWrite && (
            <button
              type="button"
              onClick={openCreate}
              className="px-3.5 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-md flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Nouvelle règle de transport</span>
            </button>
          )}
        </div>

        {form && (
          <form onSubmit={handleSave} className="bg-slate-50 border border-blue-200 rounded-lg p-4 space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold text-slate-900">
                {form.id ? 'Modifier la règle de transport' : 'Créer une règle de transport'}
              </h4>
              <button
                type="button"
                onClick={() => setForm(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Nom de la règle *</label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="ex: Transporteurs BigBuy EU"
                  className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Fournisseur dropshipping concerné</label>
                <select
                  value={form.supplierId ?? ''}
                  onChange={(e) => setForm({ ...form, supplierId: e.target.value ? Number(e.target.value) : null })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
                >
                  <option value="">Tous les fournisseurs actifs</option>
                  {getActiveDropshipSuppliers(data.suppliers, data.modules).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.type})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Catégorie (optionnel)</label>
                <select
                  value={form.categoryId ?? ''}
                  onChange={(e) => setForm({ ...form, categoryId: e.target.value ? Number(e.target.value) : null })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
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

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Description / Consigne interne</label>
                <input
                  type="text"
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="ex: Colissimo & DPD suivis pour les expéditions UE"
                  className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Frais de port suppl. par produit (€ HT)</label>
                <input
                  type="number"
                  step="0.1"
                  min={0}
                  value={form.additionalShippingCostHt}
                  onChange={(e) => setForm({ ...form, additionalShippingCostHt: Number(e.target.value) || 0 })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Priorité (1 = plus prioritaire)</label>
                <input
                  type="number"
                  min={1}
                  max={999}
                  value={form.priority}
                  onChange={(e) => setForm({ ...form, priority: Number(e.target.value) || 10 })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white font-mono"
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700">
                  Transporteurs boutique autorisés par cette règle ({form.carrierIds.length} sélectionné{form.carrierIds.length > 1 ? 's' : ''})
                </label>
                <div className="flex items-center gap-3 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, carrierIds: data.carriers.filter((c) => c.isActive).map((c) => c.id) })}
                    className="text-blue-700 hover:underline cursor-pointer"
                  >
                    Tout cocher (actifs)
                  </button>
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, carrierIds: [] })}
                    className="text-slate-500 hover:underline cursor-pointer"
                  >
                    Tout décocher
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-56 overflow-y-auto p-2 bg-white border border-slate-200 rounded-md">
                {data.carriers.map((c) => {
                  const checked = form.carrierIds.includes(c.id);
                  return (
                    <label
                      key={c.id}
                      className={`flex items-center gap-2 p-2 rounded border text-xs cursor-pointer ${
                        checked ? 'bg-blue-50 border-blue-300 text-blue-900' : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleCarrier(c.id)}
                      />
                      <span className="truncate font-medium">{c.name}</span>
                      {!c.isActive && <span className="text-[10px] text-slate-400">(Off)</span>}
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200">
              <div className="flex flex-wrap items-center gap-4 text-xs">
                <label className="flex items-center gap-2 cursor-pointer font-medium text-slate-800">
                  <input
                    type="checkbox"
                    checked={form.freeShipping}
                    onChange={(e) => setForm({ ...form, freeShipping: e.target.checked })}
                  />
                  <span>Offrir la livraison gratuite sur ces produits</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer font-medium text-slate-800">
                  <input
                    type="checkbox"
                    checked={form.isActive}
                    onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                  />
                  <span>Règle active</span>
                </label>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setForm(null)}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-1.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-md flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{saving ? 'Enregistrement...' : 'Enregistrer la règle'}</span>
                </button>
              </div>
            </div>
          </form>
        )}

        {rules.length === 0 ? (
          <div className="border border-dashed border-slate-300 rounded-lg p-8 text-center text-xs text-slate-500">
            Aucune règle de transport créée pour le moment. Cliquez sur « Nouvelle règle de transport » pour associer des transporteurs boutique à vos fournisseurs dropshipping.
          </div>
        ) : (
          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 px-3 font-semibold">Règle</th>
                  <th className="py-2.5 px-3 font-semibold">Fournisseur / Catégorie</th>
                  <th className="py-2.5 px-3 font-semibold">Transporteurs boutique</th>
                  <th className="py-2.5 px-3 font-semibold">Tarification</th>
                  <th className="py-2.5 px-3 font-semibold text-center">Statut</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rules.map((r) => {
                  const sup = r.supplierId ? data.suppliers.find((s) => s.id === r.supplierId) : null;
                  const cat = r.categoryId ? data.categories.find((c) => c.id === r.categoryId) : null;
                  const assignedCarriers = (r.carrierIds || [])
                    .map((cid) => data.carriers.find((c) => c.id === cid)?.name)
                    .filter(Boolean);
                  return (
                    <tr key={r.id} className="hover:bg-slate-50">
                      <td className="py-3 px-3">
                        <div className="font-semibold text-slate-900">{r.name}</div>
                        {r.notes && <div className="text-[11px] text-slate-500">{r.notes}</div>}
                        <div className="text-[10px] text-slate-400 font-mono">Priorité {r.priority}</div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-medium text-slate-800">{sup ? sup.name : 'Tous les fournisseurs'}</div>
                        <div className="text-[11px] text-slate-500">{cat ? `Catégorie : ${cat.name}` : 'Toutes catégories'}</div>
                      </td>
                      <td className="py-3 px-3">
                        {assignedCarriers.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {assignedCarriers.map((name, i) => (
                              <span key={i} className="px-2 py-0.5 bg-blue-50 text-blue-800 border border-blue-200 rounded text-[10px] font-medium">
                                {name}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-slate-400">Tous les transporteurs actifs</span>
                        )}
                      </td>
                      <td className="py-3 px-3">
                        {r.freeShipping ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                            <Check className="w-3.5 h-3.5" /> Livraison gratuite
                          </span>
                        ) : (
                          <span className="text-slate-600">
                            {r.additionalShippingCostHt > 0
                              ? `+ ${r.additionalShippingCostHt.toFixed(2)} € HT / produit`
                              : 'Grille transporteur standard'}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-center">
                        <span className={`text-[11px] font-semibold ${r.isActive ? 'text-emerald-700' : 'text-slate-400'}`}>
                          {r.isActive ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right space-x-2 whitespace-nowrap">
                        {canWrite && (
                          <button
                            type="button"
                            onClick={() => openEdit(r)}
                            className="text-blue-700 hover:underline inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Edit3 className="w-3 h-3" /> Modifier
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            requestDelete({
                              title: 'Supprimer cette règle de transport',
                              itemName: r.name,
                              canDelete,
                              roleName: data.currentEmployee?.roleName,
                              onConfirm: async () => {
                                await apiFetch(`/api/settings/shipping-rules/${r.id}`, { method: 'DELETE' });
                                onToast('Règle de transport supprimée.');
                                await onRefresh();
                              },
                            })
                          }
                          className="text-red-600 hover:underline inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" /> Supprimer
                        </button>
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
