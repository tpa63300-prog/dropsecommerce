import crypto from 'crypto';
import dns from 'dns/promises';
import net from 'net';
import fs from 'fs/promises';
import path from 'path';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { companySettings, cronExecutionLogs, modules } from '../db/schema.ts';
import { CONNECTOR_REGISTRY, type ModuleConnectorDefinition } from './connectors.ts';
import { resolveModulePresentation } from './carrierModulesAndVat.ts';

export type ModuleWatchStatus =
  | 'baseline_initialized'
  | 'verified_unchanged'
  | 'update_detected'
  | 'api_deprecation_warning'
  | 'unreachable'
  | 'no_endpoint';

export interface ModuleApiWatchBaseline {
  probeUrl: string;
  httpStatus: number | null;
  etag: string;
  lastModified: string;
  apiVersionHeader: string;
  deprecationHeader: string;
  sunsetHeader: string;
  signatureHash: string;
  detectedLatestVersion: string;
  firstSeenAt: string;
  lastCheckedAt: string;
  acknowledgedSignature?: string;
  acknowledgedAt?: string;
}

export interface ModuleApiWatchEntry {
  code: string;
  name: string;
  category: string;
  isInstalled: boolean;
  isEnabled: boolean;
  installedVersion: string;
  registryLatestVersion: string;
  detectedLatestVersion: string;
  probeUrl: string;
  httpStatus: number | null;
  status: ModuleWatchStatus;
  updateAlertPending: boolean;
  changeSummary: string;
  deprecationHeader: string;
  sunsetHeader: string;
  apiVersionHeader: string;
  lastCheckedAt: string;
  acknowledgedAt?: string;
}

export interface ModuleApiWatchSdkEntry {
  packageName: string;
  installedVersion: string;
  npmLatestVersion: string;
  hasUpdate: boolean;
  checkedAt: string;
  error?: string;
}

export interface ModuleApiWatchState {
  intervalDays: number;
  lastRunAt: string | null;
  nextRunAt: string | null;
  lastTriggerSource: 'manual' | 'weekly_scheduler' | null;
  lastActor: string;
  durationMs: number;
  totalModulesScanned: number;
  activeModulesScanned: number;
  inactiveModulesScanned: number;
  updatesDetectedCount: number;
  deprecationWarningsCount: number;
  unreachableCount: number;
  baselineInitializedCount: number;
  verifiedUnchangedCount: number;
  sdks: ModuleApiWatchSdkEntry[];
  alerts: ModuleApiWatchEntry[];
  entries: ModuleApiWatchEntry[];
}

const WEEKLY_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000;
const INITIAL_BOOT_DELAY_MS = 45 * 1000;
const CHECK_TICK_MS = 6 * 60 * 60 * 1000;
const PROBE_TIMEOUT_MS = 6500;
const PROBE_CONCURRENCY = 10;

const WATCHED_CORE_SDKS = [
  '@google/genai',
  'stripe',
  'express',
  'drizzle-orm',
  'pg',
  'firebase-admin',
  '@aws-sdk/client-s3',
  'lucide-react',
];

let activeScanPromise: Promise<ModuleApiWatchState> | null = null;
let monitorStarted = false;

function isPrivateOrDisallowedIp(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (lower.startsWith('::ffff:')) {
    return isPrivateOrDisallowedIp(lower.slice(7));
  }
  if (net.isIPv4(lower)) {
    const [a, b] = lower.split('.').map(Number);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (net.isIPv6(lower)) {
    if (lower === '::1' || lower === '::') return true;
    if (
      lower.startsWith('fc') ||
      lower.startsWith('fd') ||
      lower.startsWith('fe80') ||
      lower.startsWith('ff')
    ) {
      return true;
    }
    return false;
  }
  return true;
}

export async function validateSafePublicProbeUrl(rawUrl: string): Promise<{ ok: boolean; url?: URL; reason?: string }> {
  try {
    const u = new URL(rawUrl.trim());
    if (u.protocol !== 'https:' && u.protocol !== 'http:') {
      return { ok: false, reason: 'Protocole non autorisé' };
    }
    if (u.username || u.password) {
      return { ok: false, reason: 'Identifiants URL refusés' };
    }
    const host = u.hostname.toLowerCase();
    if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
      return { ok: false, reason: 'Hôte interne refusé' };
    }
    if (net.isIP(host)) {
      if (isPrivateOrDisallowedIp(host)) {
        return { ok: false, reason: 'IP privée/réservée refusée' };
      }
      return { ok: true, url: u };
    }
    const records = await dns.lookup(host, { all: true });
    if (!records.length || records.some((r) => isPrivateOrDisallowedIp(r.address))) {
      return { ok: false, reason: 'Résolution DNS privée refusée' };
    }
    return { ok: true, url: u };
  } catch (err: any) {
    return { ok: false, reason: err?.message || 'URL ou DNS invalide' };
  }
}

interface RawHttpProbeOutcome {
  probeUrl: string;
  httpStatus: number | null;
  etag: string;
  lastModified: string;
  apiVersionHeader: string;
  deprecationHeader: string;
  sunsetHeader: string;
  signatureHash: string;
  error?: string;
}

async function probeEndpointOnce(probeUrl: string): Promise<RawHttpProbeOutcome> {
  const safe = await validateSafePublicProbeUrl(probeUrl);
  if (!safe.ok || !safe.url) {
    return {
      probeUrl,
      httpStatus: null,
      etag: '',
      lastModified: '',
      apiVersionHeader: '',
      deprecationHeader: '',
      sunsetHeader: '',
      signatureHash: '',
      error: safe.reason || 'Hôte non joignable',
    };
  }

  const doRequest = async (method: 'HEAD' | 'GET') => {
    return fetch(safe.url!.toString(), {
      method,
      redirect: 'manual',
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
      headers: {
        'User-Agent': 'ERP-ModuleApiMonitor/1.0 (+health-watch)',
        Accept: 'application/json, text/html;q=0.8, */*;q=0.5',
      },
    });
  };

  try {
    let resp = await doRequest('HEAD');
    if (resp.status === 405 || resp.status === 501) {
      resp = await doRequest('GET');
    }

    const etag = String(resp.headers.get('etag') || '').slice(0, 120);
    const lastModified = String(resp.headers.get('last-modified') || '').slice(0, 120);
    const apiVersionHeader = String(
      resp.headers.get('x-api-version') ||
        resp.headers.get('stripe-version') ||
        resp.headers.get('api-version') ||
        resp.headers.get('x-ratelimit-limit') ||
        ''
    ).slice(0, 120);
    const deprecationHeader = String(
      resp.headers.get('deprecation') || resp.headers.get('x-api-deprecation') || ''
    ).slice(0, 160);
    const sunsetHeader = String(resp.headers.get('sunset') || '').slice(0, 120);

    // Note : on ne hash que les marqueurs API/contrat stables (status, apiVersion, deprecation, sunset, etag)
    // pour éviter les faux positifs HTML dynamiques sur chaque visite de page vitrine.
    const signatureSource = JSON.stringify({
      status: resp.status,
      apiVersionHeader,
      deprecationHeader,
      sunsetHeader,
      etag: etag && !apiVersionHeader ? '' : etag,
    });
    const signatureHash = crypto.createHash('sha256').update(signatureSource).digest('hex').slice(0, 24);

    return {
      probeUrl: safe.url.toString(),
      httpStatus: resp.status,
      etag,
      lastModified,
      apiVersionHeader,
      deprecationHeader,
      sunsetHeader,
      signatureHash,
    };
  } catch (err: any) {
    return {
      probeUrl,
      httpStatus: null,
      etag: '',
      lastModified: '',
      apiVersionHeader: '',
      deprecationHeader: '',
      sunsetHeader: '',
      signatureHash: '',
      error: err?.name === 'TimeoutError' ? 'Délai dépassé (6,5s)' : (err?.message || 'Erreur réseau').slice(0, 120),
    };
  }
}

async function checkRealCoreSdks(nowIso: string): Promise<ModuleApiWatchSdkEntry[]> {
  let pkgDeps: Record<string, string> = {};
  try {
    const pkgPath = path.resolve(process.cwd(), 'package.json');
    const raw = await fs.readFile(pkgPath, 'utf8');
    const parsed = JSON.parse(raw);
    pkgDeps = {
      ...(parsed.dependencies || {}),
      ...(parsed.devDependencies || {}),
    };
  } catch {
    pkgDeps = {};
  }

  const results: ModuleApiWatchSdkEntry[] = [];
  for (const packageName of WATCHED_CORE_SDKS) {
    const installedRaw = String(pkgDeps[packageName] || '').trim();
    if (!installedRaw) continue;
    const installedClean = installedRaw.replace(/^[\^~>=<\s]+/, '');
    try {
      const encoded = encodeURIComponent(packageName).replace('%40', '@');
      const resp = await fetch(`https://registry.npmjs.org/${encoded}/latest`, {
        method: 'GET',
        signal: AbortSignal.timeout(6500),
        headers: {
          'User-Agent': 'ERP-ModuleApiMonitor/1.0',
          Accept: 'application/json',
        },
      });
      if (!resp.ok) {
        results.push({
          packageName,
          installedVersion: installedClean,
          npmLatestVersion: installedClean,
          hasUpdate: false,
          checkedAt: nowIso,
          error: `HTTP ${resp.status}`,
        });
        continue;
      }
      const data = (await resp.json()) as { version?: string };
      const npmLatest = String(data?.version || installedClean).trim();
      const hasUpdate = Boolean(npmLatest && installedClean && npmLatest !== installedClean);
      results.push({
        packageName,
        installedVersion: installedClean,
        npmLatestVersion: npmLatest,
        hasUpdate,
        checkedAt: nowIso,
      });
    } catch (err: any) {
      results.push({
        packageName,
        installedVersion: installedClean,
        npmLatestVersion: installedClean,
        hasUpdate: false,
        checkedAt: nowIso,
        error: (err?.message || 'Erreur NPM').slice(0, 100),
      });
    }
  }
  return results;
}

function resolveProbeUrlForModule(
  def: ModuleConnectorDefinition,
  dbModConfig: Record<string, any> | null | undefined
): string {
  const cfg = dbModConfig && typeof dbModConfig === 'object' ? dbModConfig : {};
  const explicit = [cfg.apiBaseUrl, cfg.apiUrl, cfg.endpointUrl, cfg.baseUrl, cfg.webhookEndpoint]
    .find((v) => typeof v === 'string' && /^https?:\/\//i.test(v.trim()));
  if (explicit) return String(explicit).trim();

  const pres = resolveModulePresentation(def);
  const candidate = def.websiteUrl || pres.websiteUrl || '';
  if (candidate && /^https?:\/\//i.test(candidate.trim())) {
    return candidate.trim();
  }
  return '';
}

async function runWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let idx = 0;
  const workers = Array.from({ length: Math.min(limit, Math.max(1, items.length)) }, async () => {
    while (idx < items.length) {
      const current = idx++;
      out[current] = await worker(items[current]);
    }
  });
  await Promise.all(workers);
  return out;
}

export async function runRealModuleApiWatch(
  triggerSource: 'manual' | 'weekly_scheduler',
  actorName = 'Planificateur 7 jours'
): Promise<ModuleApiWatchState> {
  if (activeScanPromise) {
    return activeScanPromise;
  }

  activeScanPromise = (async () => {
    const startedAt = Date.now();
    const nowIso = new Date(startedAt).toISOString();
    const nextRunAt = new Date(startedAt + WEEKLY_INTERVAL_MS).toISOString();

    const [dbMods, compRows, sdkResults] = await Promise.all([
      db.select().from(modules),
      db.select().from(companySettings).limit(1),
      checkRealCoreSdks(nowIso),
    ]);

    const comp = compRows[0] || null;
    const rawWsCfg = ((comp?.workspaceModulesConfig || {}) as Record<string, any>);
    const prevBaselines = ((rawWsCfg._moduleApiWatchBaselines || {}) as Record<string, ModuleApiWatchBaseline>);
    const nextBaselines: Record<string, ModuleApiWatchBaseline> = { ...prevBaselines };

    const dbModByCode = new Map(dbMods.map((m) => [m.code, m]));
    const allDefs = Object.values(CONNECTOR_REGISTRY);

    // Déduplication par URL de sonde pour éviter 395 appels réseau redondants sur des fournisseurs/domaines partagés
    const urlToModuleCodes = new Map<string, string[]>();
    const moduleProbeMap = new Map<string, string>();
    for (const def of allDefs) {
      const dbMod = dbModByCode.get(def.code);
      const probeUrl = resolveProbeUrlForModule(def, dbMod?.config as Record<string, any>);
      moduleProbeMap.set(def.code, probeUrl);
      if (probeUrl) {
        const list = urlToModuleCodes.get(probeUrl) || [];
        list.push(def.code);
        urlToModuleCodes.set(probeUrl, list);
      }
    }

    const uniqueUrls = Array.from(urlToModuleCodes.keys());
    const probeResults = await runWithConcurrency(uniqueUrls, PROBE_CONCURRENCY, probeEndpointOnce);
    const outcomeByUrl = new Map<string, RawHttpProbeOutcome>();
    uniqueUrls.forEach((u, i) => outcomeByUrl.set(u, probeResults[i]));

    const entries: ModuleApiWatchEntry[] = [];
    let activeModulesScanned = 0;
    let inactiveModulesScanned = 0;
    let updatesDetectedCount = 0;
    let deprecationWarningsCount = 0;
    let unreachableCount = 0;
    let baselineInitializedCount = 0;
    let verifiedUnchangedCount = 0;

    for (const def of allDefs) {
      const dbMod = dbModByCode.get(def.code);
      const isInstalled = Boolean(dbMod?.isInstalled);
      const isEnabled = Boolean(dbMod?.isInstalled && dbMod?.isEnabled);
      if (isEnabled) activeModulesScanned += 1;
      else inactiveModulesScanned += 1;

      const installedVersion = String(dbMod?.version || def.version || '1.0.0');
      const registryLatestVersion = String(def.latestVersion || installedVersion);
      const probeUrl = moduleProbeMap.get(def.code) || '';
      const outcome = probeUrl ? outcomeByUrl.get(probeUrl) : undefined;
      const prev = prevBaselines[def.code];

      // Vérifie également si un connecteur dépend directement d'un SDK externe mis à jour (ex: Stripe, Gemini IA, S3)
      const relatedSdkUpdate =
        def.code === 'stripe_official' || def.code === 'stripe'
          ? sdkResults.find((s) => s.packageName === 'stripe' && s.hasUpdate)
          : def.category === 'video_ai' || def.code === 'seo_pro'
            ? sdkResults.find((s) => s.packageName === '@google/genai' && s.hasUpdate)
            : undefined;

      const detectedLatestVersion =
        relatedSdkUpdate?.npmLatestVersion ||
        outcome?.apiVersionHeader ||
        registryLatestVersion;

      let status: ModuleWatchStatus = 'no_endpoint';
      let changeSummary = 'Aucun point de terminaison externe configuré.';
      let updateAlertPending = false;

      if (!probeUrl) {
        status = 'no_endpoint';
      } else if (!outcome || outcome.httpStatus === null || outcome.httpStatus >= 500) {
        status = 'unreachable';
        unreachableCount += 1;
        changeSummary = outcome?.error
          ? `Point de terminaison injoignable : ${outcome.error}`
          : `Réponse serveur fournisseur HTTP ${outcome?.httpStatus}`;
      } else if (outcome.deprecationHeader || outcome.sunsetHeader) {
        status = 'api_deprecation_warning';
        const isAcked = prev?.acknowledgedSignature === outcome.signatureHash;
        updateAlertPending = !isAcked;
        if (updateAlertPending) deprecationWarningsCount += 1;
        changeSummary = `En-tête API réel détecté : ${
          outcome.deprecationHeader ? `Deprecation=${outcome.deprecationHeader}` : ''
        } ${outcome.sunsetHeader ? `Sunset=${outcome.sunsetHeader}` : ''}`.trim();
      } else if (installedVersion !== registryLatestVersion || relatedSdkUpdate?.hasUpdate) {
        status = 'update_detected';
        const sigKey = `${installedVersion}->${registryLatestVersion}:${relatedSdkUpdate?.npmLatestVersion || ''}`;
        const isAcked = prev?.acknowledgedSignature === sigKey;
        updateAlertPending = !isAcked;
        if (updateAlertPending) updatesDetectedCount += 1;
        changeSummary = relatedSdkUpdate?.hasUpdate
          ? `Nouvelle version SDK ${relatedSdkUpdate.packageName} (${relatedSdkUpdate.installedVersion} → ${relatedSdkUpdate.npmLatestVersion})`
          : `Version module disponible v${installedVersion} → v${registryLatestVersion}`;
        nextBaselines[def.code] = {
          probeUrl: outcome.probeUrl,
          httpStatus: outcome.httpStatus,
          etag: outcome.etag,
          lastModified: outcome.lastModified,
          apiVersionHeader: outcome.apiVersionHeader,
          deprecationHeader: outcome.deprecationHeader,
          sunsetHeader: outcome.sunsetHeader,
          signatureHash: sigKey,
          detectedLatestVersion,
          firstSeenAt: prev?.firstSeenAt || nowIso,
          lastCheckedAt: nowIso,
          acknowledgedSignature: prev?.acknowledgedSignature,
          acknowledgedAt: prev?.acknowledgedAt,
        };
      } else if (!prev) {
        // Premier scan réel : initialisation de référence sans fausse alerte
        status = 'baseline_initialized';
        baselineInitializedCount += 1;
        changeSummary = `Référence API enregistrée (HTTP ${outcome.httpStatus})`;
        nextBaselines[def.code] = {
          probeUrl: outcome.probeUrl,
          httpStatus: outcome.httpStatus,
          etag: outcome.etag,
          lastModified: outcome.lastModified,
          apiVersionHeader: outcome.apiVersionHeader,
          deprecationHeader: outcome.deprecationHeader,
          sunsetHeader: outcome.sunsetHeader,
          signatureHash: outcome.signatureHash,
          detectedLatestVersion,
          firstSeenAt: nowIso,
          lastCheckedAt: nowIso,
        };
      } else {
        const apiHeaderVersionChanged = Boolean(
          outcome.apiVersionHeader &&
            prev.apiVersionHeader &&
            outcome.apiVersionHeader !== prev.apiVersionHeader
        );
        if (apiHeaderVersionChanged) {
          status = 'update_detected';
          const isAcked = prev.acknowledgedSignature === outcome.signatureHash;
          updateAlertPending = !isAcked;
          if (updateAlertPending) updatesDetectedCount += 1;
          changeSummary = `Nouvelle version d’API détectée sur l’en-tête HTTP : ${prev.apiVersionHeader} → ${outcome.apiVersionHeader}`;
        } else {
          status = 'verified_unchanged';
          verifiedUnchangedCount += 1;
          changeSummary = `API vérifiée conforme (HTTP ${outcome.httpStatus}, aucun changement de contrat)`;
        }

        nextBaselines[def.code] = {
          ...prev,
          probeUrl: outcome.probeUrl,
          httpStatus: outcome.httpStatus,
          etag: outcome.etag,
          lastModified: outcome.lastModified,
          apiVersionHeader: outcome.apiVersionHeader,
          deprecationHeader: outcome.deprecationHeader,
          sunsetHeader: outcome.sunsetHeader,
          signatureHash: outcome.signatureHash,
          detectedLatestVersion,
          lastCheckedAt: nowIso,
        };
      }

      if (dbMod && dbMod.latestVersion !== registryLatestVersion) {
        await db
          .update(modules)
          .set({ latestVersion: registryLatestVersion })
          .where(eq(modules.id, dbMod.id))
          .catch(() => {});
      }

      entries.push({
        code: def.code,
        name: def.name,
        category: def.category,
        isInstalled,
        isEnabled,
        installedVersion,
        registryLatestVersion,
        detectedLatestVersion,
        probeUrl,
        httpStatus: outcome?.httpStatus ?? null,
        status,
        updateAlertPending,
        changeSummary,
        deprecationHeader: outcome?.deprecationHeader || '',
        sunsetHeader: outcome?.sunsetHeader || '',
        apiVersionHeader: outcome?.apiVersionHeader || '',
        lastCheckedAt: nowIso,
        acknowledgedAt: nextBaselines[def.code]?.acknowledgedAt,
      });
    }

    const alerts = entries.filter(
      (e) => e.updateAlertPending || e.status === 'api_deprecation_warning'
    );

    const watchState: ModuleApiWatchState = {
      intervalDays: 7,
      lastRunAt: nowIso,
      nextRunAt,
      lastTriggerSource: triggerSource,
      lastActor: actorName,
      durationMs: Date.now() - startedAt,
      totalModulesScanned: entries.length,
      activeModulesScanned,
      inactiveModulesScanned,
      updatesDetectedCount,
      deprecationWarningsCount,
      unreachableCount,
      baselineInitializedCount,
      verifiedUnchangedCount,
      sdks: sdkResults,
      alerts,
      entries,
    };

    if (comp) {
      const currentAdminUi = ((comp.adminUiConfig || {}) as Record<string, any>);
      await db
        .update(companySettings)
        .set({
          workspaceModulesConfig: {
            ...rawWsCfg,
            _moduleApiWatchBaselines: nextBaselines,
          },
          adminUiConfig: {
            ...currentAdminUi,
            moduleApiWatchState: watchState,
          } as any,
          updatedAt: new Date(),
        })
        .where(eq(companySettings.id, comp.id));
    }

    await db
      .insert(cronExecutionLogs)
      .values({
        marketplaceCode: 'module_api_watch',
        marketplaceName: 'Veille API Modules (Hebdo 7j)',
        taskType: 'module_api_watch',
        triggerSource,
        status: deprecationWarningsCount > 0 ? 'warning' : 'success',
        durationMs: watchState.durationMs,
        itemsProcessed: watchState.totalModulesScanned,
        message: `Veille hebdomadaire réelle : ${watchState.totalModulesScanned} modules (${activeModulesScanned} actifs, ${inactiveModulesScanned} inactifs) + ${sdkResults.length} SDKs — ${updatesDetectedCount} MAJ, ${deprecationWarningsCount} dépréciation(s), ${unreachableCount} injoignable(s).`,
        details: {
          updatesDetectedCount,
          deprecationWarningsCount,
          unreachableCount,
          baselineInitializedCount,
          verifiedUnchangedCount,
        },
      })
      .catch(() => {});

    return watchState;
  })();

  try {
    return await activeScanPromise;
  } finally {
    activeScanPromise = null;
  }
}

export async function acknowledgeModuleApiUpdate(moduleCode: string, actorName: string): Promise<ModuleApiWatchState | null> {
  const [comp] = await db.select().from(companySettings).limit(1);
  if (!comp) return null;

  const rawWsCfg = ((comp.workspaceModulesConfig || {}) as Record<string, any>);
  const baselines = { ...((rawWsCfg._moduleApiWatchBaselines || {}) as Record<string, ModuleApiWatchBaseline>) };
  const adminUi = { ...((comp.adminUiConfig || {}) as Record<string, any>) };
  const prevState = adminUi.moduleApiWatchState as ModuleApiWatchState | undefined;
  const nowIso = new Date().toISOString();

  if (baselines[moduleCode]) {
    baselines[moduleCode] = {
      ...baselines[moduleCode],
      acknowledgedSignature: baselines[moduleCode].signatureHash,
      acknowledgedAt: nowIso,
    };
  }

  let nextState = prevState || null;
  if (prevState) {
    const nextEntries = prevState.entries.map((entry) =>
      entry.code === moduleCode
        ? {
            ...entry,
            updateAlertPending: false,
            acknowledgedAt: nowIso,
          }
        : entry
    );
    const nextAlerts = nextEntries.filter((e) => e.updateAlertPending);
    nextState = {
      ...prevState,
      updatesDetectedCount: nextEntries.filter((e) => e.status === 'update_detected' && e.updateAlertPending).length,
      deprecationWarningsCount: nextEntries.filter((e) => e.status === 'api_deprecation_warning' && e.updateAlertPending).length,
      alerts: nextAlerts,
      entries: nextEntries,
      lastActor: actorName,
    };
  }

  await db
    .update(companySettings)
    .set({
      workspaceModulesConfig: {
        ...rawWsCfg,
        _moduleApiWatchBaselines: baselines,
      },
      adminUiConfig: {
        ...adminUi,
        ...(nextState ? { moduleApiWatchState: nextState } : {}),
      } as any,
      updatedAt: new Date(),
    })
    .where(eq(companySettings.id, comp.id));

  return nextState;
}

export async function getLatestModuleApiWatchState(): Promise<ModuleApiWatchState | null> {
  const [comp] = await db.select().from(companySettings).limit(1);
  const adminUi = ((comp?.adminUiConfig || {}) as Record<string, any>);
  return (adminUi.moduleApiWatchState as ModuleApiWatchState) || null;
}

async function checkAndRunIfDueWeekly(): Promise<void> {
  try {
    const state = await getLatestModuleApiWatchState();
    const lastMs = state?.lastRunAt ? new Date(state.lastRunAt).getTime() : 0;
    if (!lastMs || Date.now() - lastMs >= WEEKLY_INTERVAL_MS) {
      console.log('[ModuleApiMonitor] Lancement de la veille hebdomadaire réelle (tous les modules actifs & inactifs)...');
      await runRealModuleApiWatch('weekly_scheduler', 'Planificateur automatique 7j');
    }
  } catch (err) {
    console.error('[ModuleApiMonitor] Erreur veille hebdomadaire:', err);
  }
}

export function startWeeklyModuleApiMonitor(): void {
  if (monitorStarted) return;
  monitorStarted = true;
  setTimeout(() => {
    void checkAndRunIfDueWeekly();
  }, INITIAL_BOOT_DELAY_MS);
  setInterval(() => {
    void checkAndRunIfDueWeekly();
  }, CHECK_TICK_MS);
}
