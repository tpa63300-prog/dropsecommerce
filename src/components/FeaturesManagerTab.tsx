import React, { useState, useMemo } from 'react';
import { apiFetch } from '../lib/api.ts';
import type { BootstrapData, ProductFeature, ProductFeatureValue } from '../types/erp.ts';
import type { DeleteRequest } from './ConfirmDeleteModal.tsx';
import {
  Plus,
  Pencil,
  Trash2,
  SlidersHorizontal,
  Search,
  Check,
  X,
  Power,
  ChevronRight,
  Save,
  Eye,
  Filter,
} from 'lucide-react';

interface Props {
  data: BootstrapData;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  requestDelete: (req: DeleteRequest) => void;
  canWrite: boolean;
  canDelete: boolean;
}

export function FeaturesManagerTab({
  data,
  onRefresh,
  onToast,
  requestDelete,
  canWrite,
  canDelete,
}: Props) {
  const features = data.productFeatures || [];
  const activeLangs = data.languages.filter((l) => l.isActive);

  const [selectedFeatureId, setSelectedFeatureId] = useState<number | null>(features[0]?.id ?? null);
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);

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

  const filteredFeatures = useMemo(() => {
    const q = search.trim().toLowerCase();
    return features.filter((f) => {
      if (statusFilter === 'active' && !f.isActive) return false;
      if (statusFilter === 'inactive' && f.isActive) return false;
      if (!q) return true;
      return (
        f.name.toLowerCase().includes(q) ||
        f.publicName.toLowerCase().includes(q) ||
        (f.unit || '').toLowerCase().includes(q) ||
        (f.values || []).some((v) => v.value.toLowerCase().includes(q))
      );
    });
  }, [features, search, statusFilter]);

  const activeFeature = useMemo(() => {
    return filteredFeatures.find((f) => f.id === selectedFeatureId) || filteredFeatures[0] || null;
  }, [selectedFeatureId, filteredFeatures]);

  const totalValues = useMemo(
    () => features.reduce((sum, f) => sum + (f.values?.length || 0), 0),
    [features]
  );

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
        setSelectedFeatureId(created.id);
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

  return (
    <div className="space-y-4">
      {/* Header action bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-[#1D4ED8]" />
            Gestion des Caractéristiques Produits (style PrestaShop 8.1)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {features.length} caractéristique(s) · {totalValues} valeur(s) prédéfinie(s) — affichées dans la fiche technique vitrine et utilisables sur chaque fiche produit (valeur prédéfinie ou personnalisée).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'inactive')}
            className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-700"
          >
            <option value="all">Tous statuts</option>
            <option value="active">Actives uniquement</option>
            <option value="inactive">Désactivées uniquement</option>
          </select>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher caractéristique ou valeur..."
              className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-md w-56 focus:outline-none focus:border-[#1D4ED8]"
            />
          </div>
          {canWrite && (
            <>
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
                className="px-3 py-1.5 bg-[#1D4ED8] text-white text-xs font-semibold rounded-md hover:bg-blue-700 flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Nouvelle caractéristique
              </button>
              {activeFeature && (
                <button
                  type="button"
                  onClick={() =>
                    setValueModal({
                      featureId: activeFeature.id,
                      value: '',
                      sortOrder: ((activeFeature.values?.length || 0) + 1) * 10,
                      isActive: true,
                      translations: {},
                    })
                  }
                  className="px-3 py-1.5 bg-emerald-600 text-white text-xs font-semibold rounded-md hover:bg-emerald-700 flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Ajouter valeur ({activeFeature.name})
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Master-Detail PrestaShop Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left: Product Features */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
              Caractéristiques ({filteredFeatures.length})
            </span>
          </div>
          <div className="divide-y divide-slate-100 max-h-[580px] overflow-y-auto">
            {filteredFeatures.map((f) => {
              const isSelected = activeFeature?.id === f.id;
              return (
                <div
                  key={f.id}
                  onClick={() => setSelectedFeatureId(f.id)}
                  className={`px-4 py-3 cursor-pointer flex items-center justify-between gap-2 transition ${
                    isSelected
                      ? 'bg-blue-50/80 border-l-4 border-[#1D4ED8]'
                      : 'hover:bg-slate-50 border-l-4 border-transparent'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`text-sm font-semibold truncate ${
                          f.isActive ? 'text-slate-900' : 'text-slate-400 line-through'
                        }`}
                      >
                        {f.name}
                      </span>
                      {f.unit && (
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                          {f.unit}
                        </span>
                      )}
                      <span className="text-[11px] font-medium px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                        {f.values?.length || 0}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-2 flex-wrap">
                      <span>
                        Public : <span className="font-medium text-slate-700">{f.publicName}</span>
                      </span>
                      {f.showInProductSheet && (
                        <span className="inline-flex items-center gap-0.5 text-emerald-700">
                          <Eye className="w-3 h-3" /> Fiche
                        </span>
                      )}
                      {f.showInFilters && (
                        <span className="inline-flex items-center gap-0.5 text-blue-700">
                          <Filter className="w-3 h-3" /> Filtre
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                    {canWrite && (
                      <>
                        <button
                          type="button"
                          onClick={() => toggleFeature(f)}
                          title={f.isActive ? 'Désactiver' : 'Activer'}
                          className={`p-1.5 rounded cursor-pointer ${
                            f.isActive ? 'text-emerald-600 hover:bg-emerald-50' : 'text-slate-400 hover:bg-slate-100'
                          }`}
                        >
                          <Power className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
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
                            })
                          }
                          title="Modifier la caractéristique"
                          className="p-1.5 rounded text-slate-600 hover:bg-slate-100 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        requestDelete({
                          title: 'Supprimer la caractéristique',
                          itemName: f.name,
                          description: `Cette caractéristique et ses ${f.values?.length || 0} valeur(s) prédéfinie(s) seront supprimées.`,
                          canDelete,
                          onConfirm: async () => {
                            await apiFetch(`/api/features/${f.id}`, { method: 'DELETE' });
                            if (selectedFeatureId === f.id) setSelectedFeatureId(null);
                            await onRefresh();
                            onToast('Caractéristique supprimée.');
                          },
                        })
                      }
                      title="Supprimer"
                      className="p-1.5 rounded text-red-600 hover:bg-red-50 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                    <ChevronRight className={`w-4 h-4 ${isSelected ? 'text-[#1D4ED8]' : 'text-slate-300'}`} />
                  </div>
                </div>
              );
            })}
            {filteredFeatures.length === 0 && (
              <div className="p-8 text-center text-xs text-slate-400">
                Aucune caractéristique trouvée. Cliquez sur « Nouvelle caractéristique ».
              </div>
            )}
          </div>
        </div>

        {/* Right: Predefined values for selected feature */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
          {activeFeature ? (
            <>
              <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    Valeurs prédéfinies de « {activeFeature.name} » ({activeFeature.values?.length || 0})
                  </span>
                  {activeFeature.unit && (
                    <span className="ml-2 text-[11px] text-indigo-700 font-medium">
                      Unité : {activeFeature.unit}
                    </span>
                  )}
                </div>
                {canWrite && (
                  <button
                    type="button"
                    onClick={() =>
                      setValueModal({
                        featureId: activeFeature.id,
                        value: '',
                        sortOrder: ((activeFeature.values?.length || 0) + 1) * 10,
                        isActive: true,
                        translations: {},
                      })
                    }
                    className="px-2.5 py-1 bg-[#1D4ED8] text-white text-xs font-medium rounded hover:bg-blue-700 flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Ajouter valeur
                  </button>
                )}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50/70 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="text-left px-4 py-2 font-semibold">Ordre</th>
                      <th className="text-left px-3 py-2 font-semibold">Valeur prédéfinie (FR)</th>
                      <th className="text-left px-3 py-2 font-semibold">Traductions</th>
                      <th className="text-center px-3 py-2 font-semibold">Actif</th>
                      <th className="text-right px-4 py-2 font-semibold">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(activeFeature.values || []).map((v) => (
                      <tr key={v.id} className="hover:bg-slate-50">
                        <td className="px-4 py-2.5 text-slate-500 font-mono">{v.sortOrder}</td>
                        <td className="px-3 py-2.5 font-semibold text-slate-900">
                          {v.value}
                          {activeFeature.unit ? (
                            <span className="ml-1 text-slate-400 font-normal">{activeFeature.unit}</span>
                          ) : null}
                        </td>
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
                              className="p-1.5 rounded text-red-600 hover:bg-red-50 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                    {(activeFeature.values || []).length === 0 && (
                      <tr>
                        <td colSpan={5} className="px-4 py-10 text-center text-slate-400">
                          Aucune valeur prédéfinie. Cliquez sur « Ajouter valeur » ou saisissez des valeurs personnalisées directement sur chaque fiche produit.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <div className="p-12 text-center text-xs text-slate-400">
              Sélectionnez ou créez une caractéristique à gauche.
            </div>
          )}
        </div>
      </div>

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
