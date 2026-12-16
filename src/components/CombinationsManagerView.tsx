import React, { useState, useMemo } from 'react';
import { apiFetch } from '../lib/api.ts';
import type { BootstrapData, AttributeGroup, AttributeValue } from '../types/erp.ts';
import type { DeleteRequest } from './ConfirmDeleteModal.tsx';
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
  ChevronRight,
  Save,
  SlidersHorizontal,
} from 'lucide-react';
import { FeaturesManagerTab } from './FeaturesManagerTab.tsx';

interface Props {
  data: BootstrapData;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  requestDelete: (req: DeleteRequest) => void;
  canWrite: boolean;
  canDelete: boolean;
}

const GROUP_TYPE_LABELS: Record<AttributeGroup['groupType'], string> = {
  select: 'Liste déroulante',
  color: 'Nuancier couleur (hex / texture)',
  radio: 'Boutons radio / tuiles',
};

export function CombinationsManagerView({
  data,
  onRefresh,
  onToast,
  requestDelete,
  canWrite,
  canDelete,
}: Props) {
  const groups = data.attributeGroups || [];
  const features = data.productFeatures || [];
  const activeLangs = data.languages.filter((l) => l.isActive);

  const [subTab, setSubTab] = useState<'attributes' | 'features'>('attributes');
  const [selectedGroupId, setSelectedGroupId] = useState<number | null>(groups[0]?.id ?? null);
  const [rayonFilter, setRayonFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [search, setSearch] = useState('');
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

  const filteredGroups = useMemo(() => {
    const q = search.trim().toLowerCase();
    return groups.filter((g) => {
      if (rayonFilter !== 'all' && String(g.id) !== rayonFilter) return false;
      if (statusFilter === 'active' && !g.isActive) return false;
      if (statusFilter === 'inactive' && g.isActive) return false;
      if (!q) return true;
      return (
        g.name.toLowerCase().includes(q) ||
        g.publicName.toLowerCase().includes(q) ||
        (g.values || []).some((v) => v.name.toLowerCase().includes(q))
      );
    });
  }, [groups, search, rayonFilter, statusFilter]);

  const activeGroup = useMemo(() => {
    if (rayonFilter !== 'all') {
      return groups.find((g) => String(g.id) === rayonFilter) || filteredGroups[0] || null;
    }
    return filteredGroups.find((g) => g.id === selectedGroupId) || filteredGroups[0] || null;
  }, [groups, selectedGroupId, filteredGroups, rayonFilter]);

  const totalValues = useMemo(
    () => groups.reduce((sum, g) => sum + (g.values?.length || 0), 0),
    [groups]
  );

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
        setSelectedGroupId(created.id);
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

  return (
    <div className="space-y-4">
      {/* Onglets style PrestaShop 8.1 : Attributs & Combinaisons | Caractéristiques */}
      <div className="bg-white border border-slate-200 rounded-lg p-1.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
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
            <span>Attributs &amp; Combinaisons</span>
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
        </div>
        <div className="text-[11px] text-slate-500 px-2 hidden md:block">
          {subTab === 'attributes'
            ? 'Attributs = déclinaisons choisies par le client (Couleur, Taille, Capacité…)'
            : 'Caractéristiques = fiche technique fixe du produit (Matière, Origine, Puissance…)'}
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
        />
      ) : (
        <>
          {/* Header action bar */}
          <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Layers className="w-4 h-4 text-[#1D4ED8]" />
            Gestion des Combinaisons & Attributs (style PrestaShop)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {groups.length} groupe(s) · {totalValues} valeur(s) disponibles pour la création manuelle de produits, l’import dropshipping et le matching des modules.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={rayonFilter}
            onChange={(e) => {
              const val = e.target.value;
              setRayonFilter(val);
              if (val !== 'all') setSelectedGroupId(Number(val));
            }}
            className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md font-medium text-slate-800"
            title="Filtrer par rayon / groupe de combinaisons"
          >
            <option value="all">Tous les rayons ({groups.length})</option>
            {groups.map((g) => (
              <option key={g.id} value={String(g.id)}>
                Rayon : {g.name} ({g.values?.length || 0}){g.isActive ? '' : ' [Inactif]'}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'inactive')}
            className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-700"
          >
            <option value="all">Tous statuts</option>
            <option value="active">Actifs uniquement</option>
            <option value="inactive">Désactivés uniquement</option>
          </select>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher rayon ou valeur..."
              className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-md w-48 focus:outline-none focus:border-[#1D4ED8]"
            />
          </div>
          {canWrite && (
            <>
              <button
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
                className="px-3 py-1.5 bg-[#1D4ED8] text-white text-xs font-semibold rounded-md hover:bg-blue-700 flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Nouveau rayon / groupe
              </button>
              {activeGroup && (
                <button
                  onClick={() =>
                    setValueModal({
                      groupId: activeGroup.id,
                      name: '',
                      colorHex: activeGroup.isColorGroup ? '#1D4ED8' : '',
                      sortOrder: ((activeGroup.values?.length || 0) + 1) * 10,
                      isActive: true,
                      translations: {},
                    })
                  }
                  className="px-3 py-1.5 bg-emerald-600 text-white text-xs font-semibold rounded-md hover:bg-emerald-700 flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Ajouter combinaison ({activeGroup.name})
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Master-Detail PrestaShop Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left: Attribute Groups */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
              Groupes d’attributs ({filteredGroups.length})
            </span>
          </div>
          <div className="divide-y divide-slate-100 max-h-[580px] overflow-y-auto">
            {filteredGroups.map((g) => {
              const isSelected = activeGroup?.id === g.id;
              return (
                <div
                  key={g.id}
                  onClick={() => setSelectedGroupId(g.id)}
                  className={`px-4 py-3 cursor-pointer flex items-center justify-between gap-2 transition ${
                    isSelected ? 'bg-blue-50/80 border-l-4 border-[#1D4ED8]' : 'hover:bg-slate-50 border-l-4 border-transparent'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      {g.isColorGroup && <Palette className="w-3.5 h-3.5 text-pink-600 shrink-0" />}
                      <span className={`text-sm font-semibold truncate ${g.isActive ? 'text-slate-900' : 'text-slate-400 line-through'}`}>
                        {g.name}
                      </span>
                      <span className="text-[11px] font-medium px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                        {g.values?.length || 0}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Public : <span className="font-medium text-slate-700">{g.publicName}</span> · {GROUP_TYPE_LABELS[g.groupType]}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                    {canWrite && (
                      <>
                        <button
                          onClick={() => toggleGroup(g)}
                          title={g.isActive ? 'Désactiver' : 'Activer'}
                          className={`p-1.5 rounded ${g.isActive ? 'text-emerald-600 hover:bg-emerald-50' : 'text-slate-400 hover:bg-slate-100'}`}
                        >
                          <Power className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() =>
                            setGroupModal({
                              id: g.id,
                              name: g.name,
                              publicName: g.publicName,
                              groupType: g.groupType,
                              sortOrder: g.sortOrder,
                              isActive: g.isActive,
                              translations: g.translations || {},
                            })
                          }
                          title="Modifier le groupe"
                          className="p-1.5 rounded text-slate-600 hover:bg-slate-100"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                    <button
                      onClick={() =>
                        requestDelete({
                          title: 'Supprimer le groupe d’attributs',
                          itemName: g.name,
                          description: `Ce groupe et ses ${g.values?.length || 0} valeur(s) seront définitivement supprimés.`,
                          canDelete,
                          onConfirm: async () => {
                            await apiFetch(`/api/attributes/groups/${g.id}`, { method: 'DELETE' });
                            if (selectedGroupId === g.id) setSelectedGroupId(null);
                            await onRefresh();
                            onToast('Groupe d’attributs supprimé.');
                          },
                        })
                      }
                      title="Supprimer"
                      className="p-1.5 rounded text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                    <ChevronRight className={`w-4 h-4 ${isSelected ? 'text-[#1D4ED8]' : 'text-slate-300'}`} />
                  </div>
                </div>
              );
            })}
            {filteredGroups.length === 0 && (
              <div className="p-8 text-center text-xs text-slate-400">
                Aucun groupe d’attributs trouvé.
              </div>
            )}
          </div>
        </div>

        {/* Right: Values for selected group */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
          {activeGroup ? (
            <>
              <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    Valeurs de « {activeGroup.name} » ({activeGroup.values?.length || 0})
                  </span>
                  <span className="ml-2 text-[11px] text-slate-500">
                    Type : {GROUP_TYPE_LABELS[activeGroup.groupType]}
                  </span>
                </div>
                {canWrite && (
                  <button
                    onClick={() =>
                      setValueModal({
                        groupId: activeGroup.id,
                        name: '',
                        colorHex: activeGroup.isColorGroup ? '#0F172A' : '',
                        sortOrder: ((activeGroup.values?.length || 0) + 1) * 10,
                        isActive: true,
                        translations: {},
                      })
                    }
                    className="px-2.5 py-1 bg-[#1D4ED8] text-white text-xs font-medium rounded hover:bg-blue-700 flex items-center gap-1"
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
                      {activeGroup.isColorGroup && <th className="text-left px-3 py-2 font-semibold">Couleur</th>}
                      <th className="text-left px-3 py-2 font-semibold">Nom (FR)</th>
                      <th className="text-left px-3 py-2 font-semibold">Traductions</th>
                      <th className="text-center px-3 py-2 font-semibold">Actif</th>
                      <th className="text-right px-4 py-2 font-semibold">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(activeGroup.values || []).map((v) => (
                      <tr key={v.id} className="hover:bg-slate-50">
                        <td className="px-4 py-2.5 text-slate-500 font-mono">{v.sortOrder}</td>
                        {activeGroup.isColorGroup && (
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
                            onClick={() => toggleValue(v)}
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold ${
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
                                className="p-1.5 rounded text-slate-600 hover:bg-slate-100"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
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
                              className="p-1.5 rounded text-red-600 hover:bg-red-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                    {(activeGroup.values || []).length === 0 && (
                      <tr>
                        <td colSpan={6} className="px-4 py-10 text-center text-slate-400">
                          Aucune valeur dans ce groupe. Cliquez sur « Ajouter valeur ».
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <div className="p-12 text-center text-xs text-slate-400">
              Sélectionnez ou créez un groupe d’attributs à gauche.
            </div>
          )}
        </div>
      </div>

      {/* Group Modal */}
      {groupModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl border border-slate-200 w-full max-w-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <h3 className="text-sm font-bold text-slate-900">
                {groupModal.id ? 'Modifier le groupe d’attributs' : 'Nouveau groupe d’attributs'}
              </h3>
              <button onClick={() => setGroupModal(null)} className="text-slate-400 hover:text-slate-700">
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
              <label className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  checked={groupModal.isActive}
                  onChange={(e) => setGroupModal({ ...groupModal, isActive: e.target.checked })}
                />
                <span className="font-medium text-slate-700">Groupe actif</span>
              </label>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button onClick={() => setGroupModal(null)} className="px-3 py-1.5 text-xs border border-slate-300 rounded-md bg-white">
                Annuler
              </button>
              <button
                onClick={saveGroup}
                disabled={busy}
                className="px-4 py-1.5 text-xs font-semibold bg-[#1D4ED8] text-white rounded-md hover:bg-blue-700 flex items-center gap-1.5 disabled:opacity-50"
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
              <button onClick={() => setValueModal(null)} className="text-slate-400 hover:text-slate-700">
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
              {activeGroup?.isColorGroup && (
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
              <label className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  checked={valueModal.isActive}
                  onChange={(e) => setValueModal({ ...valueModal, isActive: e.target.checked })}
                />
                <span className="font-medium text-slate-700">Valeur active</span>
              </label>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button onClick={() => setValueModal(null)} className="px-3 py-1.5 text-xs border border-slate-300 rounded-md bg-white">
                Annuler
              </button>
              <button
                onClick={saveValue}
                disabled={busy}
                className="px-4 py-1.5 text-xs font-semibold bg-emerald-600 text-white rounded-md hover:bg-emerald-700 flex items-center gap-1.5 disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                Enregistrer
              </button>
            </div>
          </div>
        </div>
      )}
        </>
      )}
    </div>
  );
}
