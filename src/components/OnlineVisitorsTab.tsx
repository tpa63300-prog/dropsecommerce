import React, { useCallback, useEffect, useState } from 'react';
import {
  Users,
  Eye,
  Bot,
  ShoppingCart,
  Globe,
  Monitor,
  Smartphone,
  Tablet,
  Activity,
  RefreshCw,
  Trash2,
  Calendar,
  Search,
  ExternalLink,
  ShieldAlert,
  Settings,
  Check,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { DeleteRequest } from './ConfirmDeleteModal';

interface VisitorSessionRow {
  id: number;
  sessionKey: string;
  visitorType: 'human' | 'bot' | 'suspicious';
  botName: string;
  botCategory: string;
  customerId: number | null;
  customerName: string;
  customerEmail: string;
  ipAddress: string;
  countryCode: string;
  countryName: string;
  region: string;
  city: string;
  deviceType: 'desktop' | 'mobile' | 'tablet' | 'bot';
  browser: string;
  os: string;
  languageIso: string;
  source: string;
  referrer: string;
  currentPath: string;
  currentPageTitle: string;
  currentPageType: string;
  pageViewsCount: number;
  cartItemsCount: number;
  cartTotalTtc: number;
  firstSeenAt: string;
  lastSeenAt: string;
}

interface VisitorEventRow {
  id: number;
  sessionKey: string;
  visitorType: string;
  botName: string;
  customerEmail: string;
  ipAddress: string;
  locationLabel: string;
  path: string;
  pageTitle: string;
  eventType: string;
  createdAt: string;
}

interface LivePayload {
  windowSec: number;
  serverTime: string;
  callerIp: string;
  settings: {
    enabled: boolean;
    onlineWindowSec: number;
    refreshIntervalSec: number;
    heartbeatIntervalSec: number;
    trackBots: boolean;
    trackHeartbeatsInLogs: boolean;
    retentionDays: number;
    geoLookupEnabled: boolean;
    ignoredIps: string;
  };
  counts: {
    totalOnline: number;
    humansOnline: number;
    customersOnline: number;
    anonymousOnline: number;
    botsOnline: number;
    activeCartsCount: number;
    activeCartsValueTtc: number;
    totalSessionsToday: number;
    humansToday: number;
    botsToday: number;
    customersToday: number;
  };
  sessions: VisitorSessionRow[];
  recentEvents: VisitorEventRow[];
}

interface Props {
  onToast: (msg: string, type?: 'success' | 'error') => void;
  requestDelete: (req: DeleteRequest) => void;
  canWrite: boolean;
  canDelete: boolean;
}

const fmtTime = (iso?: string | null) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
};

const fmtDateTime = (iso?: string | null) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
};

export const OnlineVisitorsTab: React.FC<Props> = ({
  onToast,
  requestDelete,
  canWrite,
  canDelete,
}) => {
  const [subTab, setSubTab] = useState<'live' | 'history' | 'logs' | 'settings'>('live');
  const [liveData, setLiveData] = useState<LivePayload | null>(null);
  const [loadingLive, setLoadingLive] = useState(false);
  const [autoRefreshSec, setAutoRefreshSec] = useState<number>(10);
  const [selectedSessionId, setSelectedSessionId] = useState<number | null>(null);
  const [sessionDetail, setSessionDetail] = useState<{
    session: VisitorSessionRow;
    customerDetails: any;
    history: VisitorEventRow[];
  } | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  // History tab filters
  const [histType, setHistType] = useState<string>('all');
  const [histPeriod, setHistPeriod] = useState<string>('7d');
  const [histSearch, setHistSearch] = useState<string>('');
  const [histData, setHistData] = useState<{ sessions: VisitorSessionRow[]; summary: any } | null>(null);
  const [loadingHist, setLoadingHist] = useState(false);

  // Logs tab filters
  const [logsType, setLogsType] = useState<string>('all');
  const [logsPeriod, setLogsPeriod] = useState<string>('7d');
  const [logsSearch, setLogsSearch] = useState<string>('');
  const [logsList, setLogsList] = useState<VisitorEventRow[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);

  // Settings form state
  const [settingsForm, setSettingsForm] = useState({
    enabled: true,
    onlineWindowSec: 120,
    refreshIntervalSec: 10,
    heartbeatIntervalSec: 25,
    trackBots: true,
    trackHeartbeatsInLogs: false,
    retentionDays: 90,
    geoLookupEnabled: true,
    ignoredIps: '',
  });
  const [savingSettings, setSavingSettings] = useState(false);

  // Purge modal state
  const [purgeTarget, setPurgeTarget] = useState<'logs' | 'sessions' | 'both'>('both');
  const [purgeType, setPurgeType] = useState<'all' | 'human' | 'bot'>('all');
  const [purgePreset, setPurgePreset] = useState<'all' | '7' | '30' | '90'>('30');
  const [purging, setPurging] = useState(false);

  const loadLive = useCallback(async () => {
    setLoadingLive(true);
    try {
      const res = await apiFetch<LivePayload>('/api/visitors/live');
      if (res && res.counts) {
        setLiveData(res);
        if (res.settings?.refreshIntervalSec) {
          setAutoRefreshSec(res.settings.refreshIntervalSec);
        }
        if (res.settings) {
          setSettingsForm({
            enabled: res.settings.enabled,
            onlineWindowSec: res.settings.onlineWindowSec,
            refreshIntervalSec: res.settings.refreshIntervalSec,
            heartbeatIntervalSec: res.settings.heartbeatIntervalSec,
            trackBots: res.settings.trackBots,
            trackHeartbeatsInLogs: res.settings.trackHeartbeatsInLogs,
            retentionDays: res.settings.retentionDays,
            geoLookupEnabled: res.settings.geoLookupEnabled,
            ignoredIps: res.settings.ignoredIps || '',
          });
        }
      }
    } catch (err: any) {
      onToast(err?.message || 'Impossible de charger les visiteurs en ligne.', 'error');
    } finally {
      setLoadingLive(false);
    }
  }, [onToast]);

  // Polling live data
  useEffect(() => {
    if (subTab !== 'live') return;
    void loadLive();
    const interval = setInterval(() => {
      void loadLive();
    }, Math.max(3, autoRefreshSec) * 1000);
    return () => clearInterval(interval);
  }, [subTab, autoRefreshSec, loadLive]);

  const loadHistory = useCallback(async () => {
    setLoadingHist(true);
    try {
      const params = new URLSearchParams();
      if (histType !== 'all') params.set('type', histType);
      if (histPeriod) params.set('period', histPeriod);
      if (histSearch.trim()) params.set('search', histSearch.trim());
      const res = await apiFetch<{ sessions: VisitorSessionRow[]; summary: any }>(
        `/api/visitors/sessions?${params.toString()}`
      );
      setHistData(res);
    } catch (err: any) {
      onToast(err?.message || 'Erreur chargement historique sessions.', 'error');
    } finally {
      setLoadingHist(false);
    }
  }, [histType, histPeriod, histSearch, onToast]);

  useEffect(() => {
    if (subTab === 'history') {
      void loadHistory();
    }
  }, [subTab, loadHistory]);

  const loadLogs = useCallback(async () => {
    setLoadingLogs(true);
    try {
      const params = new URLSearchParams();
      if (logsType !== 'all') params.set('type', logsType);
      if (logsPeriod) params.set('period', logsPeriod);
      if (logsSearch.trim()) params.set('search', logsSearch.trim());
      const res = await apiFetch<{ logs: VisitorEventRow[] }>(`/api/visitors/logs?${params.toString()}`);
      setLogsList(res.logs || []);
    } catch (err: any) {
      onToast(err?.message || 'Erreur chargement logs visiteurs.', 'error');
    } finally {
      setLoadingLogs(false);
    }
  }, [logsType, logsPeriod, logsSearch, onToast]);

  useEffect(() => {
    if (subTab === 'logs') {
      void loadLogs();
    }
  }, [subTab, loadLogs]);

  const openSessionDetail = async (id: number) => {
    setSelectedSessionId(id);
    setLoadingDetail(true);
    try {
      const res = await apiFetch<{
        session: VisitorSessionRow;
        customerDetails: any;
        history: VisitorEventRow[];
      }>(`/api/visitors/sessions/${id}/history`);
      setSessionDetail(res);
    } catch (err: any) {
      onToast(err?.message || 'Erreur chargement détails de session.', 'error');
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const res = await apiFetch<{ settings: any }>('/api/visitors/settings', {
        method: 'PUT',
        body: JSON.stringify(settingsForm),
      });
      if (res?.settings) {
        setSettingsForm(res.settings);
        setAutoRefreshSec(res.settings.refreshIntervalSec);
      }
      onToast('Paramétrage du suivi visiteurs enregistré.', 'success');
    } catch (err: any) {
      onToast(err?.message || 'Erreur enregistrement paramètres.', 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  const executePurge = async () => {
    setPurging(true);
    try {
      const payload = {
        target: purgeTarget,
        visitorType: purgeType,
        mode: purgePreset === 'all' ? ('all' as const) : ('older_than_days' as const),
        olderThanDays: purgePreset === 'all' ? undefined : Number(purgePreset),
      };
      const res = await apiFetch<{ totalDeleted: number; deletedLogs: number; deletedSessions: number }>(
        '/api/visitors/purge',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      );
      onToast(
        `Purge réussie : ${res.totalDeleted} élément(s) supprimé(s) (${res.deletedLogs} logs, ${res.deletedSessions} sessions).`,
        'success'
      );
      if (subTab === 'live') void loadLive();
      else if (subTab === 'history') void loadHistory();
      else if (subTab === 'logs') void loadLogs();
    } catch (err: any) {
      onToast(err?.message || 'Erreur lors de la purge.', 'error');
    } finally {
      setPurging(false);
    }
  };

  const confirmPurge = () => {
    requestDelete({
      title: 'Purger les journaux et sessions visiteurs',
      itemName: `Cible : ${purgeTarget} (${purgeType}) — Période : ${purgePreset === 'all' ? 'Intégrale' : `Plus de ${purgePreset} jours`}`,
      description: 'Les données sélectionnées seront définitivement supprimées de la base PostgreSQL.',
      canDelete,
      onConfirm: executePurge,
    });
  };

  const counts = liveData?.counts || {
    totalOnline: 0,
    humansOnline: 0,
    customersOnline: 0,
    anonymousOnline: 0,
    botsOnline: 0,
    activeCartsCount: 0,
    activeCartsValueTtc: 0,
    totalSessionsToday: 0,
    humansToday: 0,
    botsToday: 0,
    customersToday: 0,
  };

  return (
    <div className="space-y-4">
      {/* En-tête & Sous-onglets */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 shadow-xs">
        <div>
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Activity className="w-4 h-4 text-emerald-600 animate-pulse" />
            <span>Visiteurs en ligne, Clients & Robots en Direct</span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Suivi temps réel de l’activité sur la vitrine, identification des clients connectés, géolocalisation IP et classification automatique des robots (Googlebot, IA, SEO).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 rounded-lg border border-slate-200 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setSubTab('live')}
            className={`px-3 py-1.5 rounded-md transition-colors inline-flex items-center gap-1.5 cursor-pointer ${
              subTab === 'live' ? 'bg-white text-slate-900 shadow-xs font-bold' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Activity className="w-3.5 h-3.5 text-emerald-600" />
            <span>En direct ({counts.totalOnline})</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('history')}
            className={`px-3 py-1.5 rounded-md transition-colors inline-flex items-center gap-1.5 cursor-pointer ${
              subTab === 'history' ? 'bg-white text-slate-900 shadow-xs font-bold' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Users className="w-3.5 h-3.5 text-blue-600" />
            <span>Historique Sessions</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('logs')}
            className={`px-3 py-1.5 rounded-md transition-colors inline-flex items-center gap-1.5 cursor-pointer ${
              subTab === 'logs' ? 'bg-white text-slate-900 shadow-xs font-bold' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Globe className="w-3.5 h-3.5 text-violet-600" />
            <span>Journaux / Logs</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('settings')}
            className={`px-3 py-1.5 rounded-md transition-colors inline-flex items-center gap-1.5 cursor-pointer ${
              subTab === 'settings' ? 'bg-white text-slate-900 shadow-xs font-bold' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Settings className="w-3.5 h-3.5 text-slate-600" />
            <span>Paramétrage & Purge</span>
          </button>
        </div>
      </div>

      {/* SOUS-ONGLET 1 : EN DIRECT */}
      {subTab === 'live' && (
        <div className="space-y-4">
          {/* Barres de stats rapides en direct */}
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3.5">
              <div className="text-[11px] font-bold text-emerald-800 uppercase tracking-wide">Humains en ligne</div>
              <div className="text-2xl font-black text-emerald-950 font-mono mt-1">{counts.humansOnline}</div>
              <div className="text-[10px] text-emerald-700 mt-0.5">
                {counts.customersOnline} client(s) · {counts.anonymousOnline} invité(s)
              </div>
            </div>

            <div className="bg-blue-50 border border-blue-200 rounded-xl p-3.5">
              <div className="text-[11px] font-bold text-blue-800 uppercase tracking-wide">Paniers en cours</div>
              <div className="text-2xl font-black text-blue-950 font-mono mt-1">{counts.activeCartsCount}</div>
              <div className="text-[10px] text-blue-700 mt-0.5 font-mono">
                ~{counts.activeCartsValueTtc.toFixed(2)} € TTC
              </div>
            </div>

            <div className="bg-violet-50 border border-violet-200 rounded-xl p-3.5">
              <div className="text-[11px] font-bold text-violet-800 uppercase tracking-wide">Robots / Crawlers</div>
              <div className="text-2xl font-black text-violet-950 font-mono mt-1">{counts.botsOnline}</div>
              <div className="text-[10px] text-violet-700 mt-0.5">Googlebot, IA, SEO...</div>
            </div>

            <div className="bg-slate-900 text-white rounded-xl p-3.5">
              <div className="text-[11px] font-bold text-slate-300 uppercase tracking-wide">Sessions Total (24h)</div>
              <div className="text-2xl font-black text-white font-mono mt-1">{counts.totalSessionsToday}</div>
              <div className="text-[10px] text-slate-400 mt-0.5">
                {counts.humansToday} humains · {counts.botsToday} robots
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-3.5">
              <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wide">Fenêtre active</div>
              <div className="text-xl font-bold text-slate-900 font-mono mt-1">{liveData?.windowSec || 120}s</div>
              <div className="text-[10px] text-slate-500 mt-0.5">Rafraîchissement {autoRefreshSec}s</div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-col justify-between">
              <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wide">Actions</div>
              <div className="flex items-center gap-1.5 mt-1">
                <button
                  type="button"
                  onClick={() => void loadLive()}
                  disabled={loadingLive}
                  className="w-full px-2 py-1.5 rounded bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  <RefreshCw className={`w-3 h-3 ${loadingLive ? 'animate-spin' : ''}`} />
                  Actualiser
                </button>
              </div>
            </div>
          </div>

          {/* Tableaux en direct : Visiteurs actifs & Événements récents */}
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
            {/* Liste des sessions actives (2/3) */}
            <div className="xl:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs">
                <span className="font-bold text-slate-900 flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-emerald-600" />
                  <span>Sessions actives en temps réel ({liveData?.sessions?.length || 0})</span>
                </span>
                <span className="text-[11px] text-slate-500 font-mono">IP serveur : {liveData?.callerIp || '—'}</span>
              </div>

              <div className="overflow-x-auto max-h-[520px] overflow-y-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-slate-50 sticky top-0 border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="py-2.5 px-3">Type & Identité</th>
                      <th className="py-2.5 px-3">Localisation & IP</th>
                      <th className="py-2.5 px-3">Page actuelle</th>
                      <th className="py-2.5 px-3 text-right">Panier / Vues</th>
                      <th className="py-2.5 px-3 text-right">Dernière vue</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {liveData?.sessions?.map((s) => {
                      const isBot = s.visitorType !== 'human';
                      const isCustomer = Boolean(s.customerId);
                      const hasCart = Number(s.cartItemsCount || 0) > 0;
                      return (
                        <tr
                          key={s.id}
                          onClick={() => void openSessionDetail(s.id)}
                          className={`hover:bg-slate-50/80 cursor-pointer transition-colors ${
                            selectedSessionId === s.id ? 'bg-blue-50/60' : ''
                          }`}
                        >
                          <td className="py-2.5 px-3">
                            <div className="flex items-center gap-2">
                              {isBot ? (
                                <Bot className="w-4 h-4 text-violet-600 shrink-0" />
                              ) : isCustomer ? (
                                <div className="w-6 h-6 rounded-full bg-blue-100 text-blue-800 font-bold text-[10px] flex items-center justify-center shrink-0">
                                  {s.customerName ? s.customerName.slice(0, 2).toUpperCase() : 'CL'}
                                </div>
                              ) : (
                                <div className="w-6 h-6 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[10px] flex items-center justify-center shrink-0">
                                  INV
                                </div>
                              )}
                              <div className="min-w-0">
                                <div className="font-semibold text-slate-900 truncate">
                                  {isBot ? s.botName || 'Robot crawler' : isCustomer ? s.customerName || s.customerEmail : 'Visiteur anonyme'}
                                </div>
                                <div className="text-[10px] text-slate-500 truncate flex items-center gap-1.5">
                                  {isBot ? (
                                    <span className="text-violet-700 font-medium">{s.botCategory || 'robot'}</span>
                                  ) : isCustomer ? (
                                    <span className="text-blue-700 font-medium">{s.customerEmail}</span>
                                  ) : (
                                    <span>{s.browser} · {s.os}</span>
                                  )}
                                </div>
                              </div>
                            </div>
                          </td>

                          <td className="py-2.5 px-3">
                            <div className="font-medium text-slate-800 flex items-center gap-1">
                              <Globe className="w-3 h-3 text-slate-400 shrink-0" />
                              <span>{s.city ? `${s.city}, ${s.countryCode}` : s.countryName || '—'}</span>
                            </div>
                            <div className="text-[10px] font-mono text-slate-500 mt-0.5">{s.ipAddress}</div>
                          </td>

                          <td className="py-2.5 px-3 max-w-[220px]">
                            <div className="font-medium text-slate-900 truncate" title={s.currentPageTitle || s.currentPath}>
                              {s.currentPageTitle || s.currentPath}
                            </div>
                            <div className="text-[10px] font-mono text-slate-500 truncate mt-0.5">{s.currentPath}</div>
                          </td>

                          <td className="py-2.5 px-3 text-right">
                            {hasCart ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-100 text-blue-900 font-mono text-[11px] font-bold">
                                <ShoppingCart className="w-3 h-3" />
                                {s.cartItemsCount} art. ({s.cartTotalTtc.toFixed(2)} €)
                              </span>
                            ) : (
                              <span className="font-mono text-slate-500">{s.pageViewsCount} vue(s)</span>
                            )}
                          </td>

                          <td className="py-2.5 px-3 text-right font-mono text-slate-600 whitespace-nowrap">
                            {fmtTime(s.lastSeenAt)}
                          </td>
                        </tr>
                      );
                    })}
                    {(!liveData?.sessions || liveData.sessions.length === 0) && (
                      <tr>
                        <td colSpan={5} className="py-12 text-center text-slate-400 text-xs">
                          Aucun visiteur ou robot actif dans la fenêtre des {liveData?.windowSec || 120} dernières secondes.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Flux d'événements récents en direct (1/3) */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs flex flex-col">
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-900 flex items-center gap-1.5">
                <Activity className="w-4 h-4 text-violet-600" />
                <span>Flux d’activité live</span>
              </div>
              <div className="p-3 space-y-2.5 overflow-y-auto max-h-[520px] text-xs">
                {liveData?.recentEvents?.map((ev) => {
                  const isBot = ev.visitorType !== 'human';
                  return (
                    <div key={ev.id} className="p-2.5 rounded-lg bg-slate-50 border border-slate-100 space-y-1">
                      <div className="flex items-center justify-between text-[10.5px]">
                        <span className={`font-bold ${isBot ? 'text-violet-700' : 'text-slate-900'}`}>
                          {isBot ? ev.botName || 'Robot' : ev.customerEmail || ev.ipAddress}
                        </span>
                        <span className="font-mono text-slate-400">{fmtTime(ev.createdAt)}</span>
                      </div>
                      <div className="font-medium text-slate-800 truncate" title={ev.pageTitle || ev.path}>
                        {ev.pageTitle || ev.path}
                      </div>
                      <div className="text-[10px] text-slate-500 flex items-center justify-between">
                        <span>{ev.locationLabel || ev.ipAddress}</span>
                        <span className="font-mono px-1 rounded bg-slate-200 text-slate-700">{ev.eventType}</span>
                      </div>
                    </div>
                  );
                })}
                {(!liveData?.recentEvents || liveData.recentEvents.length === 0) && (
                  <div className="py-12 text-center text-slate-400">Aucun événement récent.</div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SOUS-ONGLET 2 : HISTORIQUE SESSIONS */}
      {subTab === 'history' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 shadow-xs">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <select
                value={histType}
                onChange={(e) => setHistType(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-medium text-slate-800"
              >
                <option value="all">Tous les visiteurs (Humains + Robots)</option>
                <option value="human">Humains uniquement</option>
                <option value="customer">Clients connectés uniquement</option>
                <option value="bot">Robots / Crawlers uniquement</option>
                <option value="suspicious">Suspects / Scrapers</option>
              </select>

              <select
                value={histPeriod}
                onChange={(e) => setHistPeriod(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-medium text-slate-800"
              >
                <option value="today">Aujourd’hui</option>
                <option value="24h">Dernières 24 heures</option>
                <option value="7d">7 derniers jours</option>
                <option value="30d">30 derniers jours</option>
                <option value="90d">90 derniers jours</option>
                <option value="all">Toute la période</option>
              </select>

              <div className="relative min-w-[220px]">
                <Search className="absolute left-2.5 top-2.5 w-3.5 h-3.5 text-slate-400" />
                <input
                  type="text"
                  placeholder="Rechercher IP, client, ville, robot..."
                  value={histSearch}
                  onChange={(e) => setHistSearch(e.target.value)}
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                />
              </div>

              <button
                type="button"
                onClick={() => void loadHistory()}
                className="px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs inline-flex items-center gap-1 cursor-pointer"
              >
                Filtrer
              </button>
            </div>

            <div className="text-xs font-semibold text-slate-700 tabular-nums">
              Total sessions : <span className="font-black text-slate-900">{histData?.summary?.totalSessions || 0}</span>
            </div>
          </div>

          {/* Table historique */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
            <div className="overflow-x-auto max-h-[600px] overflow-y-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-50 sticky top-0 border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2.5 px-3">Visiteur / Compte</th>
                    <th className="py-2.5 px-3">IP & Localisation</th>
                    <th className="py-2.5 px-3">Source & Appareil</th>
                    <th className="py-2.5 px-3 text-right">Vues / Panier</th>
                    <th className="py-2.5 px-3 text-right">Première & Dernière vue</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {histData?.sessions?.map((s) => {
                    const isBot = s.visitorType !== 'human';
                    const isCustomer = Boolean(s.customerId);
                    return (
                      <tr
                        key={s.id}
                        onClick={() => void openSessionDetail(s.id)}
                        className={`hover:bg-slate-50 cursor-pointer transition-colors ${
                          selectedSessionId === s.id ? 'bg-blue-50/60' : ''
                        }`}
                      >
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-900">
                            {isBot ? s.botName || 'Robot' : isCustomer ? s.customerName || s.customerEmail : 'Visiteur anonyme'}
                          </div>
                          <div className="text-[10px] text-slate-500 truncate">
                            {isBot ? <span className="text-violet-700 font-medium">Robot ({s.botCategory})</span> : isCustomer ? s.customerEmail : 'Visiteur web'}
                          </div>
                        </td>

                        <td className="py-2.5 px-3">
                          <div className="font-medium text-slate-800">{s.city ? `${s.city}, ${s.countryCode}` : s.countryName || '—'}</div>
                          <div className="text-[10px] font-mono text-slate-500">{s.ipAddress}</div>
                        </td>

                        <td className="py-2.5 px-3">
                          <div className="font-medium text-slate-800 capitalize">{s.source || 'direct'}</div>
                          <div className="text-[10px] text-slate-500">{s.browser} · {s.deviceType}</div>
                        </td>

                        <td className="py-2.5 px-3 text-right font-mono">
                          <div>{s.pageViewsCount} vue(s)</div>
                          {Number(s.cartItemsCount || 0) > 0 && (
                            <div className="text-blue-700 font-bold">{s.cartItemsCount} art. ({s.cartTotalTtc.toFixed(2)} €)</div>
                          )}
                        </td>

                        <td className="py-2.5 px-3 text-right font-mono text-[11px] text-slate-600 whitespace-nowrap">
                          <div>{fmtDateTime(s.lastSeenAt)}</div>
                          <div className="text-[10px] text-slate-400">Début : {fmtTime(s.firstSeenAt)}</div>
                        </td>
                      </tr>
                    );
                  })}
                  {(!histData?.sessions || histData.sessions.length === 0) && (
                    <tr>
                      <td colSpan={5} className="py-12 text-center text-slate-400 text-xs">
                        Aucune session enregistrée pour les filtres sélectionnés.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SOUS-ONGLET 3 : JOURNAUX / LOGS */}
      {subTab === 'logs' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 shadow-xs">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <select
                value={logsType}
                onChange={(e) => setLogsType(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-medium text-slate-800"
              >
                <option value="all">Tous les journaux</option>
                <option value="human">Passages humains</option>
                <option value="customer">Passages clients</option>
                <option value="bot">Passages robots / crawlers</option>
              </select>

              <select
                value={logsPeriod}
                onChange={(e) => setLogsPeriod(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-medium text-slate-800"
              >
                <option value="today">Aujourd’hui</option>
                <option value="24h">Dernières 24 heures</option>
                <option value="7d">7 derniers jours</option>
                <option value="30d">30 derniers jours</option>
                <option value="all">Toute la période</option>
              </select>

              <div className="relative min-w-[220px]">
                <Search className="absolute left-2.5 top-2.5 w-3.5 h-3.5 text-slate-400" />
                <input
                  type="text"
                  placeholder="Filtrer par URL, IP, robot..."
                  value={logsSearch}
                  onChange={(e) => setLogsSearch(e.target.value)}
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                />
              </div>

              <button
                type="button"
                onClick={() => void loadLogs()}
                className="px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs inline-flex items-center gap-1 cursor-pointer"
              >
                Filtrer
              </button>
            </div>

            <div className="text-xs font-semibold text-slate-700 tabular-nums">
              Total entrées : <span className="font-black text-slate-900">{logsList.length}</span>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
            <div className="overflow-x-auto max-h-[600px] overflow-y-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-50 sticky top-0 border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2.5 px-3">Date & Heure</th>
                    <th className="py-2.5 px-3">Visiteur / Bot</th>
                    <th className="py-2.5 px-3">Localisation & IP</th>
                    <th className="py-2.5 px-3">Page / URL</th>
                    <th className="py-2.5 px-3 text-right">Type d’événement</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {logsList.map((lg) => {
                    const isBot = lg.visitorType !== 'human';
                    return (
                      <tr key={lg.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                          {fmtDateTime(lg.createdAt)}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-900">
                            {isBot ? lg.botName || 'Robot' : lg.customerEmail || 'Visiteur'}
                          </div>
                          <div className="text-[10px] text-slate-500">{isBot ? 'Robot crawler' : 'Humain'}</div>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-medium text-slate-800">{lg.locationLabel || '—'}</div>
                          <div className="text-[10px] font-mono text-slate-500">{lg.ipAddress}</div>
                        </td>
                        <td className="py-2.5 px-3 max-w-[260px]">
                          <div className="font-medium text-slate-900 truncate" title={lg.pageTitle || lg.path}>
                            {lg.pageTitle || lg.path}
                          </div>
                          <div className="text-[10px] font-mono text-slate-500 truncate">{lg.path}</div>
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-800 font-mono text-[10px] font-bold">
                            {lg.eventType}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                  {logsList.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-12 text-center text-slate-400 text-xs">
                        Aucun journal trouvé.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SOUS-ONGLET 4 : PARAMÉTRAGE & PURGE */}
      {subTab === 'settings' && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          {/* Formulaire de configuration */}
          <form onSubmit={handleSaveSettings} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 shadow-xs">
            <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Settings className="w-4 h-4 text-blue-600" />
              <span>Paramètres du suivi visiteurs & robots</span>
            </h4>

            <div className="space-y-3 text-xs">
              <label className="flex items-center gap-2.5 cursor-pointer font-medium text-slate-800">
                <input
                  type="checkbox"
                  checked={settingsForm.enabled}
                  onChange={(e) => setSettingsForm({ ...settingsForm, enabled: e.target.checked })}
                  className="rounded border-slate-300 text-blue-600 w-4 h-4"
                />
                <span>Activer le suivi en temps réel des visiteurs et clients sur la vitrine</span>
              </label>

              <label className="flex items-center gap-2.5 cursor-pointer font-medium text-slate-800">
                <input
                  type="checkbox"
                  checked={settingsForm.trackBots}
                  onChange={(e) => setSettingsForm({ ...settingsForm, trackBots: e.target.checked })}
                  className="rounded border-slate-300 text-blue-600 w-4 h-4"
                />
                <span>Traquer et identifier automatiquement les robots et crawlers (Googlebot, IA, SEO)</span>
              </label>

              <label className="flex items-center gap-2.5 cursor-pointer font-medium text-slate-800">
                <input
                  type="checkbox"
                  checked={settingsForm.geoLookupEnabled}
                  onChange={(e) => setSettingsForm({ ...settingsForm, geoLookupEnabled: e.target.checked })}
                  className="rounded border-slate-300 text-blue-600 w-4 h-4"
                />
                <span>Activer la géolocalisation IP (Pays, Ville, Région)</span>
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Fenêtre "En direct" (secondes)</label>
                  <input
                    type="number"
                    min={30}
                    max={3600}
                    value={settingsForm.onlineWindowSec}
                    onChange={(e) => setSettingsForm({ ...settingsForm, onlineWindowSec: Number(e.target.value) })}
                    className="w-full px-3 py-1.5 rounded border border-slate-300 bg-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Rafraîchissement live (secondes)</label>
                  <input
                    type="number"
                    min={5}
                    max={120}
                    value={settingsForm.refreshIntervalSec}
                    onChange={(e) => setSettingsForm({ ...settingsForm, refreshIntervalSec: Number(e.target.value) })}
                    className="w-full px-3 py-1.5 rounded border border-slate-300 bg-white"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">IPs ignorées (séparées par des virgules ou espaces)</label>
                <input
                  type="text"
                  placeholder="Ex: 127.0.0.1, 192.168.1.50"
                  value={settingsForm.ignoredIps}
                  onChange={(e) => setSettingsForm({ ...settingsForm, ignoredIps: e.target.value })}
                  className="w-full px-3 py-1.5 rounded border border-slate-300 bg-white font-mono"
                />
              </div>
            </div>

            {canWrite && (
              <div className="pt-2 flex justify-end">
                <button
                  type="submit"
                  disabled={savingSettings}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-lg text-xs cursor-pointer inline-flex items-center gap-1.5"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Enregistrer les paramètres</span>
                </button>
              </div>
            )}
          </form>

          {/* Module de purge des logs visiteurs */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 shadow-xs">
            <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-red-600" />
              <span>Purge & Nettoyage des journaux visiteurs</span>
            </h4>
            <p className="text-xs text-slate-500">
              Supprimez sélectivement les passages et sessions par période pour alléger la base de données.
            </p>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Éléments à purger</label>
                <select
                  value={purgeTarget}
                  onChange={(e) => setPurgeTarget(e.target.value as any)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-medium"
                >
                  <option value="both">Journaux et sessions (complet)</option>
                  <option value="logs">Journaux de passages uniquement</option>
                  <option value="sessions">Sessions agrégées uniquement</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Type de trafic</label>
                <select
                  value={purgeType}
                  onChange={(e) => setPurgeType(e.target.value as any)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-medium"
                >
                  <option value="all">Tous (Humains + Robots)</option>
                  <option value="bot">Robots / Crawlers uniquement</option>
                  <option value="human">Visiteurs humains uniquement</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Période concernée</label>
                <select
                  value={purgePreset}
                  onChange={(e) => setPurgePreset(e.target.value as any)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-medium"
                >
                  <option value="7">Entrées de plus de 7 jours</option>
                  <option value="30">Entrées de plus de 30 jours</option>
                  <option value="90">Entrées de plus de 90 jours</option>
                  <option value="all">Toute la période (tout vider)</option>
                </select>
              </div>
            </div>

            {canDelete && (
              <div className="pt-2 flex justify-end">
                <button
                  type="button"
                  disabled={purging}
                  onClick={confirmPurge}
                  className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white font-bold rounded-lg text-xs cursor-pointer inline-flex items-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Purger les données sélectionnées</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODALE DE DÉTAIL D'UNE SESSION / PARCOURS */}
      {selectedSessionId !== null && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl max-w-2xl w-full max-h-[85vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
              <h4 className="text-sm font-bold flex items-center gap-2">
                <Users className="w-4 h-4 text-emerald-400" />
                <span>Parcours & Détails de la session #{selectedSessionId}</span>
              </h4>
              <button
                type="button"
                onClick={() => setSelectedSessionId(null)}
                className="text-slate-400 hover:text-white cursor-pointer p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              {loadingDetail ? (
                <div className="py-16 text-center text-slate-400">Chargement du parcours...</div>
              ) : sessionDetail ? (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 bg-slate-50 p-3.5 rounded-lg border border-slate-200">
                    <div>
                      <div className="text-[10px] text-slate-500 uppercase font-bold">Type & IP</div>
                      <div className="font-semibold text-slate-900 capitalize">{sessionDetail.session.visitorType} ({sessionDetail.session.ipAddress})</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500 uppercase font-bold">Localisation</div>
                      <div className="font-semibold text-slate-900">{sessionDetail.session.city}, {sessionDetail.session.countryName}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500 uppercase font-bold">Appareil</div>
                      <div className="font-semibold text-slate-900">{sessionDetail.session.browser} ({sessionDetail.session.deviceType})</div>
                    </div>
                  </div>

                  {sessionDetail.customerDetails && (
                    <div className="bg-blue-50 border border-blue-200 rounded-lg p-3.5 space-y-1">
                      <div className="font-bold text-blue-950 flex items-center gap-1.5">
                        <span>Compte client rattaché :</span>
                        <span className="font-mono text-blue-800">{sessionDetail.customerDetails.name} ({sessionDetail.customerDetails.email})</span>
                      </div>
                      <div className="text-[11px] text-blue-900">
                        Commandes passées : <strong>{sessionDetail.customerDetails.ordersCount}</strong> · Total dépensé : <strong className="font-mono">{sessionDetail.customerDetails.totalSpentTtc.toFixed(2)} €</strong>
                      </div>
                    </div>
                  )}

                  <div>
                    <h5 className="font-bold text-slate-900 mb-2">Historique des pages vues ({sessionDetail.history.length})</h5>
                    <div className="space-y-1.5 max-h-[300px] overflow-y-auto pr-1">
                      {sessionDetail.history.map((h, idx) => (
                        <div key={idx} className="bg-slate-50 border border-slate-200/80 rounded-lg p-2.5 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 truncate">{h.pageTitle || h.path}</div>
                            <div className="text-[10px] font-mono text-slate-500 truncate">{h.path}</div>
                          </div>
                          <div className="text-right shrink-0 font-mono text-[10.5px] text-slate-600">
                            {fmtDateTime(h.createdAt)}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              ) : null}
            </div>

            <div className="px-5 py-3 bg-slate-100 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedSessionId(null)}
                className="px-4 py-1.5 bg-slate-900 text-white font-semibold rounded-md text-xs cursor-pointer"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
