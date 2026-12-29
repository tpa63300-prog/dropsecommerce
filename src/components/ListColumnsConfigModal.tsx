import React, { useEffect, useState } from 'react';
import {
  X,
  ArrowUp,
  ArrowDown,
  Eye,
  EyeOff,
  Save,
  RotateCcw,
  SlidersHorizontal,
  Link2,
  AlignJustify,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import type { BootstrapData } from '../types/erp.ts';
import {
  LIST_COLUMNS_CATALOG,
  resolveListColumns,
  type AdminColumnUserPref,
  type AdminListKey,
  type ColumnClickAction,
  type ColumnDetailLevel,
} from '../lib/listColumns.ts';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  initialListKey: AdminListKey;
  allowSwitchList?: boolean;
  data: BootstrapData;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}

const LIST_LABELS: Record<AdminListKey, string> = {
  orders: 'Liste des Commandes',
  customers: 'Liste des Clients',
  products: 'Liste des Produits',
  drafts: 'Tous les brouillons',
  categories: 'Catégorie & Sous-cat.',
  combinations: 'Déclinaisons & Caractéristiques',
};

export const ListColumnsConfigPanel: React.FC<{
  initialListKey: AdminListKey;
  allowSwitchList?: boolean;
  data: BootstrapData;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  onDone?: () => void;
}> = ({ initialListKey, allowSwitchList = true, data, onRefresh, onToast, onDone }) => {
  const [listKey, setListKey] = useState<AdminListKey>(initialListKey);
  const [rows, setRows] = useState<AdminColumnUserPref[]>([]);
  const [saving, setSaving] = useState(false);

  const loadForKey = (k: AdminListKey) => {
    const resolved = resolveListColumns(k, data.company?.adminUiConfig?.listColumnsConfig);
    setRows(
      resolved.map((r) => ({
        id: r.id,
        visible: r.visible,
        order: r.order,
        detailLevel: r.detailLevel,
        clickAction: r.clickAction,
        customLabel: r.customLabel || '',
      }))
    );
  };

  useEffect(() => {
    setListKey(initialListKey);
  }, [initialListKey]);

  useEffect(() => {
    loadForKey(listKey);
  }, [listKey, data.company?.adminUiConfig?.listColumnsConfig]);

  const catalog = LIST_COLUMNS_CATALOG[listKey];

  const moveRow = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= rows.length) return;
    const next = [...rows];
    const tmp = next[idx];
    next[idx] = next[target];
    next[target] = tmp;
    setRows(next.map((r, i) => ({ ...r, order: i + 1 })));
  };

  const updateRow = (id: string, patch: Partial<AdminColumnUserPref>) => {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const handleReset = () => {
    setRows(
      catalog.map((def, idx) => ({
        id: def.id,
        visible: def.defaultVisible,
        order: idx + 1,
        detailLevel: def.defaultDetail,
        clickAction: def.defaultClickAction,
        customLabel: '',
      }))
    );
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const currentUi = data.company?.adminUiConfig || {};
      const nextListMap = {
        ...(currentUi.listColumnsConfig || {}),
        [listKey]: rows.map((r, idx) => ({ ...r, order: idx + 1 })),
      };
      await apiFetch('/api/settings/company', {
        method: 'PUT',
        body: JSON.stringify({
          ...data.company,
          adminUiConfig: {
            ...currentUi,
            listColumnsConfig: nextListMap,
          },
        }),
      });
      onToast(`Colonnes enregistrées pour « ${LIST_LABELS[listKey]} ».`, 'success');
      await onRefresh();
      if (onDone) onDone();
    } catch (e: any) {
      onToast(e?.message || 'Erreur sauvegarde des colonnes.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {allowSwitchList && (
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
          {(['orders', 'customers', 'products', 'drafts', 'categories', 'combinations'] as AdminListKey[]).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setListKey(k)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${
                listKey === k
                  ? 'bg-blue-700 text-white border-blue-700'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {LIST_LABELS[k]}
            </button>
          ))}
        </div>
      )}

      <div className="text-xs text-slate-600 bg-blue-50/70 border border-blue-200 rounded-lg p-3">
        Activez/désactivez chaque colonne, ajustez son <strong>ordre</strong>, choisissez le niveau de détail (<strong>Compact</strong> vs <strong>Détaillé</strong>) et définissez <strong>l’action au clic</strong> (par exemple : cliquer sur le nom du contact dans la liste des commandes ouvre directement sa fiche modale sans quitter la page).
      </div>

      <div className="space-y-2 max-h-[55vh] overflow-y-auto pr-1">
        {rows.map((row, idx) => {
          const def = catalog.find((c) => c.id === row.id);
          if (!def) return null;
          return (
            <div
              key={row.id}
              className={`border rounded-xl p-3 transition-all ${
                row.visible ? 'bg-white border-slate-200' : 'bg-slate-50 border-slate-200/70 opacity-75'
              }`}
            >
              <div className="flex flex-wrap items-center gap-3">
                {/* Order controls */}
                <div className="flex flex-col gap-0.5">
                  <button
                    type="button"
                    onClick={() => moveRow(idx, -1)}
                    disabled={idx === 0}
                    className="p-0.5 rounded hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                    title="Monter"
                  >
                    <ArrowUp className="w-3.5 h-3.5 text-slate-600" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveRow(idx, 1)}
                    disabled={idx === rows.length - 1}
                    className="p-0.5 rounded hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                    title="Descendre"
                  >
                    <ArrowDown className="w-3.5 h-3.5 text-slate-600" />
                  </button>
                </div>

                {/* Visibility Toggle */}
                <button
                  type="button"
                  onClick={() => updateRow(row.id, { visible: !row.visible })}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer shrink-0 ${
                    row.visible
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-slate-100 text-slate-500 border-slate-200'
                  }`}
                >
                  {row.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                  {row.visible ? 'Affichée' : 'Masquée'}
                </button>

                {/* Name & Description */}
                <div className="flex-1 min-w-[180px]">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-900">
                      #{idx + 1} · {def.label}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500">{def.description}</div>
                </div>

                {/* Detail level */}
                <div className="min-w-[165px]">
                  <label className="text-[10px] font-semibold text-slate-500 uppercase flex items-center gap-1 mb-0.5">
                    <AlignJustify className="w-3 h-3" /> Niveau de détail
                  </label>
                  <select
                    value={row.detailLevel}
                    onChange={(e) => updateRow(row.id, { detailLevel: e.target.value as ColumnDetailLevel })}
                    className="w-full border border-slate-300 rounded-md px-2 py-1 text-xs bg-white"
                  >
                    <option value="compact">Peu de détails — {def.compactPreview}</option>
                    <option value="detailed">Beaucoup de détails — {def.detailedPreview}</option>
                  </select>
                </div>

                {/* Click action */}
                <div className="min-w-[210px]">
                  <label className="text-[10px] font-semibold text-slate-500 uppercase flex items-center gap-1 mb-0.5">
                    <Link2 className="w-3 h-3" /> Action au clic
                  </label>
                  <select
                    value={row.clickAction}
                    onChange={(e) => updateRow(row.id, { clickAction: e.target.value as ColumnClickAction })}
                    className="w-full border border-slate-300 rounded-md px-2 py-1 text-xs bg-white"
                  >
                    {def.allowedClickActions.map((act) => (
                      <option key={act.value} value={act.value}>
                        {act.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex items-center justify-between pt-3 border-t border-slate-200">
        <button
          type="button"
          onClick={handleReset}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg border border-slate-200 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" /> Réinitialiser par défaut
        </button>
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-700 text-white hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
        >
          <Save className="w-3.5 h-3.5" />
          {saving ? 'Enregistrement…' : 'Enregistrer la vue'}
        </button>
      </div>
    </div>
  );
};

export const ListColumnsConfigModal: React.FC<Props> = ({
  isOpen,
  onClose,
  initialListKey,
  allowSwitchList = true,
  data,
  onRefresh,
  onToast,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-4xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-blue-700" />
            <h3 className="text-sm font-bold text-slate-900">
              Personnalisation des colonnes, détails & liens — {LIST_LABELS[initialListKey]}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5">
          <ListColumnsConfigPanel
            initialListKey={initialListKey}
            allowSwitchList={allowSwitchList}
            data={data}
            onRefresh={onRefresh}
            onToast={onToast}
            onDone={onClose}
          />
        </div>
      </div>
    </div>
  );
};
