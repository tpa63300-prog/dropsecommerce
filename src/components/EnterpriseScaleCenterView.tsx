import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
  Clock,
  Cpu,
  Database,
  Globe,
  HardDrive,
  Image as ImageIcon,
  Layers,
  Lock,
  Mail,
  Play,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldAlert,
  ShieldCheck,
  TrendingUp,
  Unlock,
  Zap,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import type { BootstrapData } from '../types/erp.ts';
import { formatEur } from '../types/erp.ts';
import { LogPeriodPurgeBar } from './LogPeriodPurgeBar.tsx';

interface EnterpriseScaleCenterViewProps {
  data: BootstrapData;
  canWrite: boolean;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}

type ScaleTab =
  | 'supervision'
  | 'jobs_cron'
  | 'supplier_health'
  | 'pricing_routing'
  | 'delta_sync'
  | 'idempotency'
  | 'media_cdn'
  | 'paginated_v2';

export const EnterpriseScaleCenterView: React.FC<EnterpriseScaleCenterViewProps> = ({
  data,
  canWrite,
  onRefresh,
  onToast,
}) => {
  const [subTab, setSubTab] = useState<ScaleTab>('supervision');
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);

  // Global config
  const [config, setConfig] = useState<any>(null);

  // Supervision
  const [supervision, setSupervision] = useState<any>(null);

  // Jobs & Locks
  const [jobsData, setJobsData] = useState<{ jobs: any[]; locks: any[]; counts: any }>({
    jobs: [],
    locks: [],
    counts: {},
  });
  const [newJobType, setNewJobType] = useState<'delta_sync' | 'media_optimize' | 'supplier_stock_price'>('delta_sync');
  const [newJobSupplierId, setNewJobSupplierId] = useState<string>('');

  // Supplier health
  const [supplierHealth, setSupplierHealth] = useState<any[]>([]);

  // Pricing guardrails & Routing
  const [guardrailScan, setGuardrailScan] = useState<any>(null);
  const [routingPreview, setRoutingPreview] = useState<any>(null);

  // Delta Sync
  const [deltaData, setDeltaData] = useState<any>(null);

  // Idempotency
  const [idempEvents, setIdempEvents] = useState<any[]>([]);
  const [idempTestKey, setIdempTestKey] = useState(`evt_test_${Date.now()}`);

  // Media CDN
  const [mediaData, setMediaData] = useState<any>(null);

  // Server-side Paginated API v2 explorer
  const [v2Entity, setV2Entity] = useState<'products' | 'orders' | 'customers'>('products');
  const [v2Search, setV2Search] = useState('');
  const [v2Page, setV2Page] = useState(1);
  const [v2Result, setV2Result] = useState<any>(null);

  const loadConfig = useCallback(async () => {
    try {
      const res = await apiFetch<any>('/api/enterprise/config');
      setConfig(res);
    } catch {
      // ignore
    }
  }, []);

  const loadCurrentTab = useCallback(
    async (targetTab: ScaleTab = subTab) => {
      setLoading(true);
      try {
        if (targetTab === 'supervision') {
          const res = await apiFetch<any>('/api/enterprise/supervision');
          setSupervision(res);
        } else if (targetTab === 'jobs_cron') {
          const res = await apiFetch<any>('/api/enterprise/jobs');
          setJobsData(res);
        } else if (targetTab === 'supplier_health') {
          const res = await apiFetch<any>('/api/enterprise/supplier-health');
          setSupplierHealth(res.suppliers || []);
        } else if (targetTab === 'pricing_routing') {
          const [g, r] = await Promise.all([
            apiFetch<any>('/api/enterprise/pricing-guardrails/scan'),
            apiFetch<any>('/api/enterprise/supplier-routing/preview'),
          ]);
          setGuardrailScan(g);
          setRoutingPreview(r);
        } else if (targetTab === 'delta_sync') {
          const res = await apiFetch<any>('/api/enterprise/delta-sync');
          setDeltaData(res);
        } else if (targetTab === 'idempotency') {
          const res = await apiFetch<any>('/api/enterprise/idempotency');
          setIdempEvents(res.events || []);
        } else if (targetTab === 'media_cdn') {
          const res = await apiFetch<any>('/api/enterprise/media-cdn');
          setMediaData(res);
        } else if (targetTab === 'paginated_v2') {
          const endpoint =
            v2Entity === 'products'
              ? '/api/v2/catalog/products'
              : v2Entity === 'orders'
                ? '/api/v2/orders'
                : '/api/v2/customers';
          const res = await apiFetch<any>(
            `${endpoint}?page=${v2Page}&limit=20&search=${encodeURIComponent(v2Search)}`
          );
          setV2Result(res);
        }
      } catch (err: any) {
        onToast(err?.message || 'Erreur chargement données scalabilité.', 'error');
      } finally {
        setLoading(false);
      }
    },
    [subTab, v2Entity, v2Page, v2Search, onToast]
  );

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  useEffect(() => {
    void loadCurrentTab(subTab);
  }, [subTab, loadCurrentTab]);

  const handleSaveConfig = async (patch: Record<string, any>) => {
    setBusy(true);
    try {
      const updated = await apiFetch<any>('/api/enterprise/config', {
        method: 'PUT',
        body: JSON.stringify(patch),
      });
      setConfig(updated);
      onToast('Configuration enregistrée en base PostgreSQL.');
      await loadCurrentTab(subTab);
    } catch (err: any) {
      onToast(err?.message || 'Erreur sauvegarde configuration.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSendAlertEmail = async () => {
    setBusy(true);
    try {
      const res = await apiFetch<any>('/api/enterprise/supervision/send-alert-email', {
        method: 'POST',
      });
      onToast(res.message || 'Rapport de supervision envoyé par email.');
    } catch (err: any) {
      onToast(err?.message || 'Impossible d’envoyer l’email d’alerte.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleEnqueueJob = async () => {
    setBusy(true);
    try {
      await apiFetch('/api/enterprise/jobs', {
        method: 'POST',
        body: JSON.stringify({
          jobType: newJobType,
          supplierId: newJobSupplierId ? Number(newJobSupplierId) : null,
          priority: 10,
        }),
      });
      onToast('Job ajouté dans la file persistante PostgreSQL.');
      await loadCurrentTab('jobs_cron');
    } catch (err: any) {
      onToast(err?.message || 'Erreur création job.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleRunNextJob = async () => {
    setBusy(true);
    try {
      const res = await apiFetch<any>('/api/enterprise/jobs/run-next', { method: 'POST' });
      onToast(res.message || 'Job exécuté avec verrou distribué CRON.');
      await loadCurrentTab('jobs_cron');
      await onRefresh();
    } catch (err: any) {
      onToast(err?.message || 'Erreur exécution worker.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleRetryJob = async (jobId: number) => {
    setBusy(true);
    try {
      await apiFetch(`/api/enterprise/jobs/${jobId}/retry`, { method: 'POST' });
      onToast(`Job #${jobId} remis en file.`);
      await loadCurrentTab('jobs_cron');
    } catch (err: any) {
      onToast(err?.message || 'Erreur relance job.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleReleaseLock = async (lockKey: string) => {
    setBusy(true);
    try {
      await apiFetch(`/api/enterprise/locks/${encodeURIComponent(lockKey)}`, { method: 'DELETE' });
      onToast(`Verrou « ${lockKey} » libéré.`);
      await loadCurrentTab('jobs_cron');
    } catch (err: any) {
      onToast(err?.message || 'Erreur libération verrou.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateSupplierHealth = async (supplierId: number, patch: Record<string, any>) => {
    setBusy(true);
    try {
      await apiFetch(`/api/enterprise/supplier-health/${supplierId}`, {
        method: 'PUT',
        body: JSON.stringify(patch),
      });
      onToast('Quotas API & coupe-circuit fournisseur mis à jour.');
      await loadCurrentTab('supplier_health');
    } catch (err: any) {
      onToast(err?.message || 'Erreur mise à jour quotas.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleAutoFixGuardrails = async (mode: 'reprice_floor' | 'quarantine') => {
    if (!guardrailScan?.anomalies?.length) return;
    setBusy(true);
    try {
      const ids = guardrailScan.anomalies.map((a: any) => a.productId);
      const res = await apiFetch<any>('/api/enterprise/pricing-guardrails/auto-fix', {
        method: 'POST',
        body: JSON.stringify({ productIds: ids, mode }),
      });
      onToast(res.message || 'Correction appliquée.');
      await loadCurrentTab('pricing_routing');
      await onRefresh();
    } catch (err: any) {
      onToast(err?.message || 'Erreur correction automatique.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleApplyRouting = async () => {
    setBusy(true);
    try {
      const res = await apiFetch<any>('/api/enterprise/supplier-routing/apply', { method: 'POST' });
      onToast(res.message || 'Routage multi-fournisseurs appliqué.');
      await loadCurrentTab('pricing_routing');
      await onRefresh();
    } catch (err: any) {
      onToast(err?.message || 'Erreur application routage.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleTestIdempotency = async () => {
    setBusy(true);
    try {
      const res = await apiFetch<any>('/api/enterprise/idempotency/test', {
        method: 'POST',
        body: JSON.stringify({
          provider: 'stripe',
          eventKey: idempTestKey.trim() || `evt_${Date.now()}`,
        }),
      });
      onToast(res.message || 'Test idempotence validé.');
      await loadCurrentTab('idempotency');
    } catch (err: any) {
      onToast(err?.message || 'Erreur test idempotence.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleScanMediaCdn = async () => {
    setBusy(true);
    try {
      const res = await apiFetch<any>('/api/enterprise/media-cdn/scan-and-queue', { method: 'POST' });
      onToast(res.message || 'Scan médias & conversion WebP/AVIF terminé.');
      await loadCurrentTab('media_cdn');
    } catch (err: any) {
      onToast(err?.message || 'Erreur scan médias CDN.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const tabs: Array<{ id: ScaleTab; label: string; icon: React.ComponentType<any> }> = [
    { id: 'supervision', label: 'Supervision & Alertes', icon: Activity },
    { id: 'jobs_cron', label: 'Jobs CRON & Verrous', icon: Cpu },
    { id: 'supplier_health', label: 'API & Coupe-Circuit', icon: Zap },
    { id: 'pricing_routing', label: 'Garde-fous Prix & Routage', icon: ShieldAlert },
    { id: 'delta_sync', label: 'Delta Sync & Prix', icon: TrendingUp },
    { id: 'idempotency', label: 'Idempotence Webhooks', icon: ShieldCheck },
    { id: 'media_cdn', label: 'CDN & Médias WebP/AVIF', icon: ImageIcon },
    { id: 'paginated_v2', label: 'API Paginée (10 000+)', icon: Database },
  ];

  return (
    <div className="space-y-5">
      {/* En-tête */}
      <div className="bg-slate-900 text-white rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Activity className="w-4 h-4 text-emerald-400" />
            <h3 className="text-sm font-bold">
              Centre Supervision, Jobs CRON, Sécurité Marges & Haute Scalabilité
            </h3>
            <span className="px-2 py-0.5 text-[10px] font-bold uppercase rounded bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
              100 % Natif · Production 10 000+ SKU
            </span>
          </div>
          <p className="text-xs text-slate-300 mt-0.5">
            Pilotage complet de la file de jobs persistante, verrous anti-chevauchement, coupe-circuit fournisseurs, garde-fous marges, routage multi-fournisseurs, Delta Sync, idempotence webhooks et CDN WebP/AVIF.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadCurrentTab(subTab)}
          className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Actualiser</span>
        </button>
      </div>

      {/* Navigation sous-onglets */}
      <div className="flex flex-wrap gap-1.5 bg-slate-100 p-1.5 rounded-lg border border-slate-200">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer transition ${
                active
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* 1) SUPERVISION & ALERTES */}
      {subTab === 'supervision' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              { label: 'Succès CRON', value: supervision?.metrics ? `${supervision.metrics.cronSuccessRatePct}%` : '—', tone: (supervision?.metrics?.cronSuccessRatePct ?? 100) < 90 ? 'red' : 'emerald' },
              { label: 'Verrous CRON', value: supervision?.metrics?.activeLocks ?? 0, tone: 'blue' },
              { label: 'Jobs en échec', value: supervision?.metrics?.deadLetterJobsCount ?? 0, tone: (supervision?.metrics?.deadLetterJobsCount || 0) > 0 ? 'red' : 'emerald' },
              { label: 'Circuits ouverts', value: supervision?.metrics?.openCircuitsCount ?? 0, tone: (supervision?.metrics?.openCircuitsCount || 0) > 0 ? 'red' : 'emerald' },
              { label: 'Quarantaine prix', value: supervision?.metrics?.quarantinedProductsCount ?? 0, tone: (supervision?.metrics?.quarantinedProductsCount || 0) > 0 ? 'amber' : 'emerald' },
              { label: 'Commandes sans suivi', value: supervision?.metrics?.lateTrackingOrdersCount ?? 0, tone: (supervision?.metrics?.lateTrackingOrdersCount || 0) > 0 ? 'amber' : 'emerald' },
            ].map((k) => (
              <div key={k.label} className="bg-white border border-slate-200 rounded-lg p-3">
                <div className="text-[11px] text-slate-500">{k.label}</div>
                <div
                  className={`text-lg font-bold font-mono mt-0.5 ${
                    k.tone === 'red'
                      ? 'text-red-600'
                      : k.tone === 'amber'
                        ? 'text-amber-600'
                        : k.tone === 'emerald'
                          ? 'text-emerald-700'
                          : k.tone === 'blue'
                            ? 'text-blue-700'
                            : 'text-slate-900'
                  }`}
                >
                  {k.value}
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Alertes temps réel */}
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-amber-600" />
                  <span>Alertes de production actives ({(supervision?.alerts || []).length})</span>
                </h4>
                <button
                  type="button"
                  disabled={!canWrite || busy}
                  onClick={handleSendAlertEmail}
                  className="px-3 py-1.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>Envoyer rapport email SMTP</span>
                </button>
              </div>
              {(supervision?.alerts || []).length === 0 ? (
                <div className="p-4 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                  <span>Aucune anomalie détectée : file CRON, API fournisseurs et expéditions au vert.</span>
                </div>
              ) : (
                <div className="space-y-2">
                  {(supervision.alerts || []).map((a: any, idx: number) => (
                    <div
                      key={idx}
                      className={`p-3 rounded-lg border text-xs flex items-start gap-2 ${
                        a.severity === 'critical'
                          ? 'bg-red-50 border-red-200 text-red-900'
                          : 'bg-amber-50 border-amber-200 text-amber-950'
                      }`}
                    >
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <div>
                        <div className="font-bold">{a.title}</div>
                        <div className="text-[11px] opacity-90">{a.detail}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {(supervision?.lateTrackingOrders || []).length > 0 && (
                <div className="pt-2 border-t border-slate-100">
                  <div className="text-[11px] font-bold text-slate-700 mb-1.5">
                    Commandes payées en retard de numéro de suivi :
                  </div>
                  <div className="space-y-1 text-xs">
                    {supervision.lateTrackingOrders.map((o: any) => (
                      <div key={o.id} className="flex items-center justify-between bg-slate-50 px-2.5 py-1.5 rounded border border-slate-200">
                        <span className="font-mono font-semibold">{o.reference}</span>
                        <span className="text-slate-600">{formatEur(o.totalTtc)}</span>
                        <span className="text-[11px] text-amber-700 font-mono">
                          {new Date(o.createdAt).toLocaleDateString('fr-FR')}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Config supervision */}
            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-4 space-y-3 text-xs">
              <h4 className="font-bold text-slate-900">Paramètres d’alerte proactive</h4>
              {config?.supervision && (
                <div className="space-y-2.5">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Email destinataire des alertes</label>
                    <input
                      type="email"
                      value={config.supervision.alertEmail || ''}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          supervision: { ...config.supervision, alertEmail: e.target.value },
                        })
                      }
                      placeholder="ops@votre-boutique.fr"
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Seuil retard suivi colis (jours)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      value={config.supervision.alertOnMissingTrackingDays ?? 3}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          supervision: {
                            ...config.supervision,
                            alertOnMissingTrackingDays: Number(e.target.value) || 3,
                          },
                        })
                      }
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Seuil taux de succès CRON minimal (%)
                    </label>
                    <input
                      type="number"
                      min={10}
                      max={100}
                      value={config.supervision.alertOnLowSyncRatePct ?? 90}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          supervision: {
                            ...config.supervision,
                            alertOnLowSyncRatePct: Number(e.target.value) || 90,
                          },
                        })
                      }
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono"
                    />
                  </div>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(config.supervision.alertOnFailedJob)}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          supervision: { ...config.supervision, alertOnFailedJob: e.target.checked },
                        })
                      }
                    />
                    <span>Alerter en cas d’échec CRON / Dead-Letter</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(config.supervision.alertOnQuarantine)}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          supervision: { ...config.supervision, alertOnQuarantine: e.target.checked },
                        })
                      }
                    />
                    <span>Alerter en cas de produit mis en quarantaine</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(config.supervision.alertOnCircuitOpen)}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          supervision: {
                            ...config.supervision,
                            alertOnCircuitOpen: e.target.checked,
                          },
                        })
                      }
                    />
                    <span>Alerter quand un coupe-circuit API s’ouvre</span>
                  </label>
                  <button
                    type="button"
                    disabled={!canWrite || busy}
                    onClick={() => handleSaveConfig({ supervision: config.supervision })}
                    className="w-full py-2 bg-slate-900 hover:bg-slate-800 text-white font-semibold rounded-md inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Enregistrer la supervision</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 2) JOBS CRON & VERROUS */}
      {subTab === 'jobs_cron' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-end justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-end gap-2.5">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Type de job asynchrone</label>
                <select
                  value={newJobType}
                  onChange={(e) => setNewJobType(e.target.value as any)}
                  className="px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                >
                  <option value="delta_sync">Synchronisation Différentielle (Delta Sync SHA-256)</option>
                  <option value="supplier_stock_price">Contrôle Stock & Prix Fournisseurs</option>
                  <option value="media_optimize">Optimisation Médias CDN (WebP / AVIF)</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Fournisseur (optionnel)</label>
                <select
                  value={newJobSupplierId}
                  onChange={(e) => setNewJobSupplierId(e.target.value)}
                  className="px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                >
                  <option value="">Tous les fournisseurs</option>
                  {(data.suppliers || []).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                disabled={!canWrite || busy}
                onClick={handleEnqueueJob}
                className="px-3 py-1.5 bg-blue-700 hover:bg-blue-800 text-white font-semibold rounded-md cursor-pointer disabled:opacity-50"
              >
                + Mettre en file
              </button>
            </div>
            <button
              type="button"
              disabled={!canWrite || busy}
              onClick={handleRunNextJob}
              className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Exécuter le prochain job (avec verrou CRON)</span>
            </button>
          </div>

          {/* Verrous CRON actifs */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5 text-xs">
            <h4 className="font-bold text-slate-900 flex items-center gap-1.5">
              <Lock className="w-4 h-4 text-blue-700" />
              <span>Verrous CRON anti-chevauchement ({jobsData.locks.length})</span>
            </h4>
            {jobsData.locks.length === 0 ? (
              <div className="text-slate-500">Aucun verrou actif (aucune tâche bloquée).</div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {jobsData.locks.map((l: any) => (
                  <div key={l.lockKey} className="p-2.5 rounded border border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
                    <div>
                      <div className="font-mono font-bold text-slate-800">{l.lockKey}</div>
                      <div className="text-[11px] text-slate-500">
                        Expire : {new Date(l.expiresAt).toLocaleString('fr-FR')}
                      </div>
                    </div>
                    {canWrite && (
                      <button
                        type="button"
                        onClick={() => handleReleaseLock(l.lockKey)}
                        className="px-2 py-1 text-[11px] font-semibold bg-white border border-slate-300 hover:bg-red-50 hover:text-red-700 rounded inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Unlock className="w-3 h-3" />
                        <span>Libérer</span>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Liste des jobs */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-800 flex flex-wrap items-center justify-between gap-2">
              <span>File de jobs persistante ({jobsData.jobs.length})</span>
              <div className="flex gap-3 font-mono text-[11px] text-slate-600">
                <span>En attente : {jobsData.counts?.pending || 0}</span>
                <span>En cours : {jobsData.counts?.running || 0}</span>
                <span className="text-emerald-700">Terminés : {jobsData.counts?.completed || 0}</span>
                <span className="text-red-600">Échecs : {(jobsData.counts?.failed || 0) + (jobsData.counts?.dead_letter || 0)}</span>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <th className="py-2 px-3">ID</th>
                    <th className="py-2 px-3">Type</th>
                    <th className="py-2 px-3">Statut</th>
                    <th className="py-2 px-3">Progression</th>
                    <th className="py-2 px-3">Tentatives</th>
                    <th className="py-2 px-3">Résultat / Erreur</th>
                    <th className="py-2 px-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {jobsData.jobs.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-6 text-center text-slate-400">
                        Aucun job en file. Ajoutez un job Delta Sync ou Optimisation CDN ci-dessus.
                      </td>
                    </tr>
                  ) : (
                    jobsData.jobs.map((j: any) => (
                      <tr key={j.id} className="hover:bg-slate-50">
                        <td className="py-2 px-3 font-mono font-semibold">#{j.id}</td>
                        <td className="py-2 px-3 font-mono">{j.jobType}</td>
                        <td className="py-2 px-3">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                              j.status === 'completed'
                                ? 'bg-emerald-100 text-emerald-800'
                                : j.status === 'failed' || j.status === 'dead_letter'
                                  ? 'bg-red-100 text-red-800'
                                  : j.status === 'running'
                                    ? 'bg-blue-100 text-blue-800'
                                    : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {j.status}
                          </span>
                        </td>
                        <td className="py-2 px-3 font-mono">
                          {j.processedItems ?? 0}/{j.totalItems || '—'}
                        </td>
                        <td className="py-2 px-3 font-mono">
                          {j.attempts}/{j.maxAttempts}
                        </td>
                        <td className="py-2 px-3 max-w-xs truncate text-slate-600">
                          {j.lastError || (j.resultSummary && Object.keys(j.resultSummary).length > 0 ? JSON.stringify(j.resultSummary) : '—')}
                        </td>
                        <td className="py-2 px-3 text-right">
                          {(j.status === 'failed' || j.status === 'dead_letter') && canWrite && (
                            <button
                              type="button"
                              onClick={() => handleRetryJob(j.id)}
                              className="px-2 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>Relancer</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 3) API FOURNISSEURS & COUPE-CIRCUIT */}
      {subTab === 'supplier_health' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-800">
            Rate-Limiter & Coupe-Circuit par fournisseur (protection anti-ban 429 & chute de stock)
          </div>
          <div className="divide-y divide-slate-100 text-xs">
            {supplierHealth.length === 0 ? (
              <div className="p-6 text-center text-slate-400">Aucun fournisseur configuré.</div>
            ) : (
              supplierHealth.map((row: any) => (
                  <div key={row.supplierId} className="p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-[200px]">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-slate-900">{row.supplierName}</span>
                        <span className="font-mono text-[11px] text-slate-500">({row.supplierCode})</span>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            row.circuitState === 'open'
                              ? 'bg-red-100 text-red-800'
                              : row.circuitState === 'half_open'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          Circuit {row.circuitState || 'closed'}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        Échecs consécutifs : <strong>{row.consecutiveFailures || 0}</strong> · Req/sec max :{' '}
                        <strong>{row.requestsPerSecondLimit || 2}</strong> · Garde chute stock :{' '}
                        <strong>{row.stockDropGuardPct || 80} %</strong>
                      </div>
                    </div>
                    {canWrite && (
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="inline-flex items-center gap-1">
                          <span className="text-slate-500">Req/s:</span>
                          <input
                            type="number"
                            min={1}
                            max={50}
                            defaultValue={row.requestsPerSecondLimit || 2}
                            onBlur={(e) =>
                              handleUpdateSupplierHealth(row.supplierId, {
                                requestsPerSecondLimit: Number(e.target.value) || 2,
                              })
                            }
                            className="w-16 px-2 py-1 border border-slate-300 rounded font-mono"
                          />
                        </label>
                        <label className="inline-flex items-center gap-1">
                          <span className="text-slate-500">Garde stock %:</span>
                          <input
                            type="number"
                            min={10}
                            max={99}
                            defaultValue={row.stockDropGuardPct || 80}
                            onBlur={(e) =>
                              handleUpdateSupplierHealth(row.supplierId, {
                                stockDropGuardPct: Number(e.target.value) || 80,
                              })
                            }
                            className="w-16 px-2 py-1 border border-slate-300 rounded font-mono"
                          />
                        </label>
                        {row.circuitState !== 'closed' && (
                          <button
                            type="button"
                            onClick={() => handleUpdateSupplierHealth(row.supplierId, { resetCircuit: true, circuitState: 'closed' })}
                            className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded font-semibold cursor-pointer"
                          >
                            Réarmer circuit
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ))
            )}
          </div>
        </div>
      )}

      {/* 4) GARDE-FOUS PRIX & ROUTAGE MULTI-FOURNISSEURS */}
      {subTab === 'pricing_routing' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
          {/* Garde-fous Prix */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <h4 className="font-bold text-slate-900 flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4 text-red-600" />
              <span>Garde-fous Erreurs de Prix & Protection Marge Nette</span>
            </h4>
            {config?.pricingGuardrails && (
              <div className="grid grid-cols-2 gap-2.5 bg-slate-50 p-3 rounded-lg border border-slate-200">
                <div>
                  <label className="block font-semibold text-slate-700 mb-0.5">Marge nette mini (%)</label>
                  <input
                    type="number"
                    value={config.pricingGuardrails.minNetMarginPct}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        pricingGuardrails: {
                          ...config.pricingGuardrails,
                          minNetMarginPct: Number(e.target.value),
                        },
                      })
                    }
                    className="w-full px-2 py-1 border border-slate-300 rounded bg-white font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-0.5">Frais paiement (%)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={config.pricingGuardrails.paymentFeePct}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        pricingGuardrails: {
                          ...config.pricingGuardrails,
                          paymentFeePct: Number(e.target.value),
                        },
                      })
                    }
                    className="w-full px-2 py-1 border border-slate-300 rounded bg-white font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-0.5">Variation max achat (%)</label>
                  <input
                    type="number"
                    value={config.pricingGuardrails.maxPriceVariationPct}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        pricingGuardrails: {
                          ...config.pricingGuardrails,
                          maxPriceVariationPct: Number(e.target.value),
                        },
                      })
                    }
                    className="w-full px-2 py-1 border border-slate-300 rounded bg-white font-mono"
                  />
                </div>
                <div className="flex items-end">
                  <button
                    type="button"
                    disabled={!canWrite || busy}
                    onClick={() => handleSaveConfig({ pricingGuardrails: config.pricingGuardrails })}
                    className="w-full py-1.5 bg-slate-900 hover:bg-slate-800 text-white font-semibold rounded cursor-pointer disabled:opacity-50"
                  >
                    Enregistrer seuils
                  </button>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-semibold text-slate-700">
                Anomalies détectées :{' '}
                <span className={guardrailScan?.anomaliesCount ? 'text-red-600 font-bold' : 'text-emerald-700 font-bold'}>
                  {guardrailScan?.anomaliesCount ?? 0} / {guardrailScan?.totalScanned ?? 0} produits
                </span>
              </div>
              {canWrite && (guardrailScan?.anomaliesCount || 0) > 0 && (
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleAutoFixGuardrails('reprice_floor')}
                    className="px-2.5 py-1 bg-blue-700 hover:bg-blue-800 text-white rounded font-semibold cursor-pointer"
                  >
                    Recalculer prix plancher
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleAutoFixGuardrails('quarantine')}
                    className="px-2.5 py-1 bg-red-600 hover:bg-red-700 text-white rounded font-semibold cursor-pointer"
                  >
                    Mettre en quarantaine
                  </button>
                </div>
              )}
            </div>

            <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-lg">
              {(guardrailScan?.anomalies || []).length === 0 ? (
                <div className="p-4 text-center text-emerald-700">
                  Toutes vos fiches produits respectent la marge nette minimale.
                </div>
              ) : (
                guardrailScan.anomalies.map((a: any) => (
                  <div key={a.productId} className="p-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 truncate">
                        [{a.sku}] {a.name}
                      </div>
                      <div className="text-[11px] text-red-700">{a.reasons.join(' · ')}</div>
                    </div>
                    <div className="text-right font-mono shrink-0">
                      <div>Vente HT : {formatEur(a.salePriceHt)}</div>
                      <div className="text-[11px] text-slate-500">Marge : {a.netMarginPct}%</div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Routage Multi-Fournisseurs */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <h4 className="font-bold text-slate-900 flex items-center gap-1.5">
              <ArrowRightLeft className="w-4 h-4 text-blue-700" />
              <span>Routage Multi-Fournisseurs & Bascule Stock Automatique</span>
            </h4>
            {config?.supplierRouting && (
              <div className="bg-slate-50 p-3 rounded-lg border border-slate-200 space-y-2">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Stratégie de sélection automatique</label>
                  <select
                    value={config.supplierRouting.strategy}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        supplierRouting: { ...config.supplierRouting, strategy: e.target.value },
                      })
                    }
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                  >
                    <option value="cheapest_in_stock">Prix total livré le plus bas (en stock)</option>
                    <option value="fastest_eu_warehouse">Délai d’expédition le plus rapide (Entrepôt UE)</option>
                    <option value="highest_stock">Stock fournisseur le plus élevé</option>
                    <option value="priority_order">Fournisseur principal prioritaire</option>
                  </select>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={!canWrite || busy}
                    onClick={() => handleSaveConfig({ supplierRouting: config.supplierRouting })}
                    className="flex-1 py-1.5 bg-slate-900 hover:bg-slate-800 text-white font-semibold rounded cursor-pointer disabled:opacity-50"
                  >
                    Enregistrer stratégie
                  </button>
                  <button
                    type="button"
                    disabled={!canWrite || busy || !(routingPreview?.recommendations?.length)}
                    onClick={handleApplyRouting}
                    className="flex-1 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded cursor-pointer disabled:opacity-50"
                  >
                    Appliquer bascules ({routingPreview?.recommendations?.length || 0})
                  </button>
                </div>
              </div>
            )}

            <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-lg">
              {(routingPreview?.recommendations || []).length === 0 ? (
                <div className="p-4 text-center text-slate-500">
                  Aucune bascule fournisseur nécessaire ({routingPreview?.multiSupplierProductsCount || 0} produit(s) multi-fournisseurs analysés).
                </div>
              ) : (
                routingPreview.recommendations.map((rec: any) => (
                  <div key={rec.productId} className="p-2.5 space-y-1">
                    <div className="font-semibold text-slate-900">
                      [{rec.sku}] {rec.name}
                    </div>
                    <div className="text-[11px] text-emerald-800">
                      → Bascule recommandée vers <strong>{rec.recommendedSupplierName}</strong> ({formatEur(rec.recommendedPriceHt)} · Stock {rec.recommendedStock})
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* 5) DELTA SYNC & HISTORIQUE PRIX */}
      {subTab === 'delta_sync' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden text-xs">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-slate-800">
              Synchronisation Différentielle (Delta Sync SHA-256) & Historique Prix d’Achat
            </span>
            <span className="font-mono text-slate-600">
              Total empreintes : {deltaData?.totalTracked || 0} · En quarantaine :{' '}
              <strong className="text-red-600">{deltaData?.quarantinedCount || 0}</strong>
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <th className="py-2 px-3">SKU Fournisseur</th>
                  <th className="py-2 px-3">Ancien prix</th>
                  <th className="py-2 px-3">Nouveau prix</th>
                  <th className="py-2 px-3">Variation</th>
                  <th className="py-2 px-3">Stock</th>
                  <th className="py-2 px-3">Empreinte SHA-256</th>
                  <th className="py-2 px-3">État</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(deltaData?.snapshots || []).length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-slate-400">
                      Aucune empreinte Delta Sync enregistrée. Lancez un job « Delta Sync » depuis l’onglet Jobs CRON.
                    </td>
                  </tr>
                ) : (
                  deltaData.snapshots.map((s: any) => (
                    <tr key={s.id}>
                      <td className="py-2 px-3 font-mono font-semibold">{s.supplierSku}</td>
                      <td className="py-2 px-3 font-mono">{formatEur(s.previousPurchasePriceHt)}</td>
                      <td className="py-2 px-3 font-mono">{formatEur(s.lastPurchasePriceHt)}</td>
                      <td className={`py-2 px-3 font-mono font-semibold ${Math.abs(s.priceDeltaPct || 0) >= 25 ? 'text-red-600' : 'text-slate-700'}`}>
                        {s.priceDeltaPct > 0 ? `+${s.priceDeltaPct}%` : `${s.priceDeltaPct || 0}%`}
                      </td>
                      <td className="py-2 px-3 font-mono">{s.lastStock}</td>
                      <td className="py-2 px-3 font-mono text-[11px] text-slate-500">{String(s.contentHash || '').slice(0, 14)}…</td>
                      <td className="py-2 px-3">
                        {s.quarantined ? (
                          <span className="px-2 py-0.5 rounded bg-red-100 text-red-800 font-bold text-[10px]">Quarantaine</span>
                        ) : (
                          <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold text-[10px]">Validé</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 6) IDEMPOTENCE WEBHOOKS */}
      {subTab === 'idempotency' && (
        <div className="space-y-4 text-xs">
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="font-bold text-slate-900">Journal d’idempotence anti-doublon (Stripe, PayPal, Mollie, Fournisseurs)</div>
              <div className="text-slate-500 mt-0.5">
                Chaque événement reçu est verrouillé par clé unique en base PostgreSQL pour empêcher toute double commande ou double facturation.
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <LogPeriodPurgeBar
                section="webhook_idempotency_events"
                sectionLabel="Journal Idempotence Webhooks"
                onPurged={loadCurrentTab}
                onToast={onToast}
                compact
              />
              <input
                type="text"
                value={idempTestKey}
                onChange={(e) => setIdempTestKey(e.target.value)}
                className="px-2.5 py-1.5 border border-slate-300 rounded font-mono w-56"
              />
              <button
                type="button"
                disabled={!canWrite || busy}
                onClick={handleTestIdempotency}
                className="px-3 py-1.5 bg-blue-700 hover:bg-blue-800 text-white font-semibold rounded cursor-pointer disabled:opacity-50"
              >
                Tester anti-doublon
              </button>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <th className="py-2 px-3">Source</th>
                  <th className="py-2 px-3">Clé unique Event</th>
                  <th className="py-2 px-3">Type</th>
                  <th className="py-2 px-3">Statut</th>
                  <th className="py-2 px-3">Empreinte Payload</th>
                  <th className="py-2 px-3">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {idempEvents.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-slate-400">
                      Aucun webhook enregistré pour le moment. Cliquez sur « Tester anti-doublon » pour vérifier le verrouillage PostgreSQL.
                    </td>
                  </tr>
                ) : (
                  idempEvents.map((e: any) => (
                    <tr key={e.id}>
                      <td className="py-2 px-3 font-mono font-bold uppercase">{e.provider}</td>
                      <td className="py-2 px-3 font-mono">{e.eventKey}</td>
                      <td className="py-2 px-3">{e.eventType}</td>
                      <td className="py-2 px-3">
                        <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold text-[10px] uppercase">
                          {e.status}
                        </span>
                      </td>
                      <td className="py-2 px-3 font-mono text-slate-500">{String(e.payloadHash || '').slice(0, 12)}</td>
                      <td className="py-2 px-3 font-mono text-slate-500">{new Date(e.processedAt).toLocaleString('fr-FR')}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 7) CDN & MÉDIAS WEBP/AVIF */}
      {subTab === 'media_cdn' && (
        <div className="space-y-4 text-xs">
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="font-bold text-slate-900 flex items-center gap-1.5">
                <Globe className="w-4 h-4 text-blue-700" />
                <span>Stockage Objet S3 / Cloudflare R2 / GCS & Optimisation Images WebP / AVIF</span>
              </h4>
              <button
                type="button"
                disabled={!canWrite || busy}
                onClick={handleScanMediaCdn}
                className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-md cursor-pointer disabled:opacity-50"
              >
                Scanner & indexer les images catalogue
              </button>
            </div>
            {config?.mediaCdn && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 p-3 rounded-lg border border-slate-200">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Fournisseur CDN / Stockage</label>
                  <select
                    value={config.mediaCdn.provider}
                    onChange={(e) =>
                      setConfig({ ...config, mediaCdn: { ...config.mediaCdn, provider: e.target.value } })
                    }
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                  >
                    <option value="local">Local (/uploads optimisé)</option>
                    <option value="cloudflare_r2">Cloudflare R2 (Recommandé)</option>
                    <option value="s3">Amazon S3 + CloudFront</option>
                    <option value="gcs">Google Cloud Storage</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">URL publique CDN</label>
                  <input
                    type="text"
                    value={config.mediaCdn.cdnBaseUrl || ''}
                    onChange={(e) =>
                      setConfig({ ...config, mediaCdn: { ...config.mediaCdn, cdnBaseUrl: e.target.value } })
                    }
                    placeholder="https://cdn.ma-boutique.fr"
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Format cible</label>
                  <select
                    value={config.mediaCdn.targetFormat || 'webp'}
                    onChange={(e) =>
                      setConfig({ ...config, mediaCdn: { ...config.mediaCdn, targetFormat: e.target.value } })
                    }
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                  >
                    <option value="webp">WebP (Compatibilité universelle)</option>
                    <option value="avif">AVIF (Compression maximale)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Bucket / Conteneur</label>
                  <input
                    type="text"
                    value={config.mediaCdn.bucket || ''}
                    onChange={(e) =>
                      setConfig({ ...config, mediaCdn: { ...config.mediaCdn, bucket: e.target.value } })
                    }
                    placeholder="shop-media-prod"
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Largeur max (px) / Qualité (%)</label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="number"
                      value={config.mediaCdn.maxWidthPx || 1400}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          mediaCdn: { ...config.mediaCdn, maxWidthPx: Number(e.target.value) || 1400 },
                        })
                      }
                      className="px-2 py-1.5 border border-slate-300 rounded bg-white font-mono"
                    />
                    <input
                      type="number"
                      min={40}
                      max={100}
                      value={config.mediaCdn.quality || 82}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          mediaCdn: { ...config.mediaCdn, quality: Number(e.target.value) || 82 },
                        })
                      }
                      className="px-2 py-1.5 border border-slate-300 rounded bg-white font-mono"
                    />
                  </div>
                </div>
                <div className="flex items-end">
                  <button
                    type="button"
                    disabled={!canWrite || busy}
                    onClick={() => handleSaveConfig({ mediaCdn: config.mediaCdn })}
                    className="w-full py-1.5 bg-slate-900 hover:bg-slate-800 text-white font-semibold rounded cursor-pointer disabled:opacity-50"
                  >
                    Enregistrer réglages CDN
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 font-bold text-slate-800">
              Assets indexés ({mediaData?.trackedAssets || 0} / {mediaData?.totalCatalogImages || 0} images) · Optimisés : {mediaData?.optimizedCount || 0} · Économie estimée : {mediaData?.savedMb || 0} Mo
            </div>
            <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
              {(mediaData?.assets || []).length === 0 ? (
                <div className="p-6 text-center text-slate-400">
                  Cliquez sur « Scanner & indexer les images catalogue » pour recenser vos médias produits.
                </div>
              ) : (
                mediaData.assets.map((a: any) => (
                  <div key={a.id} className="px-4 py-2 flex items-center justify-between gap-2">
                    <div className="truncate font-mono text-[11px] text-slate-700">{a.sourceUrl}</div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 font-mono text-[10px] uppercase">
                        {a.format}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold text-[10px] uppercase">
                        {a.status}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* 8) API PAGINÉE SERVEUR V2 (10 000+ LIGNES) */}
      {subTab === 'paginated_v2' && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="font-bold text-slate-900">Explorateur API SQL Paginée v2 (Prêt 10 000 – 100 000 lignes)</h4>
              <p className="text-slate-500">
                Requêtes PostgreSQL directes LIMIT/OFFSET + recherche ILIKE indexée côté serveur.
              </p>
            </div>
            {v2Result && (
              <span className="px-2.5 py-1 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 font-mono font-semibold">
                {v2Result.total} ligne(s) · {v2Result.queryMs} ms
              </span>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <select
              value={v2Entity}
              onChange={(e) => {
                setV2Entity(e.target.value as any);
                setV2Page(1);
              }}
              className="px-2.5 py-1.5 border border-slate-300 rounded bg-white font-semibold"
            >
              <option value="products">/api/v2/catalog/products</option>
              <option value="orders">/api/v2/orders</option>
              <option value="customers">/api/v2/customers</option>
            </select>
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
              <input
                type="text"
                value={v2Search}
                onChange={(e) => {
                  setV2Search(e.target.value);
                  setV2Page(1);
                }}
                placeholder="Recherche SQL serveur (SKU, nom, référence, email…)"
                className="w-full pl-8 pr-3 py-1.5 border border-slate-300 rounded"
              />
            </div>
            <button
              type="button"
              onClick={() => void loadCurrentTab('paginated_v2')}
              className="px-3 py-1.5 bg-slate-900 text-white rounded font-semibold cursor-pointer"
            >
              Exécuter
            </button>
          </div>
          <div className="border border-slate-200 rounded-lg overflow-hidden">
            <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
              {(v2Result?.items || []).map((item: any) => (
                <div key={item.id} className="px-3 py-2 flex items-center justify-between gap-2">
                  <div className="truncate font-semibold text-slate-900">
                    {v2Entity === 'products'
                      ? `[${item.sku}] ${item.name}`
                      : v2Entity === 'orders'
                        ? `${item.reference} — ${item.paymentStatus}`
                        : `${item.firstName} ${item.lastName} (${item.email})`}
                  </div>
                  <div className="font-mono text-slate-600 shrink-0">
                    {v2Entity === 'products'
                      ? formatEur(item.salePriceTtc)
                      : v2Entity === 'orders'
                        ? formatEur(item.totalTtc)
                        : item.city || '—'}
                  </div>
                </div>
              ))}
            </div>
          </div>
          {v2Result && v2Result.totalPages > 1 && (
            <div className="flex items-center justify-between">
              <span className="text-slate-500">
                Page {v2Result.page} / {v2Result.totalPages}
              </span>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  disabled={v2Page <= 1}
                  onClick={() => setV2Page((p) => Math.max(1, p - 1))}
                  className="px-2.5 py-1 border border-slate-300 rounded disabled:opacity-40 cursor-pointer"
                >
                  Précédent
                </button>
                <button
                  type="button"
                  disabled={v2Page >= v2Result.totalPages}
                  onClick={() => setV2Page((p) => p + 1)}
                  className="px-2.5 py-1 border border-slate-300 rounded disabled:opacity-40 cursor-pointer"
                >
                  Suivant
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
