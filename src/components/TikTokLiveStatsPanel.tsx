import React, { useMemo, useState } from 'react';
import { Calendar, Maximize2, Radio, TrendingUp } from 'lucide-react';
import { TikTokLogo } from './TikTokLogo.tsx';

export interface TikTokFinancialStats {
  totalLotsCount: number;
  totalRevenueTtc: number;
  totalRevenueHt: number;
  totalPurchaseCostHt: number;
  totalShippingHt: number;
  totalTax: number;
  netMarginHt: number;
  netMarginRatePct: number;
  paidCount: number;
  paidAmountTtc: number;
  awaitingPaymentCount: number;
  awaitingPaymentAmountTtc: number;
  reservedUnpaidCount: number;
  reservedUnpaidAmountTtc: number;
  expiredCount: number;
  expiredAmountTtc: number;
  failedCount: number;
  failedAmountTtc: number;
  cancelledCount: number;
  cancelledAmountTtc: number;
  relistedCount: number;
  avgWinningTtc: number;
  paymentConversionPct: number;
}

export interface TikTokSessionStatRow {
  sessionId: number | null;
  title: string;
  tiktokLiveId: string;
  status: string;
  startedAt: string;
  endedAt: string | null;
  stats: TikTokFinancialStats;
}

interface Props {
  globalStats: TikTokFinancialStats;
  sessionStats: TikTokSessionStatRow[];
  activeSessionId?: number | null;
  compact?: boolean;
  onOpenFullscreen?: () => void;
  title?: string;
}

const eur = (n: number) => `${(Number(n) || 0).toFixed(2).replace('.', ',')} €`;

function fmtDateFr(iso: string | null): string {
  if (!iso) return 'En cours';
  try {
    return new Date(iso).toLocaleDateString('fr-FR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export const TikTokLiveStatsPanel: React.FC<Props> = ({
  globalStats,
  sessionStats,
  activeSessionId,
  compact = false,
  onOpenFullscreen,
  title = 'Statistiques complètes TikTok Live & Enchères',
}) => {
  const [selectedKey, setSelectedKey] = useState<string>('all');

  const selectedSession = useMemo(() => {
    if (selectedKey === 'all') return null;
    return sessionStats.find((s) => String(s.sessionId ?? 'none') === selectedKey) || null;
  }, [selectedKey, sessionStats]);

  const activeStats = selectedSession ? selectedSession.stats : globalStats;

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      {/* En-tête + Sélecteur de session */}
      <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
            <TikTokLogo className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-xs sm:text-sm font-bold text-slate-900 truncate">{title}</h3>
            <p className="text-[11px] text-slate-500 truncate">
              {selectedSession
                ? `${selectedSession.title} · ${fmtDateFr(selectedSession.startedAt)}`
                : `Cumul global de toutes les sessions (${sessionStats.filter((s) => s.sessionId !== null).length} session(s))`}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 text-xs">
            <Calendar className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            <select
              value={selectedKey}
              onChange={(e) => setSelectedKey(e.target.value)}
              className="px-2.5 py-1.5 rounded-md border border-slate-300 bg-white text-xs font-semibold text-slate-800 max-w-[260px]"
            >
              <option value="all">Toutes les sessions Live (global)</option>
              {sessionStats.map((s) => (
                <option key={String(s.sessionId ?? 'none')} value={String(s.sessionId ?? 'none')}>
                  {s.status === 'active' ? '● EN COURS · ' : ''}
                  {s.title} ({new Date(s.startedAt).toLocaleDateString('fr-FR')}) — {eur(s.stats.totalRevenueTtc)}
                </option>
              ))}
            </select>
          </div>

          {onOpenFullscreen && (
            <button
              type="button"
              onClick={onOpenFullscreen}
              className="px-3 py-1.5 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span>Régie plein écran</span>
            </button>
          )}
        </div>
      </div>

      {/* Grille KPIs financiers complets */}
      <div className="p-4 space-y-4">
        <div className={`grid grid-cols-2 sm:grid-cols-3 ${compact ? 'xl:grid-cols-6' : 'lg:grid-cols-6'} gap-2.5`}>
          <div className="border border-emerald-200 bg-emerald-50/70 rounded-lg p-3">
            <div className="text-[11px] font-medium text-emerald-900">CA encaissé TTC</div>
            <div className="text-lg font-black font-mono tabular-nums text-emerald-950 mt-0.5">
              {eur(activeStats.totalRevenueTtc)}
            </div>
            <div className="text-[10px] text-emerald-800 font-mono tabular-nums">
              HT : {eur(activeStats.totalRevenueHt)}
            </div>
          </div>

          <div className="border border-slate-200 bg-slate-50/80 rounded-lg p-3">
            <div className="text-[11px] font-medium text-slate-600">Prix d’achat total HT</div>
            <div className="text-lg font-black font-mono tabular-nums text-slate-900 mt-0.5">
              {eur(activeStats.totalPurchaseCostHt)}
            </div>
            <div className="text-[10px] text-slate-500 font-mono tabular-nums">
              TVA : {eur(activeStats.totalTax)}
            </div>
          </div>

          <div className="border border-sky-200 bg-sky-50/70 rounded-lg p-3">
            <div className="text-[11px] font-medium text-sky-900">Frais de transport HT</div>
            <div className="text-lg font-black font-mono tabular-nums text-sky-950 mt-0.5">
              {eur(activeStats.totalShippingHt)}
            </div>
            <div className="text-[10px] text-sky-800 font-mono tabular-nums">
              Panier moy. {eur(activeStats.avgWinningTtc)}
            </div>
          </div>

          <div className={`border rounded-lg p-3 ${activeStats.netMarginHt >= 0 ? 'border-indigo-200 bg-indigo-50/70' : 'border-rose-200 bg-rose-50/70'}`}>
            <div className="text-[11px] font-medium text-slate-700 flex items-center gap-1">
              <TrendingUp className="w-3 h-3 text-indigo-700" />
              <span>Marge nette HT</span>
            </div>
            <div className={`text-lg font-black font-mono tabular-nums mt-0.5 ${activeStats.netMarginHt >= 0 ? 'text-indigo-950' : 'text-rose-800'}`}>
              {eur(activeStats.netMarginHt)}
            </div>
            <div className="text-[10px] text-slate-600 font-mono tabular-nums">
              Taux : {activeStats.netMarginRatePct.toFixed(1)} %
            </div>
          </div>

          <div className="border border-emerald-200 bg-white rounded-lg p-3">
            <div className="text-[11px] font-medium text-slate-600">Ventes payées</div>
            <div className="text-lg font-black font-mono tabular-nums text-emerald-700 mt-0.5">
              {activeStats.paidCount}
            </div>
            <div className="text-[10px] text-slate-500 font-mono tabular-nums">
              Conv. : {activeStats.paymentConversionPct.toFixed(1)} %
            </div>
          </div>

          <div className="border border-amber-200 bg-amber-50/60 rounded-lg p-3">
            <div className="text-[11px] font-medium text-amber-900">Attente / Réservés</div>
            <div className="text-lg font-black font-mono tabular-nums text-amber-950 mt-0.5">
              {activeStats.awaitingPaymentCount}
            </div>
            <div className="text-[10px] text-amber-900 font-mono tabular-nums">
              Dont réservés : {activeStats.reservedUnpaidCount}
            </div>
          </div>
        </div>

        {/* Seconde ligne : détail des non payées, expirées, échouées, annulées */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
          <div className="flex items-center justify-between px-3 py-2 rounded-lg border border-amber-200 bg-white">
            <span className="text-slate-600 font-medium">Réservées non payées</span>
            <span className="font-mono tabular-nums font-bold text-amber-800">
              {activeStats.reservedUnpaidCount} · {eur(activeStats.reservedUnpaidAmountTtc)}
            </span>
          </div>
          <div className="flex items-center justify-between px-3 py-2 rounded-lg border border-orange-200 bg-white">
            <span className="text-slate-600 font-medium">Expirées non payées</span>
            <span className="font-mono tabular-nums font-bold text-orange-800">
              {activeStats.expiredCount} · {eur(activeStats.expiredAmountTtc)}
            </span>
          </div>
          <div className="flex items-center justify-between px-3 py-2 rounded-lg border border-rose-200 bg-white">
            <span className="text-slate-600 font-medium">Paiements échoués</span>
            <span className="font-mono tabular-nums font-bold text-rose-700">
              {activeStats.failedCount} · {eur(activeStats.failedAmountTtc)}
            </span>
          </div>
          <div className="flex items-center justify-between px-3 py-2 rounded-lg border border-slate-200 bg-white">
            <span className="text-slate-600 font-medium">Annulées (client)</span>
            <span className="font-mono tabular-nums font-bold text-slate-800">
              {activeStats.cancelledCount} · {eur(activeStats.cancelledAmountTtc)}
            </span>
          </div>
        </div>

        {/* Tableau comparatif par session de Live */}
        {sessionStats.length > 0 && (
          <div className="border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-700">
              Détail par session de Live ({sessionStats.length})
            </div>
            <div className="overflow-x-auto max-h-64">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 sticky top-0">
                  <tr>
                    <th className="py-2 px-3">Session Live</th>
                    <th className="py-2 px-3">Début</th>
                    <th className="py-2 px-3 text-right">CA TTC</th>
                    <th className="py-2 px-3 text-right">Achat HT</th>
                    <th className="py-2 px-3 text-right">Transport HT</th>
                    <th className="py-2 px-3 text-right">Marge nette HT</th>
                    <th className="py-2 px-3 text-right">Payées</th>
                    <th className="py-2 px-3 text-right">Attente / Rés.</th>
                    <th className="py-2 px-3 text-right">Annulées</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sessionStats.map((s) => {
                    const key = String(s.sessionId ?? 'none');
                    const isSelected = selectedKey === key;
                    const isActive = s.sessionId !== null && s.sessionId === activeSessionId;
                    return (
                      <tr
                        key={key}
                        onClick={() => setSelectedKey(isSelected ? 'all' : key)}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? 'bg-indigo-50' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="py-2 px-3 font-semibold text-slate-900">
                          <span className="inline-flex items-center gap-1.5">
                            {isActive && <Radio className="w-3 h-3 text-rose-600 shrink-0" />}
                            <span className="truncate max-w-[200px]">{s.title}</span>
                          </span>
                        </td>
                        <td className="py-2 px-3 text-[11px] text-slate-500 font-mono whitespace-nowrap">
                          {fmtDateFr(s.startedAt)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums font-bold text-emerald-800">
                          {eur(s.stats.totalRevenueTtc)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700">
                          {eur(s.stats.totalPurchaseCostHt)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700">
                          {eur(s.stats.totalShippingHt)}
                        </td>
                        <td className={`py-2 px-3 text-right font-mono tabular-nums font-bold ${s.stats.netMarginHt >= 0 ? 'text-indigo-800' : 'text-rose-700'}`}>
                          {eur(s.stats.netMarginHt)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-emerald-700 font-bold">
                          {s.stats.paidCount}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-amber-800">
                          {s.stats.awaitingPaymentCount}/{s.stats.reservedUnpaidCount}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-600">
                          {s.stats.cancelledCount}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
