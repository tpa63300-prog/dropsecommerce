import React, { useMemo, useState } from 'react';
import {
  Plus,
  Edit3,
  Trash2,
  Truck,
  Blocks,
  Globe,
  Mail,
  Phone,
  CheckCircle2,
  X,
  Save,
  Package,
  Search,
} from 'lucide-react';
import type { BootstrapData, Supplier } from '../types/erp.ts';
import type { DeleteRequest } from './ConfirmDeleteModal.tsx';
import { apiFetch } from '../lib/api.ts';
import { findLinkedSupplierModule, getActiveDropshipSuppliers } from '../lib/activeSuppliers.ts';

interface Props {
  data: BootstrapData;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  requestDelete: (req: DeleteRequest) => void;
  canWrite: boolean;
  canDelete: boolean;
}

const EMPTY_MANUAL_SUPPLIER: Partial<Supplier> = {
  name: '',
  code: '',
  type: 'wholesale',
  website: '',
  contactEmail: '',
  contactPhone: '',
  currency: 'EUR',
  defaultLeadTimeDays: 3,
  defaultBufferStock: 2,
  defaultShippingCostHt: 4.9,
  moduleCode: 'manual',
  notes: '',
  isActive: true,
};

export const ActiveManualSuppliersTab: React.FC<Props> = ({
  data,
  onRefresh,
  onToast,
  requestDelete,
  canWrite,
  canDelete,
}) => {
  const [search, setSearch] = useState('');
  const [showInactiveManual, setShowInactiveManual] = useState(false);
  const [modalSupplier, setModalSupplier] = useState<Partial<Supplier> | null>(null);
  const [saving, setSaving] = useState(false);

  const activeSuppliers = useMemo(
    () => getActiveDropshipSuppliers(data.suppliers, data.modules, { includeInternal: false }),
    [data.suppliers, data.modules]
  );

  // Fournisseurs manuels inactifs (pour pouvoir les réactiver si besoin)
  const inactiveManualSuppliers = useMemo(() => {
    return (data.suppliers || []).filter((s) => {
      if (s.type === 'internal' || s.code === 'internal_stock') return false;
      if (s.isActive) return false;
      const linked = findLinkedSupplierModule(s, data.modules);
      return !linked;
    });
  }, [data.suppliers, data.modules]);

  const displayedSuppliers = useMemo(() => {
    const base = showInactiveManual
      ? [...activeSuppliers, ...inactiveManualSuppliers]
      : activeSuppliers;
    const q = search.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.code.toLowerCase().includes(q) ||
        (s.contactEmail || '').toLowerCase().includes(q) ||
        (s.website || '').toLowerCase().includes(q)
    );
  }, [activeSuppliers, inactiveManualSuppliers, showInactiveManual, search]);

  const productCountBySupplierId = useMemo(() => {
    const map = new Map<number, number>();
    for (const p of data.products || []) {
      const ids = new Set<number>();
      if (p.defaultSupplierId) ids.add(p.defaultSupplierId);
      for (const l of p.supplierLinks || []) {
        if (l.supplierId) ids.add(l.supplierId);
      }
      ids.forEach((id) => map.set(id, (map.get(id) || 0) + 1));
    }
    return map;
  }, [data.products]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalSupplier || !modalSupplier.name?.trim()) {
      onToast('Veuillez indiquer le nom du fournisseur.', 'error');
      return;
    }
    setSaving(true);
    try {
      const generatedCode =
        (modalSupplier.code || '').trim() ||
        `manual_${modalSupplier.name
          .trim()
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-z0-9]+/g, '_')
          .replace(/^_|_$/g, '')}`;

      const payload = {
        name: modalSupplier.name.trim(),
        code: generatedCode,
        type: modalSupplier.type || 'wholesale',
        website: (modalSupplier.website || '').trim(),
        contactEmail: (modalSupplier.contactEmail || '').trim(),
        contactPhone: (modalSupplier.contactPhone || '').trim(),
        currency: modalSupplier.currency || 'EUR',
        defaultLeadTimeDays: Number(modalSupplier.defaultLeadTimeDays ?? 3),
        defaultBufferStock: Number(modalSupplier.defaultBufferStock ?? 2),
        defaultShippingCostHt: Number(modalSupplier.defaultShippingCostHt ?? 4.9),
        moduleCode: modalSupplier.id ? modalSupplier.moduleCode ?? 'manual' : 'manual',
        notes: (modalSupplier.notes || '').trim(),
        isActive: modalSupplier.isActive !== false,
      };

      if (modalSupplier.id) {
        await apiFetch(`/api/suppliers/${modalSupplier.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        onToast(`Fournisseur « ${payload.name} » mis à jour.`);
      } else {
        await apiFetch('/api/suppliers', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onToast(`Fournisseur manuel « ${payload.name} » créé et disponible dans vos fiches produits.`);
      }
      setModalSupplier(null);
      await onRefresh();
    } catch (err: any) {
      onToast(err?.message || 'Erreur lors de la sauvegarde du fournisseur.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (sup: Supplier) => {
    try {
      await apiFetch(`/api/suppliers/${sup.id}`, {
        method: 'PUT',
        body: JSON.stringify({ ...sup, isActive: !sup.isActive }),
      });
      onToast(`Fournisseur « ${sup.name} » ${!sup.isActive ? 'activé' : 'désactivé'}.`);
      await onRefresh();
    } catch (err: any) {
      onToast(err?.message || 'Erreur lors du changement de statut.', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Truck className="w-4 h-4 text-blue-700" />
            <span>Tous les fournisseurs actifs ({activeSuppliers.length}) — Modules Dropshipping &amp; Manuels</span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Retrouvez ici vos fournisseurs connectés par module actif ainsi que vos fournisseurs ajoutés manuellement. Tous les fournisseurs actifs listés ici sont sélectionnables dans chaque fiche produit.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {inactiveManualSuppliers.length > 0 && (
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-md">
              <input
                type="checkbox"
                checked={showInactiveManual}
                onChange={(e) => setShowInactiveManual(e.target.checked)}
              />
              <span>Afficher manuels inactifs ({inactiveManualSuppliers.length})</span>
            </label>
          )}
          <button
            type="button"
            disabled={!canWrite}
            onClick={() => setModalSupplier({ ...EMPTY_MANUAL_SUPPLIER })}
            className="px-3.5 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            <span>Ajouter un fournisseur manuel</span>
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="p-3 border-b border-slate-200 flex items-center gap-2">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher un fournisseur (nom, code, email, site)..."
              className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-300 rounded-md"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                <th className="py-2.5 px-4">Fournisseur</th>
                <th className="py-2.5 px-4">Origine / Mode</th>
                <th className="py-2.5 px-4">Contact &amp; Site</th>
                <th className="py-2.5 px-4 text-center">Délai / Tampon / Port HT</th>
                <th className="py-2.5 px-4 text-center">Produits liés</th>
                <th className="py-2.5 px-4 text-center">Statut</th>
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {displayedSuppliers.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-500">
                    Aucun fournisseur actif trouvé. Cliquez sur « Ajouter un fournisseur manuel » ou activez un module dropshipping.
                  </td>
                </tr>
              ) : (
                displayedSuppliers.map((sup) => {
                  const linkedMod = findLinkedSupplierModule(sup, data.modules);
                  const isManual = !linkedMod;
                  const count = productCountBySupplierId.get(sup.id) || 0;

                  return (
                    <tr key={sup.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900">{sup.name}</div>
                        <div className="text-[11px] font-mono text-slate-500">{sup.code}</div>
                      </td>
                      <td className="py-3 px-4">
                        {linkedMod ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-cyan-50 text-cyan-800 border border-cyan-200 font-semibold text-[11px]">
                            <Blocks className="w-3 h-3" />
                            <span>Module Dropship ({linkedMod.name})</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold text-[11px]">
                            <Truck className="w-3 h-3" />
                            <span>
                              Fournisseur manuel
                              {sup.type === 'wholesale' ? ' (Grossiste / Direct)' : ''}
                            </span>
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 space-y-0.5">
                        {sup.website && (
                          <div className="flex items-center gap-1 text-blue-700">
                            <Globe className="w-3 h-3 shrink-0" />
                            <a
                              href={sup.website.startsWith('http') ? sup.website : `https://${sup.website}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="hover:underline truncate max-w-[180px]"
                            >
                              {sup.website}
                            </a>
                          </div>
                        )}
                        {sup.contactEmail && (
                          <div className="flex items-center gap-1 text-slate-600">
                            <Mail className="w-3 h-3 shrink-0" />
                            <span>{sup.contactEmail}</span>
                          </div>
                        )}
                        {sup.contactPhone && (
                          <div className="flex items-center gap-1 text-slate-600">
                            <Phone className="w-3 h-3 shrink-0" />
                            <span>{sup.contactPhone}</span>
                          </div>
                        )}
                        {!sup.website && !sup.contactEmail && !sup.contactPhone && (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-center font-mono text-slate-700">
                        {sup.defaultLeadTimeDays}j · tampon {sup.defaultBufferStock} · {Number(sup.defaultShippingCostHt || 0).toFixed(2)} € HT
                      </td>
                      <td className="py-3 px-4 text-center">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-mono font-semibold">
                          <Package className="w-3 h-3" />
                          {count}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-center">
                        {isManual ? (
                          <button
                            type="button"
                            disabled={!canWrite}
                            onClick={() => handleToggleActive(sup)}
                            className={`px-2 py-0.5 rounded-full text-[11px] font-semibold cursor-pointer disabled:opacity-50 ${
                              sup.isActive
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-slate-100 text-slate-500 border border-slate-200'
                            }`}
                          >
                            {sup.isActive ? 'Actif' : 'Inactif'}
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            <CheckCircle2 className="w-3 h-3" /> Actif
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={!canWrite}
                            onClick={() => setModalSupplier({ ...sup })}
                            className="p-1.5 text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded cursor-pointer disabled:opacity-40"
                            title="Modifier ce fournisseur"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          {isManual && (
                            <button
                              type="button"
                              disabled={!canDelete}
                              onClick={() =>
                                requestDelete({
                                  title: 'Supprimer ce fournisseur manuel',
                                  itemName: sup.name,
                                  canDelete,
                                  roleName: data.currentEmployee?.roleName,
                                  onConfirm: async () => {
                                    await apiFetch(`/api/suppliers/${sup.id}`, { method: 'DELETE' });
                                    onToast(`Fournisseur « ${sup.name} » supprimé.`);
                                    await onRefresh();
                                  },
                                })
                              }
                              className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded cursor-pointer disabled:opacity-40"
                              title="Supprimer ce fournisseur manuel"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modale Ajout / Edition Fournisseur Manuel */}
      {modalSupplier && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSave}
            className="bg-white border border-slate-200 rounded-lg max-w-xl w-full overflow-hidden shadow-xl"
          >
            <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-900">
                {modalSupplier.id ? `Modifier : ${modalSupplier.name}` : 'Nouveau fournisseur manuel'}
              </h4>
              <button
                type="button"
                onClick={() => setModalSupplier(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">Nom du fournisseur *</label>
                <input
                  required
                  type="text"
                  value={modalSupplier.name || ''}
                  onChange={(e) => setModalSupplier({ ...modalSupplier, name: e.target.value })}
                  placeholder="Ex: Grossiste France Tech, Atelier Lyon..."
                  className="w-full px-3 py-2 border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Code interne (optionnel)</label>
                <input
                  type="text"
                  value={modalSupplier.code || ''}
                  onChange={(e) => setModalSupplier({ ...modalSupplier, code: e.target.value })}
                  placeholder="Généré automatiquement si vide"
                  className="w-full px-3 py-2 border border-slate-300 rounded font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Type</label>
                <select
                  value={modalSupplier.type || 'wholesale'}
                  onChange={(e) => setModalSupplier({ ...modalSupplier, type: e.target.value as Supplier['type'] })}
                  className="w-full px-3 py-2 border border-slate-300 rounded bg-white"
                >
                  <option value="wholesale">Fournisseur manuel / Grossiste / Fabricant</option>
                  <option value="dropshipping">Dropshipping manuel (sans module API)</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Email de commande / contact</label>
                <input
                  type="email"
                  value={modalSupplier.contactEmail || ''}
                  onChange={(e) => setModalSupplier({ ...modalSupplier, contactEmail: e.target.value })}
                  placeholder="commandes@fournisseur.fr"
                  className="w-full px-3 py-2 border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Téléphone</label>
                <input
                  type="text"
                  value={modalSupplier.contactPhone || ''}
                  onChange={(e) => setModalSupplier({ ...modalSupplier, contactPhone: e.target.value })}
                  placeholder="+33 1 23 45 67 89"
                  className="w-full px-3 py-2 border border-slate-300 rounded"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">Site web / Portail B2B</label>
                <input
                  type="text"
                  value={modalSupplier.website || ''}
                  onChange={(e) => setModalSupplier({ ...modalSupplier, website: e.target.value })}
                  placeholder="https://pro.fournisseur.fr"
                  className="w-full px-3 py-2 border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Délai moyen (jours)</label>
                <input
                  type="number"
                  min={0}
                  value={modalSupplier.defaultLeadTimeDays ?? 3}
                  onChange={(e) =>
                    setModalSupplier({ ...modalSupplier, defaultLeadTimeDays: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Frais de port HT par défaut (€)</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={modalSupplier.defaultShippingCostHt ?? 4.9}
                  onChange={(e) =>
                    setModalSupplier({ ...modalSupplier, defaultShippingCostHt: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Stock tampon par défaut</label>
                <input
                  type="number"
                  min={0}
                  value={modalSupplier.defaultBufferStock ?? 2}
                  onChange={(e) =>
                    setModalSupplier({ ...modalSupplier, defaultBufferStock: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded font-mono"
                />
              </div>
              <div className="flex items-end pb-2">
                <label className="inline-flex items-center gap-2 font-semibold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={modalSupplier.isActive !== false}
                    onChange={(e) => setModalSupplier({ ...modalSupplier, isActive: e.target.checked })}
                  />
                  <span>Actif (sélectionnable sur les fiches produits)</span>
                </label>
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">Notes internes (conditions, Franco, SAV...)</label>
                <textarea
                  rows={2}
                  value={modalSupplier.notes || ''}
                  onChange={(e) => setModalSupplier({ ...modalSupplier, notes: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded"
                />
              </div>
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalSupplier(null)}
                className="px-3 py-1.5 border border-slate-300 bg-white text-slate-700 text-xs font-medium rounded cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-1.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{saving ? 'Enregistrement...' : 'Enregistrer le fournisseur'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
