import React, { useState } from 'react';
import { Trash2, Calendar, AlertTriangle, Check, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { formatDateFr } from '../lib/dateFormat.ts';
import type { DeleteRequest } from './ConfirmDeleteModal';

export type LogPurgePeriodPreset = 'all' | '7' | '30' | '90' | 'date_range';

export interface LogPeriodPurgeBarProps {
  section: string;
  sectionLabel?: string;
  moduleCode?: string;
  onPurged?: () => Promise<void> | void;
  onToast?: (msg: string, type?: 'success' | 'error') => void;
  canDelete?: boolean;
  compact?: boolean;
  dark?: boolean;
  requestDelete?: (req: DeleteRequest) => void;
}

export const LogPeriodPurgeBar: React.FC<LogPeriodPurgeBarProps> = ({
  section,
  sectionLabel = 'ces logs',
  moduleCode,
  onPurged,
  onToast,
  canDelete = true,
  compact = false,
  dark = false,
  requestDelete,
}) => {
  const [preset, setPreset] = useState<LogPurgePeriodPreset>('30');
  const [startDate, setStartDate] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return d.toISOString().slice(0, 10);
  });
  const [endDate, setEndDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [busy, setBusy] = useState(false);
  const [inlineConfirm, setInlineConfirm] = useState(false);

  if (!canDelete) return null;

  const describePeriod = () => {
    if (preset === 'all') return 'toute la période (suppression intégrale)';
    if (preset === 'date_range') return `la plage du ${startDate ? formatDateFr(startDate) : '...'} au ${endDate ? formatDateFr(endDate) : '...'}`;
    return `les entrées de plus de ${preset} jours`;
  };

  const executePurge = async () => {
    if (preset === 'date_range' && !startDate && !endDate) {
      onToast?.('Sélectionnez une date de début et/ou de fin.', 'error');
      return;
    }
    setBusy(true);
    try {
      const payload =
        preset === 'all'
          ? { sections: [section], moduleCode, mode: 'all' }
          : preset === 'date_range'
            ? { sections: [section], moduleCode, mode: 'date_range', startDate, endDate }
            : { sections: [section], moduleCode, mode: 'older_than_days', olderThanDays: Number(preset) };

      const res = await apiFetch<{ ok: boolean; totalDeleted: number }>('/api/admin/logs/purge', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      onToast?.(
        `${res.totalDeleted} entrée(s) supprimée(s) (${describePeriod()}).`,
        'success'
      );
      setInlineConfirm(false);
      if (onPurged) await onPurged();
    } catch (err: any) {
      onToast?.(err?.message || 'Erreur lors de la suppression des logs.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleClickPurge = () => {
    if (preset === 'date_range' && !startDate && !endDate) {
      onToast?.('Sélectionnez une date de début et/ou de fin.', 'error');
      return;
    }
    if (requestDelete) {
      requestDelete({
        title: 'Supprimer les logs par période',
        itemName: `${sectionLabel}${moduleCode ? ` (${moduleCode})` : ''} — ${describePeriod()}`,
        description:
          preset === 'all'
            ? 'Toutes les entrées de ce journal seront définitivement effacées.'
            : `Seules les entrées correspondant à ${describePeriod()} seront supprimées.`,
        canDelete,
        onConfirm: executePurge,
      });
      return;
    }
    setInlineConfirm(true);
  };

  const selectCls = dark
    ? 'bg-slate-900 border-slate-700 text-slate-100'
    : 'bg-white border-slate-300 text-slate-800';
  const inputCls = dark
    ? 'bg-slate-900 border-slate-700 text-slate-100'
    : 'bg-white border-slate-300 text-slate-800';

  return (
    <div
      className={`flex flex-wrap items-center gap-1.5 ${
        compact ? 'text-[11px]' : 'text-xs'
      }`}
    >
      <div className="inline-flex items-center gap-1">
        <Calendar className={`w-3.5 h-3.5 ${dark ? 'text-slate-400' : 'text-slate-500'}`} />
        <select
          value={preset}
          onChange={(e) => {
            setPreset(e.target.value as LogPurgePeriodPreset);
            setInlineConfirm(false);
          }}
          disabled={busy}
          className={`px-2 py-1 border rounded ${selectCls} ${compact ? 'text-[11px]' : 'text-xs'}`}
          title="Choisir la période des logs à supprimer"
        >
          <option value="all">Toute la période (tout vider)</option>
          <option value="7">Plus de 7 jours</option>
          <option value="30">Plus de 30 jours</option>
          <option value="90">Plus de 90 jours</option>
          <option value="date_range">Plage personnalisée (Du / Au)</option>
        </select>
      </div>

      {preset === 'date_range' && (
        <div className="inline-flex flex-wrap items-center gap-1">
          <span className={dark ? 'text-slate-400' : 'text-slate-500'}>Du</span>
          <input
            type="date"
            value={startDate}
            onChange={(e) => {
              setStartDate(e.target.value);
              setInlineConfirm(false);
            }}
            disabled={busy}
            className={`px-1.5 py-1 border rounded ${inputCls} ${compact ? 'text-[11px]' : 'text-xs'}`}
          />
          <span className={dark ? 'text-slate-400' : 'text-slate-500'}>au</span>
          <input
            type="date"
            value={endDate}
            onChange={(e) => {
              setEndDate(e.target.value);
              setInlineConfirm(false);
            }}
            disabled={busy}
            className={`px-1.5 py-1 border rounded ${inputCls} ${compact ? 'text-[11px]' : 'text-xs'}`}
          />
        </div>
      )}

      {!inlineConfirm ? (
        <button
          type="button"
          onClick={handleClickPurge}
          disabled={busy}
          className={`px-2.5 py-1 rounded border font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 ${
            dark
              ? 'border-red-500/40 bg-red-500/15 text-red-300 hover:bg-red-500/25'
              : 'border-red-300 bg-red-50 text-red-700 hover:bg-red-100'
          }`}
          title={`Supprimer ${sectionLabel} sur la période choisie`}
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>{busy ? 'Suppression...' : 'Supprimer logs'}</span>
        </button>
      ) : (
        <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-red-400 bg-red-50 text-red-900">
          <AlertTriangle className="w-3.5 h-3.5 text-red-600" />
          <span className="font-semibold">Confirmer ({preset === 'all' ? 'tout' : preset === 'date_range' ? 'plage' : `>${preset}j`}) ?</span>
          <button
            type="button"
            disabled={busy}
            onClick={executePurge}
            className="px-1.5 py-0.5 rounded bg-red-600 text-white font-bold hover:bg-red-700 inline-flex items-center gap-0.5 cursor-pointer"
          >
            <Check className="w-3 h-3" /> Oui
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => setInlineConfirm(false)}
            className="px-1.5 py-0.5 rounded bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 inline-flex items-center gap-0.5 cursor-pointer"
          >
            <X className="w-3 h-3" /> Non
          </button>
        </div>
      )}
    </div>
  );
};
