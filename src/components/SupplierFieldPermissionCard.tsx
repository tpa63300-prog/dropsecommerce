import React, { useEffect, useMemo, useState } from 'react';
import { Lock, Shield, Users, Save, CheckCircle2, Search, Eye } from 'lucide-react';
import type { BootstrapData } from '../types/erp.ts';
import { apiFetch } from '../lib/api.ts';
import {
  type SupplierFieldEditMode,
  type SupplierIdentifierFieldKey,
  SUPPLIER_FIELD_LABELS,
  canEditSupplierIdentifier,
  describeSupplierFieldRule,
  getSupplierIdentifiersPolicyFromAdminUi,
} from '../lib/supplierIdentifiersPolicy.ts';

interface Props {
  data: BootstrapData;
  field: SupplierIdentifierFieldKey;
  sectionTitle?: string;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}

export const SupplierFieldPermissionCard: React.FC<Props> = ({
  data,
  field,
  sectionTitle,
  onRefresh,
  onToast,
}) => {
  const isAdmin = Boolean(data.currentEmployee?.isSuperAdmin);
  const meta = SUPPLIER_FIELD_LABELS[field];
  const savedPolicy = useMemo(
    () => getSupplierIdentifiersPolicyFromAdminUi(data.company?.adminUiConfig as Record<string, any> | undefined),
    [data.company?.adminUiConfig]
  );
  const savedRule = savedPolicy[field];

  const [mode, setMode] = useState<SupplierFieldEditMode>(savedRule.mode);
  const [selectedIds, setSelectedIds] = useState<number[]>(savedRule.allowedEmployeeIds);
  const [empSearch, setEmpSearch] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setMode(savedRule.mode);
    setSelectedIds(savedRule.allowedEmployeeIds);
  }, [savedRule.mode, savedRule.allowedEmployeeIds]);

  const currentUserCanEdit = useMemo(
    () => canEditSupplierIdentifier(savedPolicy, field, data.currentEmployee),
    [savedPolicy, field, data.currentEmployee]
  );

  const isDirty = useMemo(() => {
    if (mode !== savedRule.mode) return true;
    const a = [...selectedIds].sort((x, y) => x - y).join(',');
    const b = [...savedRule.allowedEmployeeIds].sort((x, y) => x - y).join(',');
    return a !== b;
  }, [mode, selectedIds, savedRule]);

  const employeesList = useMemo(() => {
    const q = empSearch.trim().toLowerCase();
    return (data.employees || []).filter(
      (e) =>
        !q ||
        `${e.firstName} ${e.lastName}`.toLowerCase().includes(q) ||
        e.email.toLowerCase().includes(q) ||
        (e.roleName || '').toLowerCase().includes(q)
    );
  }, [data.employees, empSearch]);

  const toggleEmployee = (empId: number) => {
    setSelectedIds((prev) =>
      prev.includes(empId) ? prev.filter((id) => id !== empId) : [...prev, empId]
    );
  };

  const handleSave = async () => {
    if (!isAdmin) {
      onToast('Seul un Super Administrateur peut modifier cette règle de protection.', 'error');
      return;
    }
    setSaving(true);
    try {
      await apiFetch('/api/settings/supplier-identifiers-policy', {
        method: 'PUT',
        body: JSON.stringify({
          field,
          mode,
          allowedEmployeeIds: mode === 'selected_employees' ? selectedIds : [],
        }),
      });
      onToast(`Règle de modification « ${meta.short} » enregistrée.`);
      await onRefresh();
    } catch (err: any) {
      onToast(err?.message || 'Erreur lors de la sauvegarde de la règle.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Lock className="w-4 h-4 text-slate-700" />
            <span>{sectionTitle || `Droit de modification du ${meta.short}`}</span>
          </h3>
          <p className="text-xs text-slate-500 mt-1">{meta.description}</p>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-semibold border ${
            currentUserCanEdit
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
              : 'bg-slate-100 text-slate-700 border-slate-300'
          }`}
        >
          {currentUserCanEdit ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
          <span>
            {currentUserCanEdit
              ? `Modifiable pour votre compte (${data.currentEmployee?.name || 'Actuel'})`
              : `Lecture seule pour votre compte`}
          </span>
        </span>
      </div>

      {/* Rappel du comportement */}
      <div className="bg-slate-50 border border-slate-200 rounded-md p-3 text-[11.5px] text-slate-600 space-y-1">
        <div>
          <strong className="text-slate-800">Création manuelle :</strong> la saisie du{' '}
          <span className="font-semibold">{meta.short}</span> reste possible lors de la création initiale d’un produit.
          Une fois la fiche créée, le champ passe automatiquement en lecture seule pour tout employé non autorisé.
        </div>
        <div>
          <strong className="text-slate-800">Imports automatiques (API, scraper, lot, Studio Pré-Import) :</strong> la valeur
          fournisseur est renseignée automatiquement et reste verrouillée en visualisation si l’option ci-dessous interdit la modification.
        </div>
      </div>

      {/* Les 3 options exactes */}
      <div className="space-y-2.5">
        <label
          className={`flex items-start gap-3 p-3.5 rounded-lg border transition-colors ${
            mode === 'admin_only'
              ? 'border-blue-500 bg-blue-50/50'
              : 'border-slate-200 hover:bg-slate-50'
          } ${isAdmin ? 'cursor-pointer' : 'opacity-70 cursor-not-allowed'}`}
        >
          <input
            type="radio"
            name={`sup-field-mode-${field}`}
            checked={mode === 'admin_only'}
            disabled={!isAdmin}
            onChange={() => setMode('admin_only')}
            className="mt-0.5"
          />
          <div className="flex-1 min-w-0">
            <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5 text-blue-700" />
              <span>Permettre de modifier le {meta.short} (uniquement pour admin)</span>
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Seuls les comptes Super Administrateur peuvent modifier le {meta.short} sur les fiches produits, déclinaisons et Studio Pré-Import. Tous les autres employés voient uniquement la valeur en lecture seule.
            </p>
          </div>
        </label>

        <label
          className={`flex items-start gap-3 p-3.5 rounded-lg border transition-colors ${
            mode === 'selected_employees'
              ? 'border-indigo-500 bg-indigo-50/40'
              : 'border-slate-200 hover:bg-slate-50'
          } ${isAdmin ? 'cursor-pointer' : 'opacity-70 cursor-not-allowed'}`}
        >
          <input
            type="radio"
            name={`sup-field-mode-${field}`}
            checked={mode === 'selected_employees'}
            disabled={!isAdmin}
            onChange={() => setMode('selected_employees')}
            className="mt-0.5"
          />
          <div className="flex-1 min-w-0">
            <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-indigo-700" />
              <span>Permettre de modifier le {meta.short} (uniquement pour certains employés sélectionnés)</span>
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Seuls les employés cochés ci-dessous pourront modifier le {meta.short}. Pour tous les autres comptes (non cochés), le champ sera en lecture seule.
            </p>
          </div>
        </label>

        {mode === 'selected_employees' && (
          <div className="ml-6 p-3.5 bg-slate-50 border border-indigo-200 rounded-lg space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-indigo-950">
                Employés autorisés ({selectedIds.length} sélectionné{selectedIds.length > 1 ? 's' : ''})
              </span>
              <div className="relative w-full sm:w-56">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={empSearch}
                  onChange={(e) => setEmpSearch(e.target.value)}
                  placeholder="Filtrer un employé..."
                  className="w-full pl-8 pr-2.5 py-1 text-xs border border-slate-300 rounded bg-white"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-1">
              {employeesList.map((emp) => {
                const checked = selectedIds.includes(emp.id);
                return (
                  <label
                    key={emp.id}
                    className={`flex items-center gap-2.5 p-2 rounded border text-xs ${
                      checked
                        ? 'bg-indigo-100/70 border-indigo-400 text-indigo-950'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    } ${isAdmin ? 'cursor-pointer' : 'opacity-70 cursor-not-allowed'}`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={!isAdmin}
                      onChange={() => toggleEmployee(emp.id)}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold truncate">
                        {emp.firstName} {emp.lastName}
                        {emp.isSuperAdmin && (
                          <span className="ml-1.5 px-1.5 py-0.5 text-[9.5px] font-bold rounded bg-slate-800 text-white">
                            Admin
                          </span>
                        )}
                      </div>
                      <div className="text-[10.5px] text-slate-500 truncate">
                        {emp.roleName} · {emp.email}
                      </div>
                    </div>
                  </label>
                );
              })}
              {employeesList.length === 0 && (
                <div className="col-span-2 text-center py-4 text-xs text-slate-400">
                  Aucun employé trouvé.
                </div>
              )}
            </div>
            {selectedIds.length === 0 && (
              <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded px-2.5 py-1.5">
                Attention : aucun employé n’est sélectionné. Tant que la liste est vide, personne ne pourra modifier le {meta.short}.
              </p>
            )}
          </div>
        )}

        <label
          className={`flex items-start gap-3 p-3.5 rounded-lg border transition-colors ${
            mode === 'nobody'
              ? 'border-red-400 bg-red-50/50'
              : 'border-slate-200 hover:bg-slate-50'
          } ${isAdmin ? 'cursor-pointer' : 'opacity-70 cursor-not-allowed'}`}
        >
          <input
            type="radio"
            name={`sup-field-mode-${field}`}
            checked={mode === 'nobody'}
            disabled={!isAdmin}
            onChange={() => setMode('nobody')}
            className="mt-0.5"
          />
          <div className="flex-1 min-w-0">
            <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-red-600" />
              <span>Ne pas permettre de modifier le {meta.short} (pour personne)</span>
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Verrouillage intégral pour tous les comptes, y compris les administrateurs. La valeur reste uniquement visible en mode consultation (jusqu’à ce que vous changiez cette option).
            </p>
          </div>
        </label>
      </div>

      {/* Pied de carte avec résumé + bouton enregistrer */}
      <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
        <div className="text-[11.5px] text-slate-600">
          Règle active :{' '}
          <strong className="text-slate-900">
            {describeSupplierFieldRule(savedRule, data.employees)}
          </strong>
        </div>

        {isAdmin ? (
          <button
            type="button"
            onClick={handleSave}
            disabled={saving || !isDirty}
            className="px-4 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Enregistrement...' : `Enregistrer la règle ${meta.short}`}</span>
          </button>
        ) : (
          <span className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded px-2.5 py-1">
            Modification réservée au Super Administrateur
          </span>
        )}
      </div>
    </div>
  );
};
