import 'dotenv/config';
import express from 'express';
import path from 'path';
import fs from 'fs/promises';
import crypto from 'crypto';
import zlib from 'zlib';
import dns from 'dns/promises';
import net from 'net';
import { fileURLToPath } from 'url';
import { eq, desc, asc, lt, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { db } from './src/db/index.ts';
import {
  normalizeProductRequiredFieldsConfig,
  resolveProductCategoryClassification,
  validateProductRequiredFields,
} from './src/lib/productRequiredFields.ts';
import {
  canEditSupplierIdentifier,
  getSupplierIdentifiersPolicyFromAdminUi,
  normalizeSupplierFieldRule,
  normalizeSupplierIdentifiersPolicy,
} from './src/lib/supplierIdentifiersPolicy.ts';
import {
  languages,
  countries,
  employees,
  employeeLogs,
  companySettings,
  pdfTemplates,
  taxRules,
  shippingZones,
  carriers,
  carrierRanges,
  deliveryBadges,
  orderStatuses,
  aiSettings,
  categories,
  brands,
  suppliers,
  marginRules,
  products,
  productImages,
  productVideos,
  productPackItems,
  productVariants,
  productSupplierLinks,
  supplierImportDrafts,
  customers,
  orders,
  orderItems,
  orderHistory,
  documents,
  modules,
  moduleLogs,
  productManuals,
  customerDownloads,
  promotions,
  productStandards,
  rgpdRequests,
  newsletterSubscribers,
  newsletterCampaigns,
  cmsPages,
  footerLinks,
  contactMessages,
  attributeGroups,
  attributeValues,
  productFeatures,
  productFeatureValues,
  productFeatureAssignments,
  moduleMappings,
  companyDocSections,
  companyDocuments,
  aiVideoProjects,
  externalScrapeSites,
  externalScrapeDrafts,
  externalScrapeLogs,
  supplierPurchaseOrders,
  shippingRules,
  productReviews,
  currencies,
  productWarranties,
  productConditions,
  cronExecutionLogs,
  savTickets,
  type MarketplaceStockEntry,
  type MarketplaceStockConfig,
  type OrderPrivateAttachment,
  type OrderRefundDetails,
  type RefundMode,
} from './src/db/schema.ts';
import {
  requireAuth,
  enforcePermission,
  hasPermission,
  logEmployeeAction,
  type AuthRequest,
} from './src/middleware/auth.ts';
import {
  normalizePrivateNoteSpacing,
  prependPrivateNoteEntry,
} from './src/lib/privateNoteFormat.ts';
import { ensureSeeded, DEFAULT_ORDER_LAYOUT } from './src/server/seed.ts';
import { calculateProductPricing } from './src/server/pricing.ts';
import { CONNECTOR_REGISTRY } from './src/server/connectors.ts';
import {
  generateProductSeo,
  suggestCategoryMapping,
  generateSavReply,
  askBackofficeAssistant,
  assistSupplierImport,
  findGeminiModelMeta,
  getLiveAiTelemetrySummary,
  resolveSafeModel,
} from './src/server/ai.ts';
import { createSupplierOrdersAdminRouter } from './src/server/supplierOrdersRoutes.ts';
import { createSupplierRestockAdminRouter } from './src/server/supplierRestockRoutes.ts';
import { createLogManagementAdminRouter } from './src/server/logManagementRoutes.ts';
import {
  createCommerceExpansionAdminRouter,
  createPublicReviewsRouter,
  syncCarrierModuleToShopCarriers,
} from './src/server/commerceExpansionRoutes.ts';
import { createGoogleCenterAdminRouter } from './src/server/googleCenterRoutes.ts';
import {
  registerAdminModulesRoutes,
  securityShieldWafMiddleware,
} from './src/server/adminModulesRoutes.ts';
import { createSavAdminRouter } from './src/server/savRoutes.ts';
import {
  allocateUnifiedOrderNumber,
  ensureOrderDocumentFromTemplate,
  ensureLegacyOrderReferencesUnifiedOnce,
  unifyLegacyOrderReferences,
  syncCustomerAddressToOrders,
  ensureOrderAddressesRepairedOnce,
  sanitizePhoneValue,
} from './src/server/documentHelpers.ts';
import { sanitizeRichHtml } from './src/lib/htmlSanitizer.ts';
import { resolveModulePresentation } from './src/server/carrierModulesAndVat.ts';
import {
  createExtendedAdminRouter,
  createStorefrontPublicRouter,
  syncOrderStatusAttachments,
} from './src/server/extendedRoutes.ts';
import { createAdvancedAdminRouter } from './src/server/advancedRoutes.ts';
import {
  createSecurityAdminRouter,
  extractClientIp,
  recordTrackedEmployeeSession,
} from './src/server/securityRoutes.ts';
import { createWavePickingAdminRouter } from './src/server/wavePickingRoutes.ts';
import { createShippingLabelsAdminRouter } from './src/server/shippingLabelsRoutes.ts';
import { createConsumablesAdminRouter } from './src/server/consumablesRoutes.ts';
import { createAnalyticsAndClipperAdminRouter } from './src/server/analyticsAndClipperRoutes.ts';
import {
  createPublicVisitorTrackingRouter,
  createVisitorTrackingAdminRouter,
  passiveBotTrackerMiddleware,
} from './src/server/visitorTrackingRoutes.ts';
import {
  createPublicGoogleFeedsRouter,
  createGrowthModulesAdminRouter,
  resolveAutoEanForProduct,
} from './src/server/growthModulesRoutes.ts';
import {
  createTikTokLiveAdminRouter,
  createTikTokWebhookRouter,
} from './src/server/tiktokLiveRoutes.ts';
import {
  buildOrderStatusUpdateEmail,
  registerEmailSettingsRoutes,
  sanitizeWorkspaceEmailForClient,
  sendTransactionalEmail,
} from './src/server/emailService.ts';
import {
  deleteStockAlertById,
  dispatchAllPendingBackInStockAlerts,
  dispatchBackInStockAlertsForProduct,
  listStockAlerts,
  notifySingleStockAlertById,
} from './src/server/stockAlertsService.ts';
import {
  deleteAbandonedCartById,
  dispatchEligibleAbandonedCartReminders,
  getAbandonedCartsAndConfig,
  saveAbandonedCartConfig,
  sendAbandonedCartReminderById,
} from './src/server/abandonedCartsService.ts';
import { registerPaymentWebhookRoutes } from './src/server/paymentGateways.ts';
import { createExternalScraperAdminRouter } from './src/server/externalScraperRoutes.ts';
import {
  createPublicCronRouter,
  createPlatformExpansionAdminRouter,
  startInternalCronScheduler,
} from './src/server/platformExpansionRoutes.ts';
import {
  createNativeCommerceAdminRouter,
  createNativeCommercePublicRouter,
} from './src/server/nativeCommerceRoutes.ts';
import { createEnterpriseScaleAdminRouter } from './src/server/enterpriseScaleRoutes.ts';
import { createMpnAdminRouter } from './src/server/mpnRoutes.ts';
import { resolveAutoMpnForProduct } from './src/server/mpnService.ts';
import { startWeeklyModuleApiMonitor } from './src/server/moduleApiMonitor.ts';

function sanitizeMetaDescriptionServer(raw: string | undefined | null): string {
  if (!raw) return '';
  return String(raw)
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, ' et ')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;|&gt;/gi, ' ')
    .replace(/&#\d+;/g, ' ')
    .replace(/&[a-z]+;/gi, ' ')
    .replace(/[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}\u{2300}-\u{23FF}\u{FE00}-\u{FE0F}\u{200D}]/gu, '')
    .replace(/[•·▪▸►▶✓✔★☆◆◇■□●○※†‡§¶~^|`<>[\]{}\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
import {
  hashPassword,
  verifyPassword,
  generateSecurePassword,
  signEmployeeSession,
  verifyEmployeeSession,
  parseCookies,
  buildEmployeeCookieHeader,
  sanitizeCustomerRow,
  sanitizeEmployeeRow,
} from './src/server/passwordUtils.ts';
import { createPublicPlatformRouter } from './src/server/installerRoutes.ts';
import {
  isProductionMigrationHost,
  runProductionMigrations,
} from './src/db/migrateProduction.ts';
import {
  getPublicS3Status,
  testS3StorageConnection,
  parseValidatedImageDataUrl,
  uploadImageBuffer,
  offloadDataUrlToS3IfConfigured,
  readS3ObjectForProxy,
} from './src/server/s3Storage.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPLOADS_DIR = path.resolve(__dirname, 'uploads');
const VIDEOS_DIR = path.resolve(UPLOADS_DIR, 'videos');
let lastEmployeeLogPurgeMs = 0;

function parseId(raw: string | string[] | undefined): number | null {
  const val = Array.isArray(raw) ? raw[0] : raw;
  const n = Number(val);
  return Number.isInteger(n) && n > 0 ? n : null;
}

const ALLOWED_NOTIFICATION_MENUS = ['orders', 'sav', 'reviews', 'sales_tools', 'customers', 'modules'] as const;

interface StoredMenuNotificationSeenEntry {
  seenAt: string;
  seenIds: string[];
}

function getEmployeeNotificationKey(
  emp?: AuthRequest['employee'],
  fallbackEmail?: string
): string {
  if (emp?.id) return `emp:${emp.id}`;
  const normalizedEmail = (emp?.email || fallbackEmail || 'owner').trim().toLowerCase();
  return `email:${normalizedEmail}`;
}

function extractEmployeeSeenNotifications(
  workspaceConfig: Record<string, any> | null | undefined,
  empKey: string
): Record<string, StoredMenuNotificationSeenEntry> {
  const byEmp = workspaceConfig?._menuNotificationsSeenByEmployee;
  if (!byEmp || typeof byEmp !== 'object') return {};
  const raw = byEmp[empKey];
  if (!raw || typeof raw !== 'object') return {};
  const clean: Record<string, StoredMenuNotificationSeenEntry> = {};
  for (const menuKey of ALLOWED_NOTIFICATION_MENUS) {
    const entry = raw[menuKey];
    if (entry && typeof entry === 'object' && Array.isArray(entry.seenIds)) {
      clean[menuKey] = {
        seenAt: typeof entry.seenAt === 'string' ? entry.seenAt : '',
        seenIds: entry.seenIds.filter((x: unknown): x is string => typeof x === 'string'),
      };
    }
  }
  return clean;
}

function sanitizeUrl(url?: string): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (
    trimmed.startsWith('/') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://')
  ) {
    return trimmed;
  }
  // Allow safe raster data URLs (PNG/JPEG/WebP/ICO) up to 2.5MB for logos, favicons & Canvas-edited photos (SVG blocked)
  if (
    /^data:image\/(png|jpeg|jpg|webp|x-icon|vnd\.microsoft\.icon);base64,[A-Za-z0-9+/=]+$/.test(trimmed) &&
    trimmed.length <= 3_500_000
  ) {
    return trimmed;
  }
  return '';
}

function slugify(input: string): string {
  return (
    input
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || `item-${Date.now()}`
  );
}

function computeStockActive(
  mode: string,
  internalStock: number,
  virtualStock: number,
  bufferStock: number,
  manualValue: boolean
): boolean {
  const usableVirtual = Math.max(0, virtualStock - bufferStock);
  if (mode === 'internal_only') return internalStock > 0;
  if (mode === 'virtual_only') return usableVirtual > 0;
  if (mode === 'internal_or_virtual') return internalStock > 0 || usableVirtual > 0;
  return manualValue;
}

function isPrivateOrReservedIp(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (lower.startsWith('::ffff:')) {
    return isPrivateOrReservedIp(lower.slice(7));
  }
  if (net.isIPv4(lower)) {
    const parts = lower.split('.').map(Number);
    const [a, b] = parts;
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
    if (lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80') || lower.startsWith('ff')) {
      return true;
    }
    return false;
  }
  return true;
}

async function startServer() {
  try {
    const mig = await runProductionMigrations();
    if (mig.ok) {
      console.log(`[DB] ${mig.message}`);
    } else {
      console.error(`[DB] Migration non bloquante échouée: ${mig.error}`);
    }
  } catch (migErr) {
    console.error('[DB] Erreur inattendue lors de la migration de démarrage:', migErr);
  }

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Compression HTTP Gzip asynchrone non bloquante pour accélérer /api/bootstrap et les vues JSON
  app.use((req, res, next) => {
    const acceptEncoding = String(req.headers['accept-encoding'] || '');
    if (!acceptEncoding.includes('gzip') || req.method === 'HEAD') {
      return next();
    }
    const origJson = res.json.bind(res);
    res.json = ((body: any) => {
      if (res.headersSent || res.getHeader('Content-Encoding')) {
        return origJson(body);
      }
      try {
        const raw = Buffer.from(JSON.stringify(body), 'utf8');
        if (raw.length < 1024) {
          return origJson(body);
        }
        zlib.gzip(raw, { level: 6 }, (err, compressed) => {
          if (err || !compressed || res.headersSent) {
            return origJson(body);
          }
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('Content-Encoding', 'gzip');
          res.setHeader('Vary', 'Accept-Encoding');
          res.setHeader('Content-Length', String(compressed.length));
          res.end(compressed);
        });
        return res;
      } catch {
        return origJson(body);
      }
    }) as typeof res.json;
    next();
  });

  app.use(
    express.json({
      limit: '25mb',
      verify: (req, _res, buf) => {
        (req as express.Request & { rawBody?: Buffer }).rawBody = buf;
      },
    })
  );
  app.use(express.urlencoded({ extended: false }));
  // En-têtes de sécurité natifs (compatibles iframe preview) + Pare-feu applicatif WAF
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');
    next();
  });
  app.use(securityShieldWafMiddleware);

  // Serve locally downloaded videos/assets safely with browser caching
  await fs.mkdir(VIDEOS_DIR, { recursive: true });
  app.use(
    '/uploads',
    (_req, res, next) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      next();
    },
    express.static(UPLOADS_DIR, { maxAge: '1d' })
  );

  // Routes publiques d'installation production, healthcheck & authentification admin native
  app.use('/api', createPublicPlatformRouter());

  // Proxy média S3 / Cellar (fallback sécurisé si le bucket n'est pas en lecture publique directe)
  app.get('/api/media/s3/*', async (req, res) => {
    try {
      const key = String((req.params as any)[0] || '');
      const obj = await readS3ObjectForProxy(key);
      if (!obj) {
        return res.status(404).end();
      }
      res.setHeader('Content-Type', obj.contentType);
      res.setHeader('Cache-Control', obj.cacheControl);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      return res.send(obj.body);
    } catch {
      return res.status(404).end();
    }
  });

  // Protected API router
  const api = express.Router();
  api.use(requireAuth);

  // Stockage photos Cellar S3 / Cloudflare R2 (statut, test live & upload direct)
  api.get('/storage/status', (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'read')) return;
    res.json(getPublicS3Status());
  });

  api.post('/storage/test', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'write')) return;
    try {
      const result = await testS3StorageConnection();
      res.json(result);
    } catch (err: any) {
      res.status(400).json({
        ok: false,
        message: err?.message || 'Échec de connexion au stockage S3 Cellar.',
      });
    }
  });

  api.post('/storage/upload-image', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    try {
      const dataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl : '';
      const folder = typeof req.body?.folder === 'string' ? req.body.folder : 'products';
      const parsed = parseValidatedImageDataUrl(dataUrl);
      const uploaded = await uploadImageBuffer({
        buffer: parsed.buffer,
        mimeType: parsed.mimeType,
        ext: parsed.ext,
        folder,
        localUploadsDir: UPLOADS_DIR,
      });
      res.json({ ok: true, ...uploaded });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Erreur lors de l’envoi de l’image.' });
    }
  });

  // =========================================================================
  // BOOTSTRAP & DASHBOARD
  // =========================================================================
  api.get('/bootstrap', async (req: AuthRequest, res) => {
    try {
      await ensureSeeded();
      await ensureLegacyOrderReferencesUnifiedOnce();
      await ensureOrderAddressesRepairedOnce();

      const companyRows = await db.select().from(companySettings).limit(1);
      const companyCfg = companyRows[0] || null;

      // Auto-purge employee logs throttled to once per hour
      if (companyCfg?.autoPurgeLogs && companyCfg.logRetentionDays > 0) {
        const nowMs = Date.now();
        if (nowMs - lastEmployeeLogPurgeMs >= 3600_000) {
          lastEmployeeLogPurgeMs = nowMs;
          const cutoff = new Date(nowMs - companyCfg.logRetentionDays * 24 * 60 * 60 * 1000);
          await db.delete(employeeLogs).where(lt(employeeLogs.createdAt, cutoff)).catch(() => {});
        }
      }

      // Exécution par vagues maîtrisées (compatible PostgreSQL DEV 5 connexions sur Clever Cloud tout en restant rapide)
      const [
        langRows,
        countryRows,
        empRows,
        empLogRows,
        pdfRows,
        taxRows,
        zoneRows,
        carrierRows,
        rangeRows,
        badgeRows,
        statusRows,
        aiRows,
      ] = await Promise.all([
        db.select().from(languages).orderBy(asc(languages.sortOrder)),
        db.select().from(countries).orderBy(asc(countries.name)),
        db.select().from(employees).orderBy(asc(employees.id)),
        db.select().from(employeeLogs).orderBy(desc(employeeLogs.createdAt)).limit(150),
        db.select().from(pdfTemplates).orderBy(asc(pdfTemplates.id)),
        db.select().from(taxRules).orderBy(asc(taxRules.id)),
        db.select().from(shippingZones).orderBy(asc(shippingZones.id)),
        db.select().from(carriers).orderBy(asc(carriers.id)),
        db.select().from(carrierRanges).orderBy(asc(carrierRanges.minVal)),
        db.select().from(deliveryBadges).orderBy(asc(deliveryBadges.id)),
        db.select().from(orderStatuses).orderBy(asc(orderStatuses.sortOrder)),
        db.select().from(aiSettings).limit(1),
      ]);

      const [
        catRows,
        brandRows,
        supplierRows,
        ruleRows,
        productRows,
        imageRows,
        videoRows,
        packRows,
        variantRows,
        linkRows,
        draftRows,
      ] = await Promise.all([
        db.select().from(categories).orderBy(asc(categories.sortOrder), asc(categories.name)),
        db.select().from(brands).orderBy(asc(brands.name)),
        db.select().from(suppliers).orderBy(asc(suppliers.id)),
        db.select().from(marginRules).orderBy(asc(marginRules.priority)),
        db.select().from(products).orderBy(desc(products.id)),
        db.select().from(productImages).orderBy(asc(productImages.position)),
        db.select().from(productVideos).orderBy(asc(productVideos.position)),
        db.select().from(productPackItems).orderBy(asc(productPackItems.id)),
        db.select().from(productVariants).orderBy(asc(productVariants.id)),
        db.select().from(productSupplierLinks).orderBy(asc(productSupplierLinks.id)),
        db.select().from(supplierImportDrafts).orderBy(desc(supplierImportDrafts.updatedAt)),
      ]);

      const [
        customerRows,
        orderRows,
        orderItemRows,
        orderHistRows,
        docRows,
        moduleRows,
        logRows,
        manualRows,
        downloadRows,
        promoRows,
        standardRows,
      ] = await Promise.all([
        db.select().from(customers).orderBy(desc(customers.id)),
        db.select().from(orders).orderBy(desc(orders.createdAt)),
        db.select().from(orderItems).orderBy(asc(orderItems.id)),
        db.select().from(orderHistory).orderBy(desc(orderHistory.createdAt)),
        db.select().from(documents).orderBy(desc(documents.createdAt)),
        db.select().from(modules).orderBy(asc(modules.id)),
        db.select().from(moduleLogs).orderBy(desc(moduleLogs.createdAt)).limit(60),
        db.select().from(productManuals).orderBy(desc(productManuals.updatedAt)),
        db.select().from(customerDownloads).orderBy(desc(customerDownloads.createdAt)).limit(200),
        db.select().from(promotions).orderBy(desc(promotions.createdAt)),
        db.select().from(productStandards).orderBy(asc(productStandards.id)),
      ]);

      const [
        rgpdRows,
        subRows,
        campRows,
        cmsRows,
        footerRows,
        contactRows,
        attrGroupRows,
        attrValRows,
        mappingRows,
        docSectionRows,
        companyDocRows,
      ] = await Promise.all([
        db.select().from(rgpdRequests).orderBy(desc(rgpdRequests.createdAt)),
        db.select().from(newsletterSubscribers).orderBy(desc(newsletterSubscribers.subscribedAt)),
        db.select().from(newsletterCampaigns).orderBy(desc(newsletterCampaigns.createdAt)),
        db.select().from(cmsPages).orderBy(asc(cmsPages.sortOrder), asc(cmsPages.id)),
        db.select().from(footerLinks).orderBy(asc(footerLinks.sortOrder), asc(footerLinks.id)),
        db.select().from(contactMessages).orderBy(desc(contactMessages.createdAt)),
        db.select().from(attributeGroups).orderBy(asc(attributeGroups.sortOrder), asc(attributeGroups.id)),
        db.select().from(attributeValues).orderBy(asc(attributeValues.sortOrder), asc(attributeValues.id)),
        db.select().from(moduleMappings).orderBy(asc(moduleMappings.moduleCode), asc(moduleMappings.id)),
        db.select().from(companyDocSections).orderBy(asc(companyDocSections.sortOrder), asc(companyDocSections.id)),
        db.select().from(companyDocuments).orderBy(desc(companyDocuments.createdAt)),
      ]);

      const [
        videoProjectRows,
        extScrapeSiteRows,
        extScrapeDraftRows,
        extScrapeLogRows,
        supplierPoRows,
        shippingRuleRows,
        reviewRows,
        currencyRows,
        warrantyRows,
        conditionRows,
        cronLogRows,
        openSavTicketRows,
        featureRows,
        featureValRows,
        featureAssignRows,
      ] = await Promise.all([
        db.select().from(aiVideoProjects).orderBy(desc(aiVideoProjects.updatedAt)),
        db.select().from(externalScrapeSites).orderBy(desc(externalScrapeSites.updatedAt)),
        db.select().from(externalScrapeDrafts).orderBy(desc(externalScrapeDrafts.updatedAt)),
        db.select().from(externalScrapeLogs).orderBy(desc(externalScrapeLogs.createdAt)).limit(80),
        db.select().from(supplierPurchaseOrders).orderBy(desc(supplierPurchaseOrders.createdAt)),
        db.select().from(shippingRules).orderBy(asc(shippingRules.priority), asc(shippingRules.id)),
        db.select().from(productReviews).orderBy(desc(productReviews.createdAt)),
        db.select().from(currencies).orderBy(desc(currencies.isDefault), asc(currencies.sortOrder), asc(currencies.isoCode)),
        db.select().from(productWarranties).orderBy(asc(productWarranties.sortOrder), asc(productWarranties.id)),
        db.select().from(productConditions).orderBy(asc(productConditions.sortOrder), asc(productConditions.id)),
        db.select().from(cronExecutionLogs).orderBy(desc(cronExecutionLogs.createdAt)).limit(100),
        db.select({ id: savTickets.id, status: savTickets.status }).from(savTickets).catch(() => []),
        db.select().from(productFeatures).orderBy(asc(productFeatures.sortOrder), asc(productFeatures.id)).catch(() => []),
        db.select().from(productFeatureValues).orderBy(asc(productFeatureValues.sortOrder), asc(productFeatureValues.id)).catch(() => []),
        db.select().from(productFeatureAssignments).orderBy(asc(productFeatureAssignments.sortOrder), asc(productFeatureAssignments.id)).catch(() => []),
      ]);

      // Indexation O(N) en mémoire pour supporter des milliers de produits/commandes sans boucles imbriquées O(N²)
      const groupByKey = <T,>(rows: T[], keyFn: (r: T) => number | null | undefined): Map<number, T[]> => {
        const map = new Map<number, T[]>();
        for (const r of rows) {
          const k = keyFn(r);
          if (k == null) continue;
          const bucket = map.get(k);
          if (bucket) bucket.push(r);
          else map.set(k, [r]);
        }
        return map;
      };

      const imagesByProd = groupByKey(imageRows, (i) => i.productId);
      const videosByProd = groupByKey(videoRows, (v) => v.productId);
      const packItemsByProd = groupByKey(packRows, (pk) => pk.packProductId);
      const variantsByProd = groupByKey(variantRows, (v) => v.productId);
      const linksByProd = groupByKey(linkRows, (l) => l.productId);
      const featuresByProd = groupByKey(featureAssignRows, (fa) => fa.productId);
      const rangesByCarrier = groupByKey(rangeRows, (r) => r.carrierId);

      const catRefList = catRows.map((c) => ({ id: c.id, parentId: c.parentId ?? null }));
      const enrichedProducts = productRows.map((p) => {
        const resolvedCats = resolveProductCategoryClassification(
          {
            categoryIds: Array.isArray(p.categoryIds) ? p.categoryIds : [],
            defaultCategoryId: p.defaultCategoryId ?? null,
            categoryId: p.categoryId ?? null,
            subCategoryId: p.subCategoryId ?? null,
          },
          catRefList
        );
        return {
          ...p,
          categoryIds: resolvedCats.categoryIds,
          defaultCategoryId: resolvedCats.defaultCategoryId,
          images: imagesByProd.get(p.id) || [],
          videos: videosByProd.get(p.id) || [],
          packItems: packItemsByProd.get(p.id) || [],
          variants: variantsByProd.get(p.id) || [],
          supplierLinks: linksByProd.get(p.id) || [],
          features: featuresByProd.get(p.id) || [],
        };
      });

      const enrichedCarriers = carrierRows.map((c) => ({
        ...c,
        ranges: rangesByCarrier.get(c.id) || [],
      }));

      const safeCustomers = customerRows.map(sanitizeCustomerRow);
      const safeEmployees = empRows.map(sanitizeEmployeeRow);

      const customerById = new Map(safeCustomers.map((c) => [c.id, c]));
      const statusById = new Map(statusRows.map((s) => [s.id, s]));
      const carrierById = new Map(carrierRows.map((c) => [c.id, c]));
      const orderItemsByOrder = groupByKey(orderItemRows, (i) => i.orderId);
      const orderHistByOrder = groupByKey(orderHistRows, (h) => h.orderId);
      const docsByOrder = groupByKey(docRows, (d) => d.orderId);
      const supplierPosByOrder = groupByKey(supplierPoRows, (po) => po.orderId);

      const enrichedOrders = orderRows.map((o) => ({
        ...o,
        customer: o.customerId ? customerById.get(o.customerId) || null : null,
        status: o.statusId ? statusById.get(o.statusId) || null : null,
        carrier: o.carrierId ? carrierById.get(o.carrierId) || null : null,
        items: orderItemsByOrder.get(o.id) || [],
        history: orderHistByOrder.get(o.id) || [],
        documents: docsByOrder.get(o.id) || [],
        supplierPurchaseOrders: supplierPosByOrder.get(o.id) || [],
      }));

      const visibleModuleRows =
        req.employee && !req.employee.isSuperAdmin && !req.employee.allowAllModules
          ? moduleRows.filter((m) => req.employee!.allowedModuleCodes.includes(m.code))
          : moduleRows;

      const canViewModuleSecrets = Boolean(
        req.employee?.isSuperAdmin ||
          req.employee?.permissions?.modules?.write ||
          req.employee?.permissions?.settings?.write
      );
      const SECRET_CONFIG_KEY_RE =
        /(secret|password|privatekey|apikey|token|passphrase|credential|webhooksecret)/i;

      const sanitizeModuleConfigForRole = (rawCfg: Record<string, any> | null | undefined) => {
        const cfg = rawCfg && typeof rawCfg === 'object' ? { ...rawCfg } : {};
        if (canViewModuleSecrets) return cfg;
        for (const k of Object.keys(cfg)) {
          if (SECRET_CONFIG_KEY_RE.test(k) && typeof cfg[k] === 'string' && cfg[k].trim().length > 0) {
            cfg[k] = '••••••••';
          }
        }
        return cfg;
      };

      const aiTelemetry = await getLiveAiTelemetrySummary().catch(() => null);

      const enrichedModules = visibleModuleRows.map((m) => {
        const reg = CONNECTOR_REGISTRY[m.code];
        const pres = resolveModulePresentation(reg || { code: m.code, name: m.name, description: m.description, category: m.category });
        const baseCfg = sanitizeModuleConfigForRole(m.config as Record<string, any>);
        if (m.code === 'ai_central_hub' && aiTelemetry) {
          baseCfg.activeModel = aiTelemetry.activeModel;
          baseCfg.billingMode = aiTelemetry.effectiveBillingMode;
          baseCfg.freeDailyQuota = aiTelemetry.freeDailyRequestLimit;
          baseCfg.callsToday = aiTelemetry.callsToday;
          baseCfg.tokensToday = aiTelemetry.tokensToday;
          baseCfg.tokensMonth = aiTelemetry.tokensMonth;
          baseCfg.estimatedSpendEur = aiTelemetry.spentMonthEur;
          baseCfg.paidCreditsEur = aiTelemetry.monthlyBudgetLimitEur;
          baseCfg.remainingCreditsEur = aiTelemetry.remainingBudgetEur;
          baseCfg.monthlyBudgetEur = aiTelemetry.monthlyBudgetLimitEur;
        }
        return {
          ...m,
          config: baseCfg,
          configSchema: reg?.configSchema || [],
          securityBadge: reg?.securityBadge || '',
          changelog: reg?.changelog || '',
          providerSummary: pres.providerSummary,
          websiteUrl: pres.websiteUrl,
        };
      });

      const resolvedOrderLayout = (() => {
        if (!companyCfg?.orderLayoutConfig || companyCfg.orderLayoutConfig.length === 0) {
          return DEFAULT_ORDER_LAYOUT;
        }
        const blocks = companyCfg.orderLayoutConfig.filter((b) => b.key !== 'supplier_orders');
        if (!blocks.some((b) => b.key === 'payment_info')) {
          blocks.push({
            key: 'payment_info',
            label: 'Paiement, Géolocalisation IP & Score Risque',
            zone: 'right' as const,
            order: 2,
            visible: true,
          });
        }
        return blocks;
      })();

      const savOpenIds: string[] = [
        ...openSavTicketRows
          .filter((t) => t.status !== 'resolved' && t.status !== 'closed')
          .map((t) => `ticket:${t.id}`),
        ...contactRows
          .filter((c) => c.status === 'new' || c.status === 'nouveau')
          .map((c) => `contact:${c.id}`),
      ];

      const empNotifKey = getEmployeeNotificationKey(req.employee, req.dbUser?.email);
      const rawWorkspaceCfg = (companyCfg?.workspaceModulesConfig || {}) as Record<string, any>;
      const employeeMenuNotificationsSeen = extractEmployeeSeenNotifications(rawWorkspaceCfg, empNotifKey);
      const publicWorkspaceCfg = sanitizeWorkspaceEmailForClient(rawWorkspaceCfg);

      // Ne jamais exposer les secrets serveur (GitHub token, SFTP/S3/Backup passphrase) dans /api/bootstrap
      const sanitizedAdminUiConfig = (() => {
        if (!companyCfg?.adminUiConfig || typeof companyCfg.adminUiConfig !== 'object') {
          return companyCfg?.adminUiConfig;
        }
        const uiClone = { ...(companyCfg.adminUiConfig as Record<string, any>) };
        if (uiClone.softwareUpdater && typeof uiClone.softwareUpdater === 'object') {
          const { githubToken, ...safeUpdater } = uiClone.softwareUpdater as Record<string, any>;
          uiClone.softwareUpdater = {
            ...safeUpdater,
            hasToken: Boolean(typeof githubToken === 'string' && githubToken.trim().length > 0),
          };
        }
        if (uiClone.systemBackup && typeof uiClone.systemBackup === 'object') {
          const { remoteSecret, encryptionPassphrase, ...safeBackup } = uiClone.systemBackup as Record<string, any>;
          uiClone.systemBackup = {
            ...safeBackup,
            hasRemoteSecret: Boolean(remoteSecret),
            hasEncryptionPassphrase: Boolean(encryptionPassphrase),
          };
        }
        if (uiClone.ftpManager && typeof uiClone.ftpManager === 'object') {
          const { ftpPassword, ...safeFtp } = uiClone.ftpManager as Record<string, any>;
          uiClone.ftpManager = {
            ...safeFtp,
            hasPassword: Boolean(ftpPassword),
          };
        }
        return uiClone;
      })();

      res.json({
        user: req.dbUser,
        currentEmployee: req.employee,
        company: companyCfg
          ? {
              ...companyCfg,
              adminUiConfig: sanitizedAdminUiConfig,
              workspaceModulesConfig: publicWorkspaceCfg,
              brandLogoConfig: companyCfg.brandLogoConfig || { widthPx: 96, heightPx: 96, fitMode: 'contain' },
              productRequiredFieldsConfig: normalizeProductRequiredFieldsConfig(companyCfg.productRequiredFieldsConfig),
              customerAuthConfig: Object.assign(
                {
                  requirePasswordOnStorefront: true,
                  allowGuestCheckout: true,
                  allowSelfRegistration: true,
                  sendWelcomeEmailWithPassword: true,
                  minPasswordLength: 8,
                  emailVerificationMode: 'non_blocking' as const,
                  requireEmailConfirmationField: true,
                  enableEmailTypoSuggestions: true,
                  showPasswordVisibilityToggle: true,
                  verificationCodeExpiryMinutes: 20,
                  verificationRedirectTarget: 'cart' as const,
                  verificationEmailSubject: 'Confirmez votre adresse email — {shop_name}',
                  verificationEmailBody:
                    'Bonjour {first_name},\n\nMerci d’avoir créé votre compte client sur {shop_name}.\n\nPour sécuriser votre compte et être certain de bien recevoir vos confirmations de commande, factures et suivis de colis, confirmez votre adresse email en cliquant sur le bouton ci-dessous ou en saisissant le code : {verification_code} (valable {expiry_minutes} minutes).\n\nVous serez automatiquement redirigé vers votre panier / espace client.\n\nÀ très vite,\nL’équipe {shop_name}',
                  verificationEmailButtonLabel: 'Confirmer mon email et accéder à mon panier',
                },
                companyCfg.customerAuthConfig || {}
              ),
              orderLayoutConfig: resolvedOrderLayout,
              rioIossConfig: companyCfg.rioIossConfig || {
                rioNumber: '',
                eoriNumber: '',
                iossEnabled: true,
                autoIncludeOnChinaOrders: true,
                thresholdEur: 150,
                customsNotes: '',
              },
            }
          : null,
        languages: langRows,
        countries: countryRows,
        employees: safeEmployees,
        employeeLogs: empLogRows,
        pdfTemplates: pdfRows,
        taxRules: taxRows,
        shippingZones: zoneRows,
        carriers: enrichedCarriers,
        shippingRules: shippingRuleRows,
        productReviews: reviewRows,
        deliveryBadges: badgeRows,
        orderStatuses: statusRows,
        aiSettings: aiRows[0] || null,
        aiTelemetry: aiTelemetry || undefined,
        categories: catRows,
        brands: brandRows,
        suppliers: supplierRows,
        marginRules: ruleRows,
        products: enrichedProducts,
        importDrafts: draftRows,
        customers: safeCustomers,
        orders: enrichedOrders,
        documents: docRows,
        modules: enrichedModules,
        moduleLogs: logRows,
        productManuals: manualRows,
        customerDownloads: downloadRows,
        promotions: promoRows,
        productStandards: standardRows,
        rgpdRequests: rgpdRows,
        newsletterSubscribers: subRows,
        newsletterCampaigns: campRows,
        cmsPages: cmsRows,
        footerLinks: footerRows,
        contactMessages: contactRows,
        attributeGroups: attrGroupRows.map((g) => ({
          ...g,
          values: attrValRows.filter((v) => v.groupId === g.id),
        })),
        productFeatures: featureRows.map((f) => ({
          ...f,
          values: featureValRows.filter((v) => v.featureId === f.id),
        })),
        moduleMappings: mappingRows,
        companyDocSections: docSectionRows,
        companyDocuments: companyDocRows,
        aiVideoProjects: videoProjectRows,
        externalScrapeSites: extScrapeSiteRows,
        externalScrapeDrafts: extScrapeDraftRows,
        externalScrapeLogs: extScrapeLogRows,
        currencies: currencyRows,
        productWarranties: warrantyRows,
        productConditions: conditionRows,
        cronLogs: cronLogRows,
        savOpenCount: savOpenIds.length,
        savOpenIds,
        employeeMenuNotificationsSeen,
      });
    } catch (error: unknown) {
      console.error('Bootstrap error:', error);
      const errObj = error as { code?: string; message?: string; cause?: { code?: string; message?: string } };
      const pgCode = errObj?.code || errObj?.cause?.code || '';
      const rawMsg = errObj?.cause?.message || errObj?.message || '';
      const safeDetail = req.employee?.isSuperAdmin
        ? [pgCode, rawMsg.slice(0, 180)].filter(Boolean).join(' — ')
        : '';
      res.status(500).json({
        error: safeDetail
          ? `Impossible de charger les données du back-office (${safeDetail}).`
          : 'Impossible de charger les données du back-office.',
      });
    }
  });

  // =========================================================================
  // NOTIFICATIONS DE MENU VUES PAR EMPLOYÉ (PERSISTANCE SERVEUR INDIVIDUELLE)
  // =========================================================================
  api.post('/me/menu-notifications/seen', async (req: AuthRequest, res) => {
    const parsed = z
      .object({
        menuId: z.enum(ALLOWED_NOTIFICATION_MENUS),
        seenIds: z.array(z.string().min(1).max(120)).max(2000),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Paramètres de notification invalides.' });
    }

    try {
      const existingRows = await db.select().from(companySettings).limit(1);
      if (existingRows.length === 0) {
        return res.status(404).json({ error: 'Paramètres société introuvables.' });
      }
      const existing = existingRows[0];
      const empKey = getEmployeeNotificationKey(req.employee, req.dbUser?.email);
      const currentWs = (existing.workspaceModulesConfig || {}) as Record<string, any>;
      const allByEmp: Record<string, Record<string, StoredMenuNotificationSeenEntry>> =
        currentWs._menuNotificationsSeenByEmployee &&
        typeof currentWs._menuNotificationsSeenByEmployee === 'object'
          ? { ...currentWs._menuNotificationsSeenByEmployee }
          : {};

      const currentEmpMap = extractEmployeeSeenNotifications(currentWs, empKey);
      const prevEntry = currentEmpMap[parsed.data.menuId];
      const mergedIds = Array.from(
        new Set([...(prevEntry?.seenIds || []), ...parsed.data.seenIds])
      ).slice(-2000);
      const seenAt = new Date().toISOString();

      const nextEmpMap: Record<string, StoredMenuNotificationSeenEntry> = {
        ...currentEmpMap,
        [parsed.data.menuId]: {
          seenAt,
          seenIds: mergedIds,
        },
      };
      allByEmp[empKey] = nextEmpMap;

      await db
        .update(companySettings)
        .set({
          workspaceModulesConfig: {
            ...currentWs,
            _menuNotificationsSeenByEmployee: allByEmp,
          },
          updatedAt: new Date(),
        })
        .where(eq(companySettings.id, existing.id));

      return res.json({
        menuId: parsed.data.menuId,
        seenAt,
        seenIds: mergedIds,
        employeeMenuNotificationsSeen: nextEmpMap,
      });
    } catch (error: unknown) {
      console.error('Mark menu notification seen error:', error);
      return res.status(500).json({ error: 'Impossible d’enregistrer l’état de lecture de la notification.' });
    }
  });

  // =========================================================================
  // MEDIA: SSRF-SAFE SUPPLIER VIDEO DOWNLOADER
  // =========================================================================
  api.post('/media/download-video', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    const s = z.object({
      videoUrl: z.string().url(),
      title: z.string().default('Vidéo produit'),
    }).safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'URL vidéo invalide.' });

    try {
      const parsed = new URL(s.data.videoUrl);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        return res.status(400).json({ error: 'Seules les URL HTTP/HTTPS sont autorisées.' });
      }
      if (parsed.username || parsed.password) {
        return res.status(400).json({ error: 'URL non autorisée.' });
      }

      const resolved = await dns.lookup(parsed.hostname, { all: true });
      if (!resolved.length || resolved.some((r) => isPrivateOrReservedIp(r.address))) {
        return res.status(400).json({ error: 'Adresse distante bloquée par la protection réseau (SSRF).' });
      }

      const response = await fetch(parsed.toString(), {
        method: 'GET',
        redirect: 'error',
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) {
        return res.status(502).json({ error: `Le serveur distant a renvoyé une erreur (${response.status}).` });
      }

      const contentType = (response.headers.get('content-type') || '').toLowerCase();
      const contentLength = Number(response.headers.get('content-length') || '0');
      const MAX_BYTES = 25 * 1024 * 1024;
      if (contentLength > MAX_BYTES) {
        return res.status(413).json({ error: 'La vidéo dépasse la taille maximale autorisée (25 Mo).' });
      }

      let ext = 'mp4';
      if (contentType.includes('webm') || parsed.pathname.endsWith('.webm')) ext = 'webm';
      else if (contentType.includes('quicktime') || parsed.pathname.endsWith('.mov')) ext = 'mov';
      else if (!contentType.startsWith('video/') && !/\.(mp4|webm|mov)$/i.test(parsed.pathname)) {
        return res.status(400).json({ error: 'Le fichier distant n’est pas une vidéo valide (MP4/WebM/MOV).' });
      }

      const arrayBuf = await response.arrayBuffer();
      if (arrayBuf.byteLength > MAX_BYTES) {
        return res.status(413).json({ error: 'La vidéo dépasse 25 Mo.' });
      }

      const fileName = `${crypto.randomUUID()}.${ext}`;
      const targetPath = path.resolve(VIDEOS_DIR, fileName);
      if (!targetPath.startsWith(VIDEOS_DIR + path.sep)) {
        return res.status(400).json({ error: 'Chemin de fichier invalide.' });
      }

      await fs.writeFile(targetPath, Buffer.from(arrayBuf));
      const localUrl = `/uploads/videos/${fileName}`;
      await logEmployeeAction(req, 'download', 'media_video', `Vidéo téléchargée sur serveur (${localUrl})`);
      res.json({ url: localUrl, sourceType: 'server_file', title: s.data.title, sizeBytes: arrayBuf.byteLength });
    } catch (err: any) {
      console.error('Download video error:', err);
      res.status(502).json({
        error: err?.name === 'TimeoutError'
          ? 'Délai dépassé lors du téléchargement de la vidéo.'
          : 'Impossible de télécharger cette vidéo sur le serveur (vérifiez que le lien direct MP4/WebM est public).',
      });
    }
  });

  // =========================================================================
  // PRICING PREVIEW & PRODUCTS CRUD
  // =========================================================================
  api.post('/products/preview-price', (req, res) => {
    const schema = z.object({
      purchasePriceHt: z.number().min(0),
      supplierShippingCostHt: z.number().min(0).default(0),
      taxRate: z.number().min(0).max(100).default(20),
      calcType: z.string().default('percentage'),
      ruleValue: z.number().default(45),
      includeSupplierShipping: z.boolean().default(true),
      freeShippingByAddingCost: z.boolean().default(false),
      roundingRule: z.string().default('0.90'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Paramètres de calcul invalides.' });
    }
    return res.json(calculateProductPricing(parsed.data));
  });

  const productPayloadSchema = z.object({
    sku: z.string().min(1),
    ean13: z.string().default(''),
    manufacturerCode: z.string().default(''),
    supplierSku: z.string().default(''),
    supplierEan13: z.string().default(''),
    supplierMpn: z.string().default(''),
    autoGenerateMpn: z.boolean().optional(),
    name: z.string().min(1),
    slug: z.string().optional(),
    shortDescription: z.string().default(''),
    description: z.string().default(''),
    metaTitle: z.string().default(''),
    metaDescription: z.string().default(''),
    translations: z.record(z.string(), z.any()).default({}),
    categoryId: z.number().nullable().optional(),
    subCategoryId: z.number().nullable().optional(),
    categoryIds: z.array(z.number().int().positive()).optional(),
    defaultCategoryId: z.number().int().positive().nullable().optional(),
    brandId: z.number().nullable().optional(),
    taxRuleId: z.number().nullable().optional(),
    marginRuleId: z.number().nullable().optional(),
    defaultSupplierId: z.number().nullable().optional(),
    purchasePriceHt: z.number().min(0).default(0),
    supplierShippingCostHt: z.number().min(0).default(0),
    includeShippingInPrice: z.boolean().default(false),
    salePriceHt: z.number().min(0).default(0),
    salePriceTtc: z.number().min(0).default(0),
    marginAmount: z.number().default(0),
    marginPercent: z.number().default(0),
    internalStock: z.number().int().min(0).default(0),
    virtualStock: z.number().int().min(0).default(0),
    bufferStock: z.number().int().min(0).default(3),
    lowStockThreshold: z.number().int().min(0).default(5),
    depotLocation: z.string().default(''),
    supplierWarehouseStocks: z.array(z.object({
      countryCode: z.string().min(2),
      label: z.string().default(''),
      stock: z.number().int().min(0).default(0),
      leadTimeDays: z.number().int().min(0).default(5),
    })).default([]),
    marketplaceStocks: z.array(z.object({
      marketplaceCode: z.string().min(1),
      quantity: z.number().int().min(0).default(0),
      warehouseLabel: z.string().optional().default(''),
      sku: z.string().optional().default(''),
      updatedAt: z.string().optional(),
    })).default([]),
    stockActivationMode: z.enum(['manual', 'internal_only', 'virtual_only', 'internal_or_virtual']).default('manual'),
    weightKg: z.number().min(0).default(0.3),
    lengthCm: z.number().min(0).default(15),
    widthCm: z.number().min(0).default(10),
    heightCm: z.number().min(0).default(5),
    shippingRuleId: z.number().int().positive().nullable().optional(),
    selectedCarrierIds: z.array(z.number().int().positive()).default([]),
    freeShipping: z.boolean().default(false),
    additionalShippingCostHt: z.number().min(0).default(0),
    carrierPriceOverrides: z.array(z.object({
      carrierId: z.number().int().positive(),
      customPriceHt: z.number().min(0).nullable().optional(),
      freeShipping: z.boolean().default(false),
      enabled: z.boolean().default(true),
    })).default([]),
    hasVariants: z.boolean().default(false),
    isPack: z.boolean().default(false),
    isDraft: z.boolean().default(false),
    isFeatured: z.boolean().default(false),
    isNew: z.boolean().default(true),
    isSelected: z.boolean().default(false),
    standardIds: z.array(z.number().int()).default([]),
    customComplianceNote: z.string().default(''),
    warrantyId: z.number().int().positive().nullable().optional(),
    conditionId: z.number().int().positive().nullable().optional(),
    supplierDocs: z.array(z.object({
      id: z.string(),
      title: z.string(),
      docType: z.enum(['rohs', 'manual', 'certificate', 'datasheet']).default('manual'),
      langIso: z.string().optional(),
      url: z.string().optional(),
      contentText: z.string().optional(),
      isActive: z.boolean().default(false),
      sourceSupplier: z.string().optional(),
      createdAt: z.string().optional(),
    })).optional(),
    tiktokChannel: z.enum(['both', 'shop_only', 'live_auction_only', 'disabled']).optional(),
    tiktokAuctionMeta: z.object({
      startPriceTtc: z.number().min(0).nullable().optional(),
      reservePriceTtc: z.number().min(0).nullable().optional(),
      bidStepEur: z.number().min(0).nullable().optional(),
      referenceLinks: z.array(z.object({ label: z.string().max(120), url: z.string().max(500) })).optional(),
      liveNotes: z.string().max(500).optional(),
    }).optional(),
    sourceModule: z.string().default('manual'),
    externalProductId: z.string().default(''),
    isActive: z.boolean().default(true),
    images: z.array(z.object({
      url: z.string(),
      metaTitle: z.string().default(''),
      altText: z.string().default(''),
      legend: z.string().default(''),
      isCover: z.boolean().default(false),
      position: z.number().int().default(0),
    })).optional(),
    videos: z.array(z.object({
      title: z.string().default(''),
      url: z.string().min(1),
      sourceType: z.enum(['url', 'server_file', 'youtube']).default('url'),
      posterUrl: z.string().default(''),
      position: z.number().int().default(0),
    })).optional(),
    packItems: z.array(z.object({
      componentProductId: z.number().int().positive(),
      quantity: z.number().int().min(1).default(1),
    })).optional(),
    variants: z.array(z.object({
      id: z.number().optional(),
      sku: z.string().min(1),
      ean13: z.string().default(''),
      manufacturerCode: z.string().default(''),
      supplierSku: z.string().default(''),
      supplierEan13: z.string().default(''),
      supplierMpn: z.string().default(''),
      label: z.string().min(1),
      attributes: z.record(z.string(), z.string()).default({}),
      purchasePriceHt: z.number().min(0).default(0),
      supplierShippingCostHt: z.number().min(0).default(0),
      salePriceHt: z.number().min(0).default(0),
      salePriceTtc: z.number().min(0).default(0),
      internalStock: z.number().int().min(0).default(0),
      virtualStock: z.number().int().min(0).default(0),
      bufferStock: z.number().int().min(0).default(2),
      marketplaceStocks: z.array(z.object({
        marketplaceCode: z.string().min(1),
        quantity: z.number().int().min(0).default(0),
        warehouseLabel: z.string().optional().default(''),
        sku: z.string().optional().default(''),
        updatedAt: z.string().optional(),
      })).default([]),
      stockActivationMode: z.enum(['manual', 'internal_only', 'virtual_only', 'internal_or_virtual']).default('manual'),
      weightKg: z.number().min(0).default(0.3),
      isDefault: z.boolean().default(false),
      isActive: z.boolean().default(true),
    })).optional(),
    supplierLinks: z.array(z.object({
      supplierId: z.number().int().positive(),
      variantId: z.number().nullable().optional(),
      supplierSku: z.string().min(1),
      supplierProductUrl: z.string().default(''),
      purchasePriceHt: z.number().min(0).default(0),
      shippingCostHt: z.number().min(0).default(0),
      virtualStock: z.number().int().min(0).default(0),
      bufferStock: z.number().int().min(0).default(3),
      leadTimeDays: z.number().int().min(0).default(5),
      isPrimary: z.boolean().default(false),
    })).optional(),
    features: z.array(z.object({
      featureId: z.number().int().positive(),
      featureValueId: z.number().int().positive().nullable().optional(),
      customValue: z.string().max(240).optional().default(''),
      sortOrder: z.number().int().min(0).optional().default(0),
    })).optional(),
  });

  async function saveProductChildren(
    productId: number,
    d: z.infer<typeof productPayloadSchema>,
    isUpdate: boolean,
    lockedSupplierPolicy?: {
      canEditSupSku: boolean;
      canEditSupEan: boolean;
      canEditSupMpn: boolean;
    }
  ) {
    if (d.images !== undefined) {
      if (isUpdate) await db.delete(productImages).where(eq(productImages.productId, productId));
      const validImgs = d.images.filter((i) => sanitizeUrl(i.url));
      if (validImgs.length > 0) {
        const resolvedUrls = await Promise.all(
          validImgs.map((img) =>
            offloadDataUrlToS3IfConfigured(sanitizeUrl(img.url), 'products', UPLOADS_DIR)
          )
        );
        await db.insert(productImages).values(
          validImgs.map((img, idx) => ({
            productId,
            url: resolvedUrls[idx] || sanitizeUrl(img.url),
            metaTitle: img.metaTitle,
            altText: img.altText,
            legend: img.legend,
            isCover: img.isCover || idx === 0,
            position: idx + 1,
          }))
        );
      }
    }

    if (d.videos !== undefined) {
      if (isUpdate) await db.delete(productVideos).where(eq(productVideos.productId, productId));
      const validVids = d.videos.filter((v) => sanitizeUrl(v.url));
      if (validVids.length > 0) {
        await db.insert(productVideos).values(
          validVids.map((vid, idx) => ({
            productId,
            title: vid.title || `Vidéo ${idx + 1}`,
            url: sanitizeUrl(vid.url),
            sourceType: vid.sourceType,
            posterUrl: sanitizeUrl(vid.posterUrl),
            position: idx + 1,
          }))
        );
      }
    }

    if (d.packItems !== undefined) {
      if (isUpdate) await db.delete(productPackItems).where(eq(productPackItems.packProductId, productId));
      const validPack = d.packItems.filter((p) => p.componentProductId !== productId);
      if (validPack.length > 0) {
        await db.insert(productPackItems).values(
          validPack.map((pk) => ({
            packProductId: productId,
            componentProductId: pk.componentProductId,
            quantity: pk.quantity,
          }))
        );
      }
    }

    if (d.variants !== undefined) {
      const existingVarsById = new Map<number, { supplierSku: string; supplierEan13: string; supplierMpn: string }>();
      const existingVarsBySku = new Map<string, { supplierSku: string; supplierEan13: string; supplierMpn: string }>();
      if (
        isUpdate &&
        lockedSupplierPolicy &&
        (!lockedSupplierPolicy.canEditSupSku ||
          !lockedSupplierPolicy.canEditSupEan ||
          !lockedSupplierPolicy.canEditSupMpn)
      ) {
        const existingVars = await db
          .select({
            id: productVariants.id,
            sku: productVariants.sku,
            supplierSku: productVariants.supplierSku,
            supplierEan13: productVariants.supplierEan13,
            supplierMpn: productVariants.supplierMpn,
          })
          .from(productVariants)
          .where(eq(productVariants.productId, productId));
        for (const ev of existingVars) {
          const entry = {
            supplierSku: ev.supplierSku || '',
            supplierEan13: ev.supplierEan13 || '',
            supplierMpn: ev.supplierMpn || '',
          };
          existingVarsById.set(ev.id, entry);
          const normSku = (ev.sku || '').trim().toLowerCase();
          if (normSku) existingVarsBySku.set(normSku, entry);
        }
      }

      if (isUpdate) await db.delete(productVariants).where(eq(productVariants.productId, productId));
      if (d.variants.length > 0) {
        const preparedVariants = [];
        for (let idx = 0; idx < d.variants.length; idx++) {
          const v = d.variants[idx];
          const matchedExisting =
            (v.id ? existingVarsById.get(v.id) : undefined) ||
            existingVarsBySku.get((v.sku || '').trim().toLowerCase());
          const safeSupplierSku =
            isUpdate && lockedSupplierPolicy && !lockedSupplierPolicy.canEditSupSku
              ? matchedExisting
                ? matchedExisting.supplierSku
                : ''
              : (v.supplierSku || '').trim();
          const safeSupplierEan =
            isUpdate && lockedSupplierPolicy && !lockedSupplierPolicy.canEditSupEan
              ? matchedExisting
                ? matchedExisting.supplierEan13
                : ''
              : (v.supplierEan13 || '').trim();
          const safeSupplierMpn =
            isUpdate && lockedSupplierPolicy && !lockedSupplierPolicy.canEditSupMpn
              ? matchedExisting
                ? matchedExisting.supplierMpn
                : ''
              : (v.supplierMpn || '').trim();

          let finalVarEan = v.ean13.trim();
          if (!isUpdate || !finalVarEan) {
            const resolvedVar = await resolveAutoEanForProduct({
              providedEan: finalVarEan,
              supplierId: d.defaultSupplierId ?? null,
              productId,
              isVariant: true,
            });
            finalVarEan = resolvedVar.ean13;
          }
          let finalVarMpn = (v.manufacturerCode || '').trim();
          if (!isUpdate || !finalVarMpn || Boolean(d.autoGenerateMpn)) {
            finalVarMpn = await resolveAutoMpnForProduct({
              providedMpn: finalVarMpn,
              source: 'variant',
              sku: v.sku.trim(),
              brandId: d.brandId ?? null,
              categoryId: d.categoryId ?? null,
              supplierId: d.defaultSupplierId ?? null,
              forceGenerate: Boolean(d.autoGenerateMpn),
            });
          }
          preparedVariants.push({
            productId,
            sku: v.sku.trim(),
            ean13: finalVarEan,
            manufacturerCode: finalVarMpn,
            supplierSku: safeSupplierSku,
            supplierEan13: safeSupplierEan,
            supplierMpn: safeSupplierMpn,
            label: v.label.trim(),
            attributes: v.attributes,
            purchasePriceHt: v.purchasePriceHt,
            supplierShippingCostHt: v.supplierShippingCostHt,
            salePriceHt: v.salePriceHt,
            salePriceTtc: v.salePriceTtc,
            internalStock: v.internalStock,
            virtualStock: v.virtualStock,
            bufferStock: v.bufferStock,
            marketplaceStocks: (v.marketplaceStocks || []).map((ms) => ({
              marketplaceCode: ms.marketplaceCode.trim(),
              quantity: Math.max(0, Math.floor(ms.quantity || 0)),
              warehouseLabel: ms.warehouseLabel?.trim() || '',
              sku: ms.sku?.trim() || '',
              updatedAt: ms.updatedAt || new Date().toISOString(),
            })),
            stockActivationMode: v.stockActivationMode,
            weightKg: v.weightKg,
            isDefault: v.isDefault || idx === 0,
            isActive: computeStockActive(
              v.stockActivationMode,
              v.internalStock,
              v.virtualStock,
              v.bufferStock,
              v.isActive
            ),
          });
        }
        await db.insert(productVariants).values(preparedVariants);
      }
    }

    if (d.supplierLinks !== undefined) {
      const existingLinksBySupplier = new Map<number, string[]>();
      if (isUpdate && lockedSupplierPolicy && !lockedSupplierPolicy.canEditSupSku) {
        const existingLinks = await db
          .select({
            id: productSupplierLinks.id,
            supplierId: productSupplierLinks.supplierId,
            supplierSku: productSupplierLinks.supplierSku,
          })
          .from(productSupplierLinks)
          .where(eq(productSupplierLinks.productId, productId))
          .orderBy(asc(productSupplierLinks.id));
        for (const el of existingLinks) {
          const list = existingLinksBySupplier.get(el.supplierId) || [];
          list.push(el.supplierSku || '');
          existingLinksBySupplier.set(el.supplierId, list);
        }
      }
      if (isUpdate) await db.delete(productSupplierLinks).where(eq(productSupplierLinks.productId, productId));
      if (d.supplierLinks.length > 0) {
        await db.insert(productSupplierLinks).values(
          d.supplierLinks.map((l) => {
            let safeLinkSku = l.supplierSku.trim();
            if (isUpdate && lockedSupplierPolicy && !lockedSupplierPolicy.canEditSupSku) {
              const queue = existingLinksBySupplier.get(l.supplierId);
              if (queue && queue.length > 0) {
                safeLinkSku = queue.shift() || '';
              }
            }
            return {
              productId,
              variantId: null,
              supplierId: l.supplierId,
              supplierSku: safeLinkSku,
              supplierProductUrl: sanitizeUrl(l.supplierProductUrl),
              purchasePriceHt: l.purchasePriceHt,
              shippingCostHt: l.shippingCostHt,
              virtualStock: l.virtualStock,
              bufferStock: l.bufferStock,
              leadTimeDays: l.leadTimeDays,
              isPrimary: l.isPrimary,
            };
          })
        );
      }
    }

    if (d.features !== undefined) {
      if (isUpdate) {
        await db.delete(productFeatureAssignments).where(eq(productFeatureAssignments.productId, productId));
      }
      const cleanFeats = d.features.filter(
        (f) => f.featureId > 0 && (f.featureValueId != null || (f.customValue || '').trim().length > 0)
      );
      if (cleanFeats.length > 0) {
        await db.insert(productFeatureAssignments).values(
          cleanFeats.map((f, idx) => ({
            productId,
            featureId: f.featureId,
            featureValueId: f.featureValueId ?? null,
            customValue: (f.customValue || '').trim(),
            sortOrder: f.sortOrder ?? idx + 1,
          }))
        );
      }
    }
  }

  const DUPLICATE_SKU_BLOCK_MSG = 'Import / enregistrement bloqué : Doublon SKU, EAN-13 ou référence fournisseur déjà présent dans le catalogue.';

  async function checkCatalogSkuConflicts(
    mainSku: string,
    variantSkus: string[],
    supplierSkus: string[],
    excludeProductId?: number | null,
    extraChecks?: {
      mainEan13?: string;
      variantEans?: string[];
      mainMpn?: string;
      variantMpns?: string[];
      supplierEans?: string[];
      supplierMpns?: string[];
    }
  ): Promise<{ conflict: boolean; conflictingSku?: string; reason?: string }> {
    const [allProds, allVars, allLinks] = await Promise.all([
      db.select({
        id: products.id,
        sku: products.sku,
        ean13: products.ean13,
        manufacturerCode: products.manufacturerCode,
        supplierSku: products.supplierSku,
        supplierEan13: products.supplierEan13,
        supplierMpn: products.supplierMpn,
        externalProductId: products.externalProductId,
      }).from(products),
      db.select({
        productId: productVariants.productId,
        sku: productVariants.sku,
        ean13: productVariants.ean13,
        manufacturerCode: productVariants.manufacturerCode,
        supplierSku: productVariants.supplierSku,
        supplierEan13: productVariants.supplierEan13,
        supplierMpn: productVariants.supplierMpn,
      }).from(productVariants),
      db.select({ productId: productSupplierLinks.productId, supplierSku: productSupplierLinks.supplierSku }).from(productSupplierLinks),
    ]);

    const existingSkuSet = new Set<string>();
    const existingEanSet = new Set<string>();
    const existingMpnSet = new Set<string>();
    const existingSupSkuSet = new Set<string>();
    const existingSupEanSet = new Set<string>();
    const existingSupMpnSet = new Set<string>();
    for (const p of allProds) {
      if (excludeProductId != null && p.id === excludeProductId) continue;
      if (p.sku?.trim()) existingSkuSet.add(p.sku.trim().toUpperCase());
      if (p.externalProductId?.trim()) existingSkuSet.add(p.externalProductId.trim().toUpperCase());
      if (p.ean13?.trim()) existingEanSet.add(p.ean13.trim().toUpperCase());
      if (p.manufacturerCode?.trim()) existingMpnSet.add(p.manufacturerCode.trim().toUpperCase());
      if (p.supplierSku?.trim()) existingSupSkuSet.add(p.supplierSku.trim().toUpperCase());
      if (p.supplierEan13?.trim()) existingSupEanSet.add(p.supplierEan13.trim().toUpperCase());
      if (p.supplierMpn?.trim()) existingSupMpnSet.add(p.supplierMpn.trim().toUpperCase());
    }
    for (const v of allVars) {
      if (excludeProductId != null && v.productId === excludeProductId) continue;
      if (v.sku?.trim()) existingSkuSet.add(v.sku.trim().toUpperCase());
      if (v.ean13?.trim()) existingEanSet.add(v.ean13.trim().toUpperCase());
      if (v.manufacturerCode?.trim()) existingMpnSet.add(v.manufacturerCode.trim().toUpperCase());
      if (v.supplierSku?.trim()) existingSupSkuSet.add(v.supplierSku.trim().toUpperCase());
      if (v.supplierEan13?.trim()) existingSupEanSet.add(v.supplierEan13.trim().toUpperCase());
      if (v.supplierMpn?.trim()) existingSupMpnSet.add(v.supplierMpn.trim().toUpperCase());
    }
    for (const l of allLinks) {
      if (excludeProductId != null && l.productId === excludeProductId) continue;
      if (l.supplierSku?.trim()) existingSupSkuSet.add(l.supplierSku.trim().toUpperCase());
    }

    const normMain = mainSku.trim().toUpperCase();
    if (normMain && (existingSkuSet.has(normMain) || existingSupSkuSet.has(normMain))) {
      return { conflict: true, conflictingSku: mainSku.trim(), reason: `Doublon SKU boutique détecté : « ${mainSku.trim()} » existe déjà.` };
    }

    const localSeen = new Set<string>();
    if (normMain) localSeen.add(normMain);

    for (const rawVarSku of variantSkus) {
      const normVar = rawVarSku.trim().toUpperCase();
      if (!normVar) continue;
      if (existingSkuSet.has(normVar) || localSeen.has(normVar)) {
        return { conflict: true, conflictingSku: rawVarSku.trim(), reason: `Doublon SKU déclinaison détecté : « ${rawVarSku.trim()} » existe déjà.` };
      }
      localSeen.add(normVar);
    }

    for (const rawSupSku of supplierSkus) {
      const normSup = rawSupSku.trim().toUpperCase();
      if (!normSup) continue;
      if (existingSupSkuSet.has(normSup) || existingSkuSet.has(normSup)) {
        return { conflict: true, conflictingSku: rawSupSku.trim(), reason: `Doublon SKU fournisseur détecté : « ${rawSupSku.trim()} » existe déjà.` };
      }
    }

    const eansToCheck = [
      ...(extraChecks?.mainEan13 ? [extraChecks.mainEan13] : []),
      ...(extraChecks?.variantEans || []),
    ];
    const localEanSeen = new Set<string>();
    for (const rawEan of eansToCheck) {
      const normEan = rawEan.trim().toUpperCase();
      if (!normEan) continue;
      if (existingEanSet.has(normEan) || localEanSeen.has(normEan)) {
        return { conflict: true, conflictingSku: rawEan.trim(), reason: `Doublon EAN-13 boutique détecté : « ${rawEan.trim()} » existe déjà.` };
      }
      localEanSeen.add(normEan);
    }

    for (const rawSupEan of extraChecks?.supplierEans || []) {
      const norm = rawSupEan.trim().toUpperCase();
      if (!norm) continue;
      if (existingSupEanSet.has(norm) || existingEanSet.has(norm)) {
        return { conflict: true, conflictingSku: rawSupEan.trim(), reason: `Doublon EAN fournisseur détecté : « ${rawSupEan.trim()} » existe déjà.` };
      }
    }

    const mpnsToCheck = [
      ...(extraChecks?.mainMpn ? [extraChecks.mainMpn] : []),
      ...(extraChecks?.variantMpns || []),
    ];
    const localMpnSeen = new Set<string>();
    for (const rawMpn of mpnsToCheck) {
      const normMpn = rawMpn.trim().toUpperCase();
      if (!normMpn) continue;
      if (existingMpnSet.has(normMpn) || existingSupMpnSet.has(normMpn) || localMpnSeen.has(normMpn)) {
        return { conflict: true, conflictingSku: rawMpn.trim(), reason: `Doublon MPN boutique détecté : « ${rawMpn.trim()} » existe déjà.` };
      }
      localMpnSeen.add(normMpn);
    }

    for (const rawSupMpn of extraChecks?.supplierMpns || []) {
      const norm = rawSupMpn.trim().toUpperCase();
      if (!norm) continue;
      if (existingSupMpnSet.has(norm) || existingMpnSet.has(norm)) {
        return { conflict: true, conflictingSku: rawSupMpn.trim(), reason: `Doublon MPN fournisseur détecté : « ${rawSupMpn.trim()} » existe déjà.` };
      }
    }

    return { conflict: false };
  }

  api.post('/products', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    const parsed = productPayloadSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Données produit invalides.', details: parsed.error.flatten() });
    }
    const d = parsed.data;
    const effectiveActive = d.isDraft
      ? false
      : computeStockActive(d.stockActivationMode, d.internalStock, d.virtualStock, d.bufferStock, d.isActive);

    try {
      const skuConflict = await checkCatalogSkuConflicts(
        d.sku,
        (d.variants || []).map((v) => v.sku),
        [
          ...(d.supplierSku ? [d.supplierSku] : []),
          ...(d.externalProductId ? [d.externalProductId] : []),
          ...(d.supplierLinks || []).map((l) => l.supplierSku),
          ...(d.variants || []).map((v) => v.supplierSku || '').filter(Boolean),
        ],
        null,
        {
          mainEan13: d.ean13,
          variantEans: (d.variants || []).map((v) => v.ean13 || '').filter(Boolean),
          mainMpn: d.manufacturerCode,
          variantMpns: (d.variants || []).map((v) => v.manufacturerCode || '').filter(Boolean),
          supplierEans: [
            ...(d.supplierEan13 ? [d.supplierEan13] : []),
            ...(d.variants || []).map((v) => v.supplierEan13 || '').filter(Boolean),
          ],
          supplierMpns: [
            ...(d.supplierMpn ? [d.supplierMpn] : []),
            ...(d.variants || []).map((v) => v.supplierMpn || '').filter(Boolean),
          ],
        }
      );
      if (skuConflict.conflict) {
        return res.status(409).json({
          error: skuConflict.reason || DUPLICATE_SKU_BLOCK_MSG,
          conflictingSku: skuConflict.conflictingSku,
        });
      }

      const [allCats, compSettingsRows] = await Promise.all([
        db.select({ id: categories.id, parentId: categories.parentId }).from(categories),
        db.select({ productRequiredFieldsConfig: companySettings.productRequiredFieldsConfig }).from(companySettings).limit(1),
      ]);
      const resolvedCats = resolveProductCategoryClassification(
        {
          categoryIds: d.categoryIds,
          defaultCategoryId: d.defaultCategoryId,
          categoryId: d.categoryId,
          subCategoryId: d.subCategoryId,
        },
        allCats
      );

      const resolvedEan = await resolveAutoEanForProduct({
        providedEan: d.ean13,
        supplierId: d.defaultSupplierId ?? null,
        isVariant: false,
      });
      const resolvedMpn = await resolveAutoMpnForProduct({
        providedMpn: d.manufacturerCode,
        source: d.autoGenerateMpn ? 'import' : 'create',
        sku: d.sku.trim(),
        brandId: d.brandId ?? null,
        categoryId: resolvedCats.categoryId ?? null,
        supplierId: d.defaultSupplierId ?? null,
        forceGenerate: Boolean(d.autoGenerateMpn),
      });

      const reqCheck = validateProductRequiredFields(
        {
          ...d,
          ean13: resolvedEan.ean13,
          manufacturerCode: resolvedMpn,
          ...resolvedCats,
        },
        compSettingsRows[0]?.productRequiredFieldsConfig,
        'create'
      );
      if (!reqCheck.valid) {
        return res.status(400).json({ error: reqCheck.message, missingFields: reqCheck.missing });
      }

      const cleanTranslations: Record<string, any> = {};
      for (const [lang, tr] of Object.entries((d.translations || {}) as Record<string, any>)) {
        cleanTranslations[lang] = tr && typeof tr === 'object'
          ? {
              ...tr,
              description: typeof tr.description === 'string' ? sanitizeRichHtml(tr.description) : '',
              shortDescription: typeof tr.shortDescription === 'string' ? sanitizeRichHtml(tr.shortDescription) : '',
              metaDescription: typeof tr.metaDescription === 'string' ? sanitizeMetaDescriptionServer(tr.metaDescription) : '',
            }
          : tr;
      }
      const [created] = await db
        .insert(products)
        .values({
          sku: d.sku.trim(),
          ean13: resolvedEan.ean13,
          manufacturerCode: resolvedMpn,
          supplierSku: (d.supplierSku || '').trim(),
          supplierEan13: (d.supplierEan13 || '').trim(),
          supplierMpn: (d.supplierMpn || '').trim(),
          name: d.name.trim(),
          slug: d.slug?.trim() || slugify(d.name),
          shortDescription: sanitizeRichHtml(d.shortDescription),
          description: sanitizeRichHtml(d.description),
          metaTitle: d.metaTitle || d.name,
          metaDescription: sanitizeMetaDescriptionServer(d.metaDescription),
          translations: cleanTranslations,
          categoryId: resolvedCats.categoryId,
          subCategoryId: resolvedCats.subCategoryId,
          categoryIds: resolvedCats.categoryIds,
          defaultCategoryId: resolvedCats.defaultCategoryId,
          brandId: d.brandId ?? null,
          taxRuleId: d.taxRuleId ?? null,
          marginRuleId: d.marginRuleId ?? null,
          defaultSupplierId: d.defaultSupplierId ?? null,
          purchasePriceHt: d.purchasePriceHt,
          supplierShippingCostHt: d.supplierShippingCostHt,
          includeShippingInPrice: d.includeShippingInPrice,
          salePriceHt: d.salePriceHt,
          salePriceTtc: d.salePriceTtc,
          marginAmount: d.marginAmount,
          marginPercent: d.marginPercent,
          internalStock: d.internalStock,
          virtualStock: d.virtualStock,
          bufferStock: d.bufferStock,
          lowStockThreshold: d.lowStockThreshold,
          depotLocation: d.depotLocation.trim(),
          supplierWarehouseStocks: d.supplierWarehouseStocks,
          marketplaceStocks: (d.marketplaceStocks || []).map((ms) => ({
            marketplaceCode: ms.marketplaceCode.trim(),
            quantity: Math.max(0, Math.floor(ms.quantity || 0)),
            warehouseLabel: ms.warehouseLabel?.trim() || '',
            sku: ms.sku?.trim() || '',
            updatedAt: ms.updatedAt || new Date().toISOString(),
          })),
          stockActivationMode: d.stockActivationMode,
          weightKg: d.weightKg,
          lengthCm: d.lengthCm,
          widthCm: d.widthCm,
          heightCm: d.heightCm,
          shippingRuleId: d.shippingRuleId ?? null,
          selectedCarrierIds: d.selectedCarrierIds || [],
          freeShipping: d.freeShipping,
          additionalShippingCostHt: d.additionalShippingCostHt,
          carrierPriceOverrides: d.carrierPriceOverrides || [],
          hasVariants: (d.variants && d.variants.length > 0) || d.hasVariants,
          isPack: d.isPack || (d.packItems ? d.packItems.length > 0 : false),
          isDraft: d.isDraft,
          isFeatured: d.isFeatured,
          isNew: d.isNew,
          isSelected: d.isSelected,
          standardIds: d.standardIds,
          customComplianceNote: d.customComplianceNote,
          warrantyId: d.warrantyId ?? null,
          conditionId: d.conditionId ?? null,
          supplierDocs: d.supplierDocs || [],
          tiktokChannel: d.tiktokChannel || 'both',
          tiktokAuctionMeta: d.tiktokAuctionMeta || {},
          sourceModule: d.sourceModule,
          externalProductId: d.externalProductId,
          isActive: effectiveActive,
        })
        .returning();

      await saveProductChildren(created.id, d, false);
      await logEmployeeAction(req, 'create', 'product', `Produit créé : ${created.name} (${created.sku})`);
      res.status(201).json(created);
    } catch (error: unknown) {
      console.error('Create product error:', error);
      const errMsg = String((error as any)?.message || '');
      if (errMsg.toLowerCase().includes('unique') || errMsg.toLowerCase().includes('duplicate')) {
        return res.status(409).json({ error: DUPLICATE_SKU_BLOCK_MSG });
      }
      res.status(500).json({ error: 'Erreur lors de la création du produit.' });
    }
  });

  api.put('/products/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Identifiant produit invalide.' });
    const parsed = productPayloadSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Données produit invalides.', details: parsed.error.flatten() });
    }
    const d = parsed.data;
    const effectiveActive = d.isDraft
      ? false
      : computeStockActive(d.stockActivationMode, d.internalStock, d.virtualStock, d.bufferStock, d.isActive);

    try {
      const [allCats, compSettingsRows, existingProdRows] = await Promise.all([
        db.select({ id: categories.id, parentId: categories.parentId }).from(categories),
        db
          .select({
            productRequiredFieldsConfig: companySettings.productRequiredFieldsConfig,
            adminUiConfig: companySettings.adminUiConfig,
          })
          .from(companySettings)
          .limit(1),
        db
          .select({
            id: products.id,
            supplierSku: products.supplierSku,
            supplierEan13: products.supplierEan13,
            supplierMpn: products.supplierMpn,
          })
          .from(products)
          .where(eq(products.id, id))
          .limit(1),
      ]);

      const existingProd = existingProdRows[0];
      if (!existingProd) return res.status(404).json({ error: 'Produit introuvable.' });

      const supIdPolicy = getSupplierIdentifiersPolicyFromAdminUi(
        compSettingsRows[0]?.adminUiConfig as Record<string, any> | undefined
      );
      const canEditSupSku = canEditSupplierIdentifier(supIdPolicy, 'supplierSku', req.employee);
      const canEditSupEan = canEditSupplierIdentifier(supIdPolicy, 'supplierEan13', req.employee);
      const canEditSupMpn = canEditSupplierIdentifier(supIdPolicy, 'supplierMpn', req.employee);

      const effectiveSupplierSku = canEditSupSku ? (d.supplierSku || '').trim() : (existingProd.supplierSku || '');
      const effectiveSupplierEan13 = canEditSupEan ? (d.supplierEan13 || '').trim() : (existingProd.supplierEan13 || '');
      const effectiveSupplierMpn = canEditSupMpn ? (d.supplierMpn || '').trim() : (existingProd.supplierMpn || '');

      const effectiveVariantsForCheck = {
        supSkus: [] as string[],
        supEans: [] as string[],
        supMpns: [] as string[],
      };
      if (d.variants && d.variants.length > 0) {
        if (canEditSupSku && canEditSupEan && canEditSupMpn) {
          effectiveVariantsForCheck.supSkus = d.variants.map((v) => v.supplierSku || '').filter(Boolean);
          effectiveVariantsForCheck.supEans = d.variants.map((v) => v.supplierEan13 || '').filter(Boolean);
          effectiveVariantsForCheck.supMpns = d.variants.map((v) => v.supplierMpn || '').filter(Boolean);
        } else {
          const exVars = await db
            .select({
              id: productVariants.id,
              sku: productVariants.sku,
              supplierSku: productVariants.supplierSku,
              supplierEan13: productVariants.supplierEan13,
              supplierMpn: productVariants.supplierMpn,
            })
            .from(productVariants)
            .where(eq(productVariants.productId, id));
          const byId = new Map(exVars.map((v) => [v.id, v]));
          const bySku = new Map(exVars.map((v) => [(v.sku || '').trim().toLowerCase(), v]));
          for (const v of d.variants) {
            const match = (v.id ? byId.get(v.id) : undefined) || bySku.get((v.sku || '').trim().toLowerCase());
            const sSku = canEditSupSku ? (v.supplierSku || '').trim() : (match?.supplierSku || '');
            const sEan = canEditSupEan ? (v.supplierEan13 || '').trim() : (match?.supplierEan13 || '');
            const sMpn = canEditSupMpn ? (v.supplierMpn || '').trim() : (match?.supplierMpn || '');
            if (sSku) effectiveVariantsForCheck.supSkus.push(sSku);
            if (sEan) effectiveVariantsForCheck.supEans.push(sEan);
            if (sMpn) effectiveVariantsForCheck.supMpns.push(sMpn);
          }
        }
      }

      const effectiveLinkSkus: string[] = [];
      if (d.supplierLinks && d.supplierLinks.length > 0) {
        if (canEditSupSku) {
          effectiveLinkSkus.push(...d.supplierLinks.map((l) => l.supplierSku));
        } else {
          const exLinks = await db
            .select({ supplierId: productSupplierLinks.supplierId, supplierSku: productSupplierLinks.supplierSku })
            .from(productSupplierLinks)
            .where(eq(productSupplierLinks.productId, id))
            .orderBy(asc(productSupplierLinks.id));
          const qBySup = new Map<number, string[]>();
          for (const el of exLinks) {
            const arr = qBySup.get(el.supplierId) || [];
            arr.push(el.supplierSku || '');
            qBySup.set(el.supplierId, arr);
          }
          for (const l of d.supplierLinks) {
            const q = qBySup.get(l.supplierId);
            const eff = q && q.length > 0 ? q.shift() || '' : l.supplierSku;
            if (eff) effectiveLinkSkus.push(eff);
          }
        }
      }

      const skuConflict = await checkCatalogSkuConflicts(
        d.sku,
        (d.variants || []).map((v) => v.sku),
        [
          ...(effectiveSupplierSku ? [effectiveSupplierSku] : []),
          ...effectiveLinkSkus,
          ...effectiveVariantsForCheck.supSkus,
        ],
        id,
        {
          mainEan13: d.ean13,
          variantEans: (d.variants || []).map((v) => v.ean13 || '').filter(Boolean),
          mainMpn: d.manufacturerCode,
          variantMpns: (d.variants || []).map((v) => v.manufacturerCode || '').filter(Boolean),
          supplierEans: [
            ...(effectiveSupplierEan13 ? [effectiveSupplierEan13] : []),
            ...effectiveVariantsForCheck.supEans,
          ],
          supplierMpns: [
            ...(effectiveSupplierMpn ? [effectiveSupplierMpn] : []),
            ...effectiveVariantsForCheck.supMpns,
          ],
        }
      );
      if (skuConflict.conflict) {
        return res.status(409).json({
          error: skuConflict.reason || DUPLICATE_SKU_BLOCK_MSG,
          conflictingSku: skuConflict.conflictingSku,
        });
      }

      const resolvedCats = resolveProductCategoryClassification(
        {
          categoryIds: d.categoryIds,
          defaultCategoryId: d.defaultCategoryId,
          categoryId: d.categoryId,
          subCategoryId: d.subCategoryId,
        },
        allCats
      );
      const reqCheck = validateProductRequiredFields(
        { ...d, ...resolvedCats },
        compSettingsRows[0]?.productRequiredFieldsConfig,
        'update'
      );
      if (!reqCheck.valid) {
        return res.status(400).json({ error: reqCheck.message, missingFields: reqCheck.missing });
      }

      const cleanUpdateTranslations: Record<string, any> = {};
      for (const [lang, tr] of Object.entries((d.translations || {}) as Record<string, any>)) {
        cleanUpdateTranslations[lang] = tr && typeof tr === 'object'
          ? {
              ...tr,
              description: typeof tr.description === 'string' ? sanitizeRichHtml(tr.description) : '',
              shortDescription: typeof tr.shortDescription === 'string' ? sanitizeRichHtml(tr.shortDescription) : '',
              metaDescription: typeof tr.metaDescription === 'string' ? sanitizeMetaDescriptionServer(tr.metaDescription) : '',
            }
          : tr;
      }
      const [updated] = await db
        .update(products)
        .set({
          sku: d.sku.trim(),
          ean13: d.ean13.trim(),
          manufacturerCode: (d.manufacturerCode || '').trim(),
          supplierSku: effectiveSupplierSku,
          supplierEan13: effectiveSupplierEan13,
          supplierMpn: effectiveSupplierMpn,
          name: d.name.trim(),
          slug: d.slug?.trim() || slugify(d.name),
          shortDescription: sanitizeRichHtml(d.shortDescription),
          description: sanitizeRichHtml(d.description),
          metaTitle: d.metaTitle,
          metaDescription: sanitizeMetaDescriptionServer(d.metaDescription),
          translations: cleanUpdateTranslations,
          categoryId: resolvedCats.categoryId,
          subCategoryId: resolvedCats.subCategoryId,
          categoryIds: resolvedCats.categoryIds,
          defaultCategoryId: resolvedCats.defaultCategoryId,
          brandId: d.brandId ?? null,
          taxRuleId: d.taxRuleId ?? null,
          marginRuleId: d.marginRuleId ?? null,
          defaultSupplierId: d.defaultSupplierId ?? null,
          purchasePriceHt: d.purchasePriceHt,
          supplierShippingCostHt: d.supplierShippingCostHt,
          includeShippingInPrice: d.includeShippingInPrice,
          salePriceHt: d.salePriceHt,
          salePriceTtc: d.salePriceTtc,
          marginAmount: d.marginAmount,
          marginPercent: d.marginPercent,
          internalStock: d.internalStock,
          virtualStock: d.virtualStock,
          bufferStock: d.bufferStock,
          lowStockThreshold: d.lowStockThreshold,
          depotLocation: d.depotLocation.trim(),
          supplierWarehouseStocks: d.supplierWarehouseStocks,
          marketplaceStocks: (d.marketplaceStocks || []).map((ms) => ({
            marketplaceCode: ms.marketplaceCode.trim(),
            quantity: Math.max(0, Math.floor(ms.quantity || 0)),
            warehouseLabel: ms.warehouseLabel?.trim() || '',
            sku: ms.sku?.trim() || '',
            updatedAt: ms.updatedAt || new Date().toISOString(),
          })),
          stockActivationMode: d.stockActivationMode,
          weightKg: d.weightKg,
          lengthCm: d.lengthCm,
          widthCm: d.widthCm,
          heightCm: d.heightCm,
          shippingRuleId: d.shippingRuleId ?? null,
          selectedCarrierIds: d.selectedCarrierIds || [],
          freeShipping: d.freeShipping,
          additionalShippingCostHt: d.additionalShippingCostHt,
          carrierPriceOverrides: d.carrierPriceOverrides || [],
          hasVariants: (d.variants && d.variants.length > 0) || d.hasVariants,
          isPack: d.isPack,
          isDraft: d.isDraft,
          isFeatured: d.isFeatured,
          isNew: d.isNew,
          isSelected: d.isSelected,
          standardIds: d.standardIds,
          customComplianceNote: d.customComplianceNote,
          ...(d.warrantyId !== undefined ? { warrantyId: d.warrantyId } : {}),
          ...(d.conditionId !== undefined ? { conditionId: d.conditionId } : {}),
          ...(d.supplierDocs !== undefined ? { supplierDocs: d.supplierDocs } : {}),
          ...(d.tiktokChannel !== undefined ? { tiktokChannel: d.tiktokChannel } : {}),
          ...(d.tiktokAuctionMeta !== undefined ? { tiktokAuctionMeta: d.tiktokAuctionMeta } : {}),
          isActive: effectiveActive,
          updatedAt: new Date(),
        })
        .where(eq(products.id, id))
        .returning();

      if (!updated) return res.status(404).json({ error: 'Produit introuvable.' });

      await saveProductChildren(id, d, true, {
        canEditSupSku,
        canEditSupEan,
        canEditSupMpn,
      });
      await logEmployeeAction(req, 'update', 'product', `Produit mis à jour : ${updated.name} (${updated.sku})`);

      // [P2-2] Déclenchement automatique des alertes « retour en stock » si le produit est de nouveau disponible
      const updatedAvailStock =
        Number(updated.internalStock || 0) + Math.max(0, Number(updated.virtualStock || 0) - Number(updated.bufferStock || 0));
      if (updated.isActive && !updated.isDraft && updatedAvailStock > 0) {
        void dispatchBackInStockAlertsForProduct(updated.id).catch((err) => {
          console.error('[StockAlerts] Erreur dispatch auto produit', updated.id, err);
        });
      }

      res.json(updated);
    } catch (error) {
      console.error('Update product error:', error);
      res.status(500).json({ error: 'Erreur lors de la mise à jour du produit.' });
    }
  });

  // =========================================================================
  // [P2-2] ALERTES RETOUR EN STOCK (ADMIN)
  // =========================================================================
  api.get('/stock-alerts', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'read')) return;
    try {
      const alerts = await listStockAlerts();
      res.json({ alerts });
    } catch (error) {
      console.error('[StockAlerts] list error:', error);
      res.status(500).json({ error: 'Erreur lors du chargement des alertes retour en stock.' });
    }
  });

  api.post('/stock-alerts/dispatch-all', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    try {
      const result = await dispatchAllPendingBackInStockAlerts();
      await logEmployeeAction(
        req,
        'dispatch',
        'stock_alerts',
        `Envoi alertes retour en stock : ${result.sent} envoyée(s), ${result.failed} échec(s)`
      );
      res.json(result);
    } catch (error) {
      console.error('[StockAlerts] dispatch-all error:', error);
      res.status(500).json({ error: 'Erreur lors de l’envoi groupé des alertes retour en stock.' });
    }
  });

  api.post('/stock-alerts/:id/notify', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    try {
      const result = await notifySingleStockAlertById(String(req.params.id));
      await logEmployeeAction(
        req,
        'notify',
        'stock_alerts',
        `Alerte retour en stock ${req.params.id} (${result.delivered ? 'envoyée' : 'non envoyée'})`
      );
      res.json(result);
    } catch (error: any) {
      res.status(400).json({ error: error?.message || 'Erreur lors de l’envoi de l’alerte.' });
    }
  });

  api.delete('/stock-alerts/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'delete')) return;
    try {
      const deleted = await deleteStockAlertById(String(req.params.id));
      if (!deleted) return res.status(404).json({ error: 'Alerte introuvable.' });
      await logEmployeeAction(req, 'delete', 'stock_alerts', `Alerte retour en stock supprimée : ${req.params.id}`);
      res.json({ deleted: true });
    } catch (error) {
      console.error('[StockAlerts] delete error:', error);
      res.status(500).json({ error: 'Erreur lors de la suppression de l’alerte.' });
    }
  });

  // =========================================================================
  // [P2-4] RELANCE AUTOMATIQUE DES PANIERS ABANDONNÉS (NATIF ADMIN)
  // =========================================================================
  api.get('/abandoned-carts', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'orders', 'read')) return;
    try {
      const result = await getAbandonedCartsAndConfig();
      res.json(result);
    } catch (error) {
      console.error('[AbandonedCarts] list error:', error);
      res.status(500).json({ error: 'Erreur lors du chargement des paniers abandonnés.' });
    }
  });

  api.put('/abandoned-carts/config', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'orders', 'write')) return;
    const parsed = z.object({
      enabled: z.boolean().optional(),
      delayMinutes: z.number().int().min(5).max(10080).optional(),
      promoCode: z.string().max(60).optional(),
      emailSubject: z.string().min(3).max(200).optional(),
      emailBody: z.string().min(10).max(4000).optional(),
    }).safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Configuration de relance paniers invalide.' });
    }
    try {
      const config = await saveAbandonedCartConfig(parsed.data);
      await logEmployeeAction(
        req,
        'update',
        'abandoned_carts',
        `Configuration relance paniers abandonnés mise à jour (auto: ${config.enabled ? 'actif' : 'inactif'}, délai: ${config.delayMinutes} min)`
      );
      res.json({ config });
    } catch (error: any) {
      res.status(400).json({ error: error?.message || 'Erreur lors de l’enregistrement.' });
    }
  });

  api.post('/abandoned-carts/dispatch', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'orders', 'write')) return;
    try {
      const result = await dispatchEligibleAbandonedCartReminders({ forceIgnoreEnabled: true });
      await logEmployeeAction(
        req,
        'dispatch',
        'abandoned_carts',
        `Relance paniers abandonnés : ${result.sent} envoyé(s), ${result.failed} échec(s)`
      );
      res.json(result);
    } catch (error) {
      console.error('[AbandonedCarts] dispatch error:', error);
      res.status(500).json({ error: 'Erreur lors de la relance groupée des paniers abandonnés.' });
    }
  });

  api.post('/abandoned-carts/:id/remind', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'orders', 'write')) return;
    try {
      const result = await sendAbandonedCartReminderById(String(req.params.id));
      await logEmployeeAction(
        req,
        'notify',
        'abandoned_carts',
        `Relance panier abandonné ${req.params.id} (${result.delivered ? 'envoyée' : 'échec'})`
      );
      res.json(result);
    } catch (error: any) {
      res.status(400).json({ error: error?.message || 'Erreur lors de l’envoi de la relance.' });
    }
  });

  api.delete('/abandoned-carts/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'orders', 'delete')) return;
    try {
      const deleted = await deleteAbandonedCartById(String(req.params.id));
      if (!deleted) return res.status(404).json({ error: 'Panier abandonné introuvable.' });
      await logEmployeeAction(req, 'delete', 'abandoned_carts', `Panier abandonné supprimé : ${req.params.id}`);
      res.json({ deleted: true });
    } catch (error) {
      console.error('[AbandonedCarts] delete error:', error);
      res.status(500).json({ error: 'Erreur lors de la suppression du panier abandonné.' });
    }
  });

  api.post('/products/bulk-tax', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    const schema = z.object({
      targetTaxRuleId: z.number().int().positive(),
      recalcMode: z.enum(['keep_ttc', 'keep_ht']).default('keep_ttc'),
      filters: z
        .object({
          supplierId: z.number().int().positive().nullable().optional(),
          categoryId: z.number().int().positive().nullable().optional(),
          subCategoryId: z.number().int().positive().nullable().optional(),
          brandId: z.number().int().positive().nullable().optional(),
          currentTaxRuleId: z.union([z.number().int().positive(), z.literal('none'), z.null()]).optional(),
          status: z.enum(['all', 'active', 'inactive', 'draft', 'published']).default('all'),
          search: z.string().max(120).optional(),
        })
        .default({ status: 'all' }),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Paramètres de mise à jour TVA invalides.' });
    }
    const { targetTaxRuleId, recalcMode, filters } = parsed.data;
    const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

    try {
      const [targetRule] = await db.select().from(taxRules).where(eq(taxRules.id, targetTaxRuleId)).limit(1);
      if (!targetRule) {
        return res.status(404).json({ error: 'Règle de TVA cible introuvable.' });
      }
      const newRate = Math.max(0, Number(targetRule.rate) || 0);
      const factor = 1 + newRate / 100;

      const allProds = await db.select().from(products);
      const query = (filters.search || '').trim().toLowerCase();

      const matched = allProds.filter((p) => {
        if (filters.supplierId && p.defaultSupplierId !== filters.supplierId) return false;
        if (filters.categoryId && p.categoryId !== filters.categoryId) return false;
        if (filters.subCategoryId && p.subCategoryId !== filters.subCategoryId) return false;
        if (filters.brandId && p.brandId !== filters.brandId) return false;
        if (filters.currentTaxRuleId === 'none') {
          if (p.taxRuleId !== null) return false;
        } else if (typeof filters.currentTaxRuleId === 'number') {
          if (p.taxRuleId !== filters.currentTaxRuleId) return false;
        }
        if (filters.status === 'active' && (!p.isActive || p.isDraft)) return false;
        if (filters.status === 'inactive' && (p.isActive || p.isDraft)) return false;
        if (filters.status === 'draft' && !p.isDraft) return false;
        if (filters.status === 'published' && p.isDraft) return false;
        if (query) {
          const hay = `${p.name} ${p.sku} ${p.ean13}`.toLowerCase();
          if (!hay.includes(query)) return false;
        }
        return true;
      });

      if (matched.length === 0) {
        return res.json({ updatedCount: 0, variantUpdatedCount: 0, targetTaxRule: targetRule });
      }

      const now = new Date();
      for (const p of matched) {
        let nextHt = Number(p.salePriceHt) || 0;
        let nextTtc = Number(p.salePriceTtc) || 0;
        if (recalcMode === 'keep_ttc') {
          nextTtc = round2(nextTtc);
          nextHt = round2(nextTtc / factor);
        } else {
          nextHt = round2(nextHt);
          nextTtc = round2(nextHt * factor);
        }
        const costHt =
          (Number(p.purchasePriceHt) || 0) + (p.includeShippingInPrice ? Number(p.supplierShippingCostHt) || 0 : 0);
        const marginAmount = round2(nextHt - costHt);
        const marginPercent = nextHt > 0 ? round2((marginAmount / nextHt) * 100) : 0;

        await db
          .update(products)
          .set({
            taxRuleId: targetRule.id,
            salePriceHt: nextHt,
            salePriceTtc: nextTtc,
            marginAmount,
            marginPercent,
            updatedAt: now,
          })
          .where(eq(products.id, p.id));
      }

      const matchedIds = matched.map((p) => p.id);
      const relatedVariants = await db
        .select()
        .from(productVariants)
        .where(inArray(productVariants.productId, matchedIds));

      for (const v of relatedVariants) {
        let vHt = Number(v.salePriceHt) || 0;
        let vTtc = Number(v.salePriceTtc) || 0;
        if (recalcMode === 'keep_ttc') {
          vTtc = round2(vTtc);
          vHt = round2(vTtc / factor);
        } else {
          vHt = round2(vHt);
          vTtc = round2(vHt * factor);
        }
        await db
          .update(productVariants)
          .set({ salePriceHt: vHt, salePriceTtc: vTtc })
          .where(eq(productVariants.id, v.id));
      }

      await logEmployeeAction(
        req,
        'bulk_update_tax',
        'product',
        `TVA appliquée en lot (${targetRule.name} — ${newRate}%, mode ${recalcMode === 'keep_ttc' ? 'TTC fixe' : 'HT fixe'}) sur ${matched.length} produit(s) et ${relatedVariants.length} déclinaison(s).`
      );

      res.json({
        updatedCount: matched.length,
        variantUpdatedCount: relatedVariants.length,
        targetTaxRule: targetRule,
      });
    } catch (e) {
      console.error('[bulk-tax] error:', e);
      res.status(500).json({ error: 'Erreur lors de la mise à jour en lot de la TVA.' });
    }
  });

  api.patch('/products/:id/toggle', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    const s = z.object({ isActive: z.boolean(), isDraft: z.boolean().optional() }).safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Paramètre invalide.' });
    try {
      const [updated] = await db
        .update(products)
        .set({
          isActive: s.data.isActive,
          ...(s.data.isDraft !== undefined ? { isDraft: s.data.isDraft } : s.data.isActive ? { isDraft: false } : {}),
          stockActivationMode: 'manual',
          updatedAt: new Date(),
        })
        .where(eq(products.id, id))
        .returning();
      if (!updated) return res.status(404).json({ error: 'Produit introuvable.' });
      await logEmployeeAction(req, 'toggle', 'product', `Produit ${updated.sku} ${s.data.isActive ? 'activé' : 'désactivé'}`);
      res.json(updated);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur changement état produit.' });
    }
  });

  api.delete('/products/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'delete')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Identifiant invalide.' });
    try {
      const [existing] = await db.select().from(products).where(eq(products.id, id)).limit(1);
      await db.delete(products).where(eq(products.id, id));
      await logEmployeeAction(req, 'delete', 'product', `Produit supprimé : ${existing?.name || id}`);
      res.json({ deleted: true });
    } catch (error) {
      console.error('Delete product error:', error);
      res.status(500).json({ error: 'Erreur lors de la suppression du produit.' });
    }
  });

  // =========================================================================
  // SUPPLIER PRE-IMPORT DRAFTS & PUBLISH
  // =========================================================================
  const draftSchema = z.object({
    supplierId: z.number().int().positive(),
    title: z.string().min(1),
    supplierSku: z.string().default(''),
    status: z.enum(['draft', 'imported']).default('draft'),
    payload: z.record(z.string(), z.any()).default({}),
  });

  api.post('/import-drafts', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'suppliers', 'write')) return;
    const s = draftSchema.safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Brouillon d’import invalide.' });
    try {
      const [row] = await db.insert(supplierImportDrafts).values(s.data).returning();
      await logEmployeeAction(req, 'create', 'import_draft', `Brouillon d’import enregistré : ${row.title}`);
      res.status(201).json(row);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur enregistrement brouillon.' });
    }
  });

  api.put('/import-drafts/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'suppliers', 'write')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    const s = draftSchema.safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Brouillon invalide.' });
    try {
      const [row] = await db
        .update(supplierImportDrafts)
        .set({ ...s.data, updatedAt: new Date() })
        .where(eq(supplierImportDrafts.id, id))
        .returning();
      await logEmployeeAction(req, 'update', 'import_draft', `Brouillon mis à jour : ${s.data.title}`);
      res.json(row);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur mise à jour brouillon.' });
    }
  });

  api.delete('/import-drafts/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'suppliers', 'delete')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    try {
      await db.delete(supplierImportDrafts).where(eq(supplierImportDrafts.id, id));
      await logEmployeeAction(req, 'delete', 'import_draft', `Brouillon d’import #${id} supprimé`);
      res.json({ deleted: true });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur suppression brouillon.' });
    }
  });

  // =========================================================================
  // CATEGORIES, BRANDS, MARGIN RULES, SUPPLIERS
  // =========================================================================
  const categorySeoTranslationSchema = z.object({
    name: z.string().optional(),
    description: z.string().optional(),
    metaTitle: z.string().max(160).optional(),
    metaDescription: z.string().max(320).optional(),
    metaKeywords: z.string().max(320).optional(),
    seoH1: z.string().max(180).optional(),
    canonicalUrl: z.string().max(500).optional(),
    robotsIndex: z.boolean().optional(),
    slug: z.string().max(160).optional(),
  }).passthrough();

  const categorySchema = z.object({
    name: z.string().min(1),
    slug: z.string().optional(),
    description: z.string().default(''),
    parentId: z.number().nullable().optional(),
    isActive: z.boolean().default(true),
    translations: z.record(z.string(), categorySeoTranslationSchema).optional(),
  });

  api.post('/categories', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    const s = categorySchema.safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Données catégorie invalides.' });
    try {
      const slugVal = s.data.slug?.trim() ? slugify(s.data.slug) : slugify(s.data.name);
      const [row] = await db.insert(categories).values({
        name: s.data.name.trim(),
        slug: slugVal,
        description: s.data.description,
        parentId: s.data.parentId ?? null,
        isActive: s.data.isActive,
        ...(s.data.translations ? { translations: s.data.translations as any } : {}),
      }).returning();
      await logEmployeeAction(req, 'create', 'category', `Catégorie créée : ${row.name}`);
      res.status(201).json(row);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur lors de la création de la catégorie.' });
    }
  });

  api.put('/categories/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    const s = categorySchema.safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Données catégorie invalides.' });
    try {
      const parentId = s.data.parentId === id ? null : (s.data.parentId ?? null);
      const slugVal = s.data.slug?.trim() ? slugify(s.data.slug) : slugify(s.data.name);
      const [row] = await db.update(categories).set({
        name: s.data.name.trim(),
        slug: slugVal,
        description: s.data.description,
        parentId,
        isActive: s.data.isActive,
        ...(s.data.translations ? { translations: s.data.translations as any } : {}),
      }).where(eq(categories.id, id)).returning();
      await logEmployeeAction(req, 'update', 'category', `Catégorie modifiée : ${row.name} (active=${row.isActive})`);
      res.json(row);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur mise à jour catégorie.' });
    }
  });

  api.delete('/categories/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'delete')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    try {
      await db.delete(categories).where(eq(categories.id, id));
      await logEmployeeAction(req, 'delete', 'category', `Catégorie #${id} supprimée`);
      res.json({ deleted: true });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur suppression catégorie.' });
    }
  });

  const brandSchema = z.object({
    name: z.string().min(1),
    description: z.string().default(''),
    website: z.string().default(''),
    logoUrl: z.string().default(''),
    isActive: z.boolean().default(true),
  });

  api.post('/brands', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    const s = brandSchema.safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Données marque invalides.' });
    try {
      const [row] = await db.insert(brands).values({
        name: s.data.name.trim(),
        slug: slugify(s.data.name),
        description: s.data.description,
        website: sanitizeUrl(s.data.website),
        logoUrl: sanitizeUrl(s.data.logoUrl),
        isActive: s.data.isActive,
      }).returning();
      await logEmployeeAction(req, 'create', 'brand', `Marque créée : ${row.name}`);
      res.status(201).json(row);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur création marque.' });
    }
  });

  api.put('/brands/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    const s = brandSchema.safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Données marque invalides.' });
    try {
      const [row] = await db.update(brands).set({
        name: s.data.name.trim(),
        slug: slugify(s.data.name),
        description: s.data.description,
        website: sanitizeUrl(s.data.website),
        logoUrl: sanitizeUrl(s.data.logoUrl),
        isActive: s.data.isActive,
      }).where(eq(brands.id, id)).returning();
      await logEmployeeAction(req, 'update', 'brand', `Marque modifiée : ${row.name}`);
      res.json(row);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur mise à jour marque.' });
    }
  });

  api.delete('/brands/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'delete')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    try {
      await db.delete(brands).where(eq(brands.id, id));
      await logEmployeeAction(req, 'delete', 'brand', `Marque #${id} supprimée`);
      res.json({ deleted: true });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur suppression marque.' });
    }
  });

  const marginRuleSchema = z.object({
    name: z.string().min(1),
    priority: z.number().int().default(10),
    sourceType: z.enum(['all', 'dropshipping_supplier', 'external_site', 'manual']).default('all'),
    conditionMatch: z.enum(['all', 'any']).default('all'),
    calcType: z.enum(['percentage', 'fixed', 'coefficient', 'target_margin_rate', 'percentage_plus_fixed']).default('percentage'),
    value: z.number().min(0),
    extraFixedFeeHt: z.number().min(0).default(0),
    marketplaceFeePercent: z.number().min(0).max(85).default(0),
    minMarginAmountHt: z.number().min(0).default(0),
    minSalePriceTtc: z.number().min(0).nullable().optional(),
    maxSalePriceTtc: z.number().min(0).nullable().optional(),
    minPurchaseHt: z.number().min(0).default(0),
    maxPurchaseHt: z.number().min(0).default(99999),
    categoryId: z.number().nullable().optional(),
    categoryOperator: z.enum(['is', 'is_not']).default('is'),
    subCategoryId: z.number().nullable().optional(),
    brandId: z.number().nullable().optional(),
    brandOperator: z.enum(['is', 'is_not']).default('is'),
    supplierId: z.number().nullable().optional(),
    supplierOperator: z.enum(['is', 'is_not']).default('is'),
    externalSiteDomain: z.string().default(''),
    externalSiteMatchMode: z.enum(['exact', 'contains', 'not_equals']).default('contains'),
    onlyInStock: z.enum(['any', 'yes', 'no']).default('any'),
    hasVariantsCondition: z.enum(['any', 'yes', 'no']).default('any'),
    isPackCondition: z.enum(['any', 'yes', 'no']).default('any'),
    hasShippingCondition: z.enum(['any', 'yes', 'no']).default('any'),
    minShippingHt: z.number().min(0).default(0),
    minStockQty: z.number().int().min(0).nullable().optional(),
    maxStockQty: z.number().int().min(0).nullable().optional(),
    minWeightKg: z.number().min(0).nullable().optional(),
    maxWeightKg: z.number().min(0).nullable().optional(),
    keywordContains: z.string().default(''),
    keywordExcludes: z.string().default(''),
    warehouseCountryIso: z.string().default(''),
    includeSupplierShipping: z.boolean().default(true),
    freeShippingByAddingCost: z.boolean().default(false),
    roundingRule: z.enum(['none', '0.90', '0.95', '0.99', 'integer', 'nearest_5']).default('0.90'),
    notes: z.string().default(''),
    isActive: z.boolean().default(true),
  });

  api.post('/margin-rules', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    const parsed = marginRuleSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Règle de marge invalide.' });
    try {
      const [row] = await db.insert(marginRules).values({
        ...parsed.data,
        categoryId: parsed.data.categoryId ?? null,
        subCategoryId: parsed.data.subCategoryId ?? null,
        brandId: parsed.data.brandId ?? null,
        supplierId: parsed.data.supplierId ?? null,
        minSalePriceTtc: parsed.data.minSalePriceTtc ?? null,
        maxSalePriceTtc: parsed.data.maxSalePriceTtc ?? null,
        minStockQty: parsed.data.minStockQty ?? null,
        maxStockQty: parsed.data.maxStockQty ?? null,
        minWeightKg: parsed.data.minWeightKg ?? null,
        maxWeightKg: parsed.data.maxWeightKg ?? null,
      }).returning();
      await logEmployeeAction(req, 'create', 'margin_rule', `Règle de marge créée : ${row.name}`);
      res.status(201).json(row);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur création règle de marge.' });
    }
  });

  api.put('/margin-rules/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    const parsed = marginRuleSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Règle de marge invalide.' });
    try {
      const [row] = await db.update(marginRules).set({
        ...parsed.data,
        categoryId: parsed.data.categoryId ?? null,
        subCategoryId: parsed.data.subCategoryId ?? null,
        brandId: parsed.data.brandId ?? null,
        supplierId: parsed.data.supplierId ?? null,
        minSalePriceTtc: parsed.data.minSalePriceTtc ?? null,
        maxSalePriceTtc: parsed.data.maxSalePriceTtc ?? null,
        minStockQty: parsed.data.minStockQty ?? null,
        maxStockQty: parsed.data.maxStockQty ?? null,
        minWeightKg: parsed.data.minWeightKg ?? null,
        maxWeightKg: parsed.data.maxWeightKg ?? null,
      }).where(eq(marginRules.id, id)).returning();
      await logEmployeeAction(req, 'update', 'margin_rule', `Règle de marge modifiée : ${row.name}`);
      res.json(row);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur mise à jour règle de marge.' });
    }
  });

  api.delete('/margin-rules/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'delete')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    try {
      await db.delete(marginRules).where(eq(marginRules.id, id));
      await logEmployeeAction(req, 'delete', 'margin_rule', `Règle de marge #${id} supprimée`);
      res.json({ deleted: true });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur suppression règle.' });
    }
  });

  const supplierSchema = z.object({
    name: z.string().min(1),
    code: z.string().min(1),
    type: z.enum(['dropshipping', 'wholesale', 'internal']).default('dropshipping'),
    website: z.string().default(''),
    contactEmail: z.string().default(''),
    contactPhone: z.string().default(''),
    currency: z.string().default('EUR'),
    defaultLeadTimeDays: z.number().int().min(0).default(5),
    defaultBufferStock: z.number().int().min(0).default(5),
    defaultShippingCostHt: z.number().min(0).default(4.5),
    moduleCode: z.string().default(''),
    notes: z.string().default(''),
    isActive: z.boolean().default(true),
  });

  api.post('/suppliers', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'suppliers', 'write')) return;
    const parsed = supplierSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Données fournisseur invalides.' });
    try {
      const [row] = await db.insert(suppliers).values({
        ...parsed.data,
        website: sanitizeUrl(parsed.data.website),
      }).returning();
      await logEmployeeAction(req, 'create', 'supplier', `Fournisseur créé : ${row.name}`);
      res.status(201).json(row);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur création fournisseur (code déjà existant ?).' });
    }
  });

  api.put('/suppliers/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'suppliers', 'write')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    const parsed = supplierSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Données fournisseur invalides.' });
    try {
      const [row] = await db.update(suppliers).set({
        ...parsed.data,
        website: sanitizeUrl(parsed.data.website),
      }).where(eq(suppliers.id, id)).returning();
      await logEmployeeAction(req, 'update', 'supplier', `Fournisseur modifié : ${row.name} (actif=${row.isActive})`);
      res.json(row);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur mise à jour fournisseur.' });
    }
  });

  api.delete('/suppliers/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'suppliers', 'delete')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    try {
      await db.delete(suppliers).where(eq(suppliers.id, id));
      await logEmployeeAction(req, 'delete', 'supplier', `Fournisseur #${id} supprimé`);
      res.json({ deleted: true });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur suppression fournisseur.' });
    }
  });

  // =========================================================================
  // CUSTOMERS, DOCUMENTS & ORDERS (OMS)
  // =========================================================================
  const billingAddressSchema = z.object({
    firstName: z.string().default(''),
    lastName: z.string().default(''),
    company: z.string().default(''),
    phone: z.string().default(''),
    address: z.string().default(''),
    postalCode: z.string().default(''),
    city: z.string().default(''),
    countryIso: z.string().default('FR'),
  });

  const bankRibSchema = z.object({
    id: z.string().min(1),
    label: z.string().min(1),
    accountHolder: z.string().min(1),
    bankName: z.string().default(''),
    iban: z.string().min(8),
    bic: z.string().default(''),
    isDefault: z.boolean().default(false),
    createdAt: z.string().optional(),
  });

  const customerSchema = z.object({
    firstName: z.string().min(1),
    lastName: z.string().min(1),
    email: z.string().email(),
    phone: z.string().default(''),
    company: z.string().default(''),
    marketplaceSource: z.string().default('boutique_directe'),
    marketplaceCustomerId: z.string().default(''),
    address: z.string().default(''),
    postalCode: z.string().default(''),
    city: z.string().default(''),
    countryIso: z.string().default('FR'),
    hasSeparateBillingAddress: z.boolean().default(false),
    billingAddress: billingAddressSchema.nullable().optional(),
    bankRibs: z.array(bankRibSchema).optional(),
    newPassword: z.string().optional(),
    sendPasswordEmail: z.boolean().optional(),
    notes: z.string().default(''),
    isActive: z.boolean().default(true),
  });

  api.post('/customers', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'customers', 'write')) return;
    const parsed = customerSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Données client invalides.' });
    try {
      const { newPassword, sendPasswordEmail, ...rest } = parsed.data;
      const passwordFields =
        newPassword && newPassword.trim().length >= 4
          ? { passwordHash: hashPassword(newPassword.trim()), passwordUpdatedAt: new Date() }
          : {};
      const [row] = await db.insert(customers).values({
        ...rest,
        email: rest.email.toLowerCase().trim(),
        billingAddress: rest.hasSeparateBillingAddress ? (rest.billingAddress ?? null) : null,
        bankRibs: rest.bankRibs ?? [],
        ...passwordFields,
      }).returning();
      await logEmployeeAction(
        req,
        'create',
        'customer',
        `Client créé : ${row.firstName} ${row.lastName} (source: ${row.marketplaceSource})${newPassword && sendPasswordEmail ? ' — email mot de passe envoyé' : ''}`
      );
      res.status(201).json({
        ...sanitizeCustomerRow(row),
        passwordEmailSent: Boolean(newPassword && sendPasswordEmail),
      });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur création client.' });
    }
  });

  api.put('/customers/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'customers', 'write')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    const parsed = customerSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Données client invalides.' });
    try {
      const [prevCustomer] = await db.select().from(customers).where(eq(customers.id, id)).limit(1);
      if (!prevCustomer) return res.status(404).json({ error: 'Client introuvable.' });

      const { newPassword, sendPasswordEmail, bankRibs, ...rest } = parsed.data;
      const sanitizedBilling = rest.hasSeparateBillingAddress && rest.billingAddress
        ? {
            ...rest.billingAddress,
            phone: sanitizePhoneValue(rest.billingAddress.phone),
          }
        : null;
      const patch: Record<string, any> = {
        ...rest,
        firstName: rest.firstName.trim(),
        lastName: rest.lastName.trim(),
        phone: sanitizePhoneValue(rest.phone),
        email: rest.email.toLowerCase().trim(),
        billingAddress: sanitizedBilling,
      };
      if (bankRibs !== undefined) {
        patch.bankRibs = bankRibs;
      }
      if (newPassword && newPassword.trim().length >= 4) {
        patch.passwordHash = hashPassword(newPassword.trim());
        patch.passwordUpdatedAt = new Date();
      }
      const [row] = await db.update(customers).set(patch).where(eq(customers.id, id)).returning();
      if (!row) return res.status(404).json({ error: 'Client introuvable.' });

      // Synchronise automatiquement les commandes liées (nom, téléphone, adresse)
      await syncCustomerAddressToOrders(id, prevCustomer, row).catch(() => {});

      await logEmployeeAction(
        req,
        'update',
        'customer',
        `Client modifié : ${row.firstName} ${row.lastName} (actif=${row.isActive}, source=${row.marketplaceSource})${newPassword && sendPasswordEmail ? ' — mot de passe envoyé par email' : ''}`
      );
      res.json({
        ...sanitizeCustomerRow(row),
        passwordEmailSent: Boolean(newPassword && sendPasswordEmail),
      });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur mise à jour client.' });
    }
  });

  api.post('/customers/:id/password', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'customers', 'write')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    const s = z.object({
      mode: z.enum(['custom', 'generate']).default('custom'),
      password: z.string().optional(),
      sendEmail: z.boolean().default(true),
    }).safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Paramètres mot de passe invalides.' });
    try {
      const plain = s.data.mode === 'generate' ? generateSecurePassword(12) : (s.data.password || '').trim();
      if (plain.length < 6) {
        return res.status(400).json({ error: 'Le mot de passe doit contenir au moins 6 caractères.' });
      }
      const now = new Date();
      const [row] = await db.update(customers).set({
        passwordHash: hashPassword(plain),
        passwordUpdatedAt: now,
      }).where(eq(customers.id, id)).returning();
      if (!row) return res.status(404).json({ error: 'Client introuvable.' });

      await logEmployeeAction(
        req,
        'update_password',
        'customer',
        `Mot de passe ${s.data.mode === 'generate' ? 'généré' : 'modifié'} pour ${row.email}${s.data.sendEmail ? ' (notification email envoyée au client)' : ''}`
      );
      res.json({
        updated: true,
        generatedPassword: s.data.mode === 'generate' ? plain : undefined,
        emailSent: s.data.sendEmail,
        emailTarget: row.email,
        passwordUpdatedAt: now.toISOString(),
      });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur lors de la mise à jour du mot de passe client.' });
    }
  });

  api.put('/customers/:id/ribs', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'customers', 'write')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    const s = z.object({ bankRibs: z.array(bankRibSchema) }).safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Données RIB bancaires invalides.' });
    try {
      const [row] = await db.update(customers).set({ bankRibs: s.data.bankRibs }).where(eq(customers.id, id)).returning();
      if (!row) return res.status(404).json({ error: 'Client introuvable.' });
      await logEmployeeAction(req, 'update', 'customer_rib', `RIB bancaires mis à jour pour ${row.firstName} ${row.lastName} (${s.data.bankRibs.length} RIB)`);
      res.json(sanitizeCustomerRow(row));
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur sauvegarde RIB bancaire.' });
    }
  });

  api.delete('/customers/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'customers', 'delete')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    try {
      await db.delete(customers).where(eq(customers.id, id));
      await logEmployeeAction(req, 'delete', 'customer', `Client #${id} supprimé`);
      res.json({ deleted: true });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur suppression client.' });
    }
  });

  // DOCUMENTS CRUD
  const documentSchema = z.object({
    type: z.enum(['purchase_order', 'invoice', 'delivery_slip', 'credit_slip']).default('purchase_order'),
    number: z.string().min(1),
    orderId: z.number().nullable().optional(),
    customerId: z.number().nullable().optional(),
    status: z.enum(['brouillon', 'emise', 'payee', 'annulee']).default('emise'),
    totalHt: z.number().min(0).default(0),
    taxTotal: z.number().min(0).default(0),
    totalTtc: z.number().min(0).default(0),
    issueDate: z.string().default(() => new Date().toISOString().slice(0, 10)),
    notes: z.string().default(''),
    isActive: z.boolean().default(true),
  });

  api.post('/documents', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'documents', 'write')) return;
    const s = documentSchema.safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Document invalide.' });
    try {
      const parsedIssueDate = s.data.issueDate ? new Date(s.data.issueDate) : new Date();
      const [row] = await db.insert(documents).values({
        ...s.data,
        issueDate: Number.isNaN(parsedIssueDate.getTime()) ? new Date() : parsedIssueDate,
        orderId: s.data.orderId ?? null,
        customerId: s.data.customerId ?? null,
      }).returning();
      await logEmployeeAction(req, 'create', 'document', `Document créé : ${row.number} (${row.type})`);
      res.status(201).json(row);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur création document (numéro déjà utilisé ?).' });
    }
  });

  api.put('/documents/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'documents', 'write')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    const s = documentSchema.safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Document invalide.' });
    try {
      const parsedIssueDate = s.data.issueDate ? new Date(s.data.issueDate) : new Date();
      const [row] = await db.update(documents).set({
        ...s.data,
        issueDate: Number.isNaN(parsedIssueDate.getTime()) ? new Date() : parsedIssueDate,
        orderId: s.data.orderId ?? null,
        customerId: s.data.customerId ?? null,
      }).where(eq(documents.id, id)).returning();
      await logEmployeeAction(req, 'update', 'document', `Document modifié : ${row.number}`);
      res.json(row);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur mise à jour document.' });
    }
  });

  api.patch('/documents/:id/notes', async (req: AuthRequest, res) => {
    const canDocs = hasPermission(req, 'documents', 'write');
    const canOrders = hasPermission(req, 'orders', 'write');
    if (!canDocs && !canOrders) {
      return res.status(403).json({ error: 'Droits insuffisants pour modifier les observations PDF.' });
    }
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    const s = z.object({ notes: z.string().max(4000) }).safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Observation invalide.' });
    try {
      const [row] = await db
        .update(documents)
        .set({ notes: s.data.notes.trim() })
        .where(eq(documents.id, id))
        .returning();
      if (!row) return res.status(404).json({ error: 'Document introuvable.' });
      await logEmployeeAction(
        req,
        'update',
        'document',
        `Observations PDF mises à jour : ${row.number}`
      );
      res.json(row);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur enregistrement des observations PDF.' });
    }
  });

  api.delete('/documents/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'documents', 'delete')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    try {
      await db.delete(documents).where(eq(documents.id, id));
      await logEmployeeAction(req, 'delete', 'document', `Document #${id} supprimé`);
      res.json({ deleted: true });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur suppression document.' });
    }
  });

  // ORDERS HELPERS (Auto-notes, Stock Marketplaces, Sécurité liens/fichiers privés)
  function formatFrNoteTimestamp(date = new Date()): string {
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} ${pad(date.getHours())}h${pad(date.getMinutes())}`;
  }

  function appendPrivateNoteEvent(existing: string | null | undefined, eventText: string): string {
    const cleanEvent = eventText.replace(/\r?\n/g, ' ').trim();
    if (!cleanEvent) return normalizePrivateNoteSpacing(existing);
    const line = `- ${formatFrNoteTimestamp()} : ${cleanEvent}`;
    return prependPrivateNoteEntry(existing, line);
  }

  function normalizeMarketplaceKey(raw: string | null | undefined): string {
    const s = (raw || '').trim().toLowerCase().replace(/^mp_/, '');
    if (!s) return '';
    if (s.startsWith('amazon')) return 'amazon';
    if (s.startsWith('cdiscount') || s.includes('octopia')) return 'cdiscount';
    if (s.startsWith('ebay')) return 'ebay';
    if (s.startsWith('fnac_be')) return 'fnac_be';
    if (s.startsWith('fnac')) return 'fnac';
    if (s.startsWith('darty')) return 'darty';
    if (s.startsWith('rakuten')) return 'rakuten';
    if (s.startsWith('manomano')) return 'manomano';
    if (s.startsWith('leroy_merlin') || s.includes('adeo')) return 'leroy_merlin';
    if (s.startsWith('temu')) return 'temu';
    if (s.startsWith('aliexpress')) return 'aliexpress';
    if (s.startsWith('zalando')) return 'zalando';
    if (s.startsWith('bol')) return 'bol_com';
    return s;
  }

  const DEFAULT_MKP_STOCK_CONFIG: MarketplaceStockConfig = {
    enabled: true,
    autoDeductOnMarketplaceOrder: true,
    fallbackSourceWhenZero: 'internal',
    lowStockAlertThreshold: 3,
    matchByFamily: true,
    autoRestoreOnCancelOrRefund: true,
  };

  async function getMarketplaceStockCfg(): Promise<MarketplaceStockConfig> {
    const [cs] = await db.select().from(companySettings).limit(1);
    return { ...DEFAULT_MKP_STOCK_CONFIG, ...(cs?.marketplaceStockConfig || {}) };
  }

  async function deductMarketplaceStockIfAvailable(params: {
    marketplaceSource: string;
    productId: number;
    variantId: number | null;
    quantity: number;
  }): Promise<{
    matched: boolean;
    marketplaceCode: string;
    remainingQty: number;
    warehouseLabel: string;
    fallbackSource: 'internal' | 'supplier_virtual' | 'alert_only';
  }> {
    const cfg = await getMarketplaceStockCfg();
    const src = (params.marketplaceSource || '').trim().toLowerCase();
    if (!cfg.enabled || !cfg.autoDeductOnMarketplaceOrder || !src || src === 'boutique_directe' || src === 'sur_place') {
      return { matched: false, marketplaceCode: '', remainingQty: 0, warehouseLabel: '', fallbackSource: cfg.fallbackSourceWhenZero };
    }

    const matchEntry = (entries: MarketplaceStockEntry[]) => {
      const cleanSrc = src.replace(/^mp_/, '');
      let idx = entries.findIndex((e) => (e.marketplaceCode || '').trim().toLowerCase().replace(/^mp_/, '') === cleanSrc);
      if (idx === -1 && cfg.matchByFamily) {
        const normSrc = normalizeMarketplaceKey(cleanSrc);
        idx = entries.findIndex((e) => normalizeMarketplaceKey(e.marketplaceCode) === normSrc);
      }
      return idx;
    };

    if (params.variantId) {
      const [variant] = await db.select().from(productVariants).where(eq(productVariants.id, params.variantId)).limit(1);
      if (variant && Array.isArray(variant.marketplaceStocks) && variant.marketplaceStocks.length > 0) {
        const list = [...variant.marketplaceStocks];
        const idx = matchEntry(list);
        if (idx >= 0 && (list[idx].quantity || 0) > 0) {
          const nextQty = Math.max(0, (list[idx].quantity || 0) - params.quantity);
          list[idx] = { ...list[idx], quantity: nextQty, updatedAt: new Date().toISOString() };
          await db.update(productVariants).set({ marketplaceStocks: list }).where(eq(productVariants.id, variant.id));
          return {
            matched: true,
            marketplaceCode: list[idx].marketplaceCode,
            remainingQty: nextQty,
            warehouseLabel: list[idx].warehouseLabel || '',
            fallbackSource: cfg.fallbackSourceWhenZero,
          };
        }
      }
    }

    const [prod] = await db.select().from(products).where(eq(products.id, params.productId)).limit(1);
    if (prod && Array.isArray(prod.marketplaceStocks) && prod.marketplaceStocks.length > 0) {
      const list = [...prod.marketplaceStocks];
      const idx = matchEntry(list);
      if (idx >= 0 && (list[idx].quantity || 0) > 0) {
        const nextQty = Math.max(0, (list[idx].quantity || 0) - params.quantity);
        list[idx] = { ...list[idx], quantity: nextQty, updatedAt: new Date().toISOString() };
        await db.update(products).set({ marketplaceStocks: list, updatedAt: new Date() }).where(eq(products.id, prod.id));
        return {
          matched: true,
          marketplaceCode: list[idx].marketplaceCode,
          remainingQty: nextQty,
          warehouseLabel: list[idx].warehouseLabel || '',
          fallbackSource: cfg.fallbackSourceWhenZero,
        };
      }
    }

    return { matched: false, marketplaceCode: '', remainingQty: 0, warehouseLabel: '', fallbackSource: cfg.fallbackSourceWhenZero };
  }

  async function restoreMarketplaceStockForOrder(orderId: number): Promise<string[]> {
    const cfg = await getMarketplaceStockCfg();
    if (!cfg.enabled || !cfg.autoRestoreOnCancelOrRefund) return [];
    const items = await db.select().from(orderItems).where(eq(orderItems.orderId, orderId));
    const notes: string[] = [];
    for (const item of items) {
      if (item.stockSource !== 'marketplace_stock' || !item.marketplaceStockCode || !item.productId) continue;
      if (item.variantId) {
        const [variant] = await db.select().from(productVariants).where(eq(productVariants.id, item.variantId)).limit(1);
        if (variant && Array.isArray(variant.marketplaceStocks)) {
          const list = [...variant.marketplaceStocks];
          const idx = list.findIndex((e) => e.marketplaceCode === item.marketplaceStockCode);
          if (idx >= 0) {
            list[idx] = { ...list[idx], quantity: (list[idx].quantity || 0) + item.quantity, updatedAt: new Date().toISOString() };
            await db.update(productVariants).set({ marketplaceStocks: list }).where(eq(productVariants.id, variant.id));
            notes.push(`Stock marketplace ${item.marketplaceStockCode} récrédité (+${item.quantity} sur ${item.sku}, reste ${list[idx].quantity})`);
            continue;
          }
        }
      }
      const [prod] = await db.select().from(products).where(eq(products.id, item.productId)).limit(1);
      if (prod && Array.isArray(prod.marketplaceStocks)) {
        const list = [...prod.marketplaceStocks];
        const idx = list.findIndex((e) => e.marketplaceCode === item.marketplaceStockCode);
        if (idx >= 0) {
          list[idx] = { ...list[idx], quantity: (list[idx].quantity || 0) + item.quantity, updatedAt: new Date().toISOString() };
          await db.update(products).set({ marketplaceStocks: list, updatedAt: new Date() }).where(eq(products.id, prod.id));
          notes.push(`Stock marketplace ${item.marketplaceStockCode} récrédité (+${item.quantity} sur ${item.sku}, reste ${list[idx].quantity})`);
        }
      }
    }
    return notes;
  }

  const ALLOWED_PRIVATE_ATTACHMENT_MIMES = new Set([
    'application/pdf',
    'image/png',
    'image/jpeg',
    'image/webp',
    'image/gif',
    'text/plain',
    'text/csv',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ]);

  function isSafeExternalHttpUrl(raw: string): boolean {
    try {
      const parsed = new URL(raw.trim());
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
      return false;
    }
  }

  // ORDERS
  api.post('/orders', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'orders', 'write')) return;
    const s = z.object({
      customerId: z.number().int().positive(),
      marketplaceSource: z.string().default('boutique_directe'),
      marketplaceOrderId: z.string().default(''),
      carrierId: z.number().int().positive().nullable().optional(),
      internalNote: z.string().default(''),
      items: z.array(z.object({
        productId: z.number().int().positive(),
        variantId: z.number().nullable().optional(),
        quantity: z.number().int().min(1),
        stockSource: z.enum(['internal', 'supplier_virtual', 'marketplace_stock']).default('internal'),
      })).min(1),
    }).safeParse(req.body);

    if (!s.success) return res.status(400).json({ error: 'Données de commande invalides.' });

    try {
      const [cust] = await db.select().from(customers).where(eq(customers.id, s.data.customerId)).limit(1);
      if (!cust) return res.status(404).json({ error: 'Client introuvable.' });

      const allStatuses = await db.select().from(orderStatuses).orderBy(asc(orderStatuses.sortOrder));
      const initialStatus = allStatuses.find((st) => st.code === 'payment_accepted') || allStatuses[0];

      let subtotalHt = 0;
      let costTotalHt = 0;
      const preparedItems: any[] = [];
      const autoNotes: string[] = [];

      for (const line of s.data.items) {
        const [prod] = await db.select().from(products).where(eq(products.id, line.productId)).limit(1);
        if (!prod) continue;
        let variantLabel = '';
        let sku = prod.sku;
        let unitHt = prod.salePriceHt;
        let unitTtc = prod.salePriceTtc;
        let unitCost = prod.purchasePriceHt + prod.supplierShippingCostHt;

        if (line.variantId) {
          const [v] = await db.select().from(productVariants).where(eq(productVariants.id, line.variantId)).limit(1);
          if (v) {
            variantLabel = v.label;
            sku = v.sku;
            unitHt = v.salePriceHt || unitHt;
            unitTtc = v.salePriceTtc || unitTtc;
            unitCost = (v.purchasePriceHt || prod.purchasePriceHt) + (v.supplierShippingCostHt || prod.supplierShippingCostHt);
          }
        }

        subtotalHt += unitHt * line.quantity;
        costTotalHt += unitCost * line.quantity;

        let effectiveStockSource: 'internal' | 'supplier_virtual' | 'marketplace_stock' = line.stockSource;
        let marketplaceStockCode = '';
        const mkpDeduction = await deductMarketplaceStockIfAvailable({
          marketplaceSource: s.data.marketplaceSource,
          productId: prod.id,
          variantId: line.variantId ?? null,
          quantity: line.quantity,
        });

        if (mkpDeduction.matched) {
          effectiveStockSource = 'marketplace_stock';
          marketplaceStockCode = mkpDeduction.marketplaceCode;
          autoNotes.push(
            `Déduction automatique stock chez marketplace ${mkpDeduction.marketplaceCode.toUpperCase()} : -${line.quantity} sur ${sku} (stock restant : ${mkpDeduction.remainingQty}${mkpDeduction.warehouseLabel ? ` — ${mkpDeduction.warehouseLabel}` : ''}).`
          );
        }

        preparedItems.push({
          productId: prod.id,
          variantId: line.variantId ?? null,
          supplierId: prod.defaultSupplierId,
          sku,
          productName: prod.name,
          variantLabel,
          quantity: line.quantity,
          unitPriceHt: unitHt,
          unitPriceTtc: unitTtc,
          unitCostHt: unitCost,
          taxRate: 20,
          stockSource: effectiveStockSource,
          marketplaceStockCode,
          supplierOrderStatus:
            effectiveStockSource === 'marketplace_stock'
              ? 'expedie_par_marketplace'
              : effectiveStockSource === 'supplier_virtual'
                ? 'a_transmettre'
                : 'stock_interne_pret',
        });
      }

      const taxTotal = Number((subtotalHt * 0.2).toFixed(2));
      const totalTtc = Number((subtotalHt + taxTotal).toFixed(2));
      const ref = await allocateUnifiedOrderNumber();

      const addr = {
        firstName: cust.firstName,
        lastName: cust.lastName,
        company: cust.company,
        address1: cust.address || 'Adresse non renseignée',
        postalCode: cust.postalCode || '75001',
        city: cust.city || 'Paris',
        countryIso: cust.countryIso || 'FR',
        phone: cust.phone,
      };

      const billingAddr =
        cust.hasSeparateBillingAddress && cust.billingAddress && cust.billingAddress.address
          ? {
              firstName: cust.billingAddress.firstName || cust.firstName,
              lastName: cust.billingAddress.lastName || cust.lastName,
              company: cust.billingAddress.company || cust.company,
              address1: cust.billingAddress.address,
              postalCode: cust.billingAddress.postalCode || cust.postalCode || '75001',
              city: cust.billingAddress.city || cust.city || 'Paris',
              countryIso: cust.billingAddress.countryIso || cust.countryIso || 'FR',
              phone: cust.billingAddress.phone || cust.phone,
            }
          : addr;

      const actor = req.employee?.name || req.employee?.email || 'Admin';
      let combinedNote = appendPrivateNoteEvent(
        s.data.internalNote,
        s.data.marketplaceSource !== 'boutique_directe' && s.data.marketplaceSource !== 'sur_place'
          ? `Commande ${ref} enregistrée depuis la source marketplace « ${s.data.marketplaceSource} »${s.data.marketplaceOrderId ? ` (Réf. ${s.data.marketplaceOrderId})` : ''} par ${actor}.`
          : `Commande ${ref} créée manuellement par ${actor}.`
      );
      for (const n of autoNotes) {
        combinedNote = appendPrivateNoteEvent(combinedNote, n);
      }

      const [createdOrder] = await db.insert(orders).values({
        reference: ref,
        customerId: cust.id,
        marketplaceSource: s.data.marketplaceSource,
        marketplaceOrderId: s.data.marketplaceOrderId,
        statusId: initialStatus?.id ?? null,
        carrierId: s.data.carrierId ?? null,
        subtotalHt: Number(subtotalHt.toFixed(2)),
        shippingHt: 0,
        taxTotal,
        totalTtc,
        costTotalHt: Number(costTotalHt.toFixed(2)),
        estimatedMarginHt: Number((subtotalHt - costTotalHt).toFixed(2)),
        shippingAddress: addr,
        billingAddress: billingAddr,
        internalNote: combinedNote,
      }).returning();

      for (const item of preparedItems) {
        await db.insert(orderItems).values({ ...item, orderId: createdOrder.id });
      }

      // Toujours générer le Bon de commande avec exactement le même numéro unifié que la commande
      await ensureOrderDocumentFromTemplate({
        orderId: createdOrder.id,
        customerId: cust.id,
        type: 'purchase_order',
        totalHt: createdOrder.subtotalHt,
        taxTotal: createdOrder.taxTotal,
        totalTtc: createdOrder.totalTtc,
        status: initialStatus?.isPaid ? 'payee' : 'emise',
        overrideDocNumber: ref,
        notes: '',
      });

      if (initialStatus) {
        await db.insert(orderHistory).values({
          orderId: createdOrder.id,
          statusId: initialStatus.id,
          statusName: initialStatus.name,
          comment: 'Commande créée manuellement depuis le back-office.',
          emailSent: initialStatus.sendEmail,
          pdfAttached: initialStatus.pdfTemplateType || 'purchase_order',
          createdBy: req.employee?.email || req.dbUser?.email || 'Admin',
        });

        if (initialStatus.pdfTemplateType === 'invoice') {
          await ensureOrderDocumentFromTemplate({
            orderId: createdOrder.id,
            customerId: cust.id,
            type: 'invoice',
            totalHt: createdOrder.subtotalHt,
            taxTotal: createdOrder.taxTotal,
            totalTtc: createdOrder.totalTtc,
            status: initialStatus.isPaid ? 'payee' : 'emise',
            notes: '',
          });
        }

        await syncOrderStatusAttachments({
          orderId: createdOrder.id,
          customerId: cust.id,
          statusId: initialStatus.id,
          langIso: 'fr',
        });
      }

      await logEmployeeAction(req, 'create', 'order', `Commande créée : ${createdOrder.reference}`);
      res.status(201).json(createdOrder);
    } catch (e) {
      console.error('Create order error:', e);
      res.status(500).json({ error: 'Erreur lors de la création de la commande.' });
    }
  });

  api.put('/orders/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'orders', 'write')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID commande invalide.' });
    const s = z.object({
      carrierId: z.number().nullable().optional(),
      trackingNumber: z.string().optional(),
      trackingUrl: z.string().optional(),
      internalNote: z.string().optional(),
      itemUpdates: z.array(z.object({
        id: z.number().int().positive(),
        stockSource: z.enum(['internal', 'supplier_virtual', 'marketplace_stock']).optional(),
        marketplaceStockCode: z.string().optional(),
        supplierOrderRef: z.string().optional(),
        supplierOrderStatus: z.string().optional(),
        supplierOrderUrl: z.string().optional(),
        supplierTrackingNumber: z.string().optional(),
      })).optional(),
    }).safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Données invalides.' });

    try {
      const [existingOrder] = await db.select().from(orders).where(eq(orders.id, id)).limit(1);
      if (!existingOrder) return res.status(404).json({ error: 'Commande introuvable.' });

      let computedTrackingUrl = s.data.trackingUrl ?? '';
      let carrierName = '';
      if (s.data.carrierId) {
        const [car] = await db.select().from(carriers).where(eq(carriers.id, s.data.carrierId)).limit(1);
        if (car) {
          carrierName = car.name;
          if (s.data.trackingNumber && !computedTrackingUrl && car.trackingUrl.includes('@')) {
            computedTrackingUrl = car.trackingUrl.replace('@', encodeURIComponent(s.data.trackingNumber));
          }
        }
      }

      const actor = req.employee?.name || req.employee?.email || 'Admin';
      let nextNote =
        s.data.internalNote !== undefined
          ? normalizePrivateNoteSpacing(s.data.internalNote)
          : normalizePrivateNoteSpacing(existingOrder.internalNote);
      const trackingChanged =
        (s.data.trackingNumber !== undefined && s.data.trackingNumber.trim() !== (existingOrder.trackingNumber || '').trim() && s.data.trackingNumber.trim() !== '') ||
        (s.data.carrierId !== undefined && s.data.carrierId !== existingOrder.carrierId && s.data.carrierId !== null);

      if (trackingChanged) {
        nextNote = appendPrivateNoteEvent(
          nextNote,
          `Expédition / Suivi mis à jour par ${actor}${carrierName ? ` — Transporteur : ${carrierName}` : ''}${s.data.trackingNumber ? ` — N° suivi : ${s.data.trackingNumber}` : ''}.`
        );
      }

      if (s.data.itemUpdates && s.data.itemUpdates.length > 0) {
        const currentItems = await db.select().from(orderItems).where(eq(orderItems.orderId, id));
        const byId = new Map(currentItems.map((it) => [it.id, it]));
        for (const item of s.data.itemUpdates) {
          const prevItem = byId.get(item.id);
          await db.update(orderItems).set({
            ...(item.stockSource ? { stockSource: item.stockSource } : {}),
            ...(item.marketplaceStockCode !== undefined ? { marketplaceStockCode: item.marketplaceStockCode } : {}),
            ...(item.supplierOrderRef !== undefined ? { supplierOrderRef: item.supplierOrderRef } : {}),
            ...(item.supplierOrderStatus !== undefined ? { supplierOrderStatus: item.supplierOrderStatus } : {}),
            ...(item.supplierOrderUrl !== undefined ? { supplierOrderUrl: sanitizeUrl(item.supplierOrderUrl) } : {}),
            ...(item.supplierTrackingNumber !== undefined ? { supplierTrackingNumber: item.supplierTrackingNumber } : {}),
          }).where(eq(orderItems.id, item.id));

          if (prevItem) {
            if (item.supplierOrderRef && item.supplierOrderRef !== prevItem.supplierOrderRef) {
              nextNote = appendPrivateNoteEvent(
                nextNote,
                `Dropshipping (${prevItem.sku}) : commande fournisseur réf. ${item.supplierOrderRef} renseignée par ${actor}.`
              );
            } else if (item.supplierOrderStatus && item.supplierOrderStatus !== prevItem.supplierOrderStatus) {
              nextNote = appendPrivateNoteEvent(
                nextNote,
                `Dropshipping (${prevItem.sku}) : statut fournisseur passé à « ${item.supplierOrderStatus} » par ${actor}.`
              );
            }
          }
        }
      }

      const [updated] = await db.update(orders).set({
        ...(s.data.carrierId !== undefined ? { carrierId: s.data.carrierId } : {}),
        ...(s.data.trackingNumber !== undefined ? { trackingNumber: s.data.trackingNumber } : {}),
        ...(computedTrackingUrl ? { trackingUrl: sanitizeUrl(computedTrackingUrl) } : {}),
        internalNote: nextNote,
        updatedAt: new Date(),
      }).where(eq(orders.id, id)).returning();

      await logEmployeeAction(req, 'update', 'order', `Commande mise à jour : ${updated?.reference || id}`);
      res.json(updated);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur mise à jour commande.' });
    }
  });

  api.delete('/orders/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'orders', 'delete')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    try {
      const [existing] = await db.select().from(orders).where(eq(orders.id, id)).limit(1);
      await db.delete(orders).where(eq(orders.id, id));
      await logEmployeeAction(req, 'delete', 'order', `Commande supprimée : ${existing?.reference || id}`);
      res.json({ deleted: true });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur suppression commande.' });
    }
  });

  // Private attachments (Documents & External Links) on Orders
  api.post('/orders/:id/private-attachments', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'orders', 'write')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID commande invalide.' });

    const s = z.object({
      kind: z.enum(['file', 'link']),
      name: z.string().min(1).max(160),
      url: z.string().optional(),
      fileDataUrl: z.string().optional(),
      mimeType: z.string().optional(),
      sizeBytes: z.number().int().min(0).optional(),
    }).safeParse(req.body);

    if (!s.success) return res.status(400).json({ error: 'Pièce jointe ou lien invalide.' });

    try {
      const [ord] = await db.select().from(orders).where(eq(orders.id, id)).limit(1);
      if (!ord) return res.status(404).json({ error: 'Commande introuvable.' });

      const actor = req.employee?.name || req.employee?.email || 'Admin';
      let newAttachment: OrderPrivateAttachment;

      if (s.data.kind === 'link') {
        const rawUrl = (s.data.url || '').trim();
        if (!isSafeExternalHttpUrl(rawUrl)) {
          return res.status(400).json({ error: 'URL externe invalide : seuls les liens http:// ou https:// sont autorisés.' });
        }
        newAttachment = {
          id: `lnk_${crypto.randomBytes(6).toString('hex')}`,
          kind: 'link',
          name: s.data.name.trim(),
          url: rawUrl,
          uploadedBy: actor,
          createdAt: new Date().toISOString(),
        };
      } else {
        const dataUrl = s.data.fileDataUrl || '';
        const mime = (s.data.mimeType || '').toLowerCase();
        if (!dataUrl.startsWith('data:') || !ALLOWED_PRIVATE_ATTACHMENT_MIMES.has(mime)) {
          return res.status(400).json({ error: 'Type de fichier non autorisé (formats acceptés : PDF, PNG, JPG, WebP, GIF, TXT, CSV, DOC/DOCX, XLS/XLSX).' });
        }
        // Max ~5 Mo binary (~7MB base64 string)
        if (dataUrl.length > 7_200_000 || (s.data.sizeBytes && s.data.sizeBytes > 5 * 1024 * 1024)) {
          return res.status(400).json({ error: 'Fichier trop volumineux (taille maximale : 5 Mo).' });
        }
        newAttachment = {
          id: `doc_${crypto.randomBytes(6).toString('hex')}`,
          kind: 'file',
          name: s.data.name.trim(),
          fileDataUrl: dataUrl,
          mimeType: mime,
          sizeBytes: s.data.sizeBytes || Math.round((dataUrl.length * 3) / 4),
          uploadedBy: actor,
          createdAt: new Date().toISOString(),
        };
      }

      const nextList = [...(ord.privateAttachments || []), newAttachment];
      const nextNote = appendPrivateNoteEvent(
        ord.internalNote,
        newAttachment.kind === 'link'
          ? `Lien externe privé ajouté par ${actor} : ${newAttachment.name} (${newAttachment.url})`
          : `Document privé importé par ${actor} : ${newAttachment.name}`
      );

      const [updated] = await db.update(orders).set({
        privateAttachments: nextList,
        internalNote: nextNote,
        updatedAt: new Date(),
      }).where(eq(orders.id, id)).returning();

      await logEmployeeAction(req, 'update', 'order', `Pièce jointe privée ajoutée sur ${ord.reference} : ${newAttachment.name}`);
      res.status(201).json({ attachment: newAttachment, order: updated });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur lors de l’ajout du document ou lien privé.' });
    }
  });

  api.delete('/orders/:id/private-attachments/:attachmentId', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'orders', 'delete')) return;
    const id = parseId(req.params.id);
    const attachmentId = String(req.params.attachmentId || '');
    if (!id || !attachmentId) return res.status(400).json({ error: 'Paramètres invalides.' });

    try {
      const [ord] = await db.select().from(orders).where(eq(orders.id, id)).limit(1);
      if (!ord) return res.status(404).json({ error: 'Commande introuvable.' });

      const existing = ord.privateAttachments || [];
      const removed = existing.find((a) => a.id === attachmentId);
      const nextList = existing.filter((a) => a.id !== attachmentId);
      const actor = req.employee?.name || req.employee?.email || 'Admin';
      const nextNote = removed
        ? appendPrivateNoteEvent(ord.internalNote, `Pièce jointe privée supprimée par ${actor} : ${removed.name}`)
        : ord.internalNote;

      const [updated] = await db.update(orders).set({
        privateAttachments: nextList,
        internalNote: nextNote,
        updatedAt: new Date(),
      }).where(eq(orders.id, id)).returning();

      await logEmployeeAction(req, 'delete', 'order', `Pièce jointe privée supprimée sur ${ord.reference}`);
      res.json({ deleted: true, order: updated });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur lors de la suppression de la pièce jointe privée.' });
    }
  });

  api.post('/orders/:id/status', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'orders', 'write')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID commande invalide.' });
    const s = z.object({
      statusId: z.number().int().positive(),
      comment: z.string().default(''),
      sendEmailOverride: z.boolean().optional(),
      refundPayload: z.object({
        refundMode: z.enum(['none', 'virement_rib', 'cheque', 'cb', 'paypal', 'avoir', 'especes', 'autre']).optional(),
        customerId: z.number().int().positive().nullable().optional(),
        ribId: z.string().optional(),
        chequeBank: z.string().optional(),
        chequeNumber: z.string().optional(),
        chequeDate: z.string().optional(),
        chequePayee: z.string().optional(),
        transactionRef: z.string().optional(),
        amount: z.number().positive().optional(),
        reference: z.string().optional(),
        notes: z.string().optional(),
        createCreditSlip: z.boolean().optional(),
      }).optional(),
    }).safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Statut ou informations de remboursement invalides.' });

    try {
      const [status] = await db.select().from(orderStatuses).where(eq(orderStatuses.id, s.data.statusId)).limit(1);
      if (!status) return res.status(404).json({ error: 'Statut introuvable.' });

      const [existingOrd] = await db.select().from(orders).where(eq(orders.id, id)).limit(1);
      if (!existingOrd) return res.status(404).json({ error: 'Commande introuvable.' });

      const actor = req.employee?.name || req.employee?.email || req.dbUser?.email || 'Admin';
      const effectiveRefundMode = (s.data.refundPayload?.refundMode || status.refundMode || 'none') as RefundMode;
      let builtRefundDetails: OrderRefundDetails | undefined;
      let refundSummaryComment = '';

      if (effectiveRefundMode !== 'none' && s.data.refundPayload) {
        const rp = s.data.refundPayload;
        const amount = Number((rp.amount ?? existingOrd.totalTtc).toFixed(2));

        if (effectiveRefundMode === 'virement_rib') {
          const targetCustId = rp.customerId ?? existingOrd.customerId;
          if (!targetCustId || !rp.ribId) {
            return res.status(400).json({ error: 'Veuillez sélectionner un contact et un RIB bancaire pour ce remboursement par virement.' });
          }
          const [cust] = await db.select().from(customers).where(eq(customers.id, targetCustId)).limit(1);
          if (!cust) return res.status(404).json({ error: 'Client introuvable.' });
          const rib = (cust.bankRibs || []).find((r) => r.id === rp.ribId);
          if (!rib) return res.status(404).json({ error: 'RIB bancaire introuvable pour ce contact.' });

          const maskedIban = rib.iban.length > 8 ? `${rib.iban.slice(0, 4)} •••• ${rib.iban.slice(-4)}` : rib.iban;
          builtRefundDetails = {
            refundMode: 'virement_rib',
            customerId: cust.id,
            customerName: `${cust.firstName} ${cust.lastName}`.trim(),
            ribId: rib.id,
            ribLabel: rib.label,
            accountHolder: rib.accountHolder,
            bankName: rib.bankName,
            iban: rib.iban,
            bic: rib.bic,
            amount,
            reference: rp.reference?.trim() || `VIR-REMB-${existingOrd.reference}`,
            notes: rp.notes?.trim() || '',
            refundedAt: new Date().toISOString(),
            refundedBy: actor,
          };
          refundSummaryComment = `Remboursement par virement bancaire de ${amount.toFixed(2)} € vers RIB « ${rib.label} » (${maskedIban}, titulaire : ${rib.accountHolder}) — Réf. ${builtRefundDetails.reference}`;
        } else if (effectiveRefundMode === 'cheque') {
          const chequeBank = (rp.chequeBank || '').trim();
          const chequeNumber = (rp.chequeNumber || '').trim();
          if (!chequeBank || !chequeNumber) {
            return res.status(400).json({ error: 'Veuillez renseigner la banque émettrice et le numéro de chèque.' });
          }
          builtRefundDetails = {
            refundMode: 'cheque',
            customerId: rp.customerId ?? existingOrd.customerId,
            chequeBank,
            chequeNumber,
            chequeDate: rp.chequeDate?.trim() || new Date().toISOString().slice(0, 10),
            chequePayee: rp.chequePayee?.trim() || `${existingOrd.shippingAddress?.firstName || ''} ${existingOrd.shippingAddress?.lastName || ''}`.trim(),
            amount,
            reference: rp.reference?.trim() || `CHQ-${chequeNumber}`,
            notes: rp.notes?.trim() || '',
            refundedAt: new Date().toISOString(),
            refundedBy: actor,
          };
          refundSummaryComment = `Remboursement par chèque de ${amount.toFixed(2)} € — Banque : ${chequeBank}, N° chèque : ${chequeNumber}${builtRefundDetails.chequePayee ? `, Ordre : ${builtRefundDetails.chequePayee}` : ''}`;
        } else {
          const modeNames: Record<string, string> = {
            cb: 'Carte bancaire',
            paypal: 'PayPal',
            avoir: 'Avoir client',
            especes: 'Espèces',
            autre: 'Autre',
          };
          builtRefundDetails = {
            refundMode: effectiveRefundMode,
            customerId: rp.customerId ?? existingOrd.customerId,
            transactionRef: rp.transactionRef?.trim() || '',
            amount,
            reference: rp.reference?.trim() || `REMB-${existingOrd.reference}`,
            notes: rp.notes?.trim() || '',
            refundedAt: new Date().toISOString(),
            refundedBy: actor,
          };
          refundSummaryComment = `Remboursement (${modeNames[effectiveRefundMode] || effectiveRefundMode}) de ${amount.toFixed(2)} €${builtRefundDetails.transactionRef ? ` — Réf. transaction : ${builtRefundDetails.transactionRef}` : ''}`;
        }
      }

      let nextInternalNote = appendPrivateNoteEvent(
        existingOrd.internalNote,
        `Statut modifié vers « ${status.name} » par ${actor}${s.data.comment ? ` — ${s.data.comment}` : ''}`
      );
      if (refundSummaryComment) {
        nextInternalNote = appendPrivateNoteEvent(nextInternalNote, refundSummaryComment);
      }

      // Restore marketplace stock if status is cancelled or refund
      const isCancelOrRefund =
        effectiveRefundMode !== 'none' ||
        status.code.includes('cancel') ||
        status.code.includes('annul') ||
        status.code.includes('refund') ||
        status.code.includes('rembours');
      if (isCancelOrRefund) {
        const restoredNotes = await restoreMarketplaceStockForOrder(id);
        for (const rn of restoredNotes) {
          nextInternalNote = appendPrivateNoteEvent(nextInternalNote, rn);
        }
      }

      const [ord] = await db.update(orders).set({
        statusId: status.id,
        ...(builtRefundDetails ? { refundDetails: builtRefundDetails, paymentStatus: 'rembourse' } : {}),
        internalNote: nextInternalNote,
        updatedAt: new Date(),
      }).where(eq(orders.id, id)).returning();

      const shouldSendEmail = s.data.sendEmailOverride !== undefined ? s.data.sendEmailOverride : status.sendEmail;
      const historyComment = [refundSummaryComment, s.data.comment].filter(Boolean).join(' · ') || `Statut modifié vers « ${status.name} »`;

      let emailActuallySent = false;
      let emailVia: string = 'none';
      if (shouldSendEmail && ord) {
        try {
          const [cust] = ord.customerId
            ? await db.select().from(customers).where(eq(customers.id, ord.customerId)).limit(1)
            : [];
          if (cust?.email) {
            const [comp] = await db.select().from(companySettings).limit(1);
            const [carrier] = ord.carrierId
              ? await db.select().from(carriers).where(eq(carriers.id, ord.carrierId)).limit(1)
              : [];
            const shopName = comp?.tradeName || comp?.companyName || 'Boutique';
            const tpl = buildOrderStatusUpdateEmail({
              shopName,
              customerName: `${cust.firstName || ''} ${cust.lastName || ''}`.trim() || cust.email,
              reference: ord.reference,
              statusName: status.name,
              comment: s.data.comment || undefined,
              trackingNumber: ord.trackingNumber || null,
              carrierName: carrier?.name || null,
            });
            const mailRes = await sendTransactionalEmail({
              to: cust.email,
              subject: tpl.subject,
              text: tpl.text,
              html: tpl.html,
              category: 'order_status',
            });
            emailActuallySent = mailRes.delivered;
            emailVia = mailRes.via;
          }
        } catch (mailErr) {
          console.error('[POST /api/orders/:id/status] Erreur envoi email statut:', mailErr);
        }
      }

      const [entry] = await db.insert(orderHistory).values({
        orderId: id,
        statusId: status.id,
        statusName: status.name,
        comment: historyComment,
        emailSent: emailActuallySent,
        pdfAttached: status.pdfTemplateType,
        createdBy: actor,
      }).returning();

      if (ord && status.pdfTemplateType && status.pdfTemplateType !== 'none') {
        const docType = (['purchase_order', 'invoice', 'delivery_slip', 'credit_slip'].includes(status.pdfTemplateType)
          ? status.pdfTemplateType
          : 'purchase_order') as 'purchase_order' | 'invoice' | 'delivery_slip' | 'credit_slip';
        await ensureOrderDocumentFromTemplate({
          orderId: ord.id,
          customerId: ord.customerId,
          type: docType,
          totalHt: ord.subtotalHt,
          taxTotal: ord.taxTotal,
          totalTtc: ord.totalTtc,
          status: status.isPaid ? 'payee' : 'emise',
          notes: '',
        });
      }

      if (ord && builtRefundDetails && s.data.refundPayload?.createCreditSlip) {
        const avNum = `AV-2026-${String(ord.id).padStart(4, '0')}`;
        const ht = Number((builtRefundDetails.amount / 1.2).toFixed(2));
        const tva = Number((builtRefundDetails.amount - ht).toFixed(2));
        await db.insert(documents).values({
          type: 'credit_slip',
          number: avNum,
          orderId: ord.id,
          customerId: builtRefundDetails.customerId ?? ord.customerId,
          status: 'emise',
          totalHt: ht,
          taxTotal: tva,
          totalTtc: builtRefundDetails.amount,
          issueDate: new Date(),
          notes: refundSummaryComment || `Avoir généré pour ${ord.reference}`,
          isActive: true,
        }).onConflictDoNothing();
      }

      if (ord) {
        await syncOrderStatusAttachments({
          orderId: ord.id,
          customerId: ord.customerId,
          statusId: status.id,
          langIso: 'fr',
        });
      }

      await logEmployeeAction(req, 'status_change', 'order', `Commande ${ord?.reference || id} -> ${status.name}${refundSummaryComment ? ` (${refundSummaryComment})` : ''}`);
      res.json({
        historyEntry: entry,
        status,
        emailSent: emailActuallySent,
        emailRequested: shouldSendEmail,
        emailVia,
        refundDetails: builtRefundDetails || null,
        order: ord,
      });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur lors du changement de statut.' });
    }
  });

  api.post('/orders/:id/refund-rib', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'orders', 'write')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID commande invalide.' });
    const s = z.object({
      customerId: z.number().int().positive(),
      ribId: z.string().min(1),
      amount: z.number().positive(),
      reference: z.string().default(''),
      notes: z.string().default(''),
      statusId: z.number().int().positive().nullable().optional(),
      createCreditSlip: z.boolean().default(true),
    }).safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Paramètres de remboursement RIB invalides.' });

    try {
      const [ord] = await db.select().from(orders).where(eq(orders.id, id)).limit(1);
      if (!ord) return res.status(404).json({ error: 'Commande introuvable.' });

      const [cust] = await db.select().from(customers).where(eq(customers.id, s.data.customerId)).limit(1);
      if (!cust) return res.status(404).json({ error: 'Client introuvable.' });

      const rib = (cust.bankRibs || []).find((r) => r.id === s.data.ribId);
      if (!rib) return res.status(404).json({ error: 'RIB bancaire introuvable pour ce contact.' });

      const actor = req.employee?.name || req.employee?.email || 'Administrateur';
      const refundDetails: OrderRefundDetails = {
        refundMode: 'virement_rib',
        customerId: cust.id,
        customerName: `${cust.firstName} ${cust.lastName}`.trim(),
        ribId: rib.id,
        ribLabel: rib.label,
        accountHolder: rib.accountHolder,
        bankName: rib.bankName,
        iban: rib.iban,
        bic: rib.bic,
        amount: Number(s.data.amount.toFixed(2)),
        reference: s.data.reference.trim() || `VIR-REMB-${ord.reference}`,
        notes: s.data.notes.trim(),
        refundedAt: new Date().toISOString(),
        refundedBy: actor,
      };

      const targetStatusId = s.data.statusId ?? ord.statusId;
      const maskedIban = rib.iban.length > 8 ? `${rib.iban.slice(0, 4)} •••• ${rib.iban.slice(-4)}` : rib.iban;
      const nextNote = appendPrivateNoteEvent(
        ord.internalNote,
        `Remboursement par virement bancaire de ${refundDetails.amount.toFixed(2)} € vers « ${rib.label} » (${maskedIban}) par ${actor}.`
      );

      const [updatedOrd] = await db.update(orders).set({
        refundDetails,
        statusId: targetStatusId,
        paymentStatus: 'rembourse',
        internalNote: nextNote,
        updatedAt: new Date(),
      }).where(eq(orders.id, id)).returning();

      let statusName = 'Remboursement virement RIB';
      if (targetStatusId) {
        const [st] = await db.select().from(orderStatuses).where(eq(orderStatuses.id, targetStatusId)).limit(1);
        if (st) statusName = st.name;
      }

      await db.insert(orderHistory).values({
        orderId: id,
        statusId: targetStatusId ?? null,
        statusName,
        comment: `Remboursement par virement bancaire de ${refundDetails.amount.toFixed(2)} € vers « ${rib.label} » (${maskedIban}, titulaire : ${rib.accountHolder}) — Réf. ${refundDetails.reference}${refundDetails.notes ? ` · ${refundDetails.notes}` : ''}`,
        emailSent: false,
        pdfAttached: 'none',
        createdBy: actor,
      });

      if (s.data.createCreditSlip) {
        const avNum = `AV-2026-${String(ord.id).padStart(4, '0')}`;
        const ht = Number((refundDetails.amount / 1.2).toFixed(2));
        const tva = Number((refundDetails.amount - ht).toFixed(2));
        await db.insert(documents).values({
          type: 'credit_slip',
          number: avNum,
          orderId: ord.id,
          customerId: cust.id,
          status: 'emise',
          totalHt: ht,
          taxTotal: tva,
          totalTtc: refundDetails.amount,
          issueDate: new Date(),
          notes: `Avoir / Remboursement virement RIB « ${rib.label} » (${maskedIban}) — Réf. ${refundDetails.reference}`,
          isActive: true,
        }).onConflictDoNothing();
      }

      await logEmployeeAction(
        req,
        'refund_rib',
        'order',
        `Remboursement virement ${refundDetails.amount.toFixed(2)} € sur ${ord.reference} vers RIB « ${rib.label} » (${cust.email})`
      );
      res.json({ order: updatedOrd, refundDetails });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur lors de l’enregistrement du remboursement par virement.' });
    }
  });

  // =========================================================================
  // MODULES & CONNECTORS MANAGER
  // =========================================================================
  api.post('/modules/:code/install', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'modules', 'write')) return;
    const code = String(req.params.code);
    try {
      const [mod] = await db.update(modules)
        .set({ isInstalled: true, isEnabled: true, updatedAt: new Date() })
        .where(eq(modules.code, code))
        .returning();
      if (!mod) return res.status(404).json({ error: 'Module introuvable.' });
      if (mod.category === 'shipping') {
        await syncCarrierModuleToShopCarriers(code, true);
      }
      await db.insert(moduleLogs).values({
        moduleCode: code,
        level: 'success',
        action: 'install',
        message: `Module « ${mod.name} » (v${mod.version}) installé et activé.`,
      });
      await logEmployeeAction(req, 'install', 'module', `Module installé : ${mod.name}`);
      res.json(mod);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur installation module.' });
    }
  });

  const enforceModuleAccess = (req: AuthRequest, res: express.Response, code: string): boolean => {
    if (
      req.employee &&
      !req.employee.isSuperAdmin &&
      !req.employee.allowAllModules &&
      !req.employee.allowedModuleCodes.includes(code)
    ) {
      res.status(403).json({
        error: `Accès refusé : votre rôle n’est pas autorisé à gérer le module « ${code} ».`,
      });
      return false;
    }
    return true;
  };

  api.post('/modules/:code/toggle', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'modules', 'write')) return;
    const code = String(req.params.code);
    if (!enforceModuleAccess(req, res, code)) return;
    const s = z.object({ isEnabled: z.boolean() }).safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Paramètre invalide.' });
    try {
      const [mod] = await db.update(modules)
        .set({ isEnabled: s.data.isEnabled, updatedAt: new Date() })
        .where(eq(modules.code, code))
        .returning();
      if (!mod) return res.status(404).json({ error: 'Module introuvable.' });
      if (mod.category === 'shipping') {
        await syncCarrierModuleToShopCarriers(code, s.data.isEnabled);
      }
      await db.insert(moduleLogs).values({
        moduleCode: code,
        level: 'info',
        action: s.data.isEnabled ? 'enable' : 'disable',
        message: `Module « ${mod.name} » ${s.data.isEnabled ? 'activé' : 'désactivé'}.`,
      });
      await logEmployeeAction(req, 'toggle', 'module', `Module ${mod.name} ${s.data.isEnabled ? 'activé' : 'désactivé'}`);
      res.json(mod);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur activation module.' });
    }
  });

  api.put('/modules/:code/config', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'modules', 'write')) return;
    const code = String(req.params.code);
    if (!enforceModuleAccess(req, res, code)) return;
    const s = z.object({ config: z.record(z.string(), z.any()) }).safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Configuration invalide.' });
    try {
      const [existingMod] = await db.select().from(modules).where(eq(modules.code, code)).limit(1);
      if (!existingMod) return res.status(404).json({ error: 'Module introuvable.' });
      const prevCfg = (existingMod.config && typeof existingMod.config === 'object'
        ? existingMod.config
        : {}) as Record<string, any>;
      const SECRET_KEY_RE =
        /(secret|password|privatekey|apikey|token|passphrase|credential|webhooksecret)/i;

      const normalizedConfig: Record<string, any> = { ...s.data.config };
      // Préserver les secrets serveur existants si le client renvoie un masque '••••••••' ou omet un jeton interne
      for (const k of Object.keys(prevCfg)) {
        if (SECRET_KEY_RE.test(k) && typeof prevCfg[k] === 'string' && prevCfg[k].trim().length > 0) {
          const incomingVal = normalizedConfig[k];
          if (incomingVal === '••••••••' || incomingVal === undefined) {
            normalizedConfig[k] = prevCfg[k];
          }
        }
      }
      if (normalizedConfig.environment === 'sandbox' || normalizedConfig.mode === 'sandbox' || normalizedConfig.sandboxMode === true) {
        normalizedConfig.environment = 'sandbox';
        if ('mode' in normalizedConfig) normalizedConfig.mode = 'sandbox';
        normalizedConfig.sandboxMode = true;
      } else if (normalizedConfig.environment === 'production' || normalizedConfig.mode === 'live' || normalizedConfig.sandboxMode === false) {
        normalizedConfig.environment = 'production';
        if ('mode' in normalizedConfig) normalizedConfig.mode = 'live';
        normalizedConfig.sandboxMode = false;
      }
      const [mod] = await db.update(modules)
        .set({ config: normalizedConfig, updatedAt: new Date() })
        .where(eq(modules.code, code))
        .returning();
      await db.insert(moduleLogs).values({
        moduleCode: code,
        level: 'success',
        action: 'configure',
        message: `Configuration enregistrée pour « ${mod.name} ».`,
      });
      await logEmployeeAction(req, 'update', 'module', `Configuration enregistrée : ${mod.name}`);
      res.json(mod);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur sauvegarde configuration module.' });
    }
  });

  api.post('/modules/:code/upgrade', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'modules', 'write')) return;
    const code = String(req.params.code);
    if (!enforceModuleAccess(req, res, code)) return;
    try {
      const [existing] = await db.select().from(modules).where(eq(modules.code, code)).limit(1);
      if (!existing) return res.status(404).json({ error: 'Module introuvable.' });
      const nextConfig = {
        ...((existing.config as Record<string, any>) || {}),
        _upgradedToVersion: existing.latestVersion,
        _upgradedAt: new Date().toISOString(),
      };
      const [mod] = await db.update(modules)
        .set({ version: existing.latestVersion, config: nextConfig, updatedAt: new Date() })
        .where(eq(modules.code, code))
        .returning();
      await db.insert(moduleLogs).values({
        moduleCode: code,
        level: 'success',
        action: 'upgrade',
        message: `Mise à jour effectuée vers la version v${existing.latestVersion}.`,
      });
      await logEmployeeAction(req, 'upgrade', 'module', `Module ${mod.name} mis à jour v${existing.latestVersion}`);
      res.json(mod);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur mise à jour module.' });
    }
  });

  api.post('/modules/:code/action', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'modules', 'write')) return;
    const code = String(req.params.code);
    if (!enforceModuleAccess(req, res, code)) return;
    const s = z.object({ action: z.string().min(1) }).safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Action invalide.' });
    try {
      const [mod] = await db.select().from(modules).where(eq(modules.code, code)).limit(1);
      if (!mod) return res.status(404).json({ error: 'Module introuvable.' });
      const def = CONNECTOR_REGISTRY[code];
      if (!def) return res.status(404).json({ error: 'Connecteur non enregistré.' });

      const result = await def.executeAction(s.data.action, mod.config || {});
      await db.update(modules).set({ lastSyncAt: new Date(), lastSyncStatus: result.success ? 'ok' : 'erreur' }).where(eq(modules.code, code));

      await db.insert(moduleLogs).values({
        moduleCode: code,
        level: result.success ? 'success' : 'error',
        action: s.data.action,
        message: result.message,
        details: result.stats,
      });
      await logEmployeeAction(req, 'action', 'module', `Action ${s.data.action} exécutée sur ${mod.name}`);
      res.json(result);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur exécution action connecteur.' });
    }
  });

  // =========================================================================
  // SETTINGS (COMPANY, LOGOS, LAYOUT, COUNTRIES, EMPLOYEES, LOGS, WORKSPACES)
  // =========================================================================
  api.put('/settings/company', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'write')) return;
    const s = z.object({
      companyName: z.string().min(1),
      tradeName: z.string().min(1),
      siret: z.string().default(''),
      vatNumber: z.string().default(''),
      address: z.string().default(''),
      postalCode: z.string().default(''),
      city: z.string().default(''),
      countryIso: z.string().default('FR'),
      email: z.string().default(''),
      phone: z.string().default(''),
      website: z.string().default(''),
      currency: z.string().default('EUR'),
      timezone: z.string().default('Europe/Paris'),
      logoUrl: z.string().default(''),
      storefrontLogoUrl: z.string().default(''),
      faviconUrl: z.string().default(''),
      prepDelayMin: z.number().int().min(0).default(1),
      prepDelayMax: z.number().int().min(0).default(2),
      prepDelayUnit: z.string().default('jours ouvrés'),
      prepDelayLogoUrl: z.string().default(''),
      showPrepLogo: z.boolean().default(false),
      showPrepOnProduct: z.boolean().default(true),
      showPrepOnCart: z.boolean().default(true),
      orderLayoutConfig: z.array(z.object({
        key: z.string(),
        label: z.string(),
        zone: z.enum(['top', 'left', 'right', 'bottom']),
        order: z.number().int(),
        visible: z.boolean(),
        row: z.number().int().min(1).max(20).optional(),
        col: z.number().int().min(1).max(6).optional(),
        colSpan: z.number().int().min(1).max(6).optional(),
        rowSpan: z.number().int().min(1).max(12).optional(),
      })).optional(),
      logRetentionDays: z.number().int().min(1).max(3650).optional(),
      autoPurgeLogs: z.boolean().optional(),
      workspaceModulesConfig: z.record(z.string(), z.any()).optional(),
      rgpdSettings: z.record(z.string(), z.any()).optional(),
      storefrontConfig: z.record(z.string(), z.any()).optional(),
      contactConfig: z.record(z.string(), z.any()).optional(),
      adminUiConfig: z.record(z.string(), z.any()).optional(),
      customerAuthConfig: z.object({
        requirePasswordOnStorefront: z.boolean().default(true),
        allowGuestCheckout: z.boolean().default(true),
        allowSelfRegistration: z.boolean().default(true),
        sendWelcomeEmailWithPassword: z.boolean().default(true),
        minPasswordLength: z.number().int().min(4).max(32).default(8),
        emailVerificationMode: z.enum(['non_blocking', 'otp_blocking', 'link_blocking']).default('non_blocking'),
        requireEmailConfirmationField: z.boolean().default(true),
        enableEmailTypoSuggestions: z.boolean().default(true),
        showPasswordVisibilityToggle: z.boolean().default(true),
        verificationCodeExpiryMinutes: z.number().int().min(5).max(120).default(20),
        verificationRedirectTarget: z.enum(['cart', 'account']).default('cart'),
        verificationEmailSubject: z.string().max(240).default('Confirmez votre adresse email — {shop_name}'),
        verificationEmailBody: z.string().max(4000).default(''),
        verificationEmailButtonLabel: z.string().max(120).default('Confirmer mon email et accéder à mon panier'),
      }).optional(),
      marketplaceStockConfig: z.object({
        enabled: z.boolean().default(true),
        autoDeductOnMarketplaceOrder: z.boolean().default(true),
        fallbackSourceWhenZero: z.enum(['internal', 'supplier_virtual', 'alert_only']).default('internal'),
        lowStockAlertThreshold: z.number().int().min(0).max(999).default(3),
        matchByFamily: z.boolean().default(true),
        autoRestoreOnCancelOrRefund: z.boolean().default(true),
      }).optional(),
      brandLogoConfig: z.object({
        widthPx: z.number().int().min(24).max(512),
        heightPx: z.number().int().min(24).max(512),
        fitMode: z.enum(['contain', 'cover']),
      }).optional(),
      productRequiredFieldsConfig: z.any().optional(),
    }).safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Paramètres société invalides.' });
    try {
      const existing = await db.select().from(companySettings).limit(1);
      const existingWs = (existing[0]?.workspaceModulesConfig || {}) as Record<string, any>;
      const preservedNotifs = existingWs._menuNotificationsSeenByEmployee;
      const preservedEmailVerifications = existingWs._customerEmailVerifications;
      const preservedPasswordResets = existingWs._customerPasswordResets;
      const preservedEmailLogs = existingWs._emailLogs;
      const preservedWishlists = existingWs._customerWishlists;
      const preservedStockAlerts = existingWs._stockAlerts;
      const preservedAbandonedCarts = existingWs._abandonedCarts;
      const preservedAbandonedCartConfig = existingWs._abandonedCartConfig;
      const preservedEmailCfg = (existingWs.email || {}) as Record<string, any>;
      const incomingWs = s.data.workspaceModulesConfig
        ? (() => {
            const {
              _menuNotificationsSeenByEmployee: _ignoredNotifs,
              _customerEmailVerifications: _ignoredVerifs,
              _customerPasswordResets: _ignoredResets,
              _emailLogs: _ignoredLogs,
              _customerWishlists: _ignoredWishlists,
              _stockAlerts: _ignoredStockAlerts,
              _abandonedCarts: _ignoredAbandonedCarts,
              _abandonedCartConfig: _ignoredAbandonedCartConfig,
              email: incomingEmail,
              ...rest
            } = s.data.workspaceModulesConfig;
            const mergedEmail = incomingEmail
              ? {
                  ...preservedEmailCfg,
                  ...incomingEmail,
                  smtpPassword:
                    typeof incomingEmail.smtpPassword === 'string' && incomingEmail.smtpPassword.trim()
                      ? incomingEmail.smtpPassword
                      : preservedEmailCfg.smtpPassword || '',
                  apiKey:
                    typeof incomingEmail.apiKey === 'string' && incomingEmail.apiKey.trim()
                      ? incomingEmail.apiKey
                      : preservedEmailCfg.apiKey || '',
                }
              : existingWs.email;
            return {
              ...rest,
              ...(mergedEmail ? { email: mergedEmail } : {}),
              ...(preservedNotifs ? { _menuNotificationsSeenByEmployee: preservedNotifs } : {}),
              ...(preservedEmailVerifications
                ? { _customerEmailVerifications: preservedEmailVerifications }
                : {}),
              ...(preservedPasswordResets
                ? { _customerPasswordResets: preservedPasswordResets }
                : {}),
              ...(preservedEmailLogs ? { _emailLogs: preservedEmailLogs } : {}),
              ...(preservedWishlists ? { _customerWishlists: preservedWishlists } : {}),
              ...(preservedStockAlerts ? { _stockAlerts: preservedStockAlerts } : {}),
              ...(preservedAbandonedCarts ? { _abandonedCarts: preservedAbandonedCarts } : {}),
              ...(preservedAbandonedCartConfig
                ? { _abandonedCartConfig: preservedAbandonedCartConfig }
                : {}),
            };
          })()
        : undefined;
      // Toujours préserver les sections natives gérées côté serveur (updater, backup, ftp, runtime, enterpriseScaleConfig, supplierIdentifiersPolicy)
      const existingAdminUi = ((existing[0]?.adminUiConfig as Record<string, any>) || {});
      const preservedSoftwareUpdater = existingAdminUi.softwareUpdater;
      const preservedSystemBackup = existingAdminUi.systemBackup;
      const preservedFtpManager = existingAdminUi.ftpManager;
      const preservedServerRuntime = existingAdminUi.serverRuntime;
      const preservedEnterpriseScale = existingAdminUi.enterpriseScaleConfig;
      const preservedSupplierIdPolicy = existingAdminUi.supplierIdentifiersPolicy;
      const incomingAdminUi = s.data.adminUiConfig
        ? (() => {
            const {
              softwareUpdater: _ignoredUpdater,
              systemBackup: _ignoredBackup,
              ftpManager: _ignoredFtp,
              serverRuntime: _ignoredRuntime,
              enterpriseScaleConfig: _ignoredScale,
              supplierIdentifiersPolicy: incomingSupPolicy,
              ...restUi
            } = s.data.adminUiConfig as Record<string, any>;
            const resolvedSupPolicy = req.employee?.isSuperAdmin && incomingSupPolicy !== undefined
              ? normalizeSupplierIdentifiersPolicy(incomingSupPolicy)
              : preservedSupplierIdPolicy;
            return {
              ...restUi,
              ...(preservedSoftwareUpdater ? { softwareUpdater: preservedSoftwareUpdater } : {}),
              ...(preservedSystemBackup ? { systemBackup: preservedSystemBackup } : {}),
              ...(preservedFtpManager ? { ftpManager: preservedFtpManager } : {}),
              ...(preservedServerRuntime ? { serverRuntime: preservedServerRuntime } : {}),
              ...(preservedEnterpriseScale ? { enterpriseScaleConfig: preservedEnterpriseScale } : {}),
              ...(resolvedSupPolicy ? { supplierIdentifiersPolicy: resolvedSupPolicy } : {}),
            };
          })()
        : undefined;
      const payload: any = {
        ...s.data,
        ...(s.data.productRequiredFieldsConfig !== undefined
          ? {
              productRequiredFieldsConfig: normalizeProductRequiredFieldsConfig(
                s.data.productRequiredFieldsConfig
              ),
            }
          : {}),
        ...(incomingWs !== undefined ? { workspaceModulesConfig: incomingWs } : {}),
        ...(incomingAdminUi !== undefined ? { adminUiConfig: incomingAdminUi } : {}),
        website: sanitizeUrl(s.data.website),
        logoUrl: sanitizeUrl(s.data.logoUrl),
        storefrontLogoUrl: sanitizeUrl(s.data.storefrontLogoUrl),
        faviconUrl: sanitizeUrl(s.data.faviconUrl),
        prepDelayLogoUrl: sanitizeUrl(s.data.prepDelayLogoUrl),
        updatedAt: new Date(),
      };
      const sanitizeCompanyResponse = (row: any) => {
        if (!row) return row;
        const ui = row.adminUiConfig && typeof row.adminUiConfig === 'object' ? { ...row.adminUiConfig } : row.adminUiConfig;
        if (ui?.softwareUpdater && typeof ui.softwareUpdater === 'object') {
          const { githubToken, ...safeUpd } = ui.softwareUpdater;
          ui.softwareUpdater = { ...safeUpd, hasToken: Boolean(githubToken) };
        }
        if (ui?.systemBackup && typeof ui.systemBackup === 'object') {
          const { remoteSecret, encryptionPassphrase, ...safeBkp } = ui.systemBackup;
          ui.systemBackup = { ...safeBkp, hasRemoteSecret: Boolean(remoteSecret), hasEncryptionPassphrase: Boolean(encryptionPassphrase) };
        }
        if (ui?.ftpManager && typeof ui.ftpManager === 'object') {
          const { ftpPassword, ...safeFtp } = ui.ftpManager;
          ui.ftpManager = { ...safeFtp, hasPassword: Boolean(ftpPassword) };
        }
        return {
          ...row,
          adminUiConfig: ui,
          workspaceModulesConfig: sanitizeWorkspaceEmailForClient((row.workspaceModulesConfig || {}) as Record<string, any>),
        };
      };
      if (existing.length === 0) {
        const [created] = await db.insert(companySettings).values(payload).returning();
        await logEmployeeAction(req, 'update', 'company_settings', 'Paramètres société créés');
        return res.json(sanitizeCompanyResponse(created));
      }
      const [updated] = await db.update(companySettings).set(payload).where(eq(companySettings.id, existing[0].id)).returning();
      await logEmployeeAction(req, 'update', 'company_settings', 'Paramètres généraux / mise en page enregistrés');
      res.json(sanitizeCompanyResponse(updated));
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur sauvegarde paramètres société.' });
    }
  });

  // Politique de droit de modification des identifiants fournisseurs (SKU / EAN-13 / MPN) — Super Admin uniquement
  api.put('/settings/supplier-identifiers-policy', async (req: AuthRequest, res) => {
    if (!req.employee?.isSuperAdmin) {
      return res.status(403).json({
        error: 'Seul un Super Administrateur peut modifier les droits d’édition des identifiants fournisseurs.',
      });
    }
    const parsed = z
      .object({
        field: z.enum(['supplierSku', 'supplierEan13', 'supplierMpn']),
        mode: z.enum(['admin_only', 'selected_employees', 'nobody']),
        allowedEmployeeIds: z.array(z.number().int().positive()).default([]),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Règle de protection invalide.',
        details: parsed.error.flatten(),
      });
    }
    try {
      const existing = await db.select().from(companySettings).limit(1);
      const currentAdminUi = (existing[0]?.adminUiConfig || {}) as Record<string, any>;
      const currentPolicy = getSupplierIdentifiersPolicyFromAdminUi(currentAdminUi);
      const nextRule = normalizeSupplierFieldRule({
        mode: parsed.data.mode,
        allowedEmployeeIds: parsed.data.allowedEmployeeIds,
      });
      const nextPolicy = normalizeSupplierIdentifiersPolicy({
        ...currentPolicy,
        [parsed.data.field]: nextRule,
      });
      const nextAdminUi = {
        ...currentAdminUi,
        supplierIdentifiersPolicy: nextPolicy,
      };
      if (existing.length === 0) {
        await db.insert(companySettings).values({ adminUiConfig: nextAdminUi as any, updatedAt: new Date() });
      } else {
        await db
          .update(companySettings)
          .set({ adminUiConfig: nextAdminUi as any, updatedAt: new Date() })
          .where(eq(companySettings.id, existing[0].id));
      }
      await logEmployeeAction(
        req,
        'update',
        'settings_security',
        `Droit de modification ${parsed.data.field} mis à jour (mode=${nextRule.mode}, employés=${nextRule.allowedEmployeeIds.length})`
      );
      res.json({ ok: true, policy: nextPolicy });
    } catch (e) {
      console.error('Update supplier identifiers policy error:', e);
      res.status(500).json({ error: 'Erreur lors de la sauvegarde de la règle de protection.' });
    }
  });

  // Live Admin Storefront Drag & Drop Layout Save (syncs with Back-Office Paramétrage > Vitrines, Thèmes ; CMS)
  api.put('/storefront-admin/layout', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'write')) return;
    const s = z.object({
      storefrontConfig: z.record(z.string(), z.any()),
    }).safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Configuration vitrine invalide.' });
    try {
      const existing = await db.select().from(companySettings).limit(1);
      if (existing.length === 0) return res.status(404).json({ error: 'Paramètres société introuvables.' });
      const merged = { ...(existing[0].storefrontConfig || {}), ...s.data.storefrontConfig };
      const [updated] = await db.update(companySettings).set({
        storefrontConfig: merged,
        updatedAt: new Date(),
      }).where(eq(companySettings.id, existing[0].id)).returning();
      await logEmployeeAction(req, 'update', 'storefront_live_layout', 'Mise en page vitrine enregistrée depuis le mode Admin Drag & Drop');
      res.json({ storefrontConfig: updated.storefrontConfig });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur enregistrement mise en page vitrine.' });
    }
  });

  api.post('/settings/languages', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'write')) return;
    const s = z.object({
      isoCode: z.string().min(2).max(5),
      name: z.string().min(1),
      nativeName: z.string().min(1),
      sortOrder: z.number().int().min(0).default(10),
      isActive: z.boolean().default(true),
      isDefault: z.boolean().default(false),
    }).safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Données langue invalides.' });
    try {
      const iso = s.data.isoCode.trim().toLowerCase();
      if (s.data.isDefault) {
        await db.update(languages).set({ isDefault: false });
      }
      const [created] = await db.insert(languages).values({
        isoCode: iso,
        name: s.data.name.trim(),
        nativeName: s.data.nativeName.trim(),
        sortOrder: s.data.sortOrder,
        isActive: s.data.isDefault ? true : s.data.isActive,
        isDefault: s.data.isDefault,
      }).returning();
      await logEmployeeAction(req, 'create', 'language', `Langue ajoutée : ${created.name} (${created.isoCode})`);
      res.status(201).json(created);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Impossible de créer la langue (code ISO déjà existant ?).' });
    }
  });

  api.put('/settings/languages/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'write')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID langue invalide.' });
    const s = z.object({
      isoCode: z.string().min(2).max(5).optional(),
      name: z.string().min(1).optional(),
      nativeName: z.string().min(1).optional(),
      sortOrder: z.number().int().min(0).optional(),
      isActive: z.boolean().optional(),
      isDefault: z.boolean().optional(),
    }).safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Données langue invalides.' });
    try {
      const [existing] = await db.select().from(languages).where(eq(languages.id, id)).limit(1);
      if (!existing) return res.status(404).json({ error: 'Langue introuvable.' });

      if (existing.isDefault && s.data.isActive === false && !s.data.isDefault) {
        return res.status(400).json({ error: 'Impossible de désactiver la langue par défaut. Définissez d’abord une autre langue par défaut.' });
      }
      if (s.data.isDefault) {
        await db.update(languages).set({ isDefault: false });
      }
      const patch: Record<string, any> = {};
      if (s.data.isoCode !== undefined) patch.isoCode = s.data.isoCode.trim().toLowerCase();
      if (s.data.name !== undefined) patch.name = s.data.name.trim();
      if (s.data.nativeName !== undefined) patch.nativeName = s.data.nativeName.trim();
      if (s.data.sortOrder !== undefined) patch.sortOrder = s.data.sortOrder;
      if (s.data.isActive !== undefined) patch.isActive = s.data.isActive;
      if (s.data.isDefault !== undefined) {
        patch.isDefault = s.data.isDefault;
        if (s.data.isDefault) patch.isActive = true;
      }
      const [updated] = await db.update(languages).set(patch).where(eq(languages.id, id)).returning();
      await logEmployeeAction(req, 'update', 'language', `Langue ${updated?.name || id} mise à jour (actif=${updated?.isActive}, défaut=${updated?.isDefault})`);
      res.json(updated);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur mise à jour langue.' });
    }
  });

  api.delete('/settings/languages/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'delete')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID langue invalide.' });
    try {
      const [existing] = await db.select().from(languages).where(eq(languages.id, id)).limit(1);
      if (!existing) return res.status(404).json({ error: 'Langue introuvable.' });
      if (existing.isDefault) {
        return res.status(400).json({ error: 'Impossible de supprimer la langue par défaut.' });
      }
      await db.delete(languages).where(eq(languages.id, id));
      await logEmployeeAction(req, 'delete', 'language', `Langue supprimée : ${existing.name} (${existing.isoCode})`);
      res.json({ deleted: true });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur suppression langue.' });
    }
  });

  // COUNTRIES CRUD
  const countrySchema = z.object({
    isoCode: z.string().min(2).max(4),
    name: z.string().min(1),
    zoneId: z.number().nullable().optional(),
    shippingAllowed: z.boolean().default(true),
    isActive: z.boolean().default(true),
  });

  api.post('/settings/countries', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'write')) return;
    const s = countrySchema.safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Données pays invalides.' });
    try {
      const [row] = await db.insert(countries).values({
        isoCode: s.data.isoCode.toUpperCase().trim(),
        name: s.data.name.trim(),
        zoneId: s.data.zoneId ?? null,
        shippingAllowed: s.data.shippingAllowed,
        isActive: s.data.isActive,
      }).returning();
      await logEmployeeAction(req, 'create', 'country', `Pays ajouté : ${row.name} (${row.isoCode})`);
      res.status(201).json(row);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur création pays (code ISO déjà existant ?).' });
    }
  });

  api.put('/settings/countries/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'write')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    const s = countrySchema.safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Données pays invalides.' });
    try {
      const [row] = await db.update(countries).set({
        isoCode: s.data.isoCode.toUpperCase().trim(),
        name: s.data.name.trim(),
        zoneId: s.data.zoneId ?? null,
        shippingAllowed: s.data.shippingAllowed,
        isActive: s.data.isActive,
      }).where(eq(countries.id, id)).returning();
      await logEmployeeAction(req, 'update', 'country', `Pays modifié : ${row.name} (livraison=${row.shippingAllowed}, actif=${row.isActive})`);
      res.json(row);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur mise à jour pays.' });
    }
  });

  api.delete('/settings/countries/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'delete')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    try {
      await db.delete(countries).where(eq(countries.id, id));
      await logEmployeeAction(req, 'delete', 'country', `Pays #${id} supprimé`);
      res.json({ deleted: true });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur suppression pays.' });
    }
  });

  // PDF TEMPLATES
  api.put('/settings/pdf-templates/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'write')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    const s = z.object({
      name: z.string().min(1),
      prefix: z.string().min(1),
      nextNumber: z.number().int().min(1),
      accentColor: z.string().default('#1D4ED8'),
      headerText: z.string().default(''),
      legalMentions: z.string().default(''),
      footerText: z.string().default(''),
      emailSubject: z.string().optional(),
      emailBody: z.string().optional(),
      showLogo: z.boolean().default(true),
      showVatBreakdown: z.boolean().default(true),
      themeId: z.string().optional(),
      styleConfig: z.record(z.string(), z.any()).optional(),
      blocksConfig: z.array(z.any()).optional(),
      isActive: z.boolean().default(true),
    }).safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Modèle PDF invalide.' });
    try {
      const safeData = {
        ...s.data,
        footerText: s.data.footerText ? sanitizeRichHtml(s.data.footerText) : '',
      };
      const [updated] = await db.update(pdfTemplates).set(safeData).where(eq(pdfTemplates.id, id)).returning();
      if (updated?.type === 'purchase_order') {
        await unifyLegacyOrderReferences().catch(() => {});
      }
      await logEmployeeAction(req, 'update', 'pdf_template', `Modèle PDF modifié : ${updated.name}`);
      res.json(updated);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur mise à jour modèle PDF.' });
    }
  });

  // TAXES CRUD
  const taxSchema = z.object({
    name: z.string().min(1),
    rate: z.number().min(0).max(100),
    countryIso: z.string().min(2),
    description: z.string().default(''),
    isDefault: z.boolean().default(false),
    isActive: z.boolean().default(true),
  });

  api.post('/settings/taxes', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'write')) return;
    const s = taxSchema.safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Règle de taxe invalide.' });
    try {
      if (s.data.isDefault) await db.update(taxRules).set({ isDefault: false });
      const [row] = await db.insert(taxRules).values(s.data).returning();
      await logEmployeeAction(req, 'create', 'tax_rule', `TVA créée : ${row.name}`);
      res.status(201).json(row);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur création règle TVA.' });
    }
  });

  api.put('/settings/taxes/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'write')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    const s = taxSchema.safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Règle de taxe invalide.' });
    try {
      if (s.data.isDefault) await db.update(taxRules).set({ isDefault: false });
      const [row] = await db.update(taxRules).set(s.data).where(eq(taxRules.id, id)).returning();
      await logEmployeeAction(req, 'update', 'tax_rule', `TVA modifiée : ${row.name} (active=${row.isActive})`);
      res.json(row);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur mise à jour TVA.' });
    }
  });

  api.delete('/settings/taxes/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'delete')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    try {
      await db.delete(taxRules).where(eq(taxRules.id, id));
      await logEmployeeAction(req, 'delete', 'tax_rule', `Règle TVA #${id} supprimée`);
      res.json({ deleted: true });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur suppression taxe.' });
    }
  });

  // SHIPPING ZONES CRUD
  const zoneSchema = z.object({
    name: z.string().min(1),
    countries: z.array(z.string()).default([]),
    isActive: z.boolean().default(true),
  });

  api.post('/settings/zones', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'write')) return;
    const s = zoneSchema.safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Zone invalide.' });
    try {
      const [row] = await db.insert(shippingZones).values(s.data).returning();
      await logEmployeeAction(req, 'create', 'shipping_zone', `Zone créée : ${row.name}`);
      res.status(201).json(row);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur création zone.' });
    }
  });

  api.put('/settings/zones/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'write')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    const s = zoneSchema.safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Zone invalide.' });
    try {
      const [row] = await db.update(shippingZones).set(s.data).where(eq(shippingZones.id, id)).returning();
      await logEmployeeAction(req, 'update', 'shipping_zone', `Zone modifiée : ${row.name}`);
      res.json(row);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur mise à jour zone.' });
    }
  });

  api.delete('/settings/zones/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'delete')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    try {
      await db.delete(shippingZones).where(eq(shippingZones.id, id));
      await logEmployeeAction(req, 'delete', 'shipping_zone', `Zone #${id} supprimée`);
      res.json({ deleted: true });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur suppression zone.' });
    }
  });

  // CARRIERS CRUD
  const carrierSchema = z.object({
    name: z.string().min(1),
    code: z.string().min(1),
    logoUrl: z.string().default(''),
    delayText: z.string().default('48h à 72h'),
    trackingUrl: z.string().default(''),
    billingMode: z.enum(['weight', 'price']).default('weight'),
    handlingFeeHt: z.number().min(0).default(0),
    freeShippingThreshold: z.number().min(0).default(0),
    minDays: z.number().int().min(0).default(2),
    maxDays: z.number().int().min(0).default(4),
    applyTax: z.boolean().default(true),
    taxRuleId: z.number().int().positive().nullable().optional(),
    isActive: z.boolean().default(true),
    ranges: z.array(z.object({
      zoneId: z.number().int().positive(),
      minVal: z.number().min(0),
      maxVal: z.number().min(0),
      priceHt: z.number().min(0),
    })).optional(),
  });

  api.post('/settings/carriers', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'write')) return;
    const s = carrierSchema.safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Transporteur invalide.' });
    try {
      const [row] = await db.insert(carriers).values({
        name: s.data.name,
        code: s.data.code,
        logoUrl: sanitizeUrl(s.data.logoUrl),
        delayText: s.data.delayText,
        trackingUrl: sanitizeUrl(s.data.trackingUrl),
        billingMode: s.data.billingMode,
        handlingFeeHt: s.data.handlingFeeHt,
        freeShippingThreshold: s.data.freeShippingThreshold,
        minDays: s.data.minDays,
        maxDays: s.data.maxDays,
        applyTax: s.data.applyTax,
        taxRuleId: s.data.applyTax ? (s.data.taxRuleId ?? null) : null,
        isActive: s.data.isActive,
      }).returning();
      if (s.data.ranges && s.data.ranges.length > 0) {
        await db.insert(carrierRanges).values(s.data.ranges.map((r) => ({ ...r, carrierId: row.id })));
      }
      await logEmployeeAction(req, 'create', 'carrier', `Transporteur créé : ${row.name}`);
      res.status(201).json(row);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur création transporteur.' });
    }
  });

  api.put('/settings/carriers/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'write')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    const s = carrierSchema.safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Transporteur invalide.' });
    try {
      const [row] = await db.update(carriers).set({
        name: s.data.name,
        code: s.data.code,
        logoUrl: sanitizeUrl(s.data.logoUrl),
        delayText: s.data.delayText,
        trackingUrl: sanitizeUrl(s.data.trackingUrl),
        billingMode: s.data.billingMode,
        handlingFeeHt: s.data.handlingFeeHt,
        freeShippingThreshold: s.data.freeShippingThreshold,
        minDays: s.data.minDays,
        maxDays: s.data.maxDays,
        applyTax: s.data.applyTax,
        taxRuleId: s.data.applyTax ? (s.data.taxRuleId ?? null) : null,
        isActive: s.data.isActive,
      }).where(eq(carriers.id, id)).returning();

      if (s.data.ranges !== undefined) {
        await db.delete(carrierRanges).where(eq(carrierRanges.carrierId, id));
        if (s.data.ranges.length > 0) {
          await db.insert(carrierRanges).values(s.data.ranges.map((r) => ({ ...r, carrierId: id })));
        }
      }
      await logEmployeeAction(req, 'update', 'carrier', `Transporteur modifié : ${row.name}`);
      res.json(row);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur mise à jour transporteur.' });
    }
  });

  api.delete('/settings/carriers/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'delete')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    try {
      await db.delete(carriers).where(eq(carriers.id, id));
      await logEmployeeAction(req, 'delete', 'carrier', `Transporteur #${id} supprimé`);
      res.json({ deleted: true });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur suppression transporteur.' });
    }
  });

  // DELIVERY BADGES
  api.put('/settings/delivery-badges/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'write')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    const s = z.object({
      label: z.string().min(1),
      subLabel: z.string().default(''),
      iconName: z.string().default('truck'),
      logoUrl: z.string().default(''),
      showLogo: z.boolean().default(false),
      color: z.string().default('#16A34A'),
      minDays: z.number().int().min(0).default(1),
      maxDays: z.number().int().min(0).default(3),
      isActive: z.boolean().default(true),
    }).safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Badge délai invalide.' });
    try {
      const [row] = await db.update(deliveryBadges).set({
        ...s.data,
        logoUrl: sanitizeUrl(s.data.logoUrl),
      }).where(eq(deliveryBadges.id, id)).returning();
      await logEmployeeAction(req, 'update', 'delivery_badge', `Délai de livraison modifié : ${row.label}`);
      res.json(row);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur mise à jour badge délai.' });
    }
  });

  // ORDER STATUSES (with bg color + textColor + isActive + delete)
  const orderStatusSchema = z.object({
    code: z.string().min(1),
    name: z.string().min(1),
    color: z.string().default('#DBEAFE'),
    textColor: z.string().default('#1E3A8A'),
    isValid: z.boolean().default(true),
    isPaid: z.boolean().default(false),
    isShipped: z.boolean().default(false),
    isDelivered: z.boolean().default(false),
    allowInvoicePdf: z.boolean().default(false),
    allowDeliveryPdf: z.boolean().default(false),
    allowPurchaseOrderPdf: z.boolean().default(true),
    allowCreditSlipPdf: z.boolean().default(false),
    pdfTemplateType: z.string().min(1).max(80).default('none'),
    sendEmail: z.boolean().default(false),
    emailSubject: z.string().default(''),
    emailHtmlTemplate: z.string().default(''),
    emailTextTemplate: z.string().default(''),
    attachProductManuals: z.boolean().default(false),
    customAttachments: z.array(z.object({
      id: z.string(),
      nameByLang: z.record(z.string(), z.string()),
      fileDataUrl: z.string().default(''),
      sourceImages: z.array(z.string()).optional(),
      expirationDays: z.number().int().min(0).default(30),
      expirationDate: z.string().nullable().optional(),
    })).default([]),
    refundMode: z.enum(['none', 'virement_rib', 'cheque', 'cb', 'paypal', 'avoir', 'especes', 'autre']).default('none'),
    isActive: z.boolean().default(true),
    sortOrder: z.number().int().default(10),
  });

  api.post('/settings/order-statuses', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'write')) return;
    const s = orderStatusSchema.safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Statut invalide.' });
    try {
      const [row] = await db.insert(orderStatuses).values(s.data).returning();
      await logEmployeeAction(req, 'create', 'order_status', `Statut créé : ${row.name}`);
      res.status(201).json(row);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur création statut.' });
    }
  });

  api.put('/settings/order-statuses/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'write')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    const s = orderStatusSchema.safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Statut invalide.' });
    try {
      const [row] = await db.update(orderStatuses).set(s.data).where(eq(orderStatuses.id, id)).returning();
      await logEmployeeAction(req, 'update', 'order_status', `Statut modifié : ${row.name}`);
      res.json(row);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur mise à jour statut.' });
    }
  });

  api.delete('/settings/order-statuses/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'delete')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    try {
      await db.delete(orderStatuses).where(eq(orderStatuses.id, id));
      await logEmployeeAction(req, 'delete', 'order_status', `Statut commande #${id} supprimé`);
      res.json({ deleted: true });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur suppression statut.' });
    }
  });

  // EMPLOYEES & LOGS
  const permSchema = z.object({
    read: z.boolean().default(true),
    write: z.boolean().default(false),
    delete: z.boolean().default(false),
  });

  const employeeSchema = z.object({
    firstName: z.string().min(1),
    lastName: z.string().min(1),
    email: z.string().email(),
    roleName: z.string().min(1),
    isSuperAdmin: z.boolean().default(false),
    isActive: z.boolean().default(true),
    permissions: z.record(z.string(), permSchema).default({}),
    requireLoginCredentials: z.boolean().default(true),
    sessionTimeoutMinutes: z.number().int().min(5).max(43200).default(480),
    newPassword: z.string().optional(),
    hiddenMenus: z.array(z.string()).default([]),
    allowAllModules: z.boolean().default(true),
    allowedModuleCodes: z.array(z.string()).default([]),
    twoFactorMode: z.enum(['inherit', 'required', 'optional', 'disabled']).default('inherit'),
    allowedIps: z.string().max(1000).default(''),
    allowedHours: z
      .object({
        enabled: z.boolean().default(false),
        start: z.string().max(10).default('07:00'),
        end: z.string().max(10).default('21:00'),
        weekdaysOnly: z.boolean().default(false),
      })
      .default({ enabled: false, start: '07:00', end: '21:00', weekdaysOnly: false }),
  });

  api.post('/settings/employees', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'write')) return;
    const s = employeeSchema.safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Données employé invalides.' });
    if (s.data.isSuperAdmin && !req.employee?.isSuperAdmin) {
      return res.status(403).json({
        error: 'Seul un Super Administrateur peut créer un compte Super Administrateur.',
      });
    }
    try {
      const { newPassword, ...rest } = s.data;
      const [row] = await db.insert(employees).values({
        ...rest,
        isSuperAdmin: req.employee?.isSuperAdmin ? rest.isSuperAdmin : false,
        email: rest.email.toLowerCase().trim(),
        ...(newPassword && newPassword.trim().length >= 4 ? { passwordHash: hashPassword(newPassword.trim()) } : {}),
      }).returning();
      await logEmployeeAction(req, 'create', 'employee', `Employé créé : ${row.firstName} ${row.lastName} (${row.roleName})`);
      res.status(201).json(sanitizeEmployeeRow(row));
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur création employé (email déjà utilisé ?).' });
    }
  });

  api.put('/settings/employees/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'write')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    const s = employeeSchema.safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Données employé invalides.' });
    try {
      const [existingEmp] = await db.select().from(employees).where(eq(employees.id, id)).limit(1);
      if (!existingEmp) return res.status(404).json({ error: 'Employé introuvable.' });
      if (!req.employee?.isSuperAdmin && (existingEmp.isSuperAdmin || s.data.isSuperAdmin)) {
        return res.status(403).json({
          error: 'Seul un Super Administrateur peut modifier un Super Administrateur ou attribuer ce rôle.',
        });
      }
      const isSelf = existingEmp.email.toLowerCase() === (req.employee?.email || '').toLowerCase();
      if (isSelf && existingEmp.isSuperAdmin && (!s.data.isSuperAdmin || !s.data.isActive)) {
        return res.status(400).json({
          error: 'Vous ne pouvez pas retirer votre propre statut Super Administrateur ou désactiver votre propre compte.',
        });
      }
      const { newPassword, ...rest } = s.data;
      const patch: Record<string, any> = {
        ...rest,
        isSuperAdmin: req.employee?.isSuperAdmin ? rest.isSuperAdmin : false,
        email: rest.email.toLowerCase().trim(),
        updatedAt: new Date(),
      };
      if (newPassword && newPassword.trim().length >= 4) {
        patch.passwordHash = hashPassword(newPassword.trim());
      }
      const [row] = await db.update(employees).set(patch).where(eq(employees.id, id)).returning();
      if (!row) return res.status(404).json({ error: 'Employé introuvable.' });
      await logEmployeeAction(req, 'update', 'employee', `Employé modifié : ${row.firstName} ${row.lastName} (session=${row.sessionTimeoutMinutes}min, actif=${row.isActive})`);
      res.json(sanitizeEmployeeRow(row));
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur mise à jour employé.' });
    }
  });

  // Employee Session Cookie with custom per-employee expiration (HttpOnly; Secure; SameSite=None; Partitioned)
  api.get('/auth/employee-session', async (req: AuthRequest, res) => {
    const emp = req.employee;
    if (!emp) return res.status(401).json({ valid: false });
    const cookies = parseCookies(req.headers.cookie);
    const parsed = verifyEmployeeSession(cookies.erp_emp_session);
    const matchesEmp = parsed && parsed.email.toLowerCase() === emp.email.toLowerCase();
    const valid = !emp.requireLoginCredentials || Boolean(matchesEmp);
    res.json({
      valid,
      requireLoginCredentials: emp.requireLoginCredentials,
      sessionTimeoutMinutes: emp.sessionTimeoutMinutes,
      expiresAt: matchesEmp && parsed ? parsed.exp : null,
      remainingSeconds: matchesEmp && parsed ? Math.max(0, Math.floor((parsed.exp - Date.now()) / 1000)) : 0,
    });
  });

  api.post('/auth/employee-session', async (req: AuthRequest, res) => {
    const emp = req.employee;
    if (!emp) return res.status(401).json({ error: 'Session employé non authentifiée.' });
    const s = z.object({
      email: z.string().email().optional(),
      password: z.string().optional(),
    }).safeParse(req.body || {});
    if (!s.success) return res.status(400).json({ error: 'Identifiants invalides.' });

    try {
      if (emp.requireLoginCredentials && emp.id) {
        const [empRow] = await db.select().from(employees).where(eq(employees.id, emp.id)).limit(1);
        if (empRow && empRow.passwordHash) {
          const inputEmail = (s.data.email || '').trim().toLowerCase();
          if (inputEmail && inputEmail !== empRow.email.toLowerCase()) {
            return res.status(401).json({ error: 'Adresse email employé incorrecte.' });
          }
          if (!s.data.password || !verifyPassword(s.data.password, empRow.passwordHash)) {
            return res.status(401).json({ error: 'Mot de passe employé incorrect.' });
          }
        }
      }
      const timeoutMin = Math.max(5, Math.min(43200, emp.sessionTimeoutMinutes || 480));
      const maxAgeSec = timeoutMin * 60;
      const exp = Date.now() + maxAgeSec * 1000;
      const jti = await recordTrackedEmployeeSession({
        employeeId: emp.id,
        employeeEmail: emp.email,
        employeeName: emp.name,
        roleName: emp.roleName,
        authMode: 'employee_lock',
        ipAddress: extractClientIp(req),
        userAgent: String(req.headers['user-agent'] || ''),
        twoFactorVerified: Boolean(emp.totpEnabled),
        expiresAtMs: exp,
      });
      const token = signEmployeeSession({ empId: emp.id, email: emp.email, exp, jti });
      res.setHeader('Set-Cookie', buildEmployeeCookieHeader(token, maxAgeSec));
      await logEmployeeAction(req, 'login_session', 'employee_session', `Session employé ouverte (${timeoutMin} min)`);
      res.json({
        valid: true,
        expiresAt: exp,
        sessionTimeoutMinutes: timeoutMin,
      });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur création session employé.' });
    }
  });

  api.post('/auth/employee-logout', async (_req: AuthRequest, res) => {
    res.setHeader('Set-Cookie', buildEmployeeCookieHeader('', 0));
    res.json({ loggedOut: true });
  });

  api.delete('/settings/employees/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'delete')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    try {
      const [existing] = await db.select().from(employees).where(eq(employees.id, id)).limit(1);
      if (existing?.email === req.dbUser?.email) {
        return res.status(400).json({ error: 'Vous ne pouvez pas supprimer votre propre compte administrateur actif.' });
      }
      if (existing?.isSuperAdmin && !req.employee?.isSuperAdmin) {
        return res.status(403).json({ error: 'Seul un Super Administrateur peut supprimer un Super Administrateur.' });
      }
      await db.delete(employees).where(eq(employees.id, id));
      await logEmployeeAction(req, 'delete', 'employee', `Employé supprimé : ${existing?.email || id}`);
      res.json({ deleted: true });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur suppression employé.' });
    }
  });

  api.post('/settings/employee-logs/purge', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'delete')) return;
    if (!req.employee?.isSuperAdmin) {
      return res.status(403).json({ error: 'La purge des journaux d’audit est strictement réservée au Super Administrateur.' });
    }
    const s = z.object({ olderThanDays: z.number().int().min(0).max(3650).default(0) }).safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Période invalide.' });
    try {
      if (s.data.olderThanDays === 0) {
        await db.delete(employeeLogs);
      } else {
        const cutoff = new Date(Date.now() - s.data.olderThanDays * 24 * 60 * 60 * 1000);
        await db.delete(employeeLogs).where(lt(employeeLogs.createdAt, cutoff));
      }
      await logEmployeeAction(
        req,
        'purge_logs',
        'employee_logs',
        s.data.olderThanDays === 0
          ? 'Purge manuelle intégrale des logs employés'
          : `Purge des logs employés de plus de ${s.data.olderThanDays} jours`
      );
      res.json({ purged: true });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur lors de la purge des logs.' });
    }
  });

  // AI SETTINGS
  api.put('/settings/ai', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'write')) return;
    const s = z.object({
      defaultModel: z.string().min(1),
      thinkingLevel: z.enum(['LOW', 'MEDIUM', 'HIGH']).default('LOW'),
      editorialTone: z.string().default(''),
      seoSystemPrompt: z.string().default(''),
      categoryMappingPrompt: z.string().default(''),
      savSystemPrompt: z.string().default(''),
      translationPrompt: z.string().default(''),
      autoTranslateLangs: z.array(z.string()).default(['en', 'de', 'es', 'it']),
      autoSeoOnImport: z.boolean().default(true),
      brandVoiceGuidelines: z.string().default(''),
    }).safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Paramètres IA invalides.' });
    try {
      const safeModel = resolveSafeModel(s.data.defaultModel);
      const nextAiData = { ...s.data, defaultModel: safeModel };
      const existing = await db.select().from(aiSettings).limit(1);
      let savedRow: any;
      if (existing.length === 0) {
        const [row] = await db.insert(aiSettings).values(nextAiData).returning();
        savedRow = row;
      } else {
        const [updated] = await db
          .update(aiSettings)
          .set({ ...nextAiData, updatedAt: new Date() })
          .where(eq(aiSettings.id, existing[0].id))
          .returning();
        savedRow = updated;
      }

      // Synchronise également ai_central_hub pour garder Hub IA et barre supérieure 100% cohérents
      const [hubMod] = await db.select().from(modules).where(eq(modules.code, 'ai_central_hub')).limit(1);
      if (hubMod) {
        const prevCfg = ((hubMod.config as Record<string, any>) || {});
        const modelMeta = findGeminiModelMeta(safeModel);
        const nextBilling: 'free' | 'paid' =
          modelMeta.billingType === 'paid' ? 'paid' : prevCfg.billingMode === 'paid' ? 'paid' : 'free';
        await db
          .update(modules)
          .set({
            config: {
              ...prevCfg,
              activeModel: safeModel,
              billingMode: nextBilling,
              freeDailyQuota: nextBilling === 'free' ? modelMeta.freeDailyRequests || 1500 : 0,
            },
            updatedAt: new Date(),
          })
          .where(eq(modules.id, hubMod.id));
      }

      await logEmployeeAction(req, 'update', 'ai_settings', `Paramétrage IA enregistré (modèle : ${safeModel})`);
      res.json(savedRow);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur sauvegarde paramétrage IA.' });
    }
  });

  // =========================================================================
  // AI ENDPOINTS (SERVER-SIDE @google/genai)
  // =========================================================================
  api.post('/ai/product-seo', async (req, res) => {
    const s = z.object({
      productName: z.string().min(1),
      rawDescription: z.string().default(''),
      sku: z.string().default(''),
      categoryName: z.string().optional(),
      brandName: z.string().optional(),
      targetLanguages: z.array(z.string()).default(['fr']),
    }).safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Paramètres SEO IA invalides.' });
    try {
      const result = await generateProductSeo(s.data);
      res.json({ translations: result });
    } catch (e: unknown) {
      console.error('AI SEO error:', e);
      res.status(502).json({ error: e instanceof Error ? e.message : 'Erreur lors de la génération SEO IA.' });
    }
  });

  api.post('/ai/import-assist', async (req: AuthRequest, res) => {
    const s = z.object({
      supplierName: z.string().min(1),
      rawTitle: z.string().min(1),
      rawDescription: z.string().default(''),
      purchasePriceHt: z.number().min(0).default(0),
      shippingCostHt: z.number().min(0).default(0),
      includeShipping: z.boolean().default(true),
      targetLanguages: z.array(z.string()).default(['fr', 'en']),
    }).safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Paramètres assistant import IA invalides.' });
    try {
      const [catRows, brandRows] = await Promise.all([
        db.select().from(categories).orderBy(asc(categories.sortOrder)),
        db.select().from(brands).orderBy(asc(brands.name)),
      ]);
      const result = await assistSupplierImport({
        ...s.data,
        categories: catRows.map((c) => ({ id: c.id, parentId: c.parentId, name: c.name })),
        brands: brandRows.map((b) => ({ id: b.id, name: b.name })),
      });
      await logEmployeeAction(req, 'ai_assist', 'supplier_import', `Analyse IA import pour « ${s.data.rawTitle} »`);
      res.json(result);
    } catch (e: unknown) {
      console.error('AI Import Assist error:', e);
      res.status(502).json({ error: e instanceof Error ? e.message : 'Erreur assistance IA import.' });
    }
  });

  api.post('/ai/category-mapping', async (req, res) => {
    const s = z.object({ sourceCategoryOrProduct: z.string().min(1) }).safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Texte produit/catégorie requis.' });
    try {
      const cats = await db.select().from(categories).orderBy(asc(categories.sortOrder));
      const result = await suggestCategoryMapping({
        sourceCategoryOrProduct: s.data.sourceCategoryOrProduct,
        existingCategories: cats.map((c) => ({ id: c.id, name: c.name, slug: c.slug })),
      });
      res.json(result);
    } catch (e: unknown) {
      console.error('AI Category Mapping error:', e);
      res.status(502).json({ error: e instanceof Error ? e.message : 'Erreur mapping catégories IA.' });
    }
  });

  api.post('/ai/sav-reply', async (req, res) => {
    const s = z.object({
      customerMessage: z.string().min(1),
      orderContext: z.string().optional(),
      language: z.string().default('fr'),
    }).safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Message client requis.' });
    try {
      const result = await generateSavReply(s.data);
      res.json(result);
    } catch (e: unknown) {
      console.error('AI SAV error:', e);
      res.status(502).json({ error: e instanceof Error ? e.message : 'Erreur génération réponse SAV IA.' });
    }
  });

  api.post('/ai/assistant', async (req, res) => {
    const s = z.object({
      question: z.string().min(1),
      contextSummary: z.string().optional(),
    }).safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Question requise.' });
    try {
      const result = await askBackofficeAssistant(s.data);
      res.json(result);
    } catch (e: unknown) {
      console.error('AI Assistant error:', e);
      res.status(502).json({ error: e instanceof Error ? e.message : 'Erreur assistant IA.' });
    }
  });

  api.use(createExtendedAdminRouter());
  api.use(createAdvancedAdminRouter());
  api.use(createAnalyticsAndClipperAdminRouter(enforcePermission, logEmployeeAction));
  api.use(createGrowthModulesAdminRouter(enforcePermission, logEmployeeAction));
  api.use(createExternalScraperAdminRouter(enforcePermission, logEmployeeAction));
  api.use(createSupplierOrdersAdminRouter(enforcePermission, logEmployeeAction));
  api.use(createSupplierRestockAdminRouter(enforcePermission, logEmployeeAction));
  api.use(createCommerceExpansionAdminRouter(enforcePermission, logEmployeeAction));
  api.use(createGoogleCenterAdminRouter(enforcePermission, logEmployeeAction));
  api.use('/sav', createSavAdminRouter(enforcePermission, logEmployeeAction));
  api.use(createPlatformExpansionAdminRouter(enforcePermission, logEmployeeAction));
  api.use(createNativeCommerceAdminRouter(enforcePermission, logEmployeeAction));
  api.use(createEnterpriseScaleAdminRouter(enforcePermission, logEmployeeAction));
  api.use(createMpnAdminRouter(enforcePermission, logEmployeeAction));
  api.use(createTikTokLiveAdminRouter(enforcePermission, logEmployeeAction));
  api.use(createLogManagementAdminRouter(enforcePermission, logEmployeeAction));
  api.use(createSecurityAdminRouter(enforcePermission, logEmployeeAction));
  api.use(createWavePickingAdminRouter(enforcePermission, logEmployeeAction));
  api.use(createShippingLabelsAdminRouter(enforcePermission, logEmployeeAction));
  api.use(createConsumablesAdminRouter(enforcePermission, logEmployeeAction));
  api.use(createVisitorTrackingAdminRouter(enforcePermission, logEmployeeAction));
  registerEmailSettingsRoutes(api, enforcePermission, logEmployeeAction);
  registerPaymentWebhookRoutes(app, api, enforcePermission);
  registerAdminModulesRoutes(app, api);

  // Capture passive des robots (Googlebot, Bingbot, GPTBot...) sur les pages publiques
  app.use(passiveBotTrackerMiddleware);

  // Public Storefront, CRON & Google Feeds APIs (mounted before protected /api router)
  app.use('/api/cron', createPublicCronRouter());
  app.use('/api/storefront', createStorefrontPublicRouter());
  app.use('/api/storefront', createNativeCommercePublicRouter());
  app.use('/api/storefront', createPublicVisitorTrackingRouter());
  app.use('/api/storefront', createPublicReviewsRouter());
  app.use('/api/feeds', createPublicGoogleFeedsRouter());
  app.use('/api/webhooks/tiktok', createTikTokWebhookRouter());
  app.use('/api', api);

  // Vite dev middleware or static dist
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    // HMR is disabled in this environment: serve a no-WebSocket /@vite/client shim
    // so CSS injection (updateStyle/removeStyle) keeps working without failing wss://:24678 requests.
    app.get('/@vite/client', (_req, res) => {
      res.type('application/javascript; charset=utf-8').send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url) {
  return url;
}
export class ErrorOverlay extends HTMLElement {}
`);
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(
      '/assets',
      express.static(path.join(distPath, 'assets'), {
        maxAge: '1y',
        immutable: true,
      })
    );
    app.use(
      express.static(distPath, {
        maxAge: '1h',
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('index.html')) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Back-office serveur actif sur http://0.0.0.0:${PORT}`);
    startInternalCronScheduler();
    startWeeklyModuleApiMonitor();
    void ensureLegacyOrderReferencesUnifiedOnce();
    void ensureOrderAddressesRepairedOnce();
  });
}

startServer().catch((err) => {
  console.error('Erreur démarrage serveur:', err);
  process.exit(1);
});
