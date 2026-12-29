import React, { useCallback, useEffect, useState } from 'react';
import {
  Database,
  RefreshCw,
  Trash2,
  Calendar,
  Layers,
  ShieldAlert,
  CheckSquare,
  Square,
  ChevronDown,
  ChevronRight,
  ScrollText,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { DeleteRequest } from './ConfirmDeleteModal';
import type { LogPurgePeriodPreset } from './LogPeriodPurgeBar';

interface LogSectionSummary {
  id: string;
  label: string;
  description: string;
  category: 'native' | 'module';
  locationHint: string;
  count: number;
  oldestAt: string | null;
  newestAt: string | null;
  supportsModuleFilter?: boolean;
}

interface ModuleLogBreakdown {
  moduleCode: string;
  moduleName: string;
  category: string;
  count: number;
  oldestAt: string | null;
  newestAt: string | null;
}

interface Props {
  onToast: (msg: string, type?: 'success' | 'error') => void;
  requestDelete: (req: DeleteRequest) => void;
  canDelete: boolean;
}

const fmtDateTime = (iso?: string | null) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

export const LogsManagementSettingsTab: React.FC<Props> = ({
  onToast,
  requestDelete,
  canDelete,
}) => {
  const [loading, setLoading] = useState(false);
  const [totalCount, setTotalCount] = useState(0);
  const [sections, setSections] = useState<LogSectionSummary[]>([]);
  const [moduleBreakdown, setModuleBreakdown] = useState<ModuleLogBreakdown[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [expandModules, setExpandModules] = useState(true);

  // Filtre période global appliqué aux actions
  const [preset, setPreset] = useState<LogPurgePeriodPreset>('30');
  const [startDate, setStartDate] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return d.toISOString().slice(0, 10);
  });
  const [endDate, setEndDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [purging, setPurging] = useState(false);

  const loadSummary = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{
        totalCount: number;
        sections: LogSectionSummary[];
        moduleBreakdown: ModuleLogBreakdown[];
      }>('/api/admin/logs/summary');
      setTotalCount(res.totalCount || 0);
      setSections(res.sections || []);
      setModuleBreakdown(res.moduleBreakdown || []);
    } catch (err: any) {
      onToast(err?.message || 'Impossible de charger la vue Gestion des Logs.', 'error');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  const describePeriod = () => {
    if (preset === 'all') return 'toute la période (suppression intégrale)';
    if (preset === 'date_range') return `du ${startDate || '...'} au ${endDate || '...'}`;
    return `de plus de ${preset} jours`;
  };

  const buildFilterPayload = () => {
    if (preset === 'all') return { mode: 'all' as const };
    if (preset === 'date_range') {
      return { mode: 'date_range' as const, startDate, endDate };
    }
    return { mode: 'older_than_days' as const, olderThanDays: Number(preset) };
  };

  const triggerPurge = (opts: {
    title: string;
    itemName: string;
    sections: 'all' | string[];
    moduleCode?: string;
  }) => {
    if (!canDelete) {
      onToast('Droits insuffisants pour supprimer des logs.', 'error');
      return;
    }
    if (preset === 'date_range' && !startDate && !endDate) {
      onToast('Veuillez choisir une date de début et/ou de fin.', 'error');
      return;
    }
    requestDelete({
      title: opts.title,
      itemName: `${opts.itemName} (${describePeriod()})`,
      description:
        preset === 'all'
          ? 'Toutes les entrées correspondantes seront définitivement supprimées.'
          : `Seules les entrées correspondant à la période (${describePeriod()}) seront supprimées.`,
      canDelete,
      onConfirm: async () => {
        setPurging(true);
        try {
          const res = await apiFetch<{ ok: boolean; totalDeleted: number }>('/api/admin/logs/purge', {
            method: 'POST',
            body: JSON.stringify({
              sections: opts.sections,
              moduleCode: opts.moduleCode,
              ...buildFilterPayload(),
            }),
          });
          onToast(`${res.totalDeleted} entrée(s) de logs supprimée(s).`, 'success');
          if (Array.isArray(opts.sections)) {
            setSelectedIds((prev) => prev.filter((id) => !opts.sections.includes(id)));
          } else {
            setSelectedIds([]);
          }
          await loadSummary();
        } finally {
          setPurging(false);
        }
      },
    });
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const selectAllWithLogs = () => {
    const withLogs = sections.filter((s) => s.count > 0).map((s) => s.id);
    if (selectedIds.length === withLogs.length && withLogs.length > 0) {
      setSelectedIds([]);
    } else {
      setSelectedIds(withLogs);
    }
  };

  return (
    <div className="space-y-4">
      {/* En-tête */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <ScrollText className="w-4 h-4 text-blue-700" />
            <span>Gestion centralisée des Logs (Natif & Modules)</span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Consultez le volume de tous les journaux enregistrés par le logiciel et ses modules, et purgez par période une section précise, une sélection multiple ou l’ensemble du système.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="px-3 py-1.5 rounded-lg bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-800 tabular-nums">
            Total cumulé : <span className="font-black text-blue-800">{totalCount.toLocaleString('fr-FR')}</span> entrée(s)
          </div>
          <button
            type="button"
            onClick={() => void loadSummary()}
            disabled={loading}
            className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Actualiser
          </button>
        </div>
      </div>

      {/* Barre de sélection de période et purge globale */}
      <div className="bg-slate-900 text-white rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-bold text-slate-200 inline-flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-blue-400" />
              Période à supprimer :
            </span>
            <select
              value={preset}
              onChange={(e) => setPreset(e.target.value as LogPurgePeriodPreset)}
              className="px-2.5 py-1.5 rounded bg-slate-800 border border-slate-700 text-white text-xs font-semibold"
            >
              <option value="all">Toute la période (tout vider)</option>
              <option value="7">Logs de plus de 7 jours</option>
              <option value="30">Logs de plus de 30 jours</option>
              <option value="90">Logs de plus de 90 jours</option>
              <option value="date_range">Plage personnalisée (Du ... Au ...)</option>
            </select>

            {preset === 'date_range' && (
              <div className="inline-flex flex-wrap items-center gap-1.5">
                <span className="text-slate-400">Du</span>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="px-2 py-1 rounded bg-slate-800 border border-slate-700 text-white text-xs"
                />
                <span className="text-slate-400">au</span>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="px-2 py-1 rounded bg-slate-800 border border-slate-700 text-white text-xs"
                />
              </div>
            )}
          </div>

          {canDelete && (
            <div className="flex flex-wrap items-center gap-2">
              {selectedIds.length > 0 && (
                <button
                  type="button"
                  disabled={purging}
                  onClick={() =>
                    triggerPurge({
                      title: 'Supprimer les journaux sélectionnés',
                      itemName: `${selectedIds.length} section(s) cochée(s)`,
                      sections: selectedIds,
                    })
                  }
                  className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Supprimer la sélection ({selectedIds.length})
                </button>
              )}
              <button
                type="button"
                disabled={purging || totalCount === 0}
                onClick={() =>
                  triggerPurge({
                    title: 'Purge globale de tous les logs du logiciel',
                    itemName: 'Toutes les sections (natif + modules)',
                    sections: 'all',
                  })
                }
                className="px-3.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                <ShieldAlert className="w-3.5 h-3.5" />
                Tout supprimer / Vider tous les logs ({describePeriod()})
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Tableau des sections de logs */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs">
          <button
            type="button"
            onClick={selectAllWithLogs}
            className="font-semibold text-slate-700 hover:text-blue-700 inline-flex items-center gap-1.5 cursor-pointer"
          >
            {selectedIds.length > 0 ? <CheckSquare className="w-4 h-4 text-blue-700" /> : <Square className="w-4 h-4 text-slate-400" />}
            <span>Sélectionner toutes les sections non vides</span>
          </button>
          <span className="text-[11px] text-slate-500">
            {sections.length} sources de journaux surveillées
          </span>
        </div>

        <div className="divide-y divide-slate-100">
          {sections.map((sec) => {
            const isChecked = selectedIds.includes(sec.id);
            const isModuleSection = sec.id === 'module_logs';
            return (
              <div key={sec.id} className="bg-white">
                <div className="p-3.5 hover:bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => toggleSelect(sec.id)}
                      className="mt-0.5 text-slate-500 hover:text-blue-700 cursor-pointer shrink-0"
                    >
                      {isChecked ? (
                        <CheckSquare className="w-4 h-4 text-blue-700" />
                      ) : (
                        <Square className="w-4 h-4 text-slate-300" />
                      )}
                    </button>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-slate-900">{sec.label}</span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                            sec.category === 'native'
                              ? 'bg-blue-50 text-blue-800 border border-blue-200'
                              : 'bg-indigo-50 text-indigo-800 border border-indigo-200'
                          }`}
                        >
                          {sec.category === 'native' ? 'Natif logiciel' : 'Module'}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-mono font-bold tabular-nums ${
                            sec.count > 0
                              ? 'bg-slate-900 text-white'
                              : 'bg-slate-100 text-slate-400'
                          }`}
                        >
                          {sec.count.toLocaleString('fr-FR')} entrée(s)
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600 mt-0.5">{sec.description}</p>
                      <div className="text-[10.5px] text-slate-400 mt-1 flex flex-wrap gap-x-4 gap-y-0.5">
                        <span className="inline-flex items-center gap-1">
                          <Database className="w-3 h-3" /> {sec.locationHint}
                        </span>
                        {sec.count > 0 && (
                          <span>
                            Du {fmtDateTime(sec.oldestAt)} au {fmtDateTime(sec.newestAt)}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {isModuleSection && moduleBreakdown.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setExpandModules((v) => !v)}
                        className="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
                      >
                        {expandModules ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                        <Layers className="w-3 h-3" />
                        <span>Détail modules ({moduleBreakdown.length})</span>
                      </button>
                    )}

                    {canDelete && (
                      <button
                        type="button"
                        disabled={purging || sec.count === 0}
                        onClick={() =>
                          triggerPurge({
                            title: 'Supprimer les logs de cette section',
                            itemName: sec.label,
                            sections: [sec.id],
                          })
                        }
                        className="px-2.5 py-1.5 rounded border border-red-300 bg-red-50 hover:bg-red-100 text-red-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-35"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Supprimer</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Sous-liste par module pour module_logs */}
                {isModuleSection && expandModules && moduleBreakdown.length > 0 && (
                  <div className="bg-slate-50/90 border-t border-slate-100 px-10 py-2.5 space-y-1.5">
                    <div className="text-[10.5px] font-bold uppercase tracking-wide text-slate-500 mb-1">
                      Répartition par module (suppression ciblée par module possible) :
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      {moduleBreakdown.map((mb) => (
                        <div
                          key={mb.moduleCode}
                          className="bg-white border border-slate-200 rounded-lg px-3 py-2 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 truncate">{mb.moduleName}</div>
                            <div className="text-[10px] font-mono text-slate-500 truncate">
                              {mb.moduleCode} · {mb.count} entrée(s) · {fmtDateTime(mb.newestAt)}
                            </div>
                          </div>
                          {canDelete && (
                            <button
                              type="button"
                              disabled={purging}
                              onClick={() =>
                                triggerPurge({
                                  title: 'Supprimer les logs du module',
                                  itemName: mb.moduleName,
                                  sections: ['module_logs'],
                                  moduleCode: mb.moduleCode,
                                })
                              }
                              className="px-2 py-1 rounded border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" /> Purger
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
