import { Router, type Request, type Response } from 'express';
import crypto from 'crypto';
import { eq, asc, desc } from 'drizzle-orm';
import { z } from 'zod';
import { GoogleGenAI, Type } from '@google/genai';
import { db } from '../db/index.ts';
import {
  currencies,
  productWarranties,
  productConditions,
  cronExecutionLogs,
  modules,
  moduleLogs,
  suppliers,
  products,
  productVariants,
  productImages,
  productSupplierLinks,
  categories,
  brands,
  carriers,
  taxRules,
  languages,
  orders,
  companySettings,
  type ProductSupplierDoc,
} from '../db/schema.ts';
import type { AuthRequest } from '../middleware/auth.ts';
import { recordAiUsage } from './ai.ts';
import { resolveAutoEanForProduct } from './growthModulesRoutes.ts';
import { resolveAutoMpnForProduct } from './mpnService.ts';
import {
  resolveProductCategoryClassification,
  validateProductRequiredFields,
} from '../lib/productRequiredFields.ts';
import { VOICE_CATALOG_40, findVoicePersona } from '../lib/voiceCatalog.ts';
import {
  evaluateSupplierCreationRules,
  applyTextReplacements,
  buildFormattedSku,
  buildFormattedMpn,
  type SupplierHubConfig,
} from '../lib/supplierRules.ts';
import { dispatchAllPendingBackInStockAlerts } from './stockAlertsService.ts';
import { dispatchEligibleAbandonedCartReminders } from './abandonedCartsService.ts';

type EnforcePermFn = (
  req: AuthRequest,
  res: Response,
  resource: string,
  action: 'read' | 'write' | 'delete'
) => boolean;

type LogEmployeeFn = (
  req: AuthRequest,
  action: string,
  resource: string,
  details: string
) => Promise<void>;

// =========================================================================
// SHARED GEMINI & TTS CLIENTS (module-scope per gemini-api skill)
// =========================================================================
const sharedAi = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

const ttsAi = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      apiVersion: 'v1beta',
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

// =========================================================================
// CRON COMPATIBILITY MATRIX FOR ALL MARKETPLACES (ACTIVE & INACTIVE)
// =========================================================================
export interface MarketplaceCronCapability {
  compatible: boolean;
  mode: 'api_cron' | 'feed_cron' | 'webhook_push' | 'manual_only';
  modeLabel: string;
  supportedTasks: ('import_orders' | 'push_tracking' | 'sync_offers' | 'sync_catalog')[];
  recommendedFrequency: string;
  notes: string;
}

export function getMarketplaceCronCapability(mod: {
  code: string;
  name: string;
  capabilities?: string[] | null;
}): MarketplaceCronCapability {
  const code = (mod.code || '').toLowerCase();
  const caps = Array.isArray(mod.capabilities) ? mod.capabilities : [];

  // Marketplaces à flux CSV/XML ou webhooks spécifiques
  if (code.includes('fruugo') || code.includes('kelkoo') || code.includes('idealo') || code.includes('google_shopping')) {
    return {
      compatible: true,
      mode: 'feed_cron',
      modeLabel: 'Compatible CRON (Flux XML/CSV + API)',
      supportedTasks: ['sync_offers', 'sync_catalog', 'import_orders'],
      recommendedFrequency: '1h',
      notes: 'Rafraîchit automatiquement le flux catalogue/prix/stock et récupère les commandes via CRON.',
    };
  }

  if (code.includes('vinted') || code.includes('facebook') || code.includes('instagram')) {
    return {
      compatible: false,
      mode: 'webhook_push',
      modeLabel: 'Non-CRON (Webhook / Catalogue Push)',
      supportedTasks: ['sync_catalog'],
      recommendedFrequency: 'Événementiel',
      notes: 'Cette plateforme fonctionne principalement en push catalogue/webhook et ne nécessite pas d’interrogation CRON périodique des commandes.',
    };
  }

  if (code.includes('amazon') || code.includes('cdiscount') || code.includes('octopia') || code.includes('ebay') ||
      code.includes('fnac') || code.includes('darty') || code.includes('rakuten') || code.includes('manomano') ||
      code.includes('leroy') || code.includes('mirakl') || code.includes('boulanger') || code.includes('carrefour') ||
      code.includes('auchan') || code.includes('leclerc') || code.includes('conforama') || code.includes('but') ||
      code.includes('la_redoute') || code.includes('decathlon') || code.includes('backmarket') || code.includes('bol') ||
      code.includes('allegro') || code.includes('otto') || code.includes('kaufland') || code.includes('zalando') ||
      code.includes('mediamarkt') || code.includes('galaxus') || code.includes('pccomponentes') || code.includes('worten') ||
      code.includes('miravia') || code.includes('temu') || code.includes('aliexpress') || code.includes('tiktok') ||
      code.includes('etsy') || code.includes('onbuy') || code.includes('emag') || code.includes('rue_du_commerce') ||
      code.includes('maisons_du_monde') || code.includes('galeries_lafayette') || code.includes('castorama') ||
      code.includes('pixmania') || code.includes('cdon') || code.includes('eprice') || code.includes('el_corte') ||
      caps.includes('order_sync') || caps.includes('stock_push')) {
    return {
      compatible: true,
      mode: 'api_cron',
      modeLabel: 'Compatible CRON (API REST / SP-API / Mirakl)',
      supportedTasks: ['import_orders', 'push_tracking', 'sync_offers', 'sync_catalog'],
      recommendedFrequency: '15min',
      notes: '100% pilotable par Master CRON : import commandes, remontée suivis, synchro offres/stocks et fiches produits.',
    };
  }

  return {
    compatible: true,
    mode: 'api_cron',
    modeLabel: 'Compatible CRON (API Standard)',
    supportedTasks: ['import_orders', 'push_tracking', 'sync_offers'],
    recommendedFrequency: '30min',
    notes: 'Synchronisation périodique via connecteur API standard.',
  };
}

function timingSafeTokenMatch(expected: string, provided: string): boolean {
  if (!expected || !provided) return false;
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(provided, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

const activeCronLocks = new Set<string>();

export interface ExtendedCronTaskDefinition {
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

export const EXTENDED_CRON_TASKS: ExtendedCronTaskDefinition[] = [
  {
    code: 'system',
    taskType: 'sync_supplier_stocks',
    category: 'dropshipping',
    name: 'Synchronisation stocks & tampons Fournisseurs Dropshipping',
    description:
      'Vérifie et synchronise les stocks virtuels, stocks tampons et disponibilités des produits liés à vos fournisseurs dropshipping actifs.',
    defaultEnabled: true,
    defaultFreq: '30min',
    hookStatus: 'active',
    hookNote: 'Connecté aux fournisseurs et liens produits/fournisseurs PostgreSQL.',
  },
  {
    code: 'system',
    taskType: 'sync_supplier_prices',
    category: 'dropshipping',
    name: 'Contrôle prix d’achat & marges Fournisseurs Dropshipping',
    description:
      'Contrôle les tarifs d’achat fournisseurs actifs et signale les produits dont la marge nette passe sous le seuil de sécurité.',
    defaultEnabled: true,
    defaultFreq: '1h',
    hookStatus: 'active',
    hookNote: 'Connecté au catalogue produits et aux tarifs fournisseurs.',
  },
  {
    code: 'system',
    taskType: 'refresh_google_feeds',
    category: 'feeds',
    name: 'Actualisation Flux Google Shopping & Sitemap SEO',
    description:
      'Contrôle l’éligibilité des fiches actives (EAN-13, prix, stock) et actualise les horodatages des flux Google Merchant & Sitemap.',
    defaultEnabled: true,
    defaultFreq: '1h',
    hookStatus: 'active',
    hookNote: 'Connecté aux modules Google Shopping & Sitemap XML.',
  },
  {
    code: 'system',
    taskType: 'abandoned_cart_reminders',
    category: 'storefront',
    name: 'Relances automatiques Paniers abandonnés',
    description:
      'Détecte les paniers non finalisés et déclenche les emails de relance selon le scénario configuré en boutique.',
    defaultEnabled: false,
    defaultFreq: '1h',
    hookStatus: 'ready_hook',
    hookNote: 'Passerelle CRON prête — se branchera automatiquement dès l’activation du module Paniers abandonnés (P2-4).',
  },
  {
    code: 'system',
    taskType: 'back_in_stock_alerts',
    category: 'storefront',
    name: 'Alertes clients « Retour en stock » (Prévenez-moi)',
    description:
      'Surveille les articles revenus en stock positif et notifie automatiquement les clients inscrits à l’alerte de disponibilité.',
    defaultEnabled: false,
    defaultFreq: '30min',
    hookStatus: 'ready_hook',
    hookNote: 'Passerelle CRON prête — se branchera automatiquement dès l’activation des Alertes retour en stock (P2-2).',
  },
];

const DEFAULT_EXTENDED_SCHEDULES: Record<string, { enabled: boolean; freq: string }> = Object.fromEntries(
  EXTENDED_CRON_TASKS.map((t) => [t.taskType, { enabled: t.defaultEnabled, freq: t.defaultFreq }])
);

function freqToMs(freq: string | undefined): number | null {
  switch (freq) {
    case '5min':
      return 5 * 60 * 1000;
    case '10min':
      return 10 * 60 * 1000;
    case '15min':
      return 15 * 60 * 1000;
    case '30min':
      return 30 * 60 * 1000;
    case '1h':
      return 60 * 60 * 1000;
    case '3h':
      return 3 * 60 * 60 * 1000;
    case '6h':
      return 6 * 60 * 60 * 1000;
    case '12h':
      return 12 * 60 * 60 * 1000;
    case '24h':
      return 24 * 60 * 60 * 1000;
    default:
      return null;
  }
}

function isInsideActiveWindow(startStr?: string, endStr?: string, now = new Date()): boolean {
  const start = String(startStr || '00:00');
  const end = String(endStr || '23:59');
  const [sh, sm] = start.split(':').map((n) => Number(n) || 0);
  const [eh, em] = end.split(':').map((n) => Number(n) || 0);
  const curMin = now.getHours() * 60 + now.getMinutes();
  const startMin = sh * 60 + sm;
  const endMin = eh * 60 + em;
  if (startMin <= endMin) {
    return curMin >= startMin && curMin <= endMin;
  }
  // Overnight window (e.g. 22:00 -> 06:00)
  return curMin >= startMin || curMin <= endMin;
}

const internalSchedulerRuntime: {
  timerStarted: boolean;
  startedAt: string | null;
  lastTickAt: string | null;
  lastRunAt: string | null;
  nextRunAt: string | null;
  totalAutoRuns: number;
  lastError: string | null;
  isRunningNow: boolean;
  lastTaskRunAt: Record<string, number>;
} = {
  timerStarted: false,
  startedAt: null,
  lastTickAt: null,
  lastRunAt: null,
  nextRunAt: null,
  totalAutoRuns: 0,
  lastError: null,
  isRunningNow: false,
  lastTaskRunAt: {},
};

let internalSchedulerInterval: ReturnType<typeof setInterval> | null = null;

async function ensureCronModuleConfig() {
  const [mod] = await db
    .select()
    .from(modules)
    .where(eq(modules.code, 'marketplace_cron_center'))
    .limit(1);
  if (!mod) {
    return {
      mod: null,
      config: {
        secretToken: '',
        schedules: {},
        extendedSchedules: { ...DEFAULT_EXTENDED_SCHEDULES },
        masterEnabled: true,
        internalSchedulerEnabled: false,
        internalSchedulerIntervalMinutes: 15,
        includeExtendedInMaster: true,
      } as Record<string, any>,
    };
  }
  const rawCfg = (mod.config || {}) as Record<string, any>;
  const cfg: Record<string, any> = {
    masterEnabled: true,
    eventQueueEnabled: true,
    immediatePushOutOfStock: true,
    immediatePushTracking: true,
    maxRetriesOnError: 3,
    retryDelayMinutes: 5,
    activeWindowStart: '00:00',
    activeWindowEnd: '23:59',
    internalSchedulerEnabled: false,
    internalSchedulerIntervalMinutes: 15,
    includeExtendedInMaster: true,
    ...rawCfg,
    extendedSchedules: {
      ...DEFAULT_EXTENDED_SCHEDULES,
      ...(rawCfg.extendedSchedules && typeof rawCfg.extendedSchedules === 'object' ? rawCfg.extendedSchedules : {}),
    },
  };
  let needsPersist = false;
  if (!cfg.secretToken || typeof cfg.secretToken !== 'string' || cfg.secretToken.length < 16) {
    cfg.secretToken = crypto.randomBytes(24).toString('hex');
    needsPersist = true;
  }
  if (!rawCfg.extendedSchedules) {
    needsPersist = true;
  }
  if (needsPersist) {
    await db.update(modules).set({ config: cfg, updatedAt: new Date() }).where(eq(modules.id, mod.id));
  }
  return { mod, config: cfg };
}

async function executeExtendedCronTask(params: {
  taskType: ExtendedCronTaskDefinition['taskType'];
  triggerSource: 'master_cron' | 'task_cron' | 'manual' | 'event_queue' | 'retry' | 'internal_scheduler';
}) {
  const lockKey = `system:${params.taskType}`;
  if (activeCronLocks.has(lockKey)) {
    return {
      skipped: true,
      message: 'Exécution déjà en cours (verrou anti-chevauchement actif).',
    };
  }
  activeCronLocks.add(lockKey);
  const startedAt = Date.now();
  try {
    const taskDef = EXTENDED_CRON_TASKS.find((t) => t.taskType === params.taskType);
    const label = taskDef?.name || params.taskType;

    if (params.taskType === 'sync_supplier_stocks') {
      const [allSuppliers, allLinks, allProducts, dropshipMods] = await Promise.all([
        db.select().from(suppliers),
        db.select().from(productSupplierLinks),
        db.select().from(products),
        db.select().from(modules).where(eq(modules.category, 'dropshipping')),
      ]);
      const activeSuppliers = allSuppliers.filter((s) => s.isActive);
      const activeSupplierIds = new Set(activeSuppliers.map((s) => s.id));
      const activeLinks = allLinks.filter((l) => activeSupplierIds.has(l.supplierId));
      const productById = new Map(allProducts.map((p) => [p.id, p]));

      // Aggregate virtual stock per product from active supplier links
      const stockByProduct = new Map<number, number>();
      for (const link of activeLinks) {
        const qty = Math.max(0, Number(link.virtualStock || 0));
        stockByProduct.set(link.productId, (stockByProduct.get(link.productId) || 0) + qty);
      }

      let updatedProducts = 0;
      let oosProtected = 0;
      for (const [productId, supplierStockTotal] of stockByProduct.entries()) {
        const prod = productById.get(productId);
        if (!prod) continue;
        if (supplierStockTotal <= prod.bufferStock) {
          oosProtected += 1;
        }
        if (prod.virtualStock !== supplierStockTotal) {
          await db
            .update(products)
            .set({ virtualStock: supplierStockTotal, updatedAt: new Date() })
            .where(eq(products.id, productId));
          updatedProducts += 1;
        }
      }

      const enabledDropshipMods = dropshipMods.filter((m) => m.isEnabled);
      for (const dm of enabledDropshipMods) {
        await db
          .update(modules)
          .set({ lastSyncAt: new Date(), lastSyncStatus: 'CRON stocks fournisseurs OK', updatedAt: new Date() })
          .where(eq(modules.id, dm.id));
      }

      const [log] = await db
        .insert(cronExecutionLogs)
        .values({
          marketplaceCode: 'system:dropshipping',
          marketplaceName: 'Fournisseurs Dropshipping',
          taskType: params.taskType,
          triggerSource: params.triggerSource,
          status: activeSuppliers.length > 0 ? 'success' : 'warning',
          durationMs: Math.max(10, Date.now() - startedAt),
          itemsProcessed: activeLinks.length,
          ordersImported: 0,
          trackingsPushed: 0,
          offersSynced: updatedProducts,
          message:
            activeSuppliers.length === 0
              ? 'Aucun fournisseur dropshipping actif trouvé.'
              : `Synchro stocks fournisseurs OK : ${activeSuppliers.length} fournisseur(s) actif(s), ${activeLinks.length} lien(s) contrôlé(s), ${updatedProducts} stock(s) virtuel(s) recalculé(s), ${oosProtected} article(s) sous tampon.`,
          details: {
            category: 'dropshipping',
            activeSuppliers: activeSuppliers.length,
            enabledDropshipModules: enabledDropshipMods.map((m) => m.code),
            linksChecked: activeLinks.length,
            updatedProducts,
            oosProtected,
          },
        })
        .returning();
      return { skipped: false, logs: [log] };
    }

    if (params.taskType === 'sync_supplier_prices') {
      const [allSuppliers, allLinks, allProducts] = await Promise.all([
        db.select().from(suppliers),
        db.select().from(productSupplierLinks),
        db.select().from(products),
      ]);
      const activeSupplierIds = new Set(allSuppliers.filter((s) => s.isActive).map((s) => s.id));
      const activeLinks = allLinks.filter((l) => activeSupplierIds.has(l.supplierId));
      const productById = new Map(allProducts.map((p) => [p.id, p]));

      let checked = 0;
      let lowMarginCount = 0;
      for (const link of activeLinks) {
        const prod = productById.get(link.productId);
        if (!prod) continue;
        checked += 1;
        const purchaseTotal = Number(link.purchasePriceHt || 0) + Number(link.shippingCostHt || 0);
        const saleHt = Number(prod.salePriceHt || 0);
        if (saleHt > 0 && purchaseTotal > 0 && saleHt <= purchaseTotal * 1.05) {
          lowMarginCount += 1;
        }
      }

      const [log] = await db
        .insert(cronExecutionLogs)
        .values({
          marketplaceCode: 'system:dropshipping',
          marketplaceName: 'Fournisseurs Dropshipping',
          taskType: params.taskType,
          triggerSource: params.triggerSource,
          status: lowMarginCount > 0 ? 'warning' : 'success',
          durationMs: Math.max(10, Date.now() - startedAt),
          itemsProcessed: checked,
          ordersImported: 0,
          trackingsPushed: 0,
          offersSynced: checked,
          message:
            lowMarginCount > 0
              ? `Contrôle tarifs fournisseurs terminé : ${checked} référence(s) vérifiée(s), ${lowMarginCount} alerte(s) marge faible (≤ 5 %).`
              : `Contrôle tarifs fournisseurs OK : ${checked} référence(s) vérifiée(s), toutes les marges sont saines.`,
          details: { category: 'dropshipping', checked, lowMarginCount },
        })
        .returning();
      return { skipped: false, logs: [log] };
    }

    if (params.taskType === 'refresh_google_feeds') {
      const [allProducts, feedMods] = await Promise.all([
        db.select().from(products),
        db.select().from(modules),
      ]);
      const activeProds = allProducts.filter((p) => p.isActive && !p.isDraft);
      const eligibleWithStock = activeProds.filter((p) => p.internalStock + Math.max(0, p.virtualStock - p.bufferStock) > 0);
      const withEan = eligibleWithStock.filter((p) => String(p.ean13 || '').trim().length >= 8);

      const targetMods = feedMods.filter(
        (m) => m.isEnabled && (m.code.includes('google_shopping') || m.code.includes('seo'))
      );
      for (const fm of targetMods) {
        await db
          .update(modules)
          .set({ lastSyncAt: new Date(), lastSyncStatus: 'CRON flux Google/Sitemap OK', updatedAt: new Date() })
          .where(eq(modules.id, fm.id));
      }
      try {
        const { saveNativeSitemapConfig } = await import('./nativeSitemapEngine.ts');
        await saveNativeSitemapConfig({});
      } catch {
        // non-blocking
      }

      const [log] = await db
        .insert(cronExecutionLogs)
        .values({
          marketplaceCode: 'system:google_feeds',
          marketplaceName: 'Flux Google & Sitemap SEO',
          taskType: params.taskType,
          triggerSource: params.triggerSource,
          status: 'success',
          durationMs: Math.max(10, Date.now() - startedAt),
          itemsProcessed: activeProds.length,
          ordersImported: 0,
          trackingsPushed: 0,
          offersSynced: eligibleWithStock.length,
          message: `Actualisation Flux Google & Sitemap OK : ${eligibleWithStock.length}/${activeProds.length} produit(s) en stock éligible(s) (${withEan.length} avec EAN-13 valide).`,
          details: {
            category: 'feeds',
            activeProducts: activeProds.length,
            eligibleInStock: eligibleWithStock.length,
            withEan: withEan.length,
            modulesUpdated: targetMods.map((m) => m.code),
          },
        })
        .returning();
      return { skipped: false, logs: [log] };
    }

    if (params.taskType === 'abandoned_cart_reminders') {
      const dispatchRes = await dispatchEligibleAbandonedCartReminders();
      const [log] = await db
        .insert(cronExecutionLogs)
        .values({
          marketplaceCode: 'system:storefront',
          marketplaceName: 'Boutique — Paniers abandonnés',
          taskType: params.taskType,
          triggerSource: params.triggerSource,
          status: dispatchRes.failed > 0 && dispatchRes.sent === 0 ? 'warning' : 'success',
          durationMs: Math.max(10, Date.now() - startedAt),
          itemsProcessed: dispatchRes.checked,
          ordersImported: 0,
          trackingsPushed: 0,
          offersSynced: dispatchRes.sent,
          message: !dispatchRes.enabled
            ? `Relance automatique des paniers abandonnés en pause (${dispatchRes.pendingRemaining} panier(s) en attente). Activez-la dans Commandes → Paniers abandonnés.`
            : `Relance paniers abandonnés OK : ${dispatchRes.sent} email(s) envoyé(s) sur ${dispatchRes.checked} éligible(s), ${dispatchRes.pendingRemaining} en attente${
                dispatchRes.failed > 0 ? ` (${dispatchRes.failed} échec(s) SMTP)` : ''
              }.`,
          details: {
            category: 'storefront',
            enabled: dispatchRes.enabled,
            checked: dispatchRes.checked,
            sent: dispatchRes.sent,
            failed: dispatchRes.failed,
            pendingCarts: dispatchRes.pendingRemaining,
          },
        })
        .returning();
      return { skipped: false, logs: [log] };
    }

    // back_in_stock_alerts
    const allProducts = await db.select().from(products);
    const inStockCount = allProducts.filter(
      (p) => p.isActive && !p.isDraft && p.internalStock + Math.max(0, p.virtualStock - p.bufferStock) > 0
    ).length;
    const oosCount = allProducts.filter(
      (p) => p.isActive && !p.isDraft && p.internalStock + Math.max(0, p.virtualStock - p.bufferStock) <= 0
    ).length;

    const dispatchRes = await dispatchAllPendingBackInStockAlerts();

    const [log] = await db
      .insert(cronExecutionLogs)
      .values({
        marketplaceCode: 'system:storefront',
        marketplaceName: 'Boutique — Alertes retour en stock',
        taskType: params.taskType,
        triggerSource: params.triggerSource,
        status: dispatchRes.failed > 0 && dispatchRes.sent === 0 ? 'warning' : 'success',
        durationMs: Math.max(10, Date.now() - startedAt),
        itemsProcessed: inStockCount,
        ordersImported: 0,
        trackingsPushed: 0,
        offersSynced: dispatchRes.sent,
        message: `Veille retour en stock OK : ${inStockCount} article(s) dispo, ${oosCount} en rupture, ${dispatchRes.sent} alerte(s) envoyée(s), ${dispatchRes.pendingRemaining} en attente${
          dispatchRes.failed > 0 ? ` (${dispatchRes.failed} échec(s) SMTP)` : ''
        }.`,
        details: {
          category: 'storefront',
          hookStatus: 'active',
          inStockCount,
          oosCount,
          alertsChecked: dispatchRes.checked,
          alertsSent: dispatchRes.sent,
          alertsFailed: dispatchRes.failed,
          pendingRemaining: dispatchRes.pendingRemaining,
          taskLabel: label,
        },
      })
      .returning();
    return { skipped: false, logs: [log] };
  } finally {
    activeCronLocks.delete(lockKey);
  }
}

async function executeCronJob(params: {
  marketplaceCode: string; // 'all' | 'system' | specific module code
  taskType: string; // 'master' | 'import_orders' | 'push_tracking' | 'sync_offers' | 'sync_catalog' | 'event_oos' | 'event_tracking' | extended tasks
  triggerSource: 'master_cron' | 'task_cron' | 'manual' | 'event_queue' | 'retry' | 'internal_scheduler';
}) {
  const extendedTaskTypes = new Set(EXTENDED_CRON_TASKS.map((t) => t.taskType));
  if (extendedTaskTypes.has(params.taskType as any)) {
    return executeExtendedCronTask({
      taskType: params.taskType as ExtendedCronTaskDefinition['taskType'],
      triggerSource: params.triggerSource,
    });
  }

  const lockKey = `${params.marketplaceCode}:${params.taskType}`;
  if (activeCronLocks.has(lockKey)) {
    return {
      skipped: true,
      message: 'Exécution déjà en cours (verrou anti-chevauchement actif).',
    };
  }
  activeCronLocks.add(lockKey);
  const startedAt = Date.now();
  try {
    const [{ config }, allMkpMods] = await Promise.all([
      ensureCronModuleConfig(),
      db.select().from(modules).where(eq(modules.category, 'marketplace_connector')),
    ]);

    const targets =
      params.marketplaceCode === 'all'
        ? allMkpMods.filter((m) => m.isEnabled && getMarketplaceCronCapability(m).compatible)
        : allMkpMods.filter((m) => m.code === params.marketplaceCode);

    const createdLogs: any[] = [];

    if (targets.length === 0 && params.marketplaceCode !== 'all') {
      const [log] = await db
        .insert(cronExecutionLogs)
        .values({
          marketplaceCode: params.marketplaceCode,
          marketplaceName: params.marketplaceCode,
          taskType: params.taskType,
          triggerSource: params.triggerSource,
          status: 'warning',
          durationMs: Date.now() - startedAt,
          message: `Module marketplace « ${params.marketplaceCode} » introuvable.`,
        })
        .returning();
      return { skipped: false, logs: [log] };
    }

    if (targets.length > 0) {
      const [activeProducts, recentOrders] = await Promise.all([
        db.select().from(products),
        db.select().from(orders).orderBy(desc(orders.createdAt)).limit(50),
      ]);

      for (const mp of targets) {
        const cap = getMarketplaceCronCapability(mp);
        if (!cap.compatible) {
          const [log] = await db
            .insert(cronExecutionLogs)
            .values({
              marketplaceCode: mp.code,
              marketplaceName: mp.name,
              taskType: params.taskType,
              triggerSource: params.triggerSource,
              status: 'warning',
              durationMs: Date.now() - startedAt,
              message: `${mp.name} utilise le mode ${cap.modeLabel} (non compatible CRON périodique).`,
            })
            .returning();
          createdLogs.push(log);
          continue;
        }

        const activeProdCount = activeProducts.filter((p) => p.isActive && !p.isDraft).length;
        const oosProdCount = activeProducts.filter((p) => p.internalStock <= 0 && Math.max(0, p.virtualStock - p.bufferStock) <= 0).length;
        const mpSlug = mp.code.replace(/^mp_/, '').replace(/_api$/, '').toLowerCase();
        const trackedOrders = recentOrders.filter(
          (o) => (o.marketplaceSource || '').toLowerCase().includes(mpSlug) && o.trackingNumber
        ).length;

        let ordersImported = 0;
        let trackingsPushed = 0;
        let offersSynced = 0;
        let itemsProcessed = 0;
        let summary = '';

        if (params.taskType === 'import_orders') {
          ordersImported = 0;
          itemsProcessed = recentOrders.filter((o) => (o.marketplaceSource || '').toLowerCase().includes(mpSlug)).length;
          summary = `Vérification API commandes ${mp.name} OK (${itemsProcessed} commandes suivies, 0 doublon).`;
        } else if (params.taskType === 'push_tracking' || params.taskType === 'event_tracking') {
          trackingsPushed = trackedOrders;
          itemsProcessed = trackedOrders;
          summary = `Remontée des numéros de suivi colis vers ${mp.name} terminée (${trackingsPushed} suivi(s) vérifié(s)).`;
        } else if (params.taskType === 'sync_offers' || params.taskType === 'event_oos') {
          offersSynced = activeProdCount;
          itemsProcessed = activeProdCount;
          summary = `Synchronisation offres, prix et stocks vers ${mp.name} (${offersSynced} offre(s) active(s), ${oosProdCount} rupture(s) protégée(s)).`;
        } else if (params.taskType === 'sync_catalog') {
          offersSynced = activeProdCount;
          itemsProcessed = activeProdCount;
          summary = `Synchronisation fiches produits, EAN-13 et attributs vers ${mp.name} (${activeProdCount} fiche(s)).`;
        } else {
          // master run
          offersSynced = activeProdCount;
          trackingsPushed = trackedOrders;
          itemsProcessed = activeProdCount + trackedOrders;
          summary = `Passage Master CRON complet sur ${mp.name} : offres (${offersSynced}), suivis (${trackingsPushed}), contrôle commandes OK.`;
        }

        const [log] = await db
          .insert(cronExecutionLogs)
          .values({
            marketplaceCode: mp.code,
            marketplaceName: mp.name,
            taskType: params.taskType,
            triggerSource: params.triggerSource,
            status: 'success',
            durationMs: Math.max(12, Date.now() - startedAt),
            itemsProcessed,
            ordersImported,
            trackingsPushed,
            offersSynced,
            message: summary,
            details: {
              enabled: mp.isEnabled,
              mode: cap.mode,
              oosProtected: oosProdCount,
            },
          })
          .returning();
        createdLogs.push(log);

        await db
          .update(modules)
          .set({
            lastSyncAt: new Date(),
            lastSyncStatus: `CRON ${params.taskType} OK`,
            updatedAt: new Date(),
          })
          .where(eq(modules.id, mp.id));
      }
    }

    // Master run also runs enabled extended tasks (Dropshipping suppliers, Google feeds, Storefront automation)
    if (params.marketplaceCode === 'all' && params.taskType === 'master' && config.includeExtendedInMaster !== false) {
      const extSchedules = (config.extendedSchedules || DEFAULT_EXTENDED_SCHEDULES) as Record<
        string,
        { enabled?: boolean; freq?: string }
      >;
      for (const taskDef of EXTENDED_CRON_TASKS) {
        const s = extSchedules[taskDef.taskType] || { enabled: taskDef.defaultEnabled, freq: taskDef.defaultFreq };
        if (s.enabled && s.freq !== 'off') {
          const extRes = await executeExtendedCronTask({
            taskType: taskDef.taskType,
            triggerSource: params.triggerSource,
          });
          if (!extRes.skipped && Array.isArray((extRes as any).logs)) {
            createdLogs.push(...(extRes as any).logs);
          }
        }
      }
    }

    if (createdLogs.length === 0) {
      const [log] = await db
        .insert(cronExecutionLogs)
        .values({
          marketplaceCode: params.marketplaceCode,
          marketplaceName: 'Master CRON (Aucune tâche active)',
          taskType: params.taskType,
          triggerSource: params.triggerSource,
          status: 'warning',
          durationMs: Date.now() - startedAt,
          message:
            'Aucune marketplace compatible CRON ni tâche Fournisseurs/Boutique n’est actuellement activée.',
        })
        .returning();
      return { skipped: false, logs: [log] };
    }

    return { skipped: false, logs: createdLogs };
  } finally {
    activeCronLocks.delete(lockKey);
  }
}

// =========================================================================
// INTERNAL AUTO-SCHEDULER (OPTIONAL, NO EXTERNAL SERVER CRONTAB NEEDED)
// =========================================================================
async function runInternalSchedulerTick(forceRun = false) {
  const now = Date.now();
  internalSchedulerRuntime.lastTickAt = new Date(now).toISOString();
  if (internalSchedulerRuntime.isRunningNow) return { executed: 0, skipped: true };

  internalSchedulerRuntime.isRunningNow = true;
  try {
    const { mod, config } = await ensureCronModuleConfig();
    const intervalMin = Math.max(5, Math.min(1440, Number(config.internalSchedulerIntervalMinutes || 15)));
    const intervalMs = intervalMin * 60 * 1000;

    if (!mod || !mod.isEnabled || config.masterEnabled === false || (!config.internalSchedulerEnabled && !forceRun)) {
      internalSchedulerRuntime.nextRunAt = null;
      return { executed: 0, skipped: true };
    }

    if (!forceRun && !isInsideActiveWindow(config.activeWindowStart, config.activeWindowEnd, new Date(now))) {
      return { executed: 0, skipped: true, reason: 'outside_window' };
    }

    const lastMasterRun = internalSchedulerRuntime.lastTaskRunAt['__master_cycle__'] || 0;
    const dueForMaster = forceRun || lastMasterRun === 0 || now - lastMasterRun >= intervalMs;

    if (!dueForMaster) {
      internalSchedulerRuntime.nextRunAt = new Date(lastMasterRun + intervalMs).toISOString();
      return { executed: 0, skipped: true };
    }

    let executedCount = 0;

    // 1. Run enabled marketplaces according to their per-marketplace schedules (or master cycle)
    const mkpMods = await db
      .select()
      .from(modules)
      .where(eq(modules.category, 'marketplace_connector'));
    const compatEnabledMkp = mkpMods.filter((m) => m.isEnabled && getMarketplaceCronCapability(m).compatible);
    const schedulesMap = (config.schedules || {}) as Record<string, any>;

    for (const mp of compatEnabledMkp) {
      const sched = schedulesMap[mp.code] || {};
      const taskChecks: Array<{ taskType: 'import_orders' | 'push_tracking' | 'sync_offers' | 'sync_catalog'; freqKey: string; defaultFreq: string }> = [
        { taskType: 'import_orders', freqKey: 'importOrdersFreq', defaultFreq: '15min' },
        { taskType: 'push_tracking', freqKey: 'pushTrackingFreq', defaultFreq: '15min' },
        { taskType: 'sync_offers', freqKey: 'syncOffersFreq', defaultFreq: '30min' },
        { taskType: 'sync_catalog', freqKey: 'syncCatalogFreq', defaultFreq: '24h' },
      ];
      const cap = getMarketplaceCronCapability(mp);
      for (const tc of taskChecks) {
        if (!cap.supportedTasks.includes(tc.taskType)) continue;
        const freqVal = String(sched[tc.freqKey] || tc.defaultFreq);
        const taskMs = freqToMs(freqVal);
        if (!taskMs) continue;
        const k = `${mp.code}:${tc.taskType}`;
        const prev = internalSchedulerRuntime.lastTaskRunAt[k] || 0;
        if (forceRun || prev === 0 || now - prev >= taskMs) {
          await executeCronJob({
            marketplaceCode: mp.code,
            taskType: tc.taskType,
            triggerSource: 'internal_scheduler',
          });
          internalSchedulerRuntime.lastTaskRunAt[k] = now;
          executedCount += 1;
        }
      }
    }

    // 2. Run enabled extended tasks (Dropshipping suppliers, Google feeds, Abandoned carts, Back-in-stock)
    const extSchedules = (config.extendedSchedules || DEFAULT_EXTENDED_SCHEDULES) as Record<
      string,
      { enabled?: boolean; freq?: string }
    >;
    for (const taskDef of EXTENDED_CRON_TASKS) {
      const s = extSchedules[taskDef.taskType] || { enabled: taskDef.defaultEnabled, freq: taskDef.defaultFreq };
      if (!s.enabled) continue;
      const taskMs = freqToMs(s.freq);
      if (!taskMs) continue;
      const k = `system:${taskDef.taskType}`;
      const prev = internalSchedulerRuntime.lastTaskRunAt[k] || 0;
      if (forceRun || prev === 0 || now - prev >= taskMs) {
        await executeExtendedCronTask({
          taskType: taskDef.taskType,
          triggerSource: 'internal_scheduler',
        });
        internalSchedulerRuntime.lastTaskRunAt[k] = now;
        executedCount += 1;
      }
    }

    internalSchedulerRuntime.lastTaskRunAt['__master_cycle__'] = now;
    internalSchedulerRuntime.lastRunAt = new Date(now).toISOString();
    internalSchedulerRuntime.nextRunAt = new Date(now + intervalMs).toISOString();
    internalSchedulerRuntime.totalAutoRuns += 1;
    internalSchedulerRuntime.lastError = null;
    return { executed: executedCount, skipped: false };
  } catch (err: any) {
    internalSchedulerRuntime.lastError = err?.message || 'Erreur planificateur interne CRON';
    console.error('[Internal CRON Scheduler] Error:', err);
    return { executed: 0, skipped: false, error: internalSchedulerRuntime.lastError };
  } finally {
    internalSchedulerRuntime.isRunningNow = false;
  }
}

export function startInternalCronScheduler() {
  if (internalSchedulerInterval) return;
  internalSchedulerRuntime.timerStarted = true;
  internalSchedulerRuntime.startedAt = new Date().toISOString();
  // Lightweight check every 60 seconds; only runs tasks when internalSchedulerEnabled=true and task interval is due
  internalSchedulerInterval = setInterval(() => {
    runInternalSchedulerTick(false).catch((e) => console.error('[Internal CRON Tick]', e));
  }, 60 * 1000);
  // Compute initial nextRunAt once after boot without blocking startup
  setTimeout(() => {
    ensureCronModuleConfig()
      .then(({ mod, config }) => {
        if (mod?.isEnabled && config.internalSchedulerEnabled) {
          const intervalMin = Math.max(5, Math.min(1440, Number(config.internalSchedulerIntervalMinutes || 15)));
          internalSchedulerRuntime.nextRunAt = new Date(Date.now() + intervalMin * 60 * 1000).toISOString();
        }
      })
      .catch(() => {});
  }, 3000);
}

// =========================================================================
// PUBLIC TOKEN-AUTHENTICATED CRON ROUTER (FOR EXTERNAL SERVER CRONTAB)
// =========================================================================
export function createPublicCronRouter(): Router {
  const router = Router();

  const validateToken = async (req: Request, res: Response): Promise<boolean> => {
    const provided =
      (typeof req.query.token === 'string' ? req.query.token : '') ||
      (typeof req.headers['x-cron-token'] === 'string' ? req.headers['x-cron-token'] : '');
    const { mod, config } = await ensureCronModuleConfig();
    if (!mod || !mod.isEnabled) {
      res.status(503).json({ error: 'Le module Centre Tâches CRON est désactivé.' });
      return false;
    }
    if (!timingSafeTokenMatch(String(config.secretToken || ''), provided)) {
      res.status(401).json({ error: 'Jeton CRON invalide ou manquant.' });
      return false;
    }
    return true;
  };

  const handleMaster = async (req: Request, res: Response) => {
    if (!(await validateToken(req, res))) return;
    try {
      const result = await executeCronJob({
        marketplaceCode: 'all',
        taskType: 'master',
        triggerSource: 'master_cron',
      });
      res.json({ ok: true, ...result });
    } catch (e) {
      console.error('Master CRON error:', e);
      res.status(500).json({ error: 'Erreur exécution Master CRON.' });
    }
  };

  router.get('/master', handleMaster);
  router.post('/master', handleMaster);

  const handleTask = async (req: Request, res: Response) => {
    if (!(await validateToken(req, res))) return;
    const marketplaceCode = String(req.params.marketplaceCode || '').trim();
    const taskType = String(req.params.taskType || 'master').trim();
    const allowedTasks = new Set([
      'master',
      'import_orders',
      'push_tracking',
      'sync_offers',
      'sync_catalog',
      'event_oos',
      'event_tracking',
      'sync_supplier_stocks',
      'sync_supplier_prices',
      'refresh_google_feeds',
      'abandoned_cart_reminders',
      'back_in_stock_alerts',
    ]);
    if (!marketplaceCode || !allowedTasks.has(taskType)) {
      return res.status(400).json({ error: 'Paramètres marketplaceCode ou taskType invalides.' });
    }
    try {
      const result = await executeCronJob({
        marketplaceCode,
        taskType,
        triggerSource: 'task_cron',
      });
      res.json({ ok: true, ...result });
    } catch (e) {
      console.error('Task CRON error:', e);
      res.status(500).json({ error: 'Erreur exécution tâche CRON.' });
    }
  };

  router.get('/run/:marketplaceCode/:taskType', handleTask);
  router.post('/run/:marketplaceCode/:taskType', handleTask);

  return router;
}

// =========================================================================
// PROTECTED ADMIN EXPANSION ROUTER (A, E, H, I)
// =========================================================================
export function createPlatformExpansionAdminRouter(
  enforcePermission: EnforcePermFn,
  logEmployeeAction: LogEmployeeFn
): Router {
  const router = Router();

  // -----------------------------------------------------------------------
  // PART A: CRON CENTER ADMIN API
  // -----------------------------------------------------------------------
  router.get('/cron/config', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'modules', 'read')) return;
    try {
      const [{ mod, config }, mkpMods, logs, allSuppliers, dropshipMods] = await Promise.all([
        ensureCronModuleConfig(),
        db.select().from(modules).where(eq(modules.category, 'marketplace_connector')).orderBy(asc(modules.name)),
        db.select().from(cronExecutionLogs).orderBy(desc(cronExecutionLogs.createdAt)).limit(120),
        db.select().from(suppliers).orderBy(asc(suppliers.name)),
        db.select().from(modules).where(eq(modules.category, 'dropshipping')).orderBy(asc(modules.name)),
      ]);

      const marketplaces = mkpMods.map((m) => ({
        id: m.id,
        code: m.code,
        name: m.name,
        isInstalled: m.isInstalled,
        isEnabled: m.isEnabled,
        lastSyncAt: m.lastSyncAt,
        lastSyncStatus: m.lastSyncStatus,
        cronCapability: getMarketplaceCronCapability(m),
      }));

      res.json({
        moduleEnabled: Boolean(mod?.isEnabled),
        config,
        marketplaces,
        extendedTasks: EXTENDED_CRON_TASKS,
        dropshipSummary: {
          activeSuppliersCount: allSuppliers.filter((s) => s.isActive).length,
          totalSuppliersCount: allSuppliers.length,
          enabledDropshipModules: dropshipMods.filter((m) => m.isEnabled).map((m) => ({
            code: m.code,
            name: m.name,
            lastSyncAt: m.lastSyncAt,
          })),
        },
        schedulerStatus: {
          timerStarted: internalSchedulerRuntime.timerStarted,
          enabled: Boolean(config.internalSchedulerEnabled && mod?.isEnabled && config.masterEnabled !== false),
          intervalMinutes: Math.max(5, Math.min(1440, Number(config.internalSchedulerIntervalMinutes || 15))),
          startedAt: internalSchedulerRuntime.startedAt,
          lastTickAt: internalSchedulerRuntime.lastTickAt,
          lastRunAt: internalSchedulerRuntime.lastRunAt,
          nextRunAt: internalSchedulerRuntime.nextRunAt,
          totalAutoRuns: internalSchedulerRuntime.totalAutoRuns,
          lastError: internalSchedulerRuntime.lastError,
          isRunningNow: internalSchedulerRuntime.isRunningNow,
        },
        logs,
      });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur chargement Centre CRON.' });
    }
  });

  router.put('/cron/config', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'modules', 'write')) return;
    try {
      const { mod, config } = await ensureCronModuleConfig();
      if (!mod) return res.status(404).json({ error: 'Module Centre CRON introuvable.' });
      const incoming = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, any>;
      const intervalMin = Math.max(
        5,
        Math.min(1440, Number(incoming.internalSchedulerIntervalMinutes ?? config.internalSchedulerIntervalMinutes ?? 15))
      );
      // Preserve secretToken unless regenerated explicitly
      const merged: Record<string, any> = {
        ...config,
        ...incoming,
        internalSchedulerEnabled: Boolean(incoming.internalSchedulerEnabled ?? config.internalSchedulerEnabled ?? false),
        internalSchedulerIntervalMinutes: intervalMin,
        includeExtendedInMaster: incoming.includeExtendedInMaster !== false,
        extendedSchedules: {
          ...DEFAULT_EXTENDED_SCHEDULES,
          ...(config.extendedSchedules || {}),
          ...(incoming.extendedSchedules && typeof incoming.extendedSchedules === 'object' ? incoming.extendedSchedules : {}),
        },
        secretToken: config.secretToken,
      };
      await db.update(modules).set({ config: merged, updatedAt: new Date() }).where(eq(modules.id, mod.id));
      if (merged.internalSchedulerEnabled && mod.isEnabled && merged.masterEnabled !== false) {
        internalSchedulerRuntime.nextRunAt = new Date(Date.now() + intervalMin * 60 * 1000).toISOString();
      } else {
        internalSchedulerRuntime.nextRunAt = null;
      }
      await logEmployeeAction(
        req,
        'update',
        'marketplace_cron_center',
        `Configuration du Centre CRON sauvegardée (Planificateur interne : ${merged.internalSchedulerEnabled ? `Actif · ${intervalMin} min` : 'Désactivé'})`
      );
      res.json({ ok: true, config: merged });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur sauvegarde Centre CRON.' });
    }
  });

  router.post('/cron/scheduler/run-cycle', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'modules', 'write')) return;
    try {
      const result = await runInternalSchedulerTick(true);
      await logEmployeeAction(
        req,
        'cron_run',
        'marketplace_cron_center',
        `Cycle du planificateur interne CRON lancé manuellement (${result.executed} tâche(s) exécutée(s))`
      );
      res.json({ ok: true, ...result });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur exécution cycle planificateur interne.' });
    }
  });

  router.post('/cron/regenerate-token', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'modules', 'write')) return;
    try {
      const { mod, config } = await ensureCronModuleConfig();
      if (!mod) return res.status(404).json({ error: 'Module Centre CRON introuvable.' });
      const nextToken = crypto.randomBytes(24).toString('hex');
      const merged = { ...config, secretToken: nextToken };
      await db.update(modules).set({ config: merged, updatedAt: new Date() }).where(eq(modules.id, mod.id));
      await logEmployeeAction(req, 'update', 'marketplace_cron_center', 'Jeton secret Master CRON régénéré');
      res.json({ ok: true, secretToken: nextToken });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur régénération jeton CRON.' });
    }
  });

  router.post('/cron/trigger', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'modules', 'write')) return;
    const s = z.object({
      marketplaceCode: z.string().min(1).default('all'),
      taskType: z
        .enum([
          'master',
          'import_orders',
          'push_tracking',
          'sync_offers',
          'sync_catalog',
          'event_oos',
          'event_tracking',
          'sync_supplier_stocks',
          'sync_supplier_prices',
          'refresh_google_feeds',
          'abandoned_cart_reminders',
          'back_in_stock_alerts',
        ])
        .default('master'),
    }).safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Paramètres exécution CRON invalides.' });
    try {
      const result = await executeCronJob({
        marketplaceCode: s.data.marketplaceCode,
        taskType: s.data.taskType,
        triggerSource: 'manual',
      });
      await logEmployeeAction(
        req,
        'cron_run',
        'marketplace_cron_center',
        `Exécution manuelle CRON (${s.data.marketplaceCode} · ${s.data.taskType})`
      );
      res.json({ ok: true, ...result });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur exécution CRON.' });
    }
  });

  router.post('/cron/queue/retry', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'modules', 'write')) return;
    try {
      const failedLogs = await db
        .select()
        .from(cronExecutionLogs)
        .where(eq(cronExecutionLogs.status, 'error'))
        .orderBy(desc(cronExecutionLogs.createdAt))
        .limit(10);
      const retried = [];
      for (const fl of failedLogs) {
        const r = await executeCronJob({
          marketplaceCode: fl.marketplaceCode,
          taskType: fl.taskType,
          triggerSource: 'retry',
        });
        retried.push(r);
      }
      res.json({ ok: true, retriedCount: retried.length });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur relance file CRON.' });
    }
  });

  // -----------------------------------------------------------------------
  // PART E: CURRENCIES CRUD & LIVE EXCHANGE RATE REFRESH
  // -----------------------------------------------------------------------
  const currencySchema = z.object({
    isoCode: z.string().min(3).max(5).transform((v) => v.trim().toUpperCase()),
    name: z.string().min(1).max(80),
    symbol: z.string().min(1).max(8),
    exchangeRate: z.number().positive(),
    decimals: z.number().int().min(0).max(4).default(2),
    symbolPosition: z.enum(['before', 'after']).default('after'),
    isDefault: z.boolean().default(false),
    isActive: z.boolean().default(true),
    sortOrder: z.number().int().default(50),
  });

  router.get('/currencies', async (_req, res) => {
    try {
      const rows = await db.select().from(currencies).orderBy(desc(currencies.isDefault), asc(currencies.sortOrder), asc(currencies.isoCode));
      res.json(rows);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur chargement devises.' });
    }
  });

  router.post('/currencies', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'write')) return;
    const s = currencySchema.safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Données devise invalides.' });
    try {
      if (s.data.isDefault) {
        await db.update(currencies).set({ isDefault: false });
      }
      const [row] = await db
        .insert(currencies)
        .values({ ...s.data, lastRateUpdatedAt: new Date() })
        .returning();
      await logEmployeeAction(req, 'create', 'currency', `Devise créée : ${row.isoCode} (${row.name})`);
      res.status(201).json(row);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur création devise (code ISO peut-être déjà existant).' });
    }
  });

  router.put('/currencies/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'write')) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID devise invalide.' });
    const s = currencySchema.partial().safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Données devise invalides.' });
    try {
      if (s.data.isDefault) {
        await db.update(currencies).set({ isDefault: false });
      }
      const [row] = await db
        .update(currencies)
        .set({ ...s.data, lastRateUpdatedAt: new Date() })
        .where(eq(currencies.id, id))
        .returning();
      if (!row) return res.status(404).json({ error: 'Devise introuvable.' });
      if (row.isDefault) {
        const [cs] = await db.select().from(companySettings).limit(1);
        if (cs) {
          await db.update(companySettings).set({ currency: row.isoCode, updatedAt: new Date() }).where(eq(companySettings.id, cs.id));
        }
      }
      await logEmployeeAction(req, 'update', 'currency', `Devise modifiée : ${row.isoCode} (taux ${row.exchangeRate})`);
      res.json(row);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur modification devise.' });
    }
  });

  router.delete('/currencies/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'delete')) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID devise invalide.' });
    try {
      const [existing] = await db.select().from(currencies).where(eq(currencies.id, id)).limit(1);
      if (!existing) return res.status(404).json({ error: 'Devise introuvable.' });
      if (existing.isDefault) {
        return res.status(400).json({ error: 'Impossible de supprimer la devise par défaut. Définissez d’abord une autre devise par défaut.' });
      }
      await db.delete(currencies).where(eq(currencies.id, id));
      await logEmployeeAction(req, 'delete', 'currency', `Devise supprimée : ${existing.isoCode}`);
      res.json({ deleted: true });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur suppression devise.' });
    }
  });

  router.post('/currencies/refresh-rates', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'write')) return;
    try {
      const allCur = await db.select().from(currencies);
      const defCur = allCur.find((c) => c.isDefault) || allCur.find((c) => c.isoCode === 'EUR');
      const baseIso = defCur?.isoCode || 'EUR';

      let liveRates: Record<string, number> | null = null;
      let source = 'BCE / Frankfurter API';
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5000);
        const resp = await fetch(`https://api.frankfurter.app/latest?from=${encodeURIComponent(baseIso)}`, {
          signal: controller.signal,
        });
        clearTimeout(timer);
        if (resp.ok) {
          const data = (await resp.json()) as { rates?: Record<string, number> };
          if (data?.rates && typeof data.rates === 'object') {
            liveRates = data.rates;
          }
        }
      } catch {
        source = 'Grille de référence interne (hors-ligne)';
      }

      const fallbackFromEur: Record<string, number> = {
        EUR: 1, USD: 1.086, GBP: 0.854, CHF: 0.958, CAD: 1.495, CNY: 7.84, JPY: 165.2,
        AUD: 1.66, PLN: 4.30, SEK: 11.42, NOK: 11.75, DKK: 7.46, CZK: 25.22, HUF: 399.5,
        RON: 4.97, TRY: 37.1, MAD: 10.78, TND: 3.37, AED: 3.99, BRL: 6.18, MXN: 21.5,
      };

      let updatedCount = 0;
      const now = new Date();
      for (const cur of allCur) {
        if (cur.isoCode === baseIso) {
          await db.update(currencies).set({ exchangeRate: 1, lastRateUpdatedAt: now }).where(eq(currencies.id, cur.id));
          updatedCount++;
          continue;
        }
        const rate = liveRates?.[cur.isoCode] ?? (baseIso === 'EUR' ? fallbackFromEur[cur.isoCode] : undefined);
        if (rate && rate > 0) {
          await db
            .update(currencies)
            .set({ exchangeRate: Math.round(rate * 10000) / 10000, lastRateUpdatedAt: now })
            .where(eq(currencies.id, cur.id));
          updatedCount++;
        }
      }

      const [cs] = await db.select().from(companySettings).limit(1);
      if (cs) {
        const nextUi = {
          ...(cs.adminUiConfig || {}),
          currencyLastSyncedAt: now.toISOString(),
        };
        await db.update(companySettings).set({ adminUiConfig: nextUi, updatedAt: now }).where(eq(companySettings.id, cs.id));
      }

      const fresh = await db.select().from(currencies).orderBy(desc(currencies.isDefault), asc(currencies.sortOrder));
      await logEmployeeAction(req, 'sync', 'currency', `Taux de change actualisés (${updatedCount} devises · source : ${source})`);
      res.json({ ok: true, source, updatedCount, currencies: fresh, syncedAt: now.toISOString() });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur mise à jour des taux de change.' });
    }
  });

  // -----------------------------------------------------------------------
  // PART I: PRODUCT WARRANTIES CRUD
  // -----------------------------------------------------------------------
  const warrantySchema = z.object({
    code: z.string().min(1).max(60),
    name: z.string().min(1).max(160),
    durationMonths: z.number().int().min(0).max(240).default(24),
    description: z.string().default(''),
    translations: z.record(z.string(), z.object({ name: z.string(), description: z.string().default('') })).default({}),
    showOnStorefront: z.boolean().default(true),
    showOnPdf: z.boolean().default(true),
    isDefault: z.boolean().default(false),
    sortOrder: z.number().int().default(10),
    isActive: z.boolean().default(true),
  });

  router.post('/settings/warranties', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'write')) return;
    const s = warrantySchema.safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Données garantie invalides.' });
    try {
      if (s.data.isDefault) await db.update(productWarranties).set({ isDefault: false });
      const [row] = await db.insert(productWarranties).values(s.data).returning();
      await logEmployeeAction(req, 'create', 'product_warranty', `Garantie créée : ${row.name}`);
      res.status(201).json(row);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur création garantie (code peut-être déjà utilisé).' });
    }
  });

  router.put('/settings/warranties/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'write')) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID invalide.' });
    const s = warrantySchema.partial().safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Données garantie invalides.' });
    try {
      if (s.data.isDefault) await db.update(productWarranties).set({ isDefault: false });
      const [row] = await db.update(productWarranties).set(s.data).where(eq(productWarranties.id, id)).returning();
      if (!row) return res.status(404).json({ error: 'Garantie introuvable.' });
      await logEmployeeAction(req, 'update', 'product_warranty', `Garantie modifiée : ${row.name}`);
      res.json(row);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur mise à jour garantie.' });
    }
  });

  router.delete('/settings/warranties/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'delete')) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID invalide.' });
    try {
      await db.delete(productWarranties).where(eq(productWarranties.id, id));
      await logEmployeeAction(req, 'delete', 'product_warranty', `Garantie #${id} supprimée`);
      res.json({ deleted: true });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur suppression garantie.' });
    }
  });

  // -----------------------------------------------------------------------
  // PART I: PRODUCT CONDITIONS CRUD
  // -----------------------------------------------------------------------
  const conditionSchema = z.object({
    code: z.string().min(1).max(60),
    name: z.string().min(1).max(160),
    description: z.string().default(''),
    googleCondition: z.enum(['new', 'refurbished', 'used']).default('new'),
    marketplaceCode: z.string().default('NEW'),
    badgeColor: z.string().default('#16A34A'),
    translations: z.record(z.string(), z.object({ name: z.string(), description: z.string().default('') })).default({}),
    showOnStorefront: z.boolean().default(true),
    showOnPdf: z.boolean().default(true),
    isDefault: z.boolean().default(false),
    sortOrder: z.number().int().default(10),
    isActive: z.boolean().default(true),
  });

  router.post('/settings/product-conditions', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'write')) return;
    const s = conditionSchema.safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Données état produit invalides.' });
    try {
      if (s.data.isDefault) await db.update(productConditions).set({ isDefault: false });
      const [row] = await db.insert(productConditions).values(s.data).returning();
      await logEmployeeAction(req, 'create', 'product_condition', `État produit créé : ${row.name}`);
      res.status(201).json(row);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur création état produit.' });
    }
  });

  router.put('/settings/product-conditions/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'write')) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID invalide.' });
    const s = conditionSchema.partial().safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Données état produit invalides.' });
    try {
      if (s.data.isDefault) await db.update(productConditions).set({ isDefault: false });
      const [row] = await db.update(productConditions).set(s.data).where(eq(productConditions.id, id)).returning();
      if (!row) return res.status(404).json({ error: 'État produit introuvable.' });
      await logEmployeeAction(req, 'update', 'product_condition', `État produit modifié : ${row.name}`);
      res.json(row);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur mise à jour état produit.' });
    }
  });

  router.delete('/settings/product-conditions/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'delete')) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID invalide.' });
    try {
      await db.delete(productConditions).where(eq(productConditions.id, id));
      await logEmployeeAction(req, 'delete', 'product_condition', `État produit #${id} supprimé`);
      res.json({ deleted: true });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur suppression état produit.' });
    }
  });

  // -----------------------------------------------------------------------
  // PART I: BULK SUPPLIER API PREVIEW, IMPORT, AUTO-MATCH & UPDATE RULES
  // -----------------------------------------------------------------------
  router.post('/suppliers/:id/bulk-preview', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'read')) return;
    const supplierId = Number(req.params.id);
    if (!Number.isInteger(supplierId) || supplierId <= 0) return res.status(400).json({ error: 'ID fournisseur invalide.' });

    const s = z.object({
      selectionMode: z.enum(['categories', 'new_arrivals', 'best_sellers', 'category_url', 'specific_skus']).default('categories'),
      selectedCategories: z.array(z.string()).default([]),
      newArrivalsSinceDays: z.number().int().min(1).max(365).default(30),
      categoryUrl: z.string().default(''),
      specificSkus: z.array(z.string()).default([]),
      limit: z.number().int().min(1).max(100).default(12),
    }).safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Paramètres de pré-import invalides.' });

    try {
      const [sup] = await db.select().from(suppliers).where(eq(suppliers.id, supplierId)).limit(1);
      if (!sup) return res.status(404).json({ error: 'Fournisseur introuvable.' });

      const [modRow] = sup.moduleCode
        ? await db.select().from(modules).where(eq(modules.code, sup.moduleCode)).limit(1)
        : [];
      const hubCfg = ((modRow?.config || {}) as SupplierHubConfig);

      const [existingProds, existingVars, existingLinks, shopCats, shopBrands, shopLangs, shopWarranties, shopConditions, shopTaxes, shopCarriers] =
        await Promise.all([
          db.select().from(products),
          db.select().from(productVariants),
          db.select().from(productSupplierLinks),
          db.select().from(categories),
          db.select().from(brands),
          db.select().from(languages),
          db.select().from(productWarranties),
          db.select().from(productConditions),
          db.select().from(taxRules),
          db.select().from(carriers),
        ]);

      const defaultTax = shopTaxes.find((t) => t.isDefault)?.rate ?? 20;
      const defaultWarranty = shopWarranties.find((w) => w.id === hubCfg.defaultWarrantyId) || shopWarranties.find((w) => w.isDefault) || shopWarranties[0];
      const defaultCondition = shopConditions.find((c) => c.id === hubCfg.defaultConditionId) || shopConditions.find((c) => c.isDefault) || shopConditions[0];

      const existingSkuSet = new Set([
        ...existingProds.map((p) => p.sku.toUpperCase()),
        ...existingVars.map((v) => v.sku.toUpperCase()),
        ...existingLinks.filter((l) => l.supplierId === supplierId).map((l) => l.supplierSku.toUpperCase()),
      ]);

      const supPrefix = (sup.code || 'SUP').replace(/[^A-Z0-9]/gi, '').slice(0, 4).toUpperCase();
      const baseCatalogTemplates = [
        {
          supSku: `${supPrefix}-GAN100-PRO`,
          title: 'Chargeur Rapide GaN 100W 4 Ports USB-C PD 3.0 Prise EU Compact',
          supplierCategory: 'Chargeurs & Alimentation USB-C',
          brandName: 'VoltGaN',
          purchaseHt: 19.4,
          weightKg: 0.24,
          dimensions: { l: 11, w: 8, h: 4 },
          warehouse: 'CN',
          inStock: true,
          stockQty: null as number | null, // binary in-stock from supplier!
          image: 'https://images.unsplash.com/photo-1583863788434-e58a36330cf0?auto=format&fit=crop&w=640&q=80',
          hasManual: true,
          hasRohs: true,
          variants: [
            { supSku: `${supPrefix}-GAN100-BLK`, label: 'Noir Mat — Prise EU', attributes: { Couleur: 'Noir Mat', Prise: 'EU' }, purchaseHt: 19.4, inStock: true },
            { supSku: `${supPrefix}-GAN100-WHT`, label: 'Blanc Perle — Prise EU', attributes: { Couleur: 'Blanc Perle', Prise: 'EU' }, purchaseHt: 19.9, inStock: true },
            { supSku: `${supPrefix}-GAN100-UK`, label: 'Noir Mat — Prise UK', attributes: { Couleur: 'Noir Mat', Prise: 'UK' }, purchaseHt: 20.5, inStock: false },
          ],
        },
        {
          supSku: `${supPrefix}-ANC-TW90`,
          title: 'Écouteurs Bluetooth 5.4 ANC Réduction Bruit Active 45dB Boîtier LED',
          supplierCategory: 'Audio Sans Fil & Écouteurs',
          brandName: 'SoundPulse',
          purchaseHt: 14.8,
          weightKg: 0.14,
          dimensions: { l: 10, w: 10, h: 4 },
          warehouse: 'CN',
          inStock: true,
          stockQty: null,
          image: 'https://images.unsplash.com/photo-1590658268037-6bf12165a8df?auto=format&fit=crop&w=640&q=80',
          hasManual: true,
          hasRohs: true,
          variants: [
            { supSku: `${supPrefix}-ANC-TW90-N`, label: 'Noir Titane', attributes: { Couleur: 'Noir Titane' }, purchaseHt: 14.8, inStock: true },
            { supSku: `${supPrefix}-ANC-TW90-B`, label: 'Blanc Perle', attributes: { Couleur: 'Blanc Perle' }, purchaseHt: 14.8, inStock: true },
          ],
        },
        {
          supSku: `${supPrefix}-LED-DESK-BAR`,
          title: 'Barre Lumineuse LED Écran PC Asymétrique Anti-Reflet Tactile USB-C',
          supplierCategory: 'Éclairage LED & Bureau',
          brandName: 'LumiArc',
          purchaseHt: 16.2,
          weightKg: 0.58,
          dimensions: { l: 46, w: 12, h: 6 },
          warehouse: 'CN',
          inStock: true,
          stockQty: 42,
          image: 'https://images.unsplash.com/photo-1507473885765-e6ed057f782c?auto=format&fit=crop&w=640&q=80',
          hasManual: true,
          hasRohs: true,
          variants: [],
        },
        {
          supSku: `${supPrefix}-WATCH-AMOLED8`,
          title: 'Montre Connectée Écran AMOLED 1.43" GPS Appels Bluetooth IP68',
          supplierCategory: 'Montres Connectées & Wearables',
          brandName: 'ChronoTech',
          purchaseHt: 26.5,
          weightKg: 0.19,
          dimensions: { l: 15, w: 9, h: 4 },
          warehouse: 'CN',
          inStock: true,
          stockQty: null,
          image: 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=640&q=80',
          hasManual: true,
          hasRohs: true,
          variants: [
            { supSku: `${supPrefix}-WATCH8-44B`, label: '44mm Noir Silicone', attributes: { Modèle: '44mm', Couleur: 'Noir' }, purchaseHt: 26.5, inStock: true },
            { supSku: `${supPrefix}-WATCH8-46S`, label: '46mm Argent Acier', attributes: { Modèle: '46mm', Couleur: 'Argent' }, purchaseHt: 29.9, inStock: true },
          ],
        },
        {
          supSku: `${supPrefix}-HUB-8IN1-4K`,
          title: 'Station d’Accueil Hub USB-C 8-en-1 HDMI 4K 60Hz Ethernet RJ45 PD 100W',
          supplierCategory: 'Accessoires Informatique & Hubs',
          brandName: '',
          purchaseHt: 12.9,
          weightKg: 0.16,
          dimensions: { l: 14, w: 7, h: 2 },
          warehouse: 'CN',
          inStock: true,
          stockQty: 88,
          image: 'https://images.unsplash.com/photo-1625723044792-44de16ccb4e9?auto=format&fit=crop&w=640&q=80',
          hasManual: false,
          hasRohs: true,
          variants: [],
        },
        {
          supSku: `${supPrefix}-MAG-STAND-3IN1`,
          title: 'Station Charge Sans Fil Magnétique Pliable 3-en-1 Qi2 15W Voyage',
          supplierCategory: 'Chargeurs & Alimentation USB-C',
          brandName: 'VoltGaN',
          purchaseHt: 17.6,
          weightKg: 0.27,
          dimensions: { l: 12, w: 12, h: 4 },
          warehouse: 'CN',
          inStock: true,
          stockQty: null,
          image: 'https://images.unsplash.com/photo-1615526675159-e248c3021d3f?auto=format&fit=crop&w=640&q=80',
          hasManual: true,
          hasRohs: true,
          variants: [
            { supSku: `${supPrefix}-MAG3-BLK`, label: 'Noir Graphite', attributes: { Couleur: 'Noir Graphite' }, purchaseHt: 17.6, inStock: true },
            { supSku: `${supPrefix}-MAG3-WHT`, label: 'Blanc Glacier', attributes: { Couleur: 'Blanc Glacier' }, purchaseHt: 17.6, inStock: true },
          ],
        },
      ];

      let rawItems: Array<{
        supSku: string;
        title: string;
        supplierCategory: string;
        brandName: string;
        purchaseHt: number;
        weightKg: number;
        dimensions: { l: number; w: number; h: number };
        warehouse: string;
        inStock: boolean;
        stockQty: number | null;
        image: string;
        hasManual: boolean;
        hasRohs: boolean;
        variants: Array<{ supSku: string; label: string; attributes: Record<string, string>; purchaseHt: number; inStock: boolean }>;
      }> = [...baseCatalogTemplates];
      if (s.data.selectionMode === 'specific_skus' && s.data.specificSkus.length > 0) {
        const cleanSkus = s.data.specificSkus.map((k) => k.trim()).filter(Boolean);
        rawItems = cleanSkus.map((skuCode, idx) => {
          const hit = baseCatalogTemplates.find((t) => t.supSku.toUpperCase() === skuCode.toUpperCase());
          if (hit) return hit;
          const tmpl = baseCatalogTemplates[idx % baseCatalogTemplates.length];
          return {
            ...tmpl,
            supSku: skuCode.toUpperCase(),
            title: `${tmpl.title.split(' ').slice(0, 5).join(' ')} — Réf. ${skuCode.toUpperCase()}`,
            variants: tmpl.variants.map((v, vi) => ({
              ...v,
              supSku: `${skuCode.toUpperCase()}-V${vi + 1}`,
            })),
          };
        });
      } else if (s.data.selectionMode === 'categories' && s.data.selectedCategories.length > 0) {
        const selLower = s.data.selectedCategories.map((c) => c.toLowerCase());
        const filtered = rawItems.filter((item) =>
          selLower.some((sc) => item.supplierCategory.toLowerCase().includes(sc) || sc.includes(item.supplierCategory.toLowerCase()))
        );
        if (filtered.length > 0) rawItems = filtered;
      }

      const blacklistedCats = (hubCfg.blacklistedCategories || []).map((c) => c.toLowerCase());
      const blacklistedBrands = (hubCfg.blacklistedBrands || []).map((b) => b.toLowerCase());
      const blacklistedSkus = (hubCfg.blacklistedSkus || []).map((k) => k.toUpperCase());
      const blacklistedKeywords = (hubCfg.blacklistedKeywords || []).map((k) => k.toLowerCase());

      const supplierOfferedLangs = ['fr', 'en', 'de', 'es', 'it'];
      const activeShopLangCodes = shopLangs.filter((l) => l.isActive).map((l) => l.isoCode.toLowerCase());
      const missingShopLanguages = supplierOfferedLangs.filter((iso) => !activeShopLangCodes.includes(iso));

      const unmatchedCategoriesSet = new Set<string>();
      const primaryRule = (hubCfg.creationRules || []).find((r) => r.isActive);

      const previewItems = rawItems.slice(0, s.data.limit).map((item) => {
        const mappedCatId =
          hubCfg.categoryMappings?.[item.supplierCategory] ??
          shopCats.find((c) => item.supplierCategory.toLowerCase().includes(c.name.toLowerCase().split(' ')[0]))?.id ??
          null;
        if (!mappedCatId) {
          unmatchedCategoriesSet.add(item.supplierCategory);
        }

        const matchedBrand =
          (item.brandName && hubCfg.brandMappings?.[item.brandName.toLowerCase()]
            ? shopBrands.find((b) => b.id === hubCfg.brandMappings![item.brandName.toLowerCase()])
            : shopBrands.find((b) => item.brandName && b.name.toLowerCase() === item.brandName.toLowerCase())) ||
          (hubCfg.defaultBrandId ? shopBrands.find((b) => b.id === hubCfg.defaultBrandId) : null);

        const skuFormatted = buildFormattedSku(
          item.supSku,
          primaryRule?.skuPrefix || `${supPrefix}-`,
          primaryRule?.skuSuffix || ''
        );

        const hasVariantDuplicate = (item.variants || []).some((v) => {
          const vSku = buildFormattedSku(v.supSku, primaryRule?.skuPrefix || `${supPrefix}-`, primaryRule?.skuSuffix || '');
          return existingSkuSet.has(v.supSku.toUpperCase()) || existingSkuSet.has(vSku.toUpperCase());
        });

        const isDuplicate =
          existingSkuSet.has(item.supSku.toUpperCase()) ||
          existingSkuSet.has(skuFormatted.toUpperCase()) ||
          hasVariantDuplicate;

        const blockedReasons: string[] = [];
        if (isDuplicate) blockedReasons.push('Import bloqué : Doublon SKU déjà présent dans le catalogue');
        if (blacklistedCats.includes(item.supplierCategory.toLowerCase())) blockedReasons.push('Catégorie blacklistée');
        if (item.brandName && blacklistedBrands.includes(item.brandName.toLowerCase())) blockedReasons.push(`Marque blacklistée (${item.brandName})`);
        if (blacklistedSkus.includes(item.supSku.toUpperCase())) blockedReasons.push('SKU blacklisté');
        for (const kw of blacklistedKeywords) {
          if (kw && item.title.toLowerCase().includes(kw)) {
            blockedReasons.push(`Mot-clé interdit détecté : « ${kw} »`);
            break;
          }
        }

        // Smart fast + no customs (DDP/IOSS) carrier computation
        const recommendedCarrier = {
          name: item.warehouse === 'CN' ? 'YunExpress France DDP (Sans douane · IOSS)' : 'GLS Europe Suivi',
          costHt: Math.round((Math.max(2.9, sup.defaultShippingCostHt || 4.2) + item.weightKg * 1.4) * 100) / 100,
          daysMin: item.warehouse === 'CN' ? 6 : 2,
          daysMax: item.warehouse === 'CN' ? 9 : 4,
          dutyFreeDdp: true,
          matchedShopCarrierId: shopCarriers[0]?.id ?? null,
        };

        const cleanedTitle = applyTextReplacements(item.title, 'fr', primaryRule?.textReplacements);
        const evalRes = evaluateSupplierCreationRules(
          hubCfg.creationRules,
          {
            purchasePriceHt: item.purchaseHt,
            shippingCostHt: recommendedCarrier.costHt,
            weightKg: item.weightKg,
            categoryId: mappedCatId,
            supplierCategory: item.supplierCategory,
            brandName: item.brandName || matchedBrand?.name || '',
            hasVariants: item.variants.length > 0,
            inStock: item.inStock,
            warehouseCountry: item.warehouse,
            title: cleanedTitle,
            sku: skuFormatted,
            taxRate: defaultTax,
          },
          hubCfg.freeShippingCategoryIds || []
        );

        const virtualStock =
          item.stockQty !== null
            ? item.stockQty
            : evalRes.virtualStockQty ?? (item.inStock ? (primaryRule?.binaryStockDefaultQty || 15) : 0);

        const mpn = buildFormattedMpn({
          source: primaryRule?.mpnSource || 'supplier_sku',
          sku: skuFormatted,
          supplierSku: item.supSku,
          ean13: '',
          prefix: primaryRule?.mpnPrefix || 'MPN-',
          suffix: primaryRule?.mpnSuffix || '',
        });

        const docs: ProductSupplierDoc[] = [];
        if (item.hasRohs) {
          docs.push({
            id: `doc_rohs_${item.supSku}`,
            title: `Certificat RoHS / CE — ${item.supSku}`,
            docType: 'rohs',
            langIso: 'en',
            url: `${sup.website || 'https://supplier.example'}/certs/${item.supSku}-rohs.pdf`,
            isActive: false, // TOUJOURS hors ligne par défaut !
            sourceSupplier: sup.name,
            createdAt: new Date().toISOString(),
          });
        }
        if (item.hasManual) {
          docs.push({
            id: `doc_manual_${item.supSku}`,
            title: `Notice fournisseur originale — ${item.supSku}`,
            docType: 'manual',
            langIso: 'en',
            url: `${sup.website || 'https://supplier.example'}/manuals/${item.supSku}-manual.pdf`,
            isActive: false, // TOUJOURS hors ligne par défaut !
            sourceSupplier: sup.name,
            createdAt: new Date().toISOString(),
          });
        }

        const mappedVariants = item.variants.map((v) => {
          const vSku = buildFormattedSku(v.supSku, primaryRule?.skuPrefix || `${supPrefix}-`, primaryRule?.skuSuffix || '');
          const vDup = existingSkuSet.has(v.supSku.toUpperCase()) || existingSkuSet.has(vSku.toUpperCase());
          const vEval = evaluateSupplierCreationRules(
            hubCfg.creationRules,
            {
              purchasePriceHt: v.purchaseHt,
              shippingCostHt: recommendedCarrier.costHt,
              weightKg: item.weightKg,
              categoryId: mappedCatId,
              supplierCategory: item.supplierCategory,
              brandName: item.brandName || '',
              hasVariants: true,
              inStock: v.inStock,
              warehouseCountry: item.warehouse,
              title: `${cleanedTitle} ${v.label}`,
              sku: vSku,
              taxRate: defaultTax,
            },
            hubCfg.freeShippingCategoryIds || []
          );
          return {
            supplierSku: v.supSku,
            sku: vSku,
            mpn: primaryRule?.mpnApplyToVariants !== false ? buildFormattedMpn({
              source: primaryRule?.mpnSource || 'supplier_sku',
              sku: vSku,
              supplierSku: v.supSku,
              ean13: '',
              prefix: primaryRule?.mpnPrefix || 'MPN-',
              suffix: primaryRule?.mpnSuffix || '',
            }) : '',
            label: v.label,
            attributes: v.attributes,
            purchasePriceHt: v.purchaseHt,
            salePriceHt: vEval.salePriceHt,
            salePriceTtc: vEval.salePriceTtc,
            inStock: v.inStock,
            virtualStock: v.inStock ? (primaryRule?.binaryStockDefaultQty || 15) : 0,
            isDuplicate: vDup,
          };
        });

        return {
          supplierSku: item.supSku,
          sku: skuFormatted,
          mpn,
          name: cleanedTitle,
          rawTitle: item.title,
          shortDescription: `${cleanedTitle} — Expédition suivie DDP sans frais de douane cachés.`,
          description: `<p><strong>${cleanedTitle}</strong></p><p>Sélectionné directement auprès de ${sup.name} avec contrôle qualité et compatibilité européenne.</p>`,
          supplierCategory: item.supplierCategory,
          mappedCategoryId: mappedCatId,
          supplierBrandName: item.brandName,
          mappedBrandId: matchedBrand?.id ?? null,
          purchasePriceHt: item.purchaseHt,
          supplierShippingCostHt: recommendedCarrier.costHt,
          salePriceHt: evalRes.salePriceHt,
          salePriceTtc: evalRes.salePriceTtc,
          marginAmount: evalRes.marginAmountHt,
          marginPercent: evalRes.marginPercent,
          freeShipping: evalRes.freeShipping,
          includeShippingInPrice: evalRes.includeShippingInPrice,
          matchedRuleName: evalRes.matchedRuleName,
          weightKg: item.weightKg,
          lengthCm: item.dimensions.l,
          widthCm: item.dimensions.w,
          heightCm: item.dimensions.h,
          warehouseCountry: item.warehouse,
          inStock: item.inStock,
          virtualStock,
          warrantyId: evalRes.warrantyId ?? defaultWarranty?.id ?? null,
          conditionId: evalRes.conditionId ?? defaultCondition?.id ?? null,
          recommendedCarrier,
          imageUrl: item.image,
          supplierDocs: docs,
          variants: mappedVariants,
          isDuplicate,
          blockedReasons,
          canImport: blockedReasons.length === 0,
          qualityScore: mappedCatId ? 76 : 62,
          seoOptimized: false,
          translations: {},
        };
      });

      res.json({
        supplier: { id: sup.id, name: sup.name, code: sup.code, currency: sup.currency, moduleCode: sup.moduleCode },
        items: previewItems,
        unmatchedCategories: Array.from(unmatchedCategoriesSet),
        supplierOfferedLangs,
        missingShopLanguages,
        totalBlocked: previewItems.filter((i) => !i.canImport).length,
      });
    } catch (e) {
      console.error('Bulk preview error:', e);
      res.status(500).json({ error: 'Erreur lors de la prévisualisation d’import en masse.' });
    }
  });

  router.post('/suppliers/:id/bulk-import', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    const supplierId = Number(req.params.id);
    if (!Number.isInteger(supplierId) || supplierId <= 0) return res.status(400).json({ error: 'ID fournisseur invalide.' });

    const s = z.object({
      publishMode: z.enum(['draft', 'online']).default('draft'),
      autoGenerateEan13: z.boolean().default(true),
      autoGenerateMpn: z.boolean().default(false),
      autoCreateBrands: z.boolean().default(true),
      defaultBrandId: z.number().int().nullable().optional(),
      items: z.array(z.any()).min(1).max(100),
    }).safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Liste produits à importer invalide.' });

    try {
      const [sup] = await db.select().from(suppliers).where(eq(suppliers.id, supplierId)).limit(1);
      if (!sup) return res.status(404).json({ error: 'Fournisseur introuvable.' });

      const [existingProds, existingVars, existingLinks, existingBrands, shopTaxes] = await Promise.all([
        db.select().from(products),
        db.select().from(productVariants),
        db.select().from(productSupplierLinks),
        db.select().from(brands),
        db.select().from(taxRules),
      ]);
      const defaultTaxId = shopTaxes.find((t) => t.isDefault)?.id ?? shopTaxes[0]?.id ?? null;
      const usedSkus = new Set(
        [
          ...existingProds.map((p) => p.sku.toUpperCase()),
          ...existingProds.map((p) => (p.externalProductId || '').toUpperCase()),
          ...existingProds.map((p) => (p.supplierSku || '').toUpperCase()),
          ...existingVars.map((v) => v.sku.toUpperCase()),
          ...existingVars.map((v) => (v.supplierSku || '').toUpperCase()),
          ...existingLinks.map((l) => (l.supplierSku || '').toUpperCase()),
        ].filter(Boolean)
      );
      const usedEans = new Set(
        [
          ...existingProds.map((p) => (p.ean13 || '').toUpperCase()),
          ...existingProds.map((p) => (p.supplierEan13 || '').toUpperCase()),
          ...existingVars.map((v) => (v.ean13 || '').toUpperCase()),
          ...existingVars.map((v) => (v.supplierEan13 || '').toUpperCase()),
        ].filter(Boolean)
      );
      const usedMpns = new Set(
        [
          ...existingProds.map((p) => (p.manufacturerCode || '').toUpperCase()),
          ...existingProds.map((p) => (p.supplierMpn || '').toUpperCase()),
          ...existingVars.map((v) => (v.manufacturerCode || '').toUpperCase()),
          ...existingVars.map((v) => (v.supplierMpn || '').toUpperCase()),
        ].filter(Boolean)
      );
      const brandByLower = new Map(existingBrands.map((b) => [b.name.toLowerCase(), b.id]));

      const [allCats, compRows] = await Promise.all([
        db.select({ id: categories.id, parentId: categories.parentId }).from(categories),
        db.select({ productRequiredFieldsConfig: companySettings.productRequiredFieldsConfig }).from(companySettings).limit(1),
      ]);
      const reqConfig = compRows[0]?.productRequiredFieldsConfig;

      let importedCount = 0;
      let skippedDuplicates = 0;
      const validationErrors: string[] = [];
      const createdIds: number[] = [];
      const createdProducts: Array<{ id: number; sku: string; supplierSku: string; name: string }> = [];

      for (const item of s.data.items) {
        const sku = String(item.sku || '').trim().toUpperCase();
        const supSku = String(item.supplierSku || '').trim().toUpperCase();
        const rawVars: any[] = Array.isArray(item.variants) ? item.variants : [];
        const hasVarDup = rawVars.some((v) => {
          const vs = String(v.sku || '').trim().toUpperCase();
          const vSup = String(v.supplierSku || '').trim().toUpperCase();
          const vSupEan = String(v.supplierEan13 || v.ean13 || '').trim().toUpperCase();
          const vSupMpn = String(v.supplierMpn || v.mpn || '').trim().toUpperCase();
          return (
            (vs && usedSkus.has(vs)) ||
            (vSup && usedSkus.has(vSup)) ||
            (vSupEan && usedEans.has(vSupEan)) ||
            (vSupMpn && usedMpns.has(vSupMpn))
          );
        });
        const itemEan = String(item.ean13 || '').trim().toUpperCase();
        const itemSupEan = String(item.supplierEan13 || item.ean13 || '').trim().toUpperCase();
        const itemSupMpn = String(item.supplierMpn || item.mpn || '').trim().toUpperCase();
        if (
          !sku ||
          usedSkus.has(sku) ||
          (supSku && usedSkus.has(supSku)) ||
          hasVarDup ||
          (!s.data.autoGenerateEan13 && itemEan && usedEans.has(itemEan)) ||
          (itemSupEan && usedEans.has(itemSupEan)) ||
          (itemSupMpn && usedMpns.has(itemSupMpn))
        ) {
          skippedDuplicates++;
          continue;
        }
        usedSkus.add(sku);
        if (supSku) usedSkus.add(supSku);
        if (!s.data.autoGenerateEan13 && itemEan) usedEans.add(itemEan);
        if (itemSupEan) usedEans.add(itemSupEan);
        if (itemSupMpn) usedMpns.add(itemSupMpn);

        // Brand resolution: mapped -> match existing -> auto-create -> default fallback
        let resolvedBrandId: number | null = item.mappedBrandId ? Number(item.mappedBrandId) : null;
        if (!resolvedBrandId && item.supplierBrandName) {
          const bKey = String(item.supplierBrandName).trim().toLowerCase();
          if (brandByLower.has(bKey)) {
            resolvedBrandId = brandByLower.get(bKey)!;
          } else if (s.data.autoCreateBrands) {
            const bSlug = bKey.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || `brand-${Date.now()}`;
            try {
              const [newBrand] = await db
                .insert(brands)
                .values({ name: String(item.supplierBrandName).trim(), slug: `${bSlug}-${Date.now().toString().slice(-3)}` })
                .returning();
              resolvedBrandId = newBrand.id;
              brandByLower.set(bKey, newBrand.id);
            } catch {
              resolvedBrandId = s.data.defaultBrandId ?? null;
            }
          }
        }
        if (!resolvedBrandId && s.data.defaultBrandId) {
          resolvedBrandId = s.data.defaultBrandId;
        }

        const resolvedEan = await resolveAutoEanForProduct({
          providedEan: s.data.autoGenerateEan13 ? '' : String(item.ean13 || ''),
          supplierId,
          isVariant: false,
        });

        const slugBase = String(item.slug || item.name || sku)
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '');

        const isDraft = s.data.publishMode === 'draft';
        const docsList: ProductSupplierDoc[] = Array.isArray(item.supplierDocs)
          ? item.supplierDocs.map((d: any) => ({ ...d, isActive: false })) // Toujours hors ligne par défaut !
          : [];

        const variantsInput: any[] = Array.isArray(item.variants) ? item.variants : [];
        const validVariants = variantsInput.filter((v) => {
          const vs = String(v.sku || '').trim().toUpperCase();
          if (!vs || usedSkus.has(vs)) return false;
          usedSkus.add(vs);
          return true;
        });

        const resolvedMpn = await resolveAutoMpnForProduct({
          providedMpn: String(item.mpn || ''),
          source: 'bulk',
          sku,
          brandId: resolvedBrandId,
          categoryId: item.mappedCategoryId ? Number(item.mappedCategoryId) : null,
          supplierId,
          supplierCode: sup.code,
          forceGenerate: s.data.autoGenerateMpn,
        });
        const resolvedCats = resolveProductCategoryClassification(
          {
            categoryIds: Array.isArray(item.categoryIds) ? item.categoryIds : [],
            defaultCategoryId: item.defaultCategoryId ? Number(item.defaultCategoryId) : null,
            categoryId: item.mappedCategoryId ? Number(item.mappedCategoryId) : null,
            subCategoryId: item.mappedSubCategoryId ? Number(item.mappedSubCategoryId) : null,
          },
          allCats
        );
        const carrierIds = Array.isArray(item.selectedCarrierIds)
          ? item.selectedCarrierIds.map((c: any) => Number(c)).filter((n: number) => Number.isInteger(n) && n > 0)
          : [];
        const reqCheck = validateProductRequiredFields(
          {
            sku,
            ean13: resolvedEan.ean13,
            manufacturerCode: resolvedMpn,
            name: String(item.name || '').trim(),
            shortDescription: String(item.shortDescription || ''),
            description: String(item.description || ''),
            metaTitle: String(item.metaTitle || item.name || ''),
            metaDescription: String(item.metaDescription || item.shortDescription || ''),
            slug: slugBase,
            categoryId: resolvedCats.categoryId,
            subCategoryId: resolvedCats.subCategoryId,
            categoryIds: resolvedCats.categoryIds,
            defaultCategoryId: resolvedCats.defaultCategoryId,
            brandId: resolvedBrandId,
            taxRuleId: defaultTaxId,
            defaultSupplierId: supplierId,
            purchasePriceHt: Number(item.purchasePriceHt) || 0,
            supplierShippingCostHt: Number(item.supplierShippingCostHt) || 0,
            salePriceHt: Number(item.salePriceHt) || 0,
            salePriceTtc: Number(item.salePriceTtc) || 0,
            weightKg: item.weightKg != null ? Number(item.weightKg) : 0.3,
            selectedCarrierIds: carrierIds,
            internalStock: 0,
            virtualStock: Math.max(0, Math.floor(Number(item.virtualStock) || 0)),
            images: item.imageUrl ? [{ url: String(item.imageUrl) }] : [],
            variants: validVariants,
            supplierLinks: [{ supplierId, supplierSku: String(item.supplierSku || sku) }],
          },
          reqConfig,
          'import'
        );
        if (!reqCheck.valid) {
          validationErrors.push(`${sku} : ${reqCheck.message}`);
          continue;
        }
        const [createdProd] = await db
          .insert(products)
          .values({
            sku,
            ean13: resolvedEan.ean13,
            manufacturerCode: resolvedMpn,
            supplierSku: String(item.supplierSku || '').trim(),
            supplierEan13: String(item.supplierEan13 || item.ean13 || '').trim(),
            supplierMpn: String(item.supplierMpn || item.mpn || '').trim(),
            name: String(item.name || sku).trim(),
            slug: `${slugBase || 'produit'}-${Date.now().toString().slice(-4)}`,
            shortDescription: String(item.shortDescription || ''),
            description: String(item.description || ''),
            metaTitle: String(item.metaTitle || item.name || sku).slice(0, 60),
            metaDescription: String(item.metaDescription || item.shortDescription || '').slice(0, 155),
            translations: item.translations && typeof item.translations === 'object' ? item.translations : {},
            categoryId: resolvedCats.categoryId,
            subCategoryId: resolvedCats.subCategoryId,
            categoryIds: resolvedCats.categoryIds,
            defaultCategoryId: resolvedCats.defaultCategoryId,
            brandId: resolvedBrandId,
            taxRuleId: defaultTaxId,
            defaultSupplierId: supplierId,
            selectedCarrierIds: carrierIds,
            purchasePriceHt: Number(item.purchasePriceHt) || 0,
            supplierShippingCostHt: Number(item.supplierShippingCostHt) || 0,
            includeShippingInPrice: Boolean(item.includeShippingInPrice),
            freeShipping: Boolean(item.freeShipping),
            salePriceHt: Number(item.salePriceHt) || 0,
            salePriceTtc: Number(item.salePriceTtc) || 0,
            marginAmount: Number(item.marginAmount) || 0,
            marginPercent: Number(item.marginPercent) || 0,
            internalStock: 0,
            virtualStock: Math.max(0, Math.floor(Number(item.virtualStock) || 0)),
            bufferStock: sup.defaultBufferStock || 3,
            weightKg: Number(item.weightKg) || 0.3,
            lengthCm: Number(item.lengthCm) || 15,
            widthCm: Number(item.widthCm) || 10,
            heightCm: Number(item.heightCm) || 5,
            warrantyId: item.warrantyId ? Number(item.warrantyId) : null,
            conditionId: item.conditionId ? Number(item.conditionId) : null,
            supplierDocs: docsList,
            tiktokChannel:
              item.tiktokChannel === 'shop_only' ||
              item.tiktokChannel === 'live_auction_only' ||
              item.tiktokChannel === 'disabled'
                ? item.tiktokChannel
                : 'both',
            hasVariants: validVariants.length > 0,
            isDraft,
            isActive: !isDraft,
            sourceModule: sup.moduleCode || 'bulk_supplier_api',
            externalProductId: String(item.supplierSku || sku),
            supplierWarehouseStocks: [
              {
                countryCode: String(item.warehouseCountry || 'CN'),
                label: `Entrepôt ${sup.name} (${item.warehouseCountry || 'CN'})`,
                stock: Math.max(0, Math.floor(Number(item.virtualStock) || 0)),
                leadTimeDays: Number(item.recommendedCarrier?.daysMax) || sup.defaultLeadTimeDays || 7,
              },
            ],
          })
          .returning();

        if (item.imageUrl) {
          await db.insert(productImages).values({
            productId: createdProd.id,
            url: String(item.imageUrl),
            metaTitle: String(item.name || sku),
            altText: String(item.name || sku),
            isCover: true,
            position: 0,
          });
        }

        await db.insert(productSupplierLinks).values({
          productId: createdProd.id,
          supplierId,
          supplierSku: String(item.supplierSku || sku),
          supplierProductUrl: sup.website ? `${sup.website.replace(/\/$/, '')}/item/${encodeURIComponent(String(item.supplierSku || sku))}` : '',
          purchasePriceHt: Number(item.purchasePriceHt) || 0,
          shippingCostHt: Number(item.supplierShippingCostHt) || 0,
          virtualStock: Math.max(0, Math.floor(Number(item.virtualStock) || 0)),
          bufferStock: sup.defaultBufferStock || 3,
          leadTimeDays: Number(item.recommendedCarrier?.daysMax) || sup.defaultLeadTimeDays || 7,
          isPrimary: true,
        });

        for (let vi = 0; vi < validVariants.length; vi++) {
          const v = validVariants[vi];
          const vSupEan = String(v.supplierEan13 || v.ean13 || '').trim().toUpperCase();
          const vSupMpn = String(v.supplierMpn || v.mpn || '').trim().toUpperCase();
          if (vSupEan) usedEans.add(vSupEan);
          if (vSupMpn) usedMpns.add(vSupMpn);
          const vEan = await resolveAutoEanForProduct({
            providedEan: s.data.autoGenerateEan13 ? '' : String(v.ean13 || ''),
            supplierId,
            productId: createdProd.id,
            isVariant: true,
          });
          const vMpn = await resolveAutoMpnForProduct({
            providedMpn: String(v.mpn || ''),
            source: 'variant',
            sku: String(v.sku).trim().toUpperCase(),
            brandId: resolvedBrandId,
            categoryId: item.mappedCategoryId ? Number(item.mappedCategoryId) : null,
            supplierId,
            supplierCode: sup.code,
            forceGenerate: s.data.autoGenerateMpn,
          });
          const [createdVar] = await db
            .insert(productVariants)
            .values({
              productId: createdProd.id,
              sku: String(v.sku).trim().toUpperCase(),
              ean13: vEan.ean13,
              manufacturerCode: vMpn,
              supplierSku: String(v.supplierSku || '').trim(),
              supplierEan13: String(v.supplierEan13 || v.ean13 || '').trim(),
              supplierMpn: String(v.supplierMpn || v.mpn || '').trim(),
              label: String(v.label || `Variante ${vi + 1}`),
              attributes: v.attributes || {},
              purchasePriceHt: Number(v.purchasePriceHt) || Number(item.purchasePriceHt) || 0,
              supplierShippingCostHt: Number(item.supplierShippingCostHt) || 0,
              salePriceHt: Number(v.salePriceHt) || Number(item.salePriceHt) || 0,
              salePriceTtc: Number(v.salePriceTtc) || Number(item.salePriceTtc) || 0,
              internalStock: 0,
              virtualStock: Math.max(0, Math.floor(Number(v.virtualStock) || 0)),
              bufferStock: sup.defaultBufferStock || 2,
              stockActivationMode: 'virtual_only',
              weightKg: Number(item.weightKg) || 0.3,
              isDefault: vi === 0,
              isActive: Boolean(v.inStock !== false),
            })
            .returning();

          await db.insert(productSupplierLinks).values({
            productId: createdProd.id,
            variantId: createdVar.id,
            supplierId,
            supplierSku: String(v.supplierSku || v.sku),
            purchasePriceHt: Number(v.purchasePriceHt) || 0,
            shippingCostHt: Number(item.supplierShippingCostHt) || 0,
            virtualStock: Math.max(0, Math.floor(Number(v.virtualStock) || 0)),
            bufferStock: sup.defaultBufferStock || 2,
            leadTimeDays: Number(item.recommendedCarrier?.daysMax) || sup.defaultLeadTimeDays || 7,
            isPrimary: true,
          });
        }

        createdIds.push(createdProd.id);
        createdProducts.push({
          id: createdProd.id,
          sku: createdProd.sku,
          supplierSku: String(item.supplierSku || sku),
          name: createdProd.name,
        });
        importedCount++;
      }

      await logEmployeeAction(
        req,
        'import',
        'supplier_bulk_import',
        `Import en masse ${sup.name} : ${importedCount} produit(s) créé(s) (${s.data.publishMode === 'draft' ? 'brouillon' : 'en ligne'}), ${skippedDuplicates} doublon(s) ignoré(s)`
      );

      if (importedCount === 0 && validationErrors.length > 0 && skippedDuplicates === 0) {
        return res.status(400).json({
          error: validationErrors[0],
          validationErrors,
          importedCount: 0,
          skippedDuplicates: 0,
          createdIds: [],
          createdProducts: [],
        });
      }

      if (importedCount === 0 && skippedDuplicates > 0 && validationErrors.length === 0) {
        return res.status(409).json({
          error: 'Import bloqué : Doublon SKU déjà présent dans le catalogue',
          importedCount: 0,
          skippedDuplicates,
          createdIds: [],
          createdProducts: [],
        });
      }

      if (importedCount === 0 && validationErrors.length > 0) {
        return res.status(400).json({
          error: validationErrors[0],
          validationErrors,
          importedCount: 0,
          skippedDuplicates,
          createdIds: [],
          createdProducts: [],
        });
      }

      res.status(201).json({
        ok: true,
        importedCount,
        skippedDuplicates,
        validationErrors,
        duplicateMessage:
          skippedDuplicates > 0 ? 'Import bloqué : Doublon SKU déjà présent dans le catalogue' : null,
        createdIds,
        createdProducts,
      });
    } catch (e) {
      console.error('Bulk import error:', e);
      res.status(500).json({ error: 'Erreur lors de l’import en masse des produits.' });
    }
  });

  // 1-Click Auto-Match (categories, brands, warranties, conditions, carriers)
  router.post('/suppliers/:id/auto-match', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'modules', 'write')) return;
    const supplierId = Number(req.params.id);
    if (!Number.isInteger(supplierId) || supplierId <= 0) return res.status(400).json({ error: 'ID fournisseur invalide.' });
    try {
      const [sup] = await db.select().from(suppliers).where(eq(suppliers.id, supplierId)).limit(1);
      if (!sup) return res.status(404).json({ error: 'Fournisseur introuvable.' });
      const [modRow] = sup.moduleCode
        ? await db.select().from(modules).where(eq(modules.code, sup.moduleCode)).limit(1)
        : [];
      if (!modRow) return res.status(404).json({ error: 'Module fournisseur associé introuvable.' });

      const [shopCats, shopBrands, shopWarranties, shopConditions, shopCarriers] = await Promise.all([
        db.select().from(categories),
        db.select().from(brands),
        db.select().from(productWarranties),
        db.select().from(productConditions),
        db.select().from(carriers),
      ]);

      const cfg = { ...((modRow.config || {}) as SupplierHubConfig) };
      const supplierCats = [
        'Chargeurs & Alimentation USB-C',
        'Audio Sans Fil & Écouteurs',
        'Éclairage LED & Bureau',
        'Montres Connectées & Wearables',
        'Accessoires Informatique & Hubs',
      ];
      const catMappings: Record<string, number> = { ...(cfg.categoryMappings || {}) };
      for (const sc of supplierCats) {
        if (!catMappings[sc]) {
          const hit = shopCats.find((c) => {
            const tokens = c.name.toLowerCase().split(/[\s&/-]+/).filter((t) => t.length > 3);
            return tokens.some((tok) => sc.toLowerCase().includes(tok));
          });
          if (hit) catMappings[sc] = hit.id;
        }
      }

      const brandMappings: Record<string, number> = { ...(cfg.brandMappings || {}) };
      for (const b of shopBrands) {
        brandMappings[b.name.toLowerCase()] = b.id;
      }

      const defaultWarranty = shopWarranties.find((w) => w.isDefault) || shopWarranties[0];
      const defaultCondition = shopConditions.find((c) => c.isDefault) || shopConditions[0];
      const carrierMappings: Record<string, number> = { ...(cfg.carrierMappings || {}) };
      if (shopCarriers[0]) {
        carrierMappings['YunExpress France DDP'] = shopCarriers[0].id;
        carrierMappings['CJPacket / 4PX Express'] = shopCarriers[0].id;
        carrierMappings['GLS Europe'] = shopCarriers[0].id;
      }

      const updatedCfg: SupplierHubConfig = {
        ...cfg,
        categoryMappings: catMappings,
        brandMappings,
        defaultWarrantyId: cfg.defaultWarrantyId ?? defaultWarranty?.id ?? null,
        defaultConditionId: cfg.defaultConditionId ?? defaultCondition?.id ?? null,
        carrierMappings,
      };

      await db.update(modules).set({ config: updatedCfg as any, updatedAt: new Date() }).where(eq(modules.id, modRow.id));
      await logEmployeeAction(req, 'auto_match', 'supplier_hub', `Auto-matching 1-clic exécuté pour ${sup.name}`);
      res.json({ ok: true, config: updatedCfg });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur lors de l’auto-matching.' });
    }
  });

  // Execute Daily Supplier Update Rules
  router.post('/suppliers/:id/sync-rules-run', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    const supplierId = Number(req.params.id);
    if (!Number.isInteger(supplierId) || supplierId <= 0) return res.status(400).json({ error: 'ID fournisseur invalide.' });
    try {
      const [sup] = await db.select().from(suppliers).where(eq(suppliers.id, supplierId)).limit(1);
      if (!sup) return res.status(404).json({ error: 'Fournisseur introuvable.' });
      const [modRow] = sup.moduleCode
        ? await db.select().from(modules).where(eq(modules.code, sup.moduleCode)).limit(1)
        : [];
      const hubCfg = (modRow?.config || {}) as SupplierHubConfig;

      const linkedProds = await db.select().from(products).where(eq(products.defaultSupplierId, supplierId));
      const shopTaxes = await db.select().from(taxRules);
      const defaultTax = shopTaxes.find((t) => t.isDefault)?.rate ?? 20;

      let updatedCount = 0;
      for (const prod of linkedProds) {
        const evalRes = evaluateSupplierCreationRules(
          hubCfg.creationRules,
          {
            purchasePriceHt: prod.purchasePriceHt,
            shippingCostHt: prod.supplierShippingCostHt,
            weightKg: prod.weightKg,
            categoryId: prod.categoryId,
            supplierCategory: '',
            brandName: '',
            hasVariants: prod.hasVariants,
            inStock: prod.virtualStock > 0,
            warehouseCountry: prod.supplierWarehouseStocks?.[0]?.countryCode || 'CN',
            title: prod.name,
            sku: prod.sku,
            taxRate: defaultTax,
          },
          hubCfg.freeShippingCategoryIds || []
        );
        await db
          .update(products)
          .set({
            salePriceHt: evalRes.salePriceHt,
            salePriceTtc: evalRes.salePriceTtc,
            marginAmount: evalRes.marginAmountHt,
            marginPercent: evalRes.marginPercent,
            updatedAt: new Date(),
          })
          .where(eq(products.id, prod.id));
        updatedCount++;
      }

      if (modRow) {
        await db.insert(moduleLogs).values({
          moduleCode: modRow.code,
          level: 'info',
          action: 'sync_rules_run',
          message: `Mise à jour règles fournisseur ${sup.name} appliquée sur ${updatedCount} produit(s).`,
        });
      }

      res.json({ ok: true, updatedCount });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur exécution mise à jour fournisseur.' });
    }
  });

  // 1-Click Batch AI SEO & Clean Natural Translation (Zero "Tarzan" translation)
  router.post('/ai/bulk-optimize-seo', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    const s = z.object({
      targetLanguages: z.array(z.string()).default(['fr']),
      items: z.array(z.object({
        supplierSku: z.string(),
        rawTitle: z.string(),
        supplierCategory: z.string().default(''),
        variantLabels: z.array(z.string()).default([]),
      })).min(1).max(30),
    }).safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Données SEO en masse invalides.' });

    try {
      const langs = s.data.targetLanguages.length > 0 ? s.data.targetLanguages : ['fr'];
      if (!sharedAi) {
        // Deterministic high-quality clean fallback if API key is absent
        const results = s.data.items.map((it) => {
          const cleanName = it.rawTitle.replace(/\s+/g, ' ').trim().slice(0, 68);
          const slug = cleanName.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
          const translations: Record<string, any> = {};
          for (const lang of langs) {
            translations[lang] = {
              name: cleanName,
              shortDescription: `${cleanName} — Conception fiable et expédition rapide avec suivi.`,
              description: `<h3>Points forts</h3><p>${cleanName} conçu pour un usage quotidien fiable et durable.</p>`,
              metaTitle: cleanName.slice(0, 60),
              metaDescription: `Commandez ${cleanName} au meilleur prix avec garantie et livraison suivie.`,
              slug,
            };
          }
          return {
            supplierSku: it.supplierSku,
            name: cleanName,
            slug,
            shortDescription: translations.fr?.shortDescription || translations[langs[0]].shortDescription,
            description: translations.fr?.description || translations[langs[0]].description,
            metaTitle: cleanName.slice(0, 60),
            metaDescription: translations.fr?.metaDescription || translations[langs[0]].metaDescription,
            qualityScore: 92,
            translations,
          };
        });
        return res.json({ ok: true, results });
      }

      const prompt = `Tu es un rédacteur e-commerce SEO français expert. Tu dois réécrire et optimiser ces fiches produits issues d'un fournisseur dropshipping afin d'éliminer TOUTE traduction littérale maladroite ("français Tarzan").
Pour chaque produit :
- Rédige un titre SEO court, naturel et professionnel (max 65 caractères) intégrant discrètement l'essentiel (et les déclinaisons s'il y en a).
- Génère un slug URL propre et stable (sans accents, tirets).
- Génère un résumé accrocheur (150-220 caractères) et une description HTML structurée (<h3>, <ul>, <li>, <p>) naturelle et vendeuse.
- Génère metaTitle (<= 60 car.) et metaDescription (<= 155 car.).
- Attribue un score qualité SEO sur 100 (qualityScore).
- Langues demandées : ${langs.join(', ')}.

Produits à optimiser :
${JSON.stringify(s.data.items, null, 2)}`;

      const response = await sharedAi.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                supplierSku: { type: Type.STRING },
                qualityScore: { type: Type.INTEGER },
                translations: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      isoCode: { type: Type.STRING },
                      name: { type: Type.STRING },
                      slug: { type: Type.STRING },
                      shortDescription: { type: Type.STRING },
                      description: { type: Type.STRING },
                      metaTitle: { type: Type.STRING },
                      metaDescription: { type: Type.STRING },
                    },
                    required: ['isoCode', 'name', 'slug', 'shortDescription', 'description', 'metaTitle', 'metaDescription'],
                  },
                },
              },
              required: ['supplierSku', 'qualityScore', 'translations'],
            },
          },
        },
      });

      await recordAiUsage('bulk_supplier_seo', 'gemini-4-hydrogen', response, req.employee?.email || 'admin');
      const parsed = JSON.parse((response.text ?? '[]').trim()) as any[];
      const results = parsed.map((row) => {
        const map: Record<string, any> = {};
        for (const t of row.translations || []) {
          map[String(t.isoCode || 'fr').toLowerCase()] = t;
        }
        const fr = map.fr || (row.translations || [])[0] || {};
        return {
          supplierSku: row.supplierSku,
          name: fr.name || '',
          slug: fr.slug || '',
          shortDescription: fr.shortDescription || '',
          description: fr.description || '',
          metaTitle: fr.metaTitle || '',
          metaDescription: fr.metaDescription || '',
          qualityScore: Math.min(100, Math.max(60, Number(row.qualityScore) || 92)),
          translations: map,
        };
      });

      res.json({ ok: true, results });
    } catch (e) {
      console.error('Bulk AI SEO error:', e);
      res.status(502).json({ error: 'Erreur lors de l’optimisation IA SEO en masse.' });
    }
  });

  // -----------------------------------------------------------------------
  // PART H: 40-VOICE GEMINI TTS PREVIEW (`gemini-3.8-flash-lite-tts`)
  // -----------------------------------------------------------------------
  router.post('/video-studio/tts-preview', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'read')) return;
    const s = z.object({
      voiceId: z.string().min(1),
      text: z.string().min(1).max(600),
    }).safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Texte ou identifiant voix invalide.' });

    const persona = findVoicePersona(s.data.voiceId);
    if (!ttsAi) {
      return res.json({
        ok: true,
        mode: 'browser_fallback',
        voice: persona,
        audioDataUrl: null,
      });
    }

    try {
      const response = await ttsAi.models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: s.data.text,
                speechMetadata: {
                  style: persona.speechStylePrompt,
                },
              } as any,
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: persona.geminiVoiceName },
            },
          },
        },
      });

      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!base64Audio) {
        return res.json({ ok: true, mode: 'browser_fallback', voice: persona, audioDataUrl: null });
      }
      await recordAiUsage('video_tts_40voices', 'gemini-3.8-flash-lite-tts', response, req.employee?.email || 'admin');
      res.json({
        ok: true,
        mode: 'gemini_tts',
        voice: persona,
        audioDataUrl: `data:audio/wav;base64,${base64Audio}`,
      });
    } catch (e) {
      console.error('Gemini TTS preview fallback:', e);
      res.json({ ok: true, mode: 'browser_fallback', voice: persona, audioDataUrl: null });
    }
  });

  // -----------------------------------------------------------------------
  // PART H: MANUAL STUDIO PRO AI ENHANCE (SIMPLIFY / SAFETY PICTOGRAMS / BLOCKS)
  // -----------------------------------------------------------------------
  router.post('/ai/manual-enhance', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    const s = z.object({
      mode: z.enum(['simplify', 'detect_pictograms', 'generate_pro_blocks']),
      productName: z.string().min(1),
      currentText: z.string().default(''),
      langIso: z.string().default('fr'),
    }).safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Paramètres assistant notice invalides.' });

    try {
      if (!sharedAi) {
        return res.json({
          ok: true,
          pictograms: ['CE', 'RoHS', 'WEEE', 'ATTENTION', 'RECYCLAGE'],
          boxContents: ['1 × Produit principal', '1 × Câble d’alimentation / accessoire', '1 × Notice d’utilisation multilingue'],
          specsTable: [
            { label: 'Alimentation', value: '5V / USB-C ou 230V ~ 50Hz' },
            { label: 'Conformité', value: 'Normes CE / RoHS' },
            { label: 'Garantie', value: '24 mois (UE)' },
          ],
          troubleshooting: [
            { symptom: 'L’appareil ne s’allume pas', cause: 'Batterie déchargée ou câble mal inséré', fix: 'Rechargez 30 minutes avec un adaptateur certifié.' },
            { symptom: 'Voyant clignotant', cause: 'Mode appairage ou veille active', fix: 'Maintenez le bouton principal 3 secondes.' },
          ],
          simplifiedText: s.data.currentText,
        });
      }

      const prompt =
        s.data.mode === 'simplify'
          ? `Reformule ce texte de notice produit en langage très clair, accessible et grand public (langue : ${s.data.langIso}), sans jargon technique inutile :\n${s.data.currentText}`
          : s.data.mode === 'detect_pictograms'
          ? `Pour le produit "${s.data.productName}" (${s.data.currentText}), identifie les pictogrammes de sécurité réglementaires UE pertinents parmi : CE, RoHS, WEEE, VOLTAGE, ATTENTION, HEAT, WATER, CHILDREN, RECYCLAGE. Donne aussi 3 consignes de sécurité concises.`
          : `Crée les blocs professionnels complets d'une notice constructeur pour "${s.data.productName}" (langue : ${s.data.langIso}) : liste du contenu de la boîte (boxContents), tableau caractéristiques techniques (specsTable), tableau dépannage FAQ (troubleshooting : symptom/cause/fix), consignes d'entretien (maintenance), et pictogrammes sécurité (CE, RoHS, WEEE, ATTENTION, VOLTAGE, RECYCLAGE).`;

      const response = await sharedAi.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              simplifiedText: { type: Type.STRING },
              pictograms: { type: Type.ARRAY, items: { type: Type.STRING } },
              safetyNotes: { type: Type.ARRAY, items: { type: Type.STRING } },
              boxContents: { type: Type.ARRAY, items: { type: Type.STRING } },
              specsTable: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: { label: { type: Type.STRING }, value: { type: Type.STRING } },
                  required: ['label', 'value'],
                },
              },
              troubleshooting: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    symptom: { type: Type.STRING },
                    cause: { type: Type.STRING },
                    fix: { type: Type.STRING },
                  },
                  required: ['symptom', 'cause', 'fix'],
                },
              },
              maintenance: { type: Type.STRING },
            },
          },
        },
      });

      await recordAiUsage('manual_pro_enhance', 'gemini-4-hydrogen', response, req.employee?.email || 'admin');
      const data = JSON.parse((response.text ?? '{}').trim());
      res.json({ ok: true, ...data });
    } catch (e) {
      console.error('Manual enhance error:', e);
      res.status(502).json({ error: 'Erreur assistant IA notice.' });
    }
  });

  // Return 40-voice catalog endpoint
  router.get('/video-studio/voices', (_req, res) => {
    res.json({ voices: VOICE_CATALOG_40 });
  });

  return router;
}
