import React, { useEffect, useMemo, useState } from 'react';
import {
  Clock,
  Play,
  RefreshCw,
  Copy,
  Check,
  KeyRound,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Zap,
  Save,
  Search,
  RotateCcw,
  Terminal,
  History,
  Settings2,
  Cpu,
  Truck,
  Store,
  Globe,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import type { BootstrapData, CronExecutionLog } from '../types/erp.ts';
import { LogPeriodPurgeBar } from './LogPeriodPurgeBar.tsx';

interface ExtendedCronTaskDef {
  code: string;
  taskType: 'sync_supplier_stocks' | 'sync_supplier_prices' | 'refresh_google_feeds' | 'abandoned_cart_reminders' | 'back_in_stock_alerts';
  category: 'dropshipping' | 'storefront' | 'feeds';
  name: string;
  description: string;
  defaultEnabled: boolean;
  defaultFreq: string;
  hookStatus: 'active' | 'ready_hook';
  hookNote: string;
}

interface InternalSchedulerStatus {
  timerStarted: boolean;
  enabled: boolean;
  intervalMinutes: number;
  startedAt: string | null;
  lastTickAt: string | null;
  lastRunAt: string | null;
  nextRunAt: string | null;
  totalAutoRuns: number;
  lastError: string | null;
  isRunningNow: boolean;
}

interface DropshipSummary {
  activeSuppliersCount: number;
  totalSuppliersCount: number;
  enabledDropshipModules: Array<{ code: string; name: string; lastSyncAt: string | null }>;
}

interface MarketplaceCronRow {
  id: number;
  code: string;
  name: string;
  isInstalled: boolean;
  isEnabled: boolean;
  lastSyncAt: string | null;
  lastSyncStatus: string;
  cronCapability: {
    compatible: boolean;
    mode: 'api_cron' | 'feed_cron' | 'webhook_push' | 'manual_only';
    modeLabel: string;
    supportedTasks: ('import_orders' | 'push_tracking' | 'sync_offers' | 'sync_catalog')[];
    recommendedFrequency: string;
    notes: string;
  };
}

interface MarketplaceTaskSchedule {
  enabled: boolean;
  importOrdersFreq: string;
  pushTrackingFreq: string;
  syncOffersFreq: string;
  syncCatalogFreq: string;
  windowStart: string;
  windowEnd: string;
  autoRetry: boolean;
}

const FREQ_OPTIONS = [
  { value: 'off', label: 'Désactivé' },
  { value: '5min', label: 'Toutes les 5 min' },
  { value: '10min', label: 'Toutes les 10 min' },
  { value: '15min', label: 'Toutes les 15 min' },
  { value: '30min', label: 'Toutes les 30 min' },
  { value: '1h', label: 'Toutes les heures' },
  { value: '3h', label: 'Toutes les 3 heures' },
  { value: '6h', label: 'Toutes les 6 heures' },
  { value: '12h', label: '2 fois / jour (12h)' },
  { value: '24h', label: '1 fois / jour (24h)' },
];

const DEFAULT_MP_SCHEDULE: MarketplaceTaskSchedule = {
  enabled: true,
  importOrdersFreq: '15min',
  pushTrackingFreq: '15min',
  syncOffersFreq: '30min',
  syncCatalogFreq: '24h',
  windowStart: '00:00',
  windowEnd: '23:59',
  autoRetry: true,
};

interface Props {
  data: BootstrapData;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  canWrite: boolean;
}

export const MarketplaceCronCenterView: React.FC<Props> = ({ onRefresh, onToast, canWrite }) => {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [runningKey, setRunningKey] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'matrix' | 'extended' | 'urls' | 'queue' | 'logs'>('matrix');

  const [config, setConfig] = useState<Record<string, any>>({
    secretToken: '',
    masterEnabled: true,
    internalSchedulerEnabled: false,
    internalSchedulerIntervalMinutes: 15,
    includeExtendedInMaster: true,
    eventQueueEnabled: true,
    immediatePushOutOfStock: true,
    immediatePushTracking: true,
    maxRetriesOnError: 3,
    retryDelayMinutes: 5,
    activeWindowStart: '00:00',
    activeWindowEnd: '23:59',
    schedules: {},
    extendedSchedules: {},
  });
  const [marketplaces, setMarketplaces] = useState<MarketplaceCronRow[]>([]);
  const [extendedTasks, setExtendedTasks] = useState<ExtendedCronTaskDef[]>([]);
  const [dropshipSummary, setDropshipSummary] = useState<DropshipSummary>({
    activeSuppliersCount: 0,
    totalSuppliersCount: 0,
    enabledDropshipModules: [],
  });
  const [schedulerStatus, setSchedulerStatus] = useState<InternalSchedulerStatus | null>(null);
  const [logs, setLogs] = useState<CronExecutionLog[]>([]);

  const [search, setSearch] = useState('');
  const [filterState, setFilterState] = useState<'all' | 'enabled' | 'disabled' | 'compatible' | 'incompatible'>('all');
  const [selectedUrlMp, setSelectedUrlMp] = useState<string>('');

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://votre-domaine.fr';

  const loadCronCenter = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{
        config: Record<string, any>;
        marketplaces: MarketplaceCronRow[];
        extendedTasks?: ExtendedCronTaskDef[];
        dropshipSummary?: DropshipSummary;
        schedulerStatus?: InternalSchedulerStatus;
        logs: CronExecutionLog[];
      }>('/api/cron/config');
      setConfig((prev) => ({ ...prev, ...(res.config || {}) }));
      setMarketplaces(res.marketplaces || []);
      setExtendedTasks(res.extendedTasks || []);
      if (res.dropshipSummary) setDropshipSummary(res.dropshipSummary);
      if (res.schedulerStatus) setSchedulerStatus(res.schedulerStatus);
      setLogs(res.logs || []);
      if (!selectedUrlMp && res.marketplaces?.length) {
        const firstEnabled = res.marketplaces.find((m) => m.isEnabled && m.cronCapability.compatible) || res.marketplaces[0];
        setSelectedUrlMp(firstEnabled.code);
      }
    } catch (e: any) {
      onToast(e?.message || 'Erreur chargement Centre CRON.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCronCenter();
  }, []);

  const copyText = (id: string, text: string) => {
    navigator.clipboard?.writeText(text).then(() => {
      setCopiedId(id);
      onToast('Copié dans le presse-papiers.', 'success');
      setTimeout(() => setCopiedId(null), 1800);
    });
  };

  const getMpSchedule = (code: string): MarketplaceTaskSchedule => {
    const raw = (config.schedules || {})[code] || {};
    return { ...DEFAULT_MP_SCHEDULE, ...raw };
  };

  const updateMpSchedule = (code: string, patch: Partial<MarketplaceTaskSchedule>) => {
    setConfig((prev) => ({
      ...prev,
      schedules: {
        ...(prev.schedules || {}),
        [code]: {
          ...getMpSchedule(code),
          ...patch,
        },
      },
    }));
  };

  const getExtendedSchedule = (task: ExtendedCronTaskDef): { enabled: boolean; freq: string } => {
    const raw = (config.extendedSchedules || {})[task.taskType];
    if (raw && typeof raw === 'object') {
      return {
        enabled: Boolean(raw.enabled),
        freq: String(raw.freq || task.defaultFreq),
      };
    }
    return { enabled: task.defaultEnabled, freq: task.defaultFreq };
  };

  const updateExtendedSchedule = (task: ExtendedCronTaskDef, patch: Partial<{ enabled: boolean; freq: string }>) => {
    setConfig((prev) => ({
      ...prev,
      extendedSchedules: {
        ...(prev.extendedSchedules || {}),
        [task.taskType]: {
          ...getExtendedSchedule(task),
          ...patch,
        },
      },
    }));
  };

  const handleSave = async () => {
    if (!canWrite) return;
    setSaving(true);
    try {
      await apiFetch('/api/cron/config', {
        method: 'PUT',
        body: JSON.stringify(config),
      });
      onToast('Configuration du Centre CRON enregistrée en base PostgreSQL.', 'success');
      await loadCronCenter();
      await onRefresh();
    } catch (e: any) {
      onToast(e?.message || 'Erreur sauvegarde CRON.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleRunInternalCycle = async () => {
    if (!canWrite) return;
    setRunningKey('internal_cycle');
    try {
      const res = await apiFetch<{ executed: number }>('/api/cron/scheduler/run-cycle', { method: 'POST' });
      onToast(`Cycle du planificateur interne terminé (${res.executed || 0} tâche(s) exécutée(s)).`, 'success');
      await loadCronCenter();
      await onRefresh();
    } catch (e: any) {
      onToast(e?.message || 'Erreur cycle planificateur interne.', 'error');
    } finally {
      setRunningKey(null);
    }
  };

  const handleRegenerateToken = async () => {
    if (!canWrite) return;
    try {
      const res = await apiFetch<{ secretToken: string }>('/api/cron/regenerate-token', { method: 'POST' });
      setConfig((prev) => ({ ...prev, secretToken: res.secretToken }));
      onToast('Nouveau jeton secret CRON généré. Pensez à mettre à jour votre crontab serveur.', 'success');
    } catch (e: any) {
      onToast(e?.message || 'Erreur régénération jeton.', 'error');
    }
  };

  const handleTrigger = async (marketplaceCode: string, taskType: string) => {
    if (!canWrite) return;
    const key = `${marketplaceCode}:${taskType}`;
    setRunningKey(key);
    try {
      await apiFetch('/api/cron/trigger', {
        method: 'POST',
        body: JSON.stringify({ marketplaceCode, taskType }),
      });
      onToast(`Exécution « ${taskType} » terminée pour ${marketplaceCode === 'all' ? 'Master CRON' : marketplaceCode}.`, 'success');
      await loadCronCenter();
      await onRefresh();
    } catch (e: any) {
      onToast(e?.message || 'Erreur exécution tâche CRON.', 'error');
    } finally {
      setRunningKey(null);
    }
  };

  const handleRetryQueue = async () => {
    if (!canWrite) return;
    setRunningKey('retry_queue');
    try {
      const res = await apiFetch<{ retriedCount: number }>('/api/cron/queue/retry', { method: 'POST' });
      onToast(`${res.retriedCount} tâche(s) en erreur relancée(s).`, 'success');
      await loadCronCenter();
    } catch (e: any) {
      onToast(e?.message || 'Erreur relance file.', 'error');
    } finally {
      setRunningKey(null);
    }
  };

  const filteredMarketplaces = useMemo(() => {
    const q = search.trim().toLowerCase();
    return marketplaces.filter((m) => {
      if (filterState === 'enabled' && !m.isEnabled) return false;
      if (filterState === 'disabled' && m.isEnabled) return false;
      if (filterState === 'compatible' && !m.cronCapability.compatible) return false;
      if (filterState === 'incompatible' && m.cronCapability.compatible) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.code.toLowerCase().includes(q) ||
        m.cronCapability.modeLabel.toLowerCase().includes(q)
      );
    });
  }, [marketplaces, search, filterState]);

  const stats = useMemo(() => {
    const total = marketplaces.length;
    const enabled = marketplaces.filter((m) => m.isEnabled).length;
    const compatible = marketplaces.filter((m) => m.cronCapability.compatible).length;
    const enabledAndCompat = marketplaces.filter((m) => m.isEnabled && m.cronCapability.compatible).length;
    return { total, enabled, compatible, enabledAndCompat };
  }, [marketplaces]);

  const masterCronUrl = `${origin}/api/cron/master?token=${config.secretToken || 'TOKEN'}`;
  const selectedMpRow = marketplaces.find((m) => m.code === selectedUrlMp);

  if (loading) {
    return (
      <div className="p-8 text-center text-sm text-slate-500">
        <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-blue-600" />
        Chargement du Centre Tâches CRON & Synchronisations Marketplaces…
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Clock className="w-5 h-5 text-blue-600" />
            <h2 className="text-lg font-bold text-slate-900">Centre Tâches CRON & Automatisations</h2>
            <span className="px-2 py-0.5 text-[11px] font-semibold rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
              {stats.compatible}/{stats.total} Marketplaces CRON
            </span>
            <span
              className={`px-2 py-0.5 text-[11px] font-semibold rounded border ${
                config.internalSchedulerEnabled
                  ? 'bg-blue-50 text-blue-700 border-blue-200'
                  : 'bg-slate-100 text-slate-600 border-slate-200'
              }`}
            >
              {config.internalSchedulerEnabled
                ? `Auto-runner interne : ON (${config.internalSchedulerIntervalMinutes || 15} min)`
                : 'Mode Crontab externe / Manuel'}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Pilote automatiquement vos marketplaces, fournisseurs dropshipping, flux Google/SEO et tâches boutique via le déclencheur interne ou une URL Master CRON sécurisée.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleTrigger('all', 'master')}
            disabled={!canWrite || runningKey !== null}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
          >
            {runningKey === 'all:master' ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
            Exécuter Master CRON maintenant
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={!canWrite || saving}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-blue-700 text-white hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Enregistrement…' : 'Enregistrer les réglages'}
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <div className="text-[11px] text-slate-500 font-medium">Déclencheur interne automatique</div>
          <div className={`text-lg font-bold mt-1 ${config.internalSchedulerEnabled ? 'text-emerald-700' : 'text-slate-700'}`}>
            {config.internalSchedulerEnabled ? `Actif (${config.internalSchedulerIntervalMinutes || 15} min)` : 'Désactivé'}
          </div>
          <div className="text-[11px] text-slate-500">
            {schedulerStatus?.nextRunAt && config.internalSchedulerEnabled
              ? `Prochain passage : ${new Date(schedulerStatus.nextRunAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`
              : 'Sans besoin de Crontab externe'}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <div className="text-[11px] text-slate-500 font-medium">Marketplaces pilotées</div>
          <div className="text-lg font-bold text-emerald-700 mt-1">{stats.enabledAndCompat} / {stats.compatible}</div>
          <div className="text-[11px] text-slate-500">{stats.enabled} activée(s) sur {stats.total} modules</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <div className="text-[11px] text-slate-500 font-medium">Fournisseurs & Tâches Boutique</div>
          <div className="text-lg font-bold text-blue-700 mt-1">
            {extendedTasks.filter((t) => getExtendedSchedule(t).enabled).length} / {extendedTasks.length} actives
          </div>
          <div className="text-[11px] text-slate-500">
            {dropshipSummary.activeSuppliersCount} fournisseur(s) dropship actif(s)
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <div className="text-[11px] text-slate-500 font-medium">Passages enregistrés</div>
          <div className="text-lg font-bold text-slate-900 mt-1">{logs.length}</div>
          <div className="text-[11px] text-slate-500">
            {logs.filter((l) => l.status === 'error').length} erreur(s) · {schedulerStatus?.totalAutoRuns || 0} auto
          </div>
        </div>
      </div>

      {/* Single-line Sub-tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {[
          { id: 'matrix', label: `Marketplaces (${marketplaces.length})`, icon: Settings2 },
          { id: 'extended', label: `Fournisseurs & Boutique (${extendedTasks.length})`, icon: Truck },
          { id: 'urls', label: 'Déclencheur interne & URLs serveur', icon: Terminal },
          { id: 'queue', label: 'File temps réel & Relances auto', icon: Zap },
          { id: 'logs', label: `Historique des passages (${logs.length})`, icon: History },
        ].map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id as any)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: FULL MATRIX (ACTIVE + INACTIVE MARKETPLACES) */}
      {activeTab === 'matrix' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Rechercher Amazon, Cdiscount, ManoMano, Fnac, Vinted…"
                className="w-full pl-9 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { id: 'all', label: 'Toutes' },
                { id: 'enabled', label: 'Modules activés' },
                { id: 'disabled', label: 'Modules inactifs' },
                { id: 'compatible', label: 'Compatibles CRON' },
                { id: 'incompatible', label: 'Non-CRON (Webhook)' },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilterState(f.id as any)}
                  className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border cursor-pointer ${
                    filterState === f.id
                      ? 'bg-blue-700 text-white border-blue-700'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Marketplace & Statut module</th>
                  <th className="px-3 py-2.5 font-semibold">Compatibilité CRON</th>
                  <th className="px-3 py-2.5 font-semibold">Commandes</th>
                  <th className="px-3 py-2.5 font-semibold">Suivis colis</th>
                  <th className="px-3 py-2.5 font-semibold">Offres & Stocks</th>
                  <th className="px-3 py-2.5 font-semibold">Catalogue</th>
                  <th className="px-3 py-2.5 font-semibold text-right">Exécution</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredMarketplaces.map((mp) => {
                  const sched = getMpSchedule(mp.code);
                  const compat = mp.cronCapability.compatible;
                  return (
                    <tr key={mp.code} className={mp.isEnabled ? 'bg-white hover:bg-blue-50/30' : 'bg-slate-50/50 hover:bg-slate-50'}>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              mp.isEnabled ? 'bg-emerald-500' : 'bg-slate-300'
                            }`}
                          />
                          <div>
                            <div className="font-semibold text-slate-900">{mp.name}</div>
                            <div className="flex items-center gap-1.5 mt-0.5">
                              <span
                                className={`px-1.5 py-0.5 text-[10px] font-semibold rounded ${
                                  mp.isEnabled
                                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                    : 'bg-slate-100 text-slate-500 border border-slate-200'
                                }`}
                              >
                                {mp.isEnabled ? 'Module ACTIVÉ' : 'Module INACTIF'}
                              </span>
                              <span className="text-[10px] text-slate-400 font-mono">{mp.code}</span>
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3 max-w-[230px]">
                        <div className="flex items-center gap-1.5">
                          {compat ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          ) : (
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                          )}
                          <span className={`font-semibold ${compat ? 'text-emerald-700' : 'text-amber-700'}`}>
                            {mp.cronCapability.modeLabel}
                          </span>
                        </div>
                        <p className="text-[10px] text-slate-500 mt-0.5 line-clamp-2">{mp.cronCapability.notes}</p>
                      </td>
                      <td className="px-3 py-3">
                        {compat && mp.cronCapability.supportedTasks.includes('import_orders') ? (
                          <select
                            value={sched.importOrdersFreq}
                            onChange={(e) => updateMpSchedule(mp.code, { importOrdersFreq: e.target.value })}
                            disabled={!canWrite}
                            className="border border-slate-300 rounded px-2 py-1 text-[11px] bg-white"
                          >
                            {FREQ_OPTIONS.map((o) => (
                              <option key={o.value} value={o.value}>{o.label}</option>
                            ))}
                          </select>
                        ) : (
                          <span className="text-[11px] text-slate-400">Non applicable</span>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        {compat && mp.cronCapability.supportedTasks.includes('push_tracking') ? (
                          <select
                            value={sched.pushTrackingFreq}
                            onChange={(e) => updateMpSchedule(mp.code, { pushTrackingFreq: e.target.value })}
                            disabled={!canWrite}
                            className="border border-slate-300 rounded px-2 py-1 text-[11px] bg-white"
                          >
                            {FREQ_OPTIONS.map((o) => (
                              <option key={o.value} value={o.value}>{o.label}</option>
                            ))}
                          </select>
                        ) : (
                          <span className="text-[11px] text-slate-400">Non applicable</span>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        {compat && mp.cronCapability.supportedTasks.includes('sync_offers') ? (
                          <select
                            value={sched.syncOffersFreq}
                            onChange={(e) => updateMpSchedule(mp.code, { syncOffersFreq: e.target.value })}
                            disabled={!canWrite}
                            className="border border-slate-300 rounded px-2 py-1 text-[11px] bg-white"
                          >
                            {FREQ_OPTIONS.map((o) => (
                              <option key={o.value} value={o.value}>{o.label}</option>
                            ))}
                          </select>
                        ) : (
                          <span className="text-[11px] text-slate-400">Non applicable</span>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        {compat && mp.cronCapability.supportedTasks.includes('sync_catalog') ? (
                          <select
                            value={sched.syncCatalogFreq}
                            onChange={(e) => updateMpSchedule(mp.code, { syncCatalogFreq: e.target.value })}
                            disabled={!canWrite}
                            className="border border-slate-300 rounded px-2 py-1 text-[11px] bg-white"
                          >
                            {FREQ_OPTIONS.map((o) => (
                              <option key={o.value} value={o.value}>{o.label}</option>
                            ))}
                          </select>
                        ) : (
                          <span className="text-[11px] text-slate-400">Push manuel</span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleTrigger(mp.code, 'master')}
                            disabled={!canWrite || !compat || runningKey !== null}
                            title={compat ? 'Lancer toutes les tâches CRON de cette marketplace' : 'Non compatible CRON'}
                            className="px-2 py-1 text-[11px] font-semibold rounded bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 disabled:opacity-40 cursor-pointer"
                          >
                            {runningKey === `${mp.code}:master` ? '…' : 'Lancer'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedUrlMp(mp.code);
                              setActiveTab('urls');
                            }}
                            className="px-2 py-1 text-[11px] font-medium rounded bg-slate-100 text-slate-700 hover:bg-slate-200 cursor-pointer"
                          >
                            URLs
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 1B: FOURNISSEURS DROPSHIPPING, FLUX GOOGLE & AUTOMATISATIONS BOUTIQUE */}
      {activeTab === 'extended' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Truck className="w-4 h-4 text-blue-600" />
                  Tâches automatisées : Fournisseurs Dropshipping, Flux Google & Boutique
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Étend le Centre CRON au-delà des marketplaces. Chaque tâche activée est exécutée automatiquement par le déclencheur interne ou par votre URL Master CRON.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.includeExtendedInMaster !== false}
                  onChange={(e) => setConfig((p) => ({ ...p, includeExtendedInMaster: e.target.checked }))}
                  disabled={!canWrite}
                />
                Inclure dans le Master CRON global
              </label>
            </div>

            <div className="grid sm:grid-cols-3 gap-3 text-xs">
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <div className="text-[11px] text-slate-500">Fournisseurs dropshipping actifs</div>
                <div className="font-bold text-slate-900 mt-0.5">
                  {dropshipSummary.activeSuppliersCount} actif(s) / {dropshipSummary.totalSuppliersCount} au total
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <div className="text-[11px] text-slate-500">Connecteurs dropship activés</div>
                <div className="font-bold text-slate-900 mt-0.5 truncate">
                  {dropshipSummary.enabledDropshipModules.length > 0
                    ? dropshipSummary.enabledDropshipModules.map((m) => m.name).join(', ')
                    : 'Fournisseurs natifs / CSV'}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <div className="text-[11px] text-slate-500">Tâches étendues activées</div>
                <div className="font-bold text-emerald-700 mt-0.5">
                  {extendedTasks.filter((t) => getExtendedSchedule(t).enabled).length} / {extendedTasks.length} tâche(s)
                </div>
              </div>
            </div>

            <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
              {extendedTasks.map((task) => {
                const sched = getExtendedSchedule(task);
                const taskUrl = `${origin}/api/cron/run/system/${task.taskType}?token=${config.secretToken || 'TOKEN'}`;
                const CategoryIcon = task.category === 'dropshipping' ? Truck : task.category === 'feeds' ? Globe : Store;
                const catLabel =
                  task.category === 'dropshipping'
                    ? 'Fournisseurs Dropship'
                    : task.category === 'feeds'
                    ? 'Flux Google & SEO'
                    : 'Boutique & Conversion';
                return (
                  <div key={task.taskType} className="p-4 bg-white hover:bg-slate-50/70 flex flex-wrap items-center justify-between gap-4">
                    <div className="min-w-[260px] flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <CategoryIcon className="w-4 h-4 text-blue-600 shrink-0" />
                        <span className="text-xs font-bold text-slate-900">{task.name}</span>
                        <span className="px-2 py-0.5 text-[10px] font-semibold rounded bg-slate-100 text-slate-700 border border-slate-200">
                          {catLabel}
                        </span>
                        <span
                          className={`px-2 py-0.5 text-[10px] font-semibold rounded border ${
                            task.hookStatus === 'active'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                          }`}
                        >
                          {task.hookStatus === 'active' ? 'Connecté en direct' : 'Passerelle prête'}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600 mt-1">{task.description}</p>
                      <p className="text-[10px] text-slate-400 mt-0.5">{task.hookNote}</p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 cursor-pointer mr-1">
                        <input
                          type="checkbox"
                          checked={sched.enabled}
                          onChange={(e) => updateExtendedSchedule(task, { enabled: e.target.checked })}
                          disabled={!canWrite}
                        />
                        Active
                      </label>
                      <select
                        value={sched.freq}
                        onChange={(e) => updateExtendedSchedule(task, { freq: e.target.value })}
                        disabled={!canWrite || !sched.enabled}
                        className="border border-slate-300 rounded px-2 py-1 text-[11px] bg-white disabled:opacity-50"
                      >
                        {FREQ_OPTIONS.map((o) => (
                          <option key={o.value} value={o.value}>{o.label}</option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => copyText(`ext_${task.taskType}`, taskUrl)}
                        className="px-2.5 py-1 text-[11px] font-semibold rounded bg-white border border-slate-300 hover:bg-slate-100 cursor-pointer"
                      >
                        {copiedId === `ext_${task.taskType}` ? 'URL copiée ✓' : 'URL'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleTrigger('system', task.taskType)}
                        disabled={!canWrite || runningKey !== null}
                        className="px-2.5 py-1 text-[11px] font-semibold rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
                      >
                        {runningKey === `system:${task.taskType}` ? '…' : 'Lancer'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: INTERNAL AUTO-SCHEDULER & MASTER CRON URL & PER-MARKETPLACE URLS */}
      {activeTab === 'urls' && (
        <div className="space-y-4">
          {/* Card 0: Optional Built-in Internal Scheduler (No external crontab required) */}
          <div className="bg-white border border-blue-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Cpu className="w-4 h-4 text-blue-600" />
                  Option A — Déclencheur interne automatique (sans Crontab externe)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Active une minuterie directement intégrée au serveur : idéal si votre hébergeur ne propose pas de Crontab Linux. Respecte votre plage horaire et les fréquences définies pour chaque marketplace et tâche boutique.
                </p>
              </div>
              <button
                type="button"
                onClick={handleRunInternalCycle}
                disabled={!canWrite || runningKey !== null}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
              >
                {runningKey === 'internal_cycle' ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                Tester un cycle interne maintenant
              </button>
            </div>

            <div className="grid md:grid-cols-3 gap-3">
              <label className="flex items-start gap-3 p-3.5 border border-slate-200 rounded-lg cursor-pointer hover:bg-slate-50">
                <input
                  type="checkbox"
                  checked={Boolean(config.internalSchedulerEnabled)}
                  onChange={(e) => setConfig((p) => ({ ...p, internalSchedulerEnabled: e.target.checked }))}
                  disabled={!canWrite}
                  className="mt-0.5"
                />
                <div>
                  <div className="text-xs font-bold text-slate-800">Activer l’auto-runner interne</div>
                  <div className="text-[11px] text-slate-500">
                    Laissez désactivé si vous utilisez déjà un Crontab externe pour éviter tout double passage.
                  </div>
                </div>
              </label>

              <div className="p-3.5 border border-slate-200 rounded-lg">
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Intervalle du cycle interne
                </label>
                <select
                  value={Number(config.internalSchedulerIntervalMinutes || 15)}
                  onChange={(e) => setConfig((p) => ({ ...p, internalSchedulerIntervalMinutes: Number(e.target.value) || 15 }))}
                  disabled={!canWrite}
                  className="w-full border border-slate-300 rounded px-2.5 py-1.5 text-xs bg-white"
                >
                  <option value={5}>Toutes les 5 minutes</option>
                  <option value={10}>Toutes les 10 minutes</option>
                  <option value={15}>Toutes les 15 minutes (Recommandé)</option>
                  <option value={30}>Toutes les 30 minutes</option>
                  <option value={60}>Toutes les heures</option>
                </select>
                <div className="text-[10px] text-slate-400 mt-1">
                  Plage active : {config.activeWindowStart || '00:00'} → {config.activeWindowEnd || '23:59'}
                </div>
              </div>

              <div className="p-3.5 border border-slate-200 rounded-lg bg-slate-50 text-[11px] space-y-1">
                <div className="font-semibold text-slate-800">État en direct du moteur interne</div>
                <div className="text-slate-600">
                  Dernier passage auto :{' '}
                  <strong>{schedulerStatus?.lastRunAt ? new Date(schedulerStatus.lastRunAt).toLocaleString('fr-FR') : 'Aucun encore'}</strong>
                </div>
                <div className="text-slate-600">
                  Prochain passage estimé :{' '}
                  <strong>{schedulerStatus?.nextRunAt ? new Date(schedulerStatus.nextRunAt).toLocaleString('fr-FR') : 'En attente d’activation'}</strong>
                </div>
                <div className="text-slate-500">
                  Cycles exécutés depuis le démarrage : <strong>{schedulerStatus?.totalAutoRuns || 0}</strong>
                </div>
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  1. URL Master CRON unifiée (Recommandée pour votre serveur)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Configurez une seule ligne dans le crontab de votre futur serveur (toutes les 5 minutes) : le logiciel orchestre automatiquement toutes les marketplaces activées selon leurs fréquences.
                </p>
              </div>
              <button
                type="button"
                onClick={handleRegenerateToken}
                disabled={!canWrite}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5" />
                Régénérer la clé secrète
              </button>
            </div>

            <div className="flex items-center gap-2 bg-slate-900 text-emerald-300 p-3 rounded-lg font-mono text-xs overflow-x-auto">
              <span className="flex-1 truncate">{masterCronUrl}</span>
              <button
                type="button"
                onClick={() => copyText('master_url', masterCronUrl)}
                className="px-2.5 py-1 rounded bg-slate-700 text-white hover:bg-slate-600 inline-flex items-center gap-1 shrink-0 cursor-pointer"
              >
                {copiedId === 'master_url' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                Copier
              </button>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2">
              <div className="text-xs font-semibold text-slate-700">Commande Crontab Linux prête à coller (ex: OVH, Plesk, cPanel, VPS) :</div>
              <div className="flex items-center gap-2 bg-white border border-slate-200 rounded px-3 py-2 font-mono text-[11px] text-slate-800 overflow-x-auto">
                <span className="flex-1 whitespace-nowrap">{`*/5 * * * * curl -fsS -m 60 "${masterCronUrl}" > /dev/null 2>&1`}</span>
                <button
                  type="button"
                  onClick={() => copyText('crontab_line', `*/5 * * * * curl -fsS -m 60 "${masterCronUrl}" > /dev/null 2>&1`)}
                  className="px-2 py-1 text-[11px] rounded bg-blue-50 text-blue-700 hover:bg-blue-100 shrink-0 cursor-pointer"
                >
                  Copier Crontab
                </button>
              </div>
            </div>
          </div>

          {/* Individual URLs by Marketplace & Task */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">2. URLs individuelles par Marketplace et par Tâche</h3>
                <p className="text-xs text-slate-500">Utile si vous souhaitez isoler une marketplace ou une fonction précise sur un serveur dédié.</p>
              </div>
              <select
                value={selectedUrlMp}
                onChange={(e) => setSelectedUrlMp(e.target.value)}
                className="border border-slate-300 rounded-lg px-3 py-1.5 text-xs font-medium bg-white"
              >
                {marketplaces.map((m) => (
                  <option key={m.code} value={m.code}>
                    {m.name} {m.isEnabled ? '(Activé)' : '(Inactif)'} — {m.cronCapability.compatible ? 'CRON OK' : 'Webhook'}
                  </option>
                ))}
              </select>
            </div>

            {selectedMpRow && (
              <div className="space-y-2.5">
                {!selectedMpRow.cronCapability.compatible && (
                  <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800">
                    <strong>Attention :</strong> {selectedMpRow.name} fonctionne en mode <strong>{selectedMpRow.cronCapability.modeLabel}</strong>. {selectedMpRow.cronCapability.notes}
                  </div>
                )}
                {[
                  { task: 'import_orders', label: 'Importer les commandes' },
                  { task: 'push_tracking', label: 'Remonter les numéros de suivi colis' },
                  { task: 'sync_offers', label: 'Synchroniser offres, prix & stocks' },
                  { task: 'sync_catalog', label: 'Synchroniser fiches catalogue & attributs' },
                ].map((row) => {
                  const url = `${origin}/api/cron/run/${selectedMpRow.code}/${row.task}?token=${config.secretToken || 'TOKEN'}`;
                  return (
                    <div key={row.task} className="border border-slate-200 rounded-lg p-3 flex flex-wrap items-center justify-between gap-2 bg-slate-50/60">
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-slate-800">{row.label}</div>
                        <div className="font-mono text-[11px] text-slate-600 truncate mt-0.5">{url}</div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => copyText(`${selectedMpRow.code}_${row.task}`, url)}
                          className="px-2.5 py-1 text-[11px] font-semibold rounded bg-white border border-slate-300 hover:bg-slate-100 cursor-pointer"
                        >
                          {copiedId === `${selectedMpRow.code}_${row.task}` ? 'Copié ✓' : 'Copier URL'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleTrigger(selectedMpRow.code, row.task)}
                          disabled={!canWrite || runningKey !== null}
                          className="px-2.5 py-1 text-[11px] font-semibold rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
                        >
                          Tester
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: REAL-TIME EVENT QUEUE & RETRY POLICY */}
      {activeTab === 'queue' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">File d’attente événementielle & Politique anti-erreur API</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Déclenche immédiatement la remontée critique sans attendre le prochain passage CRON et relance automatiquement en cas de coupure temporaire API.
              </p>
            </div>
            <button
              type="button"
              onClick={handleRetryQueue}
              disabled={!canWrite || runningKey === 'retry_queue'}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-amber-600 text-white hover:bg-amber-700 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Relancer les tâches en erreur
            </button>
          </div>

          <div className="grid md:grid-cols-2 gap-4">
            <label className="flex items-start gap-3 p-3.5 border border-slate-200 rounded-lg cursor-pointer hover:bg-slate-50">
              <input
                type="checkbox"
                checked={Boolean(config.eventQueueEnabled)}
                onChange={(e) => setConfig((p) => ({ ...p, eventQueueEnabled: e.target.checked }))}
                className="mt-0.5"
              />
              <div>
                <div className="text-xs font-bold text-slate-800">Activer la file d’attente automatique</div>
                <div className="text-[11px] text-slate-500">Empêche tout chevauchement (verrou anti-doublon) et étale les appels API.</div>
              </div>
            </label>
            <label className="flex items-start gap-3 p-3.5 border border-slate-200 rounded-lg cursor-pointer hover:bg-slate-50">
              <input
                type="checkbox"
                checked={Boolean(config.immediatePushOutOfStock)}
                onChange={(e) => setConfig((p) => ({ ...p, immediatePushOutOfStock: e.target.checked }))}
                className="mt-0.5"
              />
              <div>
                <div className="text-xs font-bold text-slate-800">Push immédiat sur rupture de stock (stock = 0)</div>
                <div className="text-[11px] text-slate-500">Évite les surventes Amazon/Cdiscount/Fnac dès qu’un article tombe à 0.</div>
              </div>
            </label>
            <label className="flex items-start gap-3 p-3.5 border border-slate-200 rounded-lg cursor-pointer hover:bg-slate-50">
              <input
                type="checkbox"
                checked={Boolean(config.immediatePushTracking)}
                onChange={(e) => setConfig((p) => ({ ...p, immediatePushTracking: e.target.checked }))}
                className="mt-0.5"
              />
              <div>
                <div className="text-xs font-bold text-slate-800">Push immédiat dès saisie d’un n° de suivi</div>
                <div className="text-[11px] text-slate-500">Remonte instantanément le transporteur et le tracking à la marketplace d’origine.</div>
              </div>
            </label>
            <div className="p-3.5 border border-slate-200 rounded-lg grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Relances auto max</label>
                <input
                  type="number"
                  min={0}
                  max={10}
                  value={Number(config.maxRetriesOnError ?? 3)}
                  onChange={(e) => setConfig((p) => ({ ...p, maxRetriesOnError: Number(e.target.value) || 0 }))}
                  className="w-full border border-slate-300 rounded px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Délai entre relances (min)</label>
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={Number(config.retryDelayMinutes ?? 5)}
                  onChange={(e) => setConfig((p) => ({ ...p, retryDelayMinutes: Number(e.target.value) || 5 }))}
                  className="w-full border border-slate-300 rounded px-2.5 py-1.5 text-xs"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Plage horaire début</label>
              <input
                type="time"
                value={String(config.activeWindowStart || '00:00')}
                onChange={(e) => setConfig((p) => ({ ...p, activeWindowStart: e.target.value }))}
                className="w-full border border-slate-300 rounded px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Plage horaire fin</label>
              <input
                type="time"
                value={String(config.activeWindowEnd || '23:59')}
                onChange={(e) => setConfig((p) => ({ ...p, activeWindowEnd: e.target.value }))}
                className="w-full border border-slate-300 rounded px-2.5 py-1.5 text-xs"
              />
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: EXECUTION LOGS */}
      {activeTab === 'logs' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50">
            <div className="text-xs font-bold text-slate-800">Historique détaillé des exécutions CRON</div>
            <div className="flex flex-wrap items-center gap-2">
              <LogPeriodPurgeBar
                section="cron_execution_logs"
                sectionLabel="Journaux CRON Marketplaces"
                onPurged={loadCronCenter}
                onToast={onToast}
                compact
              />
              <button
                type="button"
                onClick={loadCronCenter}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded border border-slate-300 bg-white hover:bg-slate-100 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Actualiser
              </button>
            </div>
          </div>
          {logs.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Aucun passage CRON enregistré pour le moment. Cliquez sur « Exécuter Master CRON maintenant » pour lancer un premier passage.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Date & Heure</th>
                    <th className="px-3 py-2 font-semibold">Cible / Module</th>
                    <th className="px-3 py-2 font-semibold">Tâche / Source</th>
                    <th className="px-3 py-2 font-semibold">Statut</th>
                    <th className="px-3 py-2 font-semibold">Compteurs</th>
                    <th className="px-3 py-2 font-semibold">Détail</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {logs.map((l) => (
                    <tr key={l.id} className="hover:bg-slate-50">
                      <td className="px-3 py-2 whitespace-nowrap text-slate-500">
                        {new Date(l.createdAt).toLocaleString('fr-FR')}
                      </td>
                      <td className="px-3 py-2 font-semibold text-slate-800">{l.marketplaceName}</td>
                      <td className="px-3 py-2">
                        <span className="font-mono text-[11px] text-slate-700">{l.taskType}</span>
                        <span className="ml-1.5 text-[10px] text-slate-400">
                          (
                          {l.triggerSource === 'internal_scheduler'
                            ? 'Planificateur interne'
                            : l.triggerSource === 'master_cron'
                            ? 'Master CRON'
                            : l.triggerSource === 'manual'
                            ? 'Manuel'
                            : l.triggerSource === 'retry'
                            ? 'Relance auto'
                            : l.triggerSource}
                          )
                        </span>
                      </td>
                      <td className="px-3 py-2">
                        {l.status === 'success' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 font-semibold text-[11px]">
                            <CheckCircle2 className="w-3 h-3" /> Succès
                          </span>
                        ) : l.status === 'warning' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 text-amber-700 font-semibold text-[11px]">
                            <AlertTriangle className="w-3 h-3" /> Alerte
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-50 text-red-700 font-semibold text-[11px]">
                            <XCircle className="w-3 h-3" /> Erreur
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-[11px] text-slate-600 whitespace-nowrap">
                        Cmd: <strong>{l.ordersImported}</strong> · Suivis: <strong>{l.trackingsPushed}</strong> · Offres: <strong>{l.offersSynced}</strong> ({l.durationMs}ms)
                      </td>
                      <td className="px-3 py-2 text-slate-600">{l.message}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
