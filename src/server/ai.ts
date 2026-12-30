import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { eq, gte } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { aiSettings, aiUsageLogs, modules } from '../db/schema.ts';

export interface GeminiModelCatalogEntry {
  id: string;
  label: string;
  shortLabel: string;
  family: 'gemini-4' | 'gemini-3.5' | 'gemini-3' | 'gemini-2.5' | 'other';
  tier: 'standard' | 'pro' | 'economy';
  billingType: 'free' | 'paid';
  isNew: boolean;
  autoDiscoveredFromGoogle?: boolean;
  speed: string;
  freeDailyRequests: number;
  freeDailyTokens: number;
  costPer1kInputEur: number;
  costPer1kOutputEur: number;
  recommendedFor: string;
  desc: string;
  supportedThinkingLevels: ('MINIMAL' | 'LOW' | 'MEDIUM' | 'HIGH')[];
  supportsThinkingConfig: boolean;
}

export interface LiveAiTelemetrySummary {
  activeModel: string;
  activeModelMeta: GeminiModelCatalogEntry;
  effectiveBillingMode: 'free' | 'paid';
  configuredBillingMode: 'free' | 'paid';
  billingLockedByPaidModel: boolean;
  freeDailyRequestLimit: number;
  freeRequestsUsedToday: number;
  freeRequestsRemainingToday: number;
  freeDailyTokenLimit: number;
  freeTokensUsedToday: number;
  freeTokensRemainingToday: number;
  callsToday: number;
  callsMonth: number;
  tokensToday: number;
  tokensMonth: number;
  paidTokensToday: number;
  paidTokensMonth: number;
  spentTodayEur: number;
  spentMonthEur: number;
  estimatedCostMonthEur: number;
  monthlyBudgetLimitEur: number;
  remainingBudgetEur: number;
  alertThresholdPct: number;
  dailyResetAt: string;
  secondsUntilDailyReset: number;
  monthlyResetAt: string;
  daysUntilMonthlyReset: number;
  avgTokensPerCallMonth: number;
  projectedMonthTokens: number;
  projectedMonthEur: number;
  newModelsCallsToday: number;
  newModelsTokensToday: number;
  legacyModelsCallsToday: number;
  legacyModelsTokensToday: number;
  newModelsCallsMonth: number;
  newModelsTokensMonth: number;
  legacyModelsCallsMonth: number;
  legacyModelsTokensMonth: number;
  freeModelsTokensMonth: number;
  paidModelsTokensMonth: number;
  modelsUsage: any[];
  topFeaturesMonth: any[];
  topEmployeesMonth: any[];
  serverKeyConfigured: boolean;
  modelsLastSyncedAt: string | null;
  googleSyncStatus: 'ok' | 'cached' | 'offline_catalog' | 'no_key';
  googleSyncError?: string;
}

export const BASE_GEMINI_CATALOG: GeminiModelCatalogEntry[] = [
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen',
    shortLabel: 'G4 Hydrogen',
    family: 'gemini-4',
    tier: 'standard',
    billingType: 'free',
    isNew: true,
    speed: 'Très rapide',
    freeDailyRequests: 1500,
    freeDailyTokens: 500_000,
    costPer1kInputEur: 0.00014,
    costPer1kOutputEur: 0.00055,
    recommendedFor: 'SEO, SAV, Traductions, Notices PDF, Vidéo Studio & Compta',
    desc: 'Modèle principal nouvelle génération : excellent équilibre vitesse/précision pour tout le back-office.',
    supportedThinkingLevels: ['LOW', 'MEDIUM', 'HIGH'],
    supportsThinkingConfig: true,
  },
  {
    id: 'gemini-helium',
    label: 'Gemini Helium (4 Flash)',
    shortLabel: 'G4 Helium',
    family: 'gemini-4',
    tier: 'standard',
    billingType: 'free',
    isNew: true,
    speed: 'Ultra rapide',
    freeDailyRequests: 1500,
    freeDailyTokens: 1_000_000,
    costPer1kInputEur: 0.00012,
    costPer1kOutputEur: 0.00048,
    recommendedFor: 'Fiches produits, SAV rapide, résumés & Google Center',
    desc: 'Nouvelle génération Flash ultra réactive avec quota gratuit élevé.',
    supportedThinkingLevels: ['MINIMAL', 'LOW', 'MEDIUM', 'HIGH'],
    supportsThinkingConfig: true,
  },
  {
    id: 'gemini-4-neon',
    label: 'Gemini 4 Neon (Pro)',
    shortLabel: 'G4 Neon Pro',
    family: 'gemini-4',
    tier: 'pro',
    billingType: 'paid',
    isNew: true,
    speed: 'Rapide',
    freeDailyRequests: 0,
    freeDailyTokens: 0,
    costPer1kInputEur: 0.0011,
    costPer1kOutputEur: 0.0042,
    recommendedFor: 'Raisonnement complexe, audits compta/marge, Google Ads & SEO Pro',
    desc: 'Modèle Pro payant à haut raisonnement pour analyses complexes et rédaction stratégique.',
    supportedThinkingLevels: ['LOW', 'MEDIUM', 'HIGH'],
    supportsThinkingConfig: true,
  },
  {
    id: 'gemini-4-argon',
    label: 'Gemini 4 Argon (Pro Rapide)',
    shortLabel: 'G4 Argon Pro',
    family: 'gemini-4',
    tier: 'pro',
    billingType: 'paid',
    isNew: true,
    speed: 'Rapide',
    freeDailyRequests: 0,
    freeDailyTokens: 0,
    costPer1kInputEur: 0.0007,
    costPer1kOutputEur: 0.0028,
    recommendedFor: 'Catalogue multi-langues Pro, mapping précis & OCR comptable',
    desc: 'Modèle Pro optimisé rapidité/coût sur facturation Google Cloud.',
    supportedThinkingLevels: ['LOW', 'MEDIUM', 'HIGH'],
    supportsThinkingConfig: true,
  },
  {
    id: 'gemini-4-carbon',
    label: 'Gemini 4 Carbon (Pro Deep)',
    shortLabel: 'G4 Carbon Pro',
    family: 'gemini-4',
    tier: 'pro',
    billingType: 'paid',
    isNew: true,
    speed: 'Approfondi',
    freeDailyRequests: 0,
    freeDailyTokens: 0,
    costPer1kInputEur: 0.0018,
    costPer1kOutputEur: 0.0072,
    recommendedFor: 'Audit approfondi, gros catalogues, notices techniques & multimodal',
    desc: 'Modèle Pro le plus puissant pour raisonnements approfondis et pièces complexes.',
    supportedThinkingLevels: ['LOW', 'MEDIUM', 'HIGH'],
    supportsThinkingConfig: true,
  },
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash-Lite',
    shortLabel: 'G3.5 Lite',
    family: 'gemini-3.5',
    tier: 'economy',
    billingType: 'free',
    isNew: true,
    speed: 'Instantané',
    freeDailyRequests: 1500,
    freeDailyTokens: 1_500_000,
    costPer1kInputEur: 0.00007,
    costPer1kOutputEur: 0.00028,
    recommendedFor: 'Haut volume, imports fournisseurs en masse & catégorisation',
    desc: 'Ultra économique et très généreux en tokens gratuits pour les imports de masse.',
    supportedThinkingLevels: ['MINIMAL', 'LOW', 'MEDIUM', 'HIGH'],
    supportsThinkingConfig: true,
  },
  {
    id: 'gemini-3.1-flash-lite',
    label: 'Gemini 3.1 Flash-Lite',
    shortLabel: 'G3.1 Lite',
    family: 'gemini-3',
    tier: 'economy',
    billingType: 'free',
    isNew: false,
    speed: 'Instantané',
    freeDailyRequests: 1500,
    freeDailyTokens: 1_000_000,
    costPer1kInputEur: 0.00007,
    costPer1kOutputEur: 0.00028,
    recommendedFor: 'Tâches légères en continu',
    desc: 'Modèle léger éprouvé pour classifications et fiches simples.',
    supportedThinkingLevels: ['LOW', 'MEDIUM', 'HIGH'],
    supportsThinkingConfig: true,
  },
  {
    id: 'gemini-2.5-flash',
    label: 'Gemini 2.5 Flash (Classique)',
    shortLabel: 'G2.5 Flash',
    family: 'gemini-2.5',
    tier: 'standard',
    billingType: 'free',
    isNew: false,
    speed: 'Rapide',
    freeDailyRequests: 500,
    freeDailyTokens: 250_000,
    costPer1kInputEur: 0.00014,
    costPer1kOutputEur: 0.00055,
    recommendedFor: 'Compatibilité classique OCR & fiches produits',
    desc: 'Version précédente stable toujours supportée par Google (quota gratuit standard).',
    supportedThinkingLevels: ['LOW', 'MEDIUM', 'HIGH'],
    supportsThinkingConfig: true,
  },
  {
    id: 'gemini-2.5-pro',
    label: 'Gemini 2.5 Pro (Classique)',
    shortLabel: 'G2.5 Pro',
    family: 'gemini-2.5',
    tier: 'pro',
    billingType: 'paid',
    isNew: false,
    speed: 'Équilibré',
    freeDailyRequests: 0,
    freeDailyTokens: 0,
    costPer1kInputEur: 0.00115,
    costPer1kOutputEur: 0.0046,
    recommendedFor: 'Documents comptables complexes & rédaction avancée',
    desc: 'Modèle Pro série 2.5 payant pour analyses longues.',
    supportedThinkingLevels: ['LOW', 'MEDIUM', 'HIGH'],
    supportsThinkingConfig: true,
  },
];

// Backward-compatible export name
export const AVAILABLE_GEMINI_MODELS = BASE_GEMINI_CATALOG;

const DEPRECATED_OR_NON_TEXT_RE =
  /(gemini-1\.|gemini-pro$|gemini-2\.0|embedding|aqa|imagen|veo|lyria|genie|-tts|-transcribe|-live|-audio|-image|nano-banana|decision)/i;

let cachedMergedModels: GeminiModelCatalogEntry[] = [...BASE_GEMINI_CATALOG];
let lastModelsSyncAtMs = 0;
let lastGoogleSyncStatus: LiveAiTelemetrySummary['googleSyncStatus'] = process.env.GEMINI_API_KEY ? 'offline_catalog' : 'no_key';
let lastGoogleSyncError: string | undefined;
let activeSyncPromise: Promise<GeminiModelCatalogEntry[]> | null = null;
const MODEL_SYNC_TTL_MS = 60 * 60 * 1000; // 1h

function prettyNameFromModelId(id: string): string {
  return id
    .replace(/^models\//, '')
    .split(/[-_]/g)
    .map((part) => (part.length <= 2 ? part.toUpperCase() : part[0].toUpperCase() + part.slice(1)))
    .join(' ');
}

function buildDiscoveredModelMeta(rawId: string, displayName?: string): GeminiModelCatalogEntry {
  const id = rawId.replace(/^models\//, '').trim();
  const lower = id.toLowerCase();
  const isPro = /(pro|neon|argon|carbon|ultra|max)/.test(lower);
  const isLite = /(lite|flash-lite)/.test(lower);
  const family: GeminiModelCatalogEntry['family'] = lower.includes('gemini-4') || lower.includes('helium')
    ? 'gemini-4'
    : lower.includes('gemini-3.5')
      ? 'gemini-3.5'
      : lower.includes('gemini-3')
        ? 'gemini-3'
        : lower.includes('gemini-2.5')
          ? 'gemini-2.5'
          : 'other';

  return {
    id,
    label: displayName && displayName.trim().length > 2 ? displayName.trim() : prettyNameFromModelId(id),
    shortLabel: prettyNameFromModelId(id).replace(/^Gemini\s+/i, 'G').slice(0, 18),
    family,
    tier: isPro ? 'pro' : isLite ? 'economy' : 'standard',
    billingType: isPro ? 'paid' : 'free',
    isNew: family === 'gemini-4' || family === 'gemini-3.5' || family === 'gemini-3' || lower.includes('preview') || lower.includes('exp'),
    autoDiscoveredFromGoogle: true,
    speed: isLite ? 'Instantané' : isPro ? 'Rapide' : 'Très rapide',
    freeDailyRequests: isPro ? 0 : 1000,
    freeDailyTokens: isPro ? 0 : isLite ? 1_000_000 : 500_000,
    costPer1kInputEur: isPro ? 0.0011 : isLite ? 0.00007 : 0.00014,
    costPer1kOutputEur: isPro ? 0.0042 : isLite ? 0.00028 : 0.00055,
    recommendedFor: isPro
      ? 'Modèle Pro synchronisé depuis Google API — tâches complexes & SEO Pro'
      : 'Modèle synchronisé automatiquement depuis Google API',
    desc: `Détecté automatiquement sur votre compte Google AI (${id}).`,
    supportedThinkingLevels: isPro || family === 'gemini-4' ? ['LOW', 'MEDIUM', 'HIGH'] : ['MINIMAL', 'LOW', 'MEDIUM', 'HIGH'],
    supportsThinkingConfig: !lower.includes('gemma'),
  };
}

export function getGeminiClient(): GoogleGenAI {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('La clé GEMINI_API_KEY n’est pas configurée côté serveur.');
  }
  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export async function syncGoogleGeminiModels(force = false): Promise<{
  models: GeminiModelCatalogEntry[];
  lastSyncedAt: string | null;
  status: LiveAiTelemetrySummary['googleSyncStatus'];
  error?: string;
}> {
  if (!process.env.GEMINI_API_KEY) {
    lastGoogleSyncStatus = 'no_key';
    return {
      models: cachedMergedModels,
      lastSyncedAt: lastModelsSyncAtMs ? new Date(lastModelsSyncAtMs).toISOString() : null,
      status: 'no_key',
    };
  }

  const now = Date.now();
  if (!force && lastModelsSyncAtMs > 0 && now - lastModelsSyncAtMs < MODEL_SYNC_TTL_MS) {
    return {
      models: cachedMergedModels,
      lastSyncedAt: new Date(lastModelsSyncAtMs).toISOString(),
      status: 'cached',
    };
  }

  if (activeSyncPromise && !force) {
    const models = await activeSyncPromise;
    return {
      models,
      lastSyncedAt: lastModelsSyncAtMs ? new Date(lastModelsSyncAtMs).toISOString() : null,
      status: lastGoogleSyncStatus,
      error: lastGoogleSyncError,
    };
  }

  activeSyncPromise = (async () => {
    try {
      const ai = getGeminiClient();
      const baseById = new Map(BASE_GEMINI_CATALOG.map((m) => [m.id, m]));
      const mergedMap = new Map<string, GeminiModelCatalogEntry>();
      for (const base of BASE_GEMINI_CATALOG) {
        mergedMap.set(base.id, { ...base });
      }

      const pager = await Promise.race([
        ai.models.list({ config: { pageSize: 100 } }),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Timeout Google models.list')), 4500)),
      ]);

      let count = 0;
      for await (const remote of pager as AsyncIterable<any>) {
        if (++count > 120) break;
        const cleanId = String(remote?.name || '').replace(/^models\//, '').trim();
        if (!cleanId) continue;
        if (DEPRECATED_OR_NON_TEXT_RE.test(cleanId)) continue;

        const actions: string[] = Array.isArray(remote?.supportedActions) ? remote.supportedActions : [];
        if (actions.length > 0 && !actions.includes('generateContent')) continue;

        const existing = baseById.get(cleanId);
        if (existing) {
          mergedMap.set(cleanId, {
            ...existing,
            autoDiscoveredFromGoogle: true,
          });
        } else {
          mergedMap.set(cleanId, buildDiscoveredModelMeta(cleanId, remote?.displayName));
        }
      }

      const rank = (m: GeminiModelCatalogEntry) => {
        if (m.id === 'gemini-4-hydrogen') return 0;
        if (m.family === 'gemini-4' && m.billingType === 'free') return 1;
        if (m.family === 'gemini-4' && m.billingType === 'paid') return 2;
        if (m.isNew && m.billingType === 'free') return 3;
        if (m.isNew && m.billingType === 'paid') return 4;
        if (m.billingType === 'free') return 5;
        return 6;
      };

      cachedMergedModels = Array.from(mergedMap.values()).sort((a, b) => rank(a) - rank(b));
      lastModelsSyncAtMs = Date.now();
      lastGoogleSyncStatus = 'ok';
      lastGoogleSyncError = undefined;
    } catch (err: any) {
      lastGoogleSyncStatus = 'offline_catalog';
      lastGoogleSyncError = err?.message || 'Synchronisation Google impossible pour le moment';
    } finally {
      activeSyncPromise = null;
    }
    return cachedMergedModels;
  })();

  const models = await activeSyncPromise;
  return {
    models,
    lastSyncedAt: lastModelsSyncAtMs ? new Date(lastModelsSyncAtMs).toISOString() : null,
    status: lastGoogleSyncStatus,
    error: lastGoogleSyncError,
  };
}

export function getCachedGeminiCatalog(): GeminiModelCatalogEntry[] {
  return cachedMergedModels;
}

export function findGeminiModelMeta(modelId?: string | null): GeminiModelCatalogEntry {
  const clean = String(modelId || '').replace(/^models\//, '').trim();
  const found = cachedMergedModels.find((m) => m.id === clean) || BASE_GEMINI_CATALOG.find((m) => m.id === clean);
  if (found) return found;
  if (clean && !DEPRECATED_OR_NON_TEXT_RE.test(clean)) {
    return buildDiscoveredModelMeta(clean);
  }
  return BASE_GEMINI_CATALOG[0];
}

export function resolveSafeModel(configuredModel?: string | null): string {
  const clean = String(configuredModel || '').replace(/^models\//, '').trim();
  if (!clean || DEPRECATED_OR_NON_TEXT_RE.test(clean)) {
    return 'gemini-4-hydrogen';
  }
  if (cachedMergedModels.some((m) => m.id === clean) || BASE_GEMINI_CATALOG.some((m) => m.id === clean)) {
    return clean;
  }
  // Autorise les nouveaux modèles Gemini valides (ex: preview / nouv. versions) sans planter
  if (/^(gemini|gemma)-[a-z0-9.\-_]+$/i.test(clean)) {
    return clean;
  }
  return 'gemini-4-hydrogen';
}

function resolveThinkingLevelForModel(modelId: string, level?: string): ThinkingLevel | undefined {
  const meta = findGeminiModelMeta(modelId);
  if (!meta.supportsThinkingConfig) return undefined;
  const req = String(level || 'LOW').toUpperCase();
  if (req === 'HIGH') return ThinkingLevel.HIGH;
  if (req === 'MEDIUM') return ThinkingLevel.MEDIUM;
  if (req === 'MINIMAL' && meta.supportedThinkingLevels.includes('MINIMAL')) {
    return ThinkingLevel.MINIMAL;
  }
  return ThinkingLevel.LOW;
}

export async function getActiveAiSettings() {
  const [settingsRow] = await db.select().from(aiSettings).limit(1);
  const [hubMod] = await db.select().from(modules).where(eq(modules.code, 'ai_central_hub')).limit(1);
  const hubCfg = (hubMod?.config as Record<string, any>) || {};

  const resolvedModel = resolveSafeModel(
    String(settingsRow?.defaultModel || hubCfg.activeModel || 'gemini-4-hydrogen')
  );

  return {
    ...(settingsRow || {
      thinkingLevel: 'LOW',
      editorialTone: 'Professionnel, rassurant et orienté conversion e-commerce',
      seoSystemPrompt: 'Tu es un expert SEO e-commerce PrestaShop.',
      categoryMappingPrompt: 'Associe chaque produit à la catégorie la plus pertinente.',
      savSystemPrompt: 'Tu es un conseiller SAV e-commerce courtois et efficace.',
      translationPrompt: 'Traduis fidèlement la fiche produit en adaptant le SEO.',
      brandVoiceGuidelines: '',
    }),
    defaultModel: resolvedModel,
  };
}

export async function getConfiguredGeminiModel(): Promise<{ model: string; thinkingLevel: string; settings: any }> {
  const settings = await getActiveAiSettings();
  return {
    model: resolveSafeModel(settings.defaultModel),
    thinkingLevel: String(settings.thinkingLevel || 'LOW'),
    settings,
  };
}

export async function recordAiUsage(
  feature: string,
  model: string,
  response: any,
  employeeEmail = 'admin'
): Promise<void> {
  try {
    const cleanModel = String(model || 'gemini-4-hydrogen').replace(/^models\//, '').trim();
    const meta = response?.usageMetadata || response?.usage || {};
    const promptTokens = Math.max(0, Number(meta.promptTokenCount ?? meta.input_tokens ?? 0));
    const completionTokens = Math.max(
      0,
      Number(meta.candidatesTokenCount ?? meta.output_tokens ?? meta.thoughtsTokenCount ?? 0)
    );
    const totalTokens = Math.max(
      promptTokens + completionTokens,
      Number(meta.totalTokenCount ?? meta.total_tokens ?? 0)
    );

    const modelMeta = findGeminiModelMeta(cleanModel);
    const estimatedCostEur = Number(
      (
        (promptTokens / 1000) * modelMeta.costPer1kInputEur +
        (completionTokens / 1000) * modelMeta.costPer1kOutputEur
      ).toFixed(6)
    );

    await db.insert(aiUsageLogs).values({
      feature,
      model: cleanModel,
      promptTokens,
      completionTokens,
      totalTokens,
      estimatedCostEur,
      employeeEmail,
    });
  } catch (err) {
    console.error('[AI usage log] non-blocking error:', err);
  }
}

export async function executeGeminiGenerateContent(params: {
  feature: string;
  contents: any;
  config?: Record<string, any>;
  employeeEmail?: string;
  overrideThinkingLevel?: string;
}): Promise<{ response: any; model: string }> {
  const ai = getGeminiClient();
  const { model, thinkingLevel } = await getConfiguredGeminiModel();
  const cleanConfig: Record<string, any> = params.config ? { ...params.config } : {};

  // Supprimer les paramètres d'échantillonnage obsolètes sur Gemini 4 / Helium pour compatibilité totale
  if (model.includes('gemini-4') || model.includes('helium')) {
    delete cleanConfig.temperature;
    delete cleanConfig.topP;
    delete cleanConfig.topK;
  }

  // Adapter thinkingConfig sans provoquer d'erreur 400 selon le modèle choisi
  const hasTools = Array.isArray(cleanConfig.tools) && cleanConfig.tools.length > 0;
  if (cleanConfig.thinkingConfig || params.overrideThinkingLevel || !hasTools) {
    const safeLevel = resolveThinkingLevelForModel(model, params.overrideThinkingLevel || thinkingLevel);
    if (safeLevel && (!hasTools || cleanConfig.thinkingConfig)) {
      cleanConfig.thinkingConfig = { thinkingLevel: safeLevel };
    } else if (!safeLevel) {
      delete cleanConfig.thinkingConfig;
    }
  }

  let response: any;
  try {
    response = await ai.models.generateContent({
      model,
      contents: params.contents,
      ...(Object.keys(cleanConfig).length > 0 ? { config: cleanConfig } : {}),
    });
  } catch (err: any) {
    const msg = String(err?.message || '');
    // Filet de sécurité automatique si un modèle découvert sur Google n'accepte pas thinkingConfig ou schema strict
    if (/thinking|unsupported|invalid argument|400/i.test(msg) && cleanConfig.thinkingConfig) {
      const retryCfg = { ...cleanConfig };
      delete retryCfg.thinkingConfig;
      response = await ai.models.generateContent({
        model,
        contents: params.contents,
        ...(Object.keys(retryCfg).length > 0 ? { config: retryCfg } : {}),
      });
    } else if (/billing|permission|quota|403|429/i.test(msg) && findGeminiModelMeta(model).billingType === 'paid') {
      throw new Error(
        `Le modèle Pro payant « ${model} » a été refusé par Google (${msg.slice(0, 120)}). Vérifiez la facturation Google Cloud associée à votre clé dans Settings > Secrets ou sélectionnez un modèle gratuit (ex. Gemini 4 Hydrogen) dans Hub IA.`
      );
    } else {
      throw err;
    }
  }

  await recordAiUsage(params.feature, model, response, params.employeeEmail || 'admin');
  return { response, model };
}

export async function getLiveAiTelemetrySummary(options?: { syncModels?: boolean }): Promise<LiveAiTelemetrySummary> {
  if (options?.syncModels) {
    await syncGoogleGeminiModels(true).catch(() => {});
  } else if (lastModelsSyncAtMs === 0 && process.env.GEMINI_API_KEY) {
    // Premier démarrage : tente une synchro rapide en arrière-plan ou au vol (max 1.8s)
    await Promise.race([
      syncGoogleGeminiModels(false).catch(() => {}),
      new Promise((r) => setTimeout(r, 1800)),
    ]);
  }

  const now = new Date();
  const startOfDay = new Date(now);
  startOfDay.setHours(0, 0, 0, 0);
  const nextDailyReset = new Date(startOfDay);
  nextDailyReset.setDate(nextDailyReset.getDate() + 1);

  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
  const nextMonthlyReset = new Date(now.getFullYear(), now.getMonth() + 1, 1, 0, 0, 0, 0);

  const secondsUntilDailyReset = Math.max(0, Math.floor((nextDailyReset.getTime() - now.getTime()) / 1000));
  const daysUntilMonthlyReset = Math.max(1, Math.ceil((nextMonthlyReset.getTime() - now.getTime()) / 86400_000));

  const [[settingsRow], [hubMod], todayRows, monthRows] = await Promise.all([
    db.select().from(aiSettings).limit(1),
    db.select().from(modules).where(eq(modules.code, 'ai_central_hub')).limit(1),
    db.select().from(aiUsageLogs).where(gte(aiUsageLogs.createdAt, startOfDay)),
    db.select().from(aiUsageLogs).where(gte(aiUsageLogs.createdAt, startOfMonth)),
  ]);

  const hubCfg = (hubMod?.config as Record<string, any>) || {};
  const activeModel = resolveSafeModel(
    String(settingsRow?.defaultModel || hubCfg.activeModel || 'gemini-4-hydrogen')
  );
  const activeModelMeta = findGeminiModelMeta(activeModel);

  const billingLockedByPaidModel = activeModelMeta.billingType === 'paid';
  const configuredBillingMode: 'free' | 'paid' = hubCfg.billingMode === 'paid' ? 'paid' : 'free';
  const effectiveBillingMode: 'free' | 'paid' = billingLockedByPaidModel ? 'paid' : configuredBillingMode;

  const freeDailyRequestLimit = effectiveBillingMode === 'free' ? activeModelMeta.freeDailyRequests || 1500 : 0;
  const freeDailyTokenLimit = effectiveBillingMode === 'free' ? activeModelMeta.freeDailyTokens || 500_000 : 0;

  let tokensToday = 0;
  let promptTokensToday = 0;
  let completionTokensToday = 0;
  let paidTokensToday = 0;
  let spentTodayEurRaw = 0;
  let billedTodayEurRaw = 0;
  let newModelsCallsToday = 0;
  let newModelsTokensToday = 0;
  let legacyModelsCallsToday = 0;
  let legacyModelsTokensToday = 0;

  interface ModelAcc {
    modelId: string;
    label: string;
    shortLabel: string;
    family: string;
    isNew: boolean;
    billingType: 'free' | 'paid';
    callsToday: number;
    callsMonth: number;
    promptTokensMonth: number;
    completionTokensMonth: number;
    totalTokensToday: number;
    totalTokensMonth: number;
    estimatedCostTodayEur: number;
    estimatedCostMonthEur: number;
    lastUsedMs: number;
  }
  const modelMap = new Map<string, ModelAcc>();
  const ensureModelAcc = (rawModel: string) => {
    const cleanId = String(rawModel || activeModel).replace(/^models\//, '').trim() || activeModel;
    const meta = findGeminiModelMeta(cleanId);
    const key = cleanId.toLowerCase();
    let cur = modelMap.get(key);
    if (!cur) {
      cur = {
        modelId: cleanId,
        label: meta.label,
        shortLabel: meta.shortLabel,
        family: meta.family,
        isNew: meta.isNew,
        billingType: meta.billingType,
        callsToday: 0,
        callsMonth: 0,
        promptTokensMonth: 0,
        completionTokensMonth: 0,
        totalTokensToday: 0,
        totalTokensMonth: 0,
        estimatedCostTodayEur: 0,
        estimatedCostMonthEur: 0,
        lastUsedMs: 0,
      };
      modelMap.set(key, cur);
    }
    return { cur, meta };
  };

  for (const r of todayRows) {
    const pTok = Number(r.promptTokens || 0);
    const cTok = Number(r.completionTokens || 0);
    const t = Number(r.totalTokens || 0);
    const { cur, meta } = ensureModelAcc(r.model);
    const cost =
      Number(r.estimatedCostEur || 0) > 0
        ? Number(r.estimatedCostEur)
        : (pTok / 1000) * meta.costPer1kInputEur + (cTok / 1000) * meta.costPer1kOutputEur;

    tokensToday += t;
    promptTokensToday += pTok;
    completionTokensToday += cTok;
    spentTodayEurRaw += cost;
    if (effectiveBillingMode === 'paid' || meta.billingType === 'paid') {
      paidTokensToday += t;
      billedTodayEurRaw += cost;
    }
    if (meta.isNew) {
      newModelsCallsToday += 1;
      newModelsTokensToday += t;
    } else {
      legacyModelsCallsToday += 1;
      legacyModelsTokensToday += t;
    }
    cur.callsToday += 1;
    cur.totalTokensToday += t;
    cur.estimatedCostTodayEur += cost;
  }

  let tokensMonth = 0;
  let promptTokensMonth = 0;
  let completionTokensMonth = 0;
  let paidTokensMonth = 0;
  let estimatedCostMonthEurRaw = 0;
  let billedMonthEurRaw = 0;
  let newModelsCallsMonth = 0;
  let newModelsTokensMonth = 0;
  let legacyModelsCallsMonth = 0;
  let legacyModelsTokensMonth = 0;
  let freeModelsTokensMonth = 0;
  let paidModelsTokensMonth = 0;

  const featMap = new Map<string, { feature: string; calls: number; totalTokens: number; costEur: number }>();
  const empMap = new Map<string, { employee: string; calls: number; totalTokens: number }>();

  for (const r of monthRows) {
    const pTok = Number(r.promptTokens || 0);
    const cTok = Number(r.completionTokens || 0);
    const t = Number(r.totalTokens || 0);
    const { cur, meta } = ensureModelAcc(r.model);
    const cost =
      Number(r.estimatedCostEur || 0) > 0
        ? Number(r.estimatedCostEur)
        : (pTok / 1000) * meta.costPer1kInputEur + (cTok / 1000) * meta.costPer1kOutputEur;

    tokensMonth += t;
    promptTokensMonth += pTok;
    completionTokensMonth += cTok;
    estimatedCostMonthEurRaw += cost;
    if (effectiveBillingMode === 'paid' || meta.billingType === 'paid') {
      paidTokensMonth += t;
      billedMonthEurRaw += cost;
    }
    if (meta.billingType === 'paid') {
      paidModelsTokensMonth += t;
    } else {
      freeModelsTokensMonth += t;
    }
    if (meta.isNew) {
      newModelsCallsMonth += 1;
      newModelsTokensMonth += t;
    } else {
      legacyModelsCallsMonth += 1;
      legacyModelsTokensMonth += t;
    }
    cur.callsMonth += 1;
    cur.promptTokensMonth += pTok;
    cur.completionTokensMonth += cTok;
    cur.totalTokensMonth += t;
    cur.estimatedCostMonthEur += cost;
    const ms = new Date(r.createdAt).getTime();
    if (Number.isFinite(ms) && ms > cur.lastUsedMs) {
      cur.lastUsedMs = ms;
    }

    const featKey = String(r.feature || 'other');
    const fCur = featMap.get(featKey) || { feature: featKey, calls: 0, totalTokens: 0, costEur: 0 };
    fCur.calls += 1;
    fCur.totalTokens += t;
    fCur.costEur += cost;
    featMap.set(featKey, fCur);

    const empKey = String(r.employeeEmail || 'admin');
    const eCur = empMap.get(empKey) || { employee: empKey, calls: 0, totalTokens: 0 };
    eCur.calls += 1;
    eCur.totalTokens += t;
    empMap.set(empKey, eCur);
  }

  const freeRequestsUsedToday = todayRows.length;
  const freeRequestsRemainingToday =
    effectiveBillingMode === 'free' ? Math.max(0, freeDailyRequestLimit - freeRequestsUsedToday) : 0;
  const freeTokensUsedToday = effectiveBillingMode === 'free' ? tokensToday : 0;
  const freeTokensRemainingToday =
    effectiveBillingMode === 'free' ? Math.max(0, freeDailyTokenLimit - freeTokensUsedToday) : 0;

  const monthlyBudgetLimitEur = Math.max(0, Number(hubCfg.monthlyBudgetEur ?? 50));
  const spentMonthEur = Number(billedMonthEurRaw.toFixed(4));
  const spentTodayEur = Number(billedTodayEurRaw.toFixed(4));
  const remainingBudgetEur = Math.max(0, Number((monthlyBudgetLimitEur - spentMonthEur).toFixed(4)));

  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const elapsedDays = Math.max(1, now.getDate());
  const avgTokensPerCallMonth = monthRows.length > 0 ? Math.round(tokensMonth / monthRows.length) : 0;
  const projectedMonthTokens = Math.round((tokensMonth / elapsedDays) * daysInMonth);
  const projectedMonthEur = Number(((billedMonthEurRaw / elapsedDays) * daysInMonth).toFixed(4));

  const modelsUsage = Array.from(modelMap.values())
    .map((m) => ({
      modelId: m.modelId,
      label: m.label,
      shortLabel: m.shortLabel,
      family: m.family,
      isNew: m.isNew,
      billingType: m.billingType,
      callsToday: m.callsToday,
      callsMonth: m.callsMonth,
      promptTokensMonth: m.promptTokensMonth,
      completionTokensMonth: m.completionTokensMonth,
      totalTokensToday: m.totalTokensToday,
      totalTokensMonth: m.totalTokensMonth,
      estimatedCostTodayEur: Number(m.estimatedCostTodayEur.toFixed(4)),
      estimatedCostMonthEur: Number(m.estimatedCostMonthEur.toFixed(4)),
      sharePct: tokensMonth > 0 ? Number(((m.totalTokensMonth / tokensMonth) * 100).toFixed(1)) : 0,
      lastUsedAt: m.lastUsedMs > 0 ? new Date(m.lastUsedMs).toISOString() : null,
    }))
    .sort((a, b) => b.totalTokensMonth - a.totalTokensMonth || b.callsMonth - a.callsMonth);

  const topFeaturesMonth = Array.from(featMap.values())
    .map((f) => ({ ...f, costEur: Number(f.costEur.toFixed(4)) }))
    .sort((a, b) => b.totalTokens - a.totalTokens);

  const topEmployeesMonth = Array.from(empMap.values()).sort((a, b) => b.totalTokens - a.totalTokens);

  return {
    activeModel,
    activeModelMeta,
    effectiveBillingMode,
    configuredBillingMode,
    billingLockedByPaidModel,
    freeDailyRequestLimit,
    freeRequestsUsedToday,
    freeRequestsRemainingToday,
    freeDailyTokenLimit,
    freeTokensUsedToday,
    freeTokensRemainingToday,
    callsToday: todayRows.length,
    callsMonth: monthRows.length,
    tokensToday,
    tokensMonth,
    paidTokensToday,
    paidTokensMonth,
    spentTodayEur,
    spentMonthEur,
    estimatedCostMonthEur: Number(estimatedCostMonthEurRaw.toFixed(4)),
    monthlyBudgetLimitEur,
    remainingBudgetEur,
    alertThresholdPct: Math.max(10, Math.min(100, Number(hubCfg.alertThresholdPct ?? 80))),
    dailyResetAt: nextDailyReset.toISOString(),
    secondsUntilDailyReset,
    monthlyResetAt: nextMonthlyReset.toISOString(),
    daysUntilMonthlyReset,
    avgTokensPerCallMonth,
    projectedMonthTokens,
    projectedMonthEur,
    newModelsCallsToday,
    newModelsTokensToday,
    legacyModelsCallsToday,
    legacyModelsTokensToday,
    newModelsCallsMonth,
    newModelsTokensMonth,
    legacyModelsCallsMonth,
    legacyModelsTokensMonth,
    freeModelsTokensMonth,
    paidModelsTokensMonth,
    modelsUsage,
    topFeaturesMonth,
    topEmployeesMonth,
    serverKeyConfigured: Boolean(process.env.GEMINI_API_KEY),
    modelsLastSyncedAt: lastModelsSyncAtMs ? new Date(lastModelsSyncAtMs).toISOString() : null,
    googleSyncStatus: lastGoogleSyncStatus,
    googleSyncError: lastGoogleSyncError,
  };
}

function stripTagsAndSpecialMeta(raw: string): string {
  return String(raw || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;|&#34;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/[^\p{L}\p{N}\s.,!?'"’\-:/()%€+]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function trimToSeoLimit(raw: string, max: number, cleanMeta = false): string {
  const base = (cleanMeta ? stripTagsAndSpecialMeta(raw) : String(raw || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')).trim();
  if (base.length <= max) return base;
  const sliced = base.slice(0, max);
  const lastSpace = sliced.lastIndexOf(' ');
  const cut = lastSpace >= Math.floor(max * 0.65) ? sliced.slice(0, lastSpace) : sliced;
  return cut.replace(/[,;:\-–—\s]+$/, '').trim();
}

export async function generateProductSeo(params: {
  productName: string;
  rawDescription: string;
  sku: string;
  categoryName?: string;
  brandName?: string;
  targetLanguages: string[];
}) {
  const cfg = await getActiveAiSettings();
  const langs = params.targetLanguages.length > 0 ? params.targetLanguages : ['fr'];
  const prompt = `Optimise cette fiche produit pour un site e-commerce PrestaShop dans les langues suivantes : ${langs.join(', ')}.
Produit : ${params.productName}
SKU : ${params.sku}
Catégorie : ${params.categoryName || 'Non définie'}
Marque : ${params.brandName || 'Non définie'}
Description actuelle / notes : ${params.rawDescription || 'Aucune'}

Ton éditorial : ${cfg.editorialTone}
Consignes de marque : ${cfg.brandVoiceGuidelines}

Retourne un tableau JSON d'objets (un par langue demandée) contenant : isoCode, name (IMPÉRATIF : <= 70 caractères recommandés Google, clair et sans bourrage), shortDescription (160-240 caractères), description (texte riche structuré clair), metaTitle (IMPÉRATIF : <= 60 caractères stricts), metaDescription (IMPÉRATIF : <= 155 caractères stricts, texte brut sans balises HTML ni caractères spéciaux décoratifs), slug (url-simplifiee), imageMetaTitle (balise title optimisée pour la photo produit).`;

  const { response } = await executeGeminiGenerateContent({
    feature: 'product_seo',
    contents: prompt,
    config: {
      systemInstruction: cfg.seoSystemPrompt,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            isoCode: { type: Type.STRING },
            name: { type: Type.STRING },
            shortDescription: { type: Type.STRING },
            description: { type: Type.STRING },
            metaTitle: { type: Type.STRING },
            metaDescription: { type: Type.STRING },
            slug: { type: Type.STRING },
            imageMetaTitle: { type: Type.STRING },
          },
          required: ['isoCode', 'name', 'shortDescription', 'description', 'metaTitle', 'metaDescription', 'slug', 'imageMetaTitle'],
        },
      },
    },
  });

  const text = (response.text ?? '[]').trim();
  const parsed = JSON.parse(text);
  if (!Array.isArray(parsed)) return [];
  return parsed.map((item: any) => ({
    ...item,
    name: trimToSeoLimit(item?.name || '', 70, false),
    metaTitle: trimToSeoLimit(item?.metaTitle || '', 60, true),
    metaDescription: trimToSeoLimit(item?.metaDescription || '', 155, true),
  }));
}

export async function suggestCategoryMapping(params: {
  sourceCategoryOrProduct: string;
  existingCategories: { id: number; name: string; slug: string }[];
}) {
  const cfg = await getActiveAiSettings();
  const catList = params.existingCategories
    .map((c) => `- ID ${c.id} : ${c.name} (slug: ${c.slug})`)
    .join('\n');

  const prompt = `Élément fournisseur à classer : "${params.sourceCategoryOrProduct}"

Catégories disponibles dans la boutique :
${catList}

Choisis l'ID de catégorie le plus pertinent, donne un niveau de confiance (0 à 100), explique brièvement en français et propose 3 mots-clés SEO associés.`;

  const { response } = await executeGeminiGenerateContent({
    feature: 'category_mapping',
    contents: prompt,
    config: {
      systemInstruction: cfg.categoryMappingPrompt,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          recommendedCategoryId: { type: Type.INTEGER },
          recommendedCategoryName: { type: Type.STRING },
          confidencePercent: { type: Type.INTEGER },
          rationale: { type: Type.STRING },
          seoKeywords: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ['recommendedCategoryId', 'recommendedCategoryName', 'confidencePercent', 'rationale', 'seoKeywords'],
      },
    },
  });

  return JSON.parse((response.text ?? '{}').trim());
}

export async function generateSavReply(params: {
  customerMessage: string;
  orderContext?: string;
  language?: string;
}) {
  const cfg = await getActiveAiSettings();

  const prompt = `Langue de réponse souhaitée : ${params.language || 'fr'}
Contexte commande / client : ${params.orderContext || 'Non précisé'}
Message reçu du client :
"""
${params.customerMessage}
"""

Rédige un objet d'email clair, une version texte prête à envoyer et une version HTML propre.`;

  const { response } = await executeGeminiGenerateContent({
    feature: 'sav_reply',
    contents: prompt,
    config: {
      systemInstruction: `${cfg.savSystemPrompt} Ton éditorial : ${cfg.editorialTone}.`,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          subject: { type: Type.STRING },
          textBody: { type: Type.STRING },
          htmlBody: { type: Type.STRING },
          internalSummary: { type: Type.STRING },
        },
        required: ['subject', 'textBody', 'htmlBody', 'internalSummary'],
      },
    },
  });

  return JSON.parse((response.text ?? '{}').trim());
}

export async function askBackofficeAssistant(params: {
  question: string;
  contextSummary?: string;
}) {
  const { response, model } = await executeGeminiGenerateContent({
    feature: 'chat_assistant',
    contents: `Contexte boutique actuel : ${params.contextSummary || 'Back-office e-commerce & dropshipping multi-fournisseurs'}\n\nQuestion de l'administrateur :\n${params.question}`,
    config: {
      systemInstruction: `Tu es l'assistant IA intégré au « Logiciel e-commerce dropshipping ». Tu aides l'administrateur en français sur le SEO, les règles de marge, la logistique multi-fournisseurs, le mapping transporteurs/marketplaces et le SAV. Sois concis, structuré et actionnable.`,
    },
  });

  return {
    answer: response.text || 'Aucune réponse générée.',
    model,
  };
}

export async function assistSupplierImport(params: {
  supplierName: string;
  rawTitle: string;
  rawDescription: string;
  purchasePriceHt: number;
  shippingCostHt: number;
  includeShipping: boolean;
  categories: { id: number; parentId: number | null; name: string }[];
  brands: { id: number; name: string }[];
  targetLanguages: string[];
}) {
  const cfg = await getActiveAiSettings();

  const rootCats = params.categories.filter((c) => !c.parentId);
  const subCats = params.categories.filter((c) => c.parentId);
  const catText = rootCats
    .map((c) => {
      const subs = subCats.filter((s) => s.parentId === c.id).map((s) => `  - Sous-cat ID ${s.id}: ${s.name}`).join('\n');
      return `- Cat ID ${c.id}: ${c.name}${subs ? '\n' + subs : ''}`;
    })
    .join('\n');

  const brandText = params.brands.map((b) => `- Marque ID ${b.id}: ${b.name}`).join('\n');
  const langs = params.targetLanguages.length > 0 ? params.targetLanguages : ['fr', 'en'];

  const prompt = `Tu prépares l'import d'un produit dropshipping depuis le fournisseur "${params.supplierName}".
Titre brut fournisseur : "${params.rawTitle}"
Description brute fournisseur : "${params.rawDescription || 'Non fournie'}"
Prix d'achat HT : ${params.purchasePriceHt} EUR | Frais de port fournisseur HT : ${params.shippingCostHt} EUR | Inclure port dans calcul marge : ${params.includeShipping ? 'Oui' : 'Non'}.

Catégories et sous-catégories disponibles :
${catText || 'Aucune'}

Marques disponibles :
${brandText || 'Aucune'}

Langues cibles à générer : ${langs.join(', ')}

Tâches :
1. Choisis l'ID de catégorie parente (recommendedCategoryId, 0 si aucune) et l'ID de sous-catégorie (recommendedSubCategoryId, 0 si aucune) les plus pertinents.
2. Choisis l'ID de marque existante (recommendedBrandId, 0 si aucune) ou propose un nom de marque.
3. Donne un conseil concis de positionnement tarifaire/marge en français (pricingAdvice).
4. Génère des fiches SEO optimisées (name <= 70 caractères Google stricts, shortDescription, description, metaTitle <= 60 caractères stricts, metaDescription <= 155 caractères stricts sans caractères spéciaux ni HTML, slug) pour chaque langue demandée.`;

  const { response } = await executeGeminiGenerateContent({
    feature: 'supplier_import',
    contents: prompt,
    config: {
      systemInstruction: `${cfg.seoSystemPrompt} ${cfg.categoryMappingPrompt} Ton éditorial : ${cfg.editorialTone}.`,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          recommendedCategoryId: { type: Type.INTEGER },
          recommendedSubCategoryId: { type: Type.INTEGER },
          recommendedBrandId: { type: Type.INTEGER },
          suggestedBrandName: { type: Type.STRING },
          pricingAdvice: { type: Type.STRING },
          translations: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                isoCode: { type: Type.STRING },
                name: { type: Type.STRING },
                shortDescription: { type: Type.STRING },
                description: { type: Type.STRING },
                metaTitle: { type: Type.STRING },
                metaDescription: { type: Type.STRING },
                slug: { type: Type.STRING },
              },
              required: ['isoCode', 'name', 'shortDescription', 'description', 'metaTitle', 'metaDescription', 'slug'],
            },
          },
        },
        required: ['recommendedCategoryId', 'recommendedSubCategoryId', 'recommendedBrandId', 'suggestedBrandName', 'pricingAdvice', 'translations'],
      },
    },
  });

  const parsed = JSON.parse((response.text ?? '{}').trim());
  if (parsed && Array.isArray(parsed.translations)) {
    parsed.translations = parsed.translations.map((tr: any) => ({
      ...tr,
      name: trimToSeoLimit(tr?.name || '', 70, false),
      metaTitle: trimToSeoLimit(tr?.metaTitle || '', 60, true),
      metaDescription: trimToSeoLimit(tr?.metaDescription || '', 155, true),
    }));
  }
  return parsed;
}

export async function generateProductManualFromScratch(params: {
  productName: string;
  productDescription?: string;
  specsNotes?: string;
  schematized: boolean;
  targetLanguages: string[];
}) {
  const langs = params.targetLanguages.length > 0 ? params.targetLanguages : ['fr'];

  const prompt = `Rédige un mode d'emploi professionnel complet de A à Z pour le produit suivant :
Produit : ${params.productName}
Description : ${params.productDescription || 'Non renseignée'}
Notes / caractéristiques techniques : ${params.specsNotes || 'Standard grand public conforme CE / UE'}
Format schématisé demandé : ${params.schematized ? 'OUI — pour chaque section, fournis 3 à 4 étapes courtes dans schematicSteps pour dessiner un schéma pas-à-pas clair.' : 'NON — manuel rédigé structuré sans étapes schématisées.'}
Langues à générer : ${langs.join(', ')}

Structure attendue par langue (4 à 6 sections : Contenu de la boîte & sécurité, Première mise en route, Utilisation quotidienne, Entretien & nettoyage, Dépannage rapide, Conformité & recyclage).
Propose aussi un nom de fichier PDF propre par langue (ex: notice-produit-fr.pdf).`;

  const { response } = await executeGeminiGenerateContent({
    feature: 'manual_studio',
    contents: prompt,
    config: {
      systemInstruction: `Tu es un rédacteur technique industriel spécialiste des notices produits européennes claires et pédagogiques.`,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            isoCode: { type: Type.STRING },
            pdfFileName: { type: Type.STRING },
            title: { type: Type.STRING },
            summary: { type: Type.STRING },
            sections: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  heading: { type: Type.STRING },
                  body: { type: Type.STRING },
                  schematicSteps: { type: Type.ARRAY, items: { type: Type.STRING } },
                },
                required: ['heading', 'body'],
              },
            },
          },
          required: ['isoCode', 'pdfFileName', 'title', 'summary', 'sections'],
        },
      },
    },
  });

  return JSON.parse((response.text ?? '[]').trim());
}

export async function translateManualFromImageOrText(params: {
  sourceImageDataUrl?: string;
  sourceText?: string;
  sourceLang: string;
  targetLanguages: string[];
  schematized: boolean;
  productName?: string;
}) {
  const langs = params.targetLanguages.length > 0 ? params.targetLanguages : ['fr'];

  const parts: any[] = [];
  if (params.sourceImageDataUrl) {
    const match = params.sourceImageDataUrl.match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,(.+)$/);
    if (match) {
      parts.push({
        inlineData: {
          mimeType: match[1] === 'image/jpg' ? 'image/jpeg' : match[1],
          data: match[2],
        },
      });
    }
  }

  parts.push({
    text: `Analyse ce document/image de mode d'emploi fournisseur (langue source : ${params.sourceLang || 'auto'}) pour le produit "${params.productName || 'Produit'}".
Texte complémentaire fourni :
"""
${params.sourceText || '(Utilise principalement l’image fournie)'}
"""
Extrais toutes les consignes, restructure-les proprement et traduis-les dans les langues cibles suivantes : ${langs.join(', ')}.
Mode schématisé : ${params.schematized ? 'OUI (remplis schematicSteps avec 3-4 étapes courtes par section)' : 'NON'}.
Retourne un tableau JSON avec isoCode, pdfFileName, title, summary et sections.`,
  });

  const { response } = await executeGeminiGenerateContent({
    feature: 'translation',
    contents: { parts },
    config: {
      systemInstruction: `Tu es un traducteur technique et expert en notices produits multilingues (chinois, anglais, français, allemand, espagnol, italien, turc, etc.).`,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            isoCode: { type: Type.STRING },
            pdfFileName: { type: Type.STRING },
            title: { type: Type.STRING },
            summary: { type: Type.STRING },
            sections: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  heading: { type: Type.STRING },
                  body: { type: Type.STRING },
                  schematicSteps: { type: Type.ARRAY, items: { type: Type.STRING } },
                },
                required: ['heading', 'body'],
              },
            },
          },
          required: ['isoCode', 'pdfFileName', 'title', 'summary', 'sections'],
        },
      },
    },
  });

  return JSON.parse((response.text ?? '[]').trim());
}

export type AiSeoScope =
  | 'category'
  | 'facet'
  | 'comparator'
  | 'brand'
  | 'cms'
  | 'home'
  | 'images_alt';

export async function generateScopedSeo(params: {
  scope: AiSeoScope;
  title: string;
  context: string;
  shopName?: string;
  language?: string;
  employeeEmail?: string;
}) {
  const cfg = await getActiveAiSettings();
  const lang = (params.language || 'fr').toUpperCase();

  const scopeGuidance: Record<AiSeoScope, string> = {
    category:
      'Optimise le SEO e-commerce d’une catégorie ou sous-catégorie (maillage interne, intention d’achat, H1 vendeur, texte d’introduction SEO 80-140 mots, FAQ 2-3 questions).',
    facet:
      'Optimise une page de filtrage à facettes indexable (longue traîne SEO Google : ex. Catégorie + Marque + Prix/Stock) avec URL slug propre, H1 naturel, Meta Title <= 60 car., Meta Description <= 155 car., et texte éditorial unique anti-duplicate content.',
    comparator:
      'Optimise le SEO de la page Comparateur de produits (critères objectifs de choix, guide d’achat rapide, balises Title/Meta à fort CTR et FAQ comparatif).',
    brand:
      'Optimise la page officielle d’une Marque sur la boutique (notoriété, gamme de produits, garantie, zéro mention de fournisseur/grossiste).',
    cms:
      'Optimise une page éditoriale CMS ou guide d’achat (structure claire, Meta Title/Description à fort taux de clic, texte enrichi).',
    home:
      'Optimise la page d’accueil de la boutique e-commerce (positionnement marque, proposition de valeur, mots-clés principaux).',
    images_alt:
      'Génère des textes alternatifs ALT et attributs Title SEO naturels et descriptifs pour les visuels produits/boutique (sans bourrage de mots-clés).',
  };

  const prompt = `Boutique : ${params.shopName || 'Boutique e-commerce'}
Langue cible : ${lang}
Périmètre SEO : ${params.scope}
Directive métier : ${scopeGuidance[params.scope]}
Cible à optimiser : ${params.title}
Contexte réel de la boutique :
${params.context}

Règles strictes :
- Ne JAMAIS mentionner de nom de fournisseur, grossiste ou dropshipper.
- Ton éditorial : ${cfg.editorialTone}. ${cfg.brandVoiceGuidelines || ''}
- metaTitle <= 60 caractères, metaDescription <= 155 caractères, slug propre en minuscules avec tirets sans accents.
- Retourne un objet JSON complet avec : h1Title, metaTitle, metaDescription, slug, introText, seoKeywords (5 à 8 mots-clés longue traîne), faqItems (2 à 3 Q/R utiles).`;

  const { response } = await executeGeminiGenerateContent({
    feature: `seo_${params.scope}`,
    contents: prompt,
    employeeEmail: params.employeeEmail || 'admin',
    config: {
      systemInstruction: cfg.seoSystemPrompt || 'Tu es un consultant senior SEO e-commerce (PrestaShop & Google Search).',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          h1Title: { type: Type.STRING },
          metaTitle: { type: Type.STRING },
          metaDescription: { type: Type.STRING },
          slug: { type: Type.STRING },
          introText: { type: Type.STRING },
          seoKeywords: { type: Type.ARRAY, items: { type: Type.STRING } },
          faqItems: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                question: { type: Type.STRING },
                answer: { type: Type.STRING },
              },
              required: ['question', 'answer'],
            },
          },
        },
        required: ['h1Title', 'metaTitle', 'metaDescription', 'slug', 'introText', 'seoKeywords', 'faqItems'],
      },
    },
  });

  const parsed = JSON.parse((response.text ?? '{}').trim());
  return {
    ...parsed,
    metaTitle: trimToSeoLimit(parsed?.metaTitle || '', 60, true),
    metaDescription: trimToSeoLimit(parsed?.metaDescription || '', 155, true),
  };
}
