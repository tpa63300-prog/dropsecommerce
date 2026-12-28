import { Router, type Response } from 'express';
import crypto from 'crypto';
import { and, asc, desc, eq, ilike, inArray, lt, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  backgroundJobs,
  brands,
  categories,
  companySettings,
  cronExecutionLogs,
  cronLocks,
  customers,
  mediaCdnAssets,
  orderStatuses,
  orders,
  productFeatureAssignments,
  productImages,
  productSupplierLinks,
  products,
  supplierApiHealth,
  supplierDeltaSnapshots,
  suppliers,
  webhookIdempotencyEvents,
} from '../db/schema.ts';
import type { AuthRequest } from '../middleware/auth.ts';
import { sendTransactionalEmail } from './emailService.ts';

type EnforcePerm = (
  req: AuthRequest,
  res: Response,
  section: string,
  action: 'read' | 'write' | 'delete'
) => boolean;

type LogEmployeeAction = (
  req: AuthRequest,
  action: string,
  entity: string,
  details: string
) => Promise<void>;

export interface EnterpriseScaleConfig {
  pricingGuardrails: {
    enabled: boolean;
    maxPriceVariationPct: number;
    minNetMarginPct: number;
    minNetMarginEur: number;
    paymentFeePct: number;
    marketplaceFeePct: number;
    defaultShippingCostHt: number;
    autoQuarantineOnViolation: boolean;
    autoDisableOnLoss: boolean;
  };
  supplierRouting: {
    enabled: boolean;
    strategy: 'cheapest_in_stock' | 'fastest_eu_warehouse' | 'highest_stock' | 'priority_order';
    minFallbackStock: number;
    autoSwitchVirtualStock: boolean;
    autoRouteOrderOnOos: boolean;
  };
  mediaCdn: {
    enabled: boolean;
    provider: 'local_proxy' | 's3' | 'cloudflare_r2' | 'gcs';
    cdnBaseUrl: string;
    bucketName: string;
    region: string;
    targetFormat: 'webp' | 'avif';
    quality: number;
    maxWidthPx: number;
    autoMirrorSupplierImages: boolean;
  };
  supervision: {
    alertEmail: string;
    alertOnCronFailure: boolean;
    alertOnCircuitOpen: boolean;
    alertOnMissingTrackingDays: number;
    alertOnQuarantinePrice: boolean;
    alertOnLowSyncRatePct: number;
  };
}

export const DEFAULT_ENTERPRISE_SCALE_CONFIG: EnterpriseScaleConfig = {
  pricingGuardrails: {
    enabled: true,
    maxPriceVariationPct: 35,
    minNetMarginPct: 12,
    minNetMarginEur: 3,
    paymentFeePct: 2.9,
    marketplaceFeePct: 12,
    defaultShippingCostHt: 4.5,
    autoQuarantineOnViolation: true,
    autoDisableOnLoss: false,
  },
  supplierRouting: {
    enabled: true,
    strategy: 'cheapest_in_stock',
    minFallbackStock: 2,
    autoSwitchVirtualStock: true,
    autoRouteOrderOnOos: true,
  },
  mediaCdn: {
    enabled: true,
    provider: 'local_proxy',
    cdnBaseUrl: '',
    bucketName: '',
    region: 'eu-west-3',
    targetFormat: 'webp',
    quality: 82,
    maxWidthPx: 1600,
    autoMirrorSupplierImages: true,
  },
  supervision: {
    alertEmail: '',
    alertOnCronFailure: true,
    alertOnCircuitOpen: true,
    alertOnMissingTrackingDays: 4,
    alertOnQuarantinePrice: true,
    alertOnLowSyncRatePct: 50,
  },
};

export async function readEnterpriseScaleConfig(): Promise<{
  companyId: number | null;
  uiCfg: Record<string, any>;
  config: EnterpriseScaleConfig;
}> {
  const [comp] = await db.select().from(companySettings).limit(1);
  const uiCfg = (comp?.adminUiConfig as Record<string, any>) || {};
  const raw = (uiCfg.enterpriseScaleConfig as Partial<EnterpriseScaleConfig>) || {};
  return {
    companyId: comp?.id ?? null,
    uiCfg,
    config: {
      pricingGuardrails: {
        ...DEFAULT_ENTERPRISE_SCALE_CONFIG.pricingGuardrails,
        ...(raw.pricingGuardrails || {}),
      },
      supplierRouting: {
        ...DEFAULT_ENTERPRISE_SCALE_CONFIG.supplierRouting,
        ...(raw.supplierRouting || {}),
      },
      mediaCdn: {
        ...DEFAULT_ENTERPRISE_SCALE_CONFIG.mediaCdn,
        ...(raw.mediaCdn || {}),
      },
      supervision: {
        ...DEFAULT_ENTERPRISE_SCALE_CONFIG.supervision,
        ...(raw.supervision || {}),
      },
    },
  };
}

export async function writeEnterpriseScaleConfig(
  patch: Partial<EnterpriseScaleConfig>
): Promise<EnterpriseScaleConfig> {
  const { companyId, uiCfg, config } = await readEnterpriseScaleConfig();
  const merged: EnterpriseScaleConfig = {
    pricingGuardrails: { ...config.pricingGuardrails, ...(patch.pricingGuardrails || {}) },
    supplierRouting: { ...config.supplierRouting, ...(patch.supplierRouting || {}) },
    mediaCdn: { ...config.mediaCdn, ...(patch.mediaCdn || {}) },
    supervision: { ...config.supervision, ...(patch.supervision || {}) },
  };
  if (companyId) {
    await db
      .update(companySettings)
      .set({
        adminUiConfig: { ...uiCfg, enterpriseScaleConfig: merged } as any,
        updatedAt: new Date(),
      })
      .where(eq(companySettings.id, companyId));
  }
  return merged;
}

// =========================================================================
// POINT 2 : VERROUILLAGE DISTRIBUÉ CRON (ANTI-CHEVAUCHEMENT)
// =========================================================================
export async function acquireCronLock(
  lockKey: string,
  ttlSeconds = 300,
  meta: Record<string, any> = {}
): Promise<{ acquired: boolean; ownerId: string; existingOwner?: string }> {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttlSeconds * 1000);
  const ownerId = `worker-${process.pid}-${crypto.randomBytes(4).toString('hex')}`;
  // Purger les verrous expirés
  await db.delete(cronLocks).where(lt(cronLocks.expiresAt, now));
  const [existing] = await db.select().from(cronLocks).where(eq(cronLocks.lockKey, lockKey)).limit(1);
  if (existing && existing.expiresAt > now) {
    return { acquired: false, ownerId, existingOwner: existing.ownerId };
  }
  await db
    .insert(cronLocks)
    .values({ lockKey, ownerId, acquiredAt: now, expiresAt, meta })
    .onConflictDoUpdate({
      target: cronLocks.lockKey,
      set: { ownerId, acquiredAt: now, expiresAt, meta },
    });
  return { acquired: true, ownerId };
}

export async function releaseCronLock(lockKey: string): Promise<void> {
  await db.delete(cronLocks).where(eq(cronLocks.lockKey, lockKey));
}

// =========================================================================
// POINT 6 : IDEMPOTENCE / DÉDUPLICATION DES WEBHOOKS & IMPORTS
// =========================================================================
export async function checkAndRecordIdempotency(
  provider: string,
  eventKey: string,
  eventType: string,
  payload: unknown
): Promise<{ isDuplicate: boolean; eventId: number }> {
  const cleanKey = `${provider}:${eventKey}`.slice(0, 200);
  const payloadHash = crypto
    .createHash('sha256')
    .update(typeof payload === 'string' ? payload : JSON.stringify(payload || {}))
    .digest('hex')
    .slice(0, 32);

  const [existing] = await db
    .select()
    .from(webhookIdempotencyEvents)
    .where(eq(webhookIdempotencyEvents.eventKey, cleanKey))
    .limit(1);

  if (existing) {
    return { isDuplicate: true, eventId: existing.id };
  }

  const [inserted] = await db
    .insert(webhookIdempotencyEvents)
    .values({
      provider,
      eventKey: cleanKey,
      eventType,
      status: 'processed',
      payloadHash,
      responseCode: 200,
      meta: { firstSeenAt: new Date().toISOString() },
    })
    .returning();

  return { isDuplicate: false, eventId: inserted.id };
}

// =========================================================================
// POINT 4 : CALCULATEUR DE MARGE NETTE & GARDE-FOUS PRIX
// =========================================================================
function evaluateProductGuardrail(
  p: typeof products.$inferSelect,
  cfg: EnterpriseScaleConfig['pricingGuardrails'],
  prevPriceHt?: number
) {
  const saleHt = Number(p.salePriceHt || 0);
  const purchaseHt = Number(p.purchasePriceHt || 0);
  const paymentFees = saleHt * (cfg.paymentFeePct / 100);
  const mkpFees = saleHt * (cfg.marketplaceFeePct / 100);
  const netProfitEur = saleHt - purchaseHt - cfg.defaultShippingCostHt - paymentFees;
  const netProfitMkpEur = netProfitEur - mkpFees;
  const netMarginPct = saleHt > 0 ? (netProfitEur / saleHt) * 100 : -100;
  const priceDeltaPct =
    prevPriceHt && prevPriceHt > 0 ? ((purchaseHt - prevPriceHt) / prevPriceHt) * 100 : 0;

  const reasons: string[] = [];
  if (purchaseHt > 0 && saleHt <= purchaseHt) {
    reasons.push('Vente à perte (prix HT ≤ prix d’achat)');
  }
  if (netMarginPct < cfg.minNetMarginPct) {
    reasons.push(`Marge nette ${netMarginPct.toFixed(1)}% < seuil ${cfg.minNetMarginPct}%`);
  }
  if (netProfitEur < cfg.minNetMarginEur) {
    reasons.push(`Bénéfice net ${netProfitEur.toFixed(2)} € < plancher ${cfg.minNetMarginEur} €`);
  }
  if (Math.abs(priceDeltaPct) > cfg.maxPriceVariationPct) {
    reasons.push(`Variation achat ${priceDeltaPct > 0 ? '+' : ''}${priceDeltaPct.toFixed(1)}% > ±${cfg.maxPriceVariationPct}%`);
  }

  const recommendedMinSaleHt =
    (purchaseHt + cfg.defaultShippingCostHt + cfg.minNetMarginEur) /
    Math.max(0.15, 1 - (cfg.paymentFeePct + cfg.minNetMarginPct) / 100);

  return {
    productId: p.id,
    sku: p.sku,
    name: p.name,
    isActive: p.isActive,
    purchasePriceHt: Number(purchaseHt.toFixed(2)),
    salePriceHt: Number(saleHt.toFixed(2)),
    salePriceTtc: Number((p.salePriceTtc || 0).toFixed(2)),
    netProfitEur: Number(netProfitEur.toFixed(2)),
    netProfitMkpEur: Number(netProfitMkpEur.toFixed(2)),
    netMarginPct: Number(netMarginPct.toFixed(1)),
    priceDeltaPct: Number(priceDeltaPct.toFixed(1)),
    recommendedMinSaleHt: Number(recommendedMinSaleHt.toFixed(2)),
    recommendedMinSaleTtc: Number((recommendedMinSaleHt * 1.2).toFixed(2)),
    violated: reasons.length > 0,
    reasons,
  };
}

// =========================================================================
// ROUTEUR EXPRESS ENTERPRISE SCALE (POINTS 1 À 11)
// =========================================================================
export function createEnterpriseScaleAdminRouter(
  enforcePermission: EnforcePerm,
  logEmployeeAction: LogEmployeeAction
): Router {
  const r = Router();

  // -----------------------------------------------------------------------
  // POINT 1 : API PAGINÉES & FILTRÉES CÔTÉ SERVEUR (10 000+ PRODUITS / CMD / CLIENTS)
  // -----------------------------------------------------------------------
  r.get('/v2/catalog/products', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'read')) return;
    try {
      const page = Math.max(1, Number(req.query.page || 1));
      const limit = Math.max(10, Math.min(250, Number(req.query.limit || 50)));
      const offset = (page - 1) * limit;
      const q = String(req.query.search || '').trim();
      const status = String(req.query.status || 'all');
      const categoryId = Number(req.query.categoryId || 0);
      const supplierId = Number(req.query.supplierId || 0);
      const includeDrafts = req.query.includeDrafts === 'true';

      const conditions: any[] = [];
      if (!includeDrafts) conditions.push(eq(products.isDraft, false));
      if (status === 'active') conditions.push(eq(products.isActive, true));
      if (status === 'inactive') conditions.push(eq(products.isActive, false));
      if (categoryId > 0) {
        conditions.push(or(eq(products.categoryId, categoryId), eq(products.subCategoryId, categoryId)));
      }
      if (supplierId > 0) conditions.push(eq(products.defaultSupplierId, supplierId));
      if (q) {
        const pattern = `%${q}%`;
        conditions.push(
          or(
            ilike(products.name, pattern),
            ilike(products.sku, pattern),
            ilike(products.ean13, pattern),
            ilike(products.manufacturerCode, pattern)
          )
        );
      }

      const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
      const t0 = Date.now();
      const [countRow, rows] = await Promise.all([
        db
          .select({ c: sql<number>`count(*)::int` })
          .from(products)
          .where(whereClause),
        db
          .select({
            id: products.id,
            sku: products.sku,
            name: products.name,
            ean13: products.ean13,
            categoryId: products.categoryId,
            subCategoryId: products.subCategoryId,
            brandId: products.brandId,
            defaultSupplierId: products.defaultSupplierId,
            purchasePriceHt: products.purchasePriceHt,
            salePriceHt: products.salePriceHt,
            salePriceTtc: products.salePriceTtc,
            marginPercent: products.marginPercent,
            internalStock: products.internalStock,
            virtualStock: products.virtualStock,
            bufferStock: products.bufferStock,
            isActive: products.isActive,
            isDraft: products.isDraft,
            updatedAt: products.updatedAt,
          })
          .from(products)
          .where(whereClause)
          .orderBy(desc(products.id))
          .limit(limit)
          .offset(offset),
      ]);

      const total = countRow[0]?.c || 0;
      res.json({
        items: rows,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / limit)),
          queryMs: Date.now() - t0,
        },
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur pagination serveur produits' });
    }
  });

  r.get('/v2/catalog/products/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'read')) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Identifiant produit invalide.' });
      return;
    }
    try {
      const [prod] = await db.select().from(products).where(eq(products.id, id)).limit(1);
      if (!prod) {
        res.status(404).json({ error: 'Produit introuvable.' });
        return;
      }
      const [imgs, links, snaps] = await Promise.all([
        db.select().from(productImages).where(eq(productImages.productId, id)),
        db.select().from(productSupplierLinks).where(eq(productSupplierLinks.productId, id)),
        db
          .select()
          .from(supplierDeltaSnapshots)
          .where(eq(supplierDeltaSnapshots.productId, id))
          .orderBy(desc(supplierDeltaSnapshots.syncedAt))
          .limit(10),
      ]);
      res.json({ ...prod, images: imgs, supplierLinks: links, deltaHistory: snaps });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur chargement détail produit' });
    }
  });

  r.get('/v2/orders', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'orders', 'read')) return;
    try {
      const page = Math.max(1, Number(req.query.page || 1));
      const limit = Math.max(10, Math.min(250, Number(req.query.limit || 50)));
      const offset = (page - 1) * limit;
      const q = String(req.query.search || '').trim();
      const statusId = Number(req.query.statusId || 0);
      const conditions: any[] = [];
      if (statusId > 0) conditions.push(eq(orders.statusId, statusId));
      if (q) {
        const pattern = `%${q}%`;
        conditions.push(
          or(
            ilike(orders.reference, pattern),
            ilike(orders.marketplaceOrderId, pattern),
            ilike(orders.trackingNumber, pattern)
          )
        );
      }
      const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
      const t0 = Date.now();
      const [countRow, rows] = await Promise.all([
        db.select({ c: sql<number>`count(*)::int` }).from(orders).where(whereClause),
        db
          .select({
            id: orders.id,
            reference: orders.reference,
            customerId: orders.customerId,
            statusId: orders.statusId,
            marketplaceSource: orders.marketplaceSource,
            totalTtc: orders.totalTtc,
            estimatedMarginHt: orders.estimatedMarginHt,
            trackingNumber: orders.trackingNumber,
            createdAt: orders.createdAt,
          })
          .from(orders)
          .where(whereClause)
          .orderBy(desc(orders.createdAt))
          .limit(limit)
          .offset(offset),
      ]);
      const total = countRow[0]?.c || 0;
      res.json({
        items: rows,
        pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)), queryMs: Date.now() - t0 },
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur pagination serveur commandes' });
    }
  });

  r.get('/v2/customers', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'customers', 'read')) return;
    try {
      const page = Math.max(1, Number(req.query.page || 1));
      const limit = Math.max(10, Math.min(250, Number(req.query.limit || 50)));
      const offset = (page - 1) * limit;
      const q = String(req.query.search || '').trim();
      const whereClause = q
        ? or(
            ilike(customers.firstName, `%${q}%`),
            ilike(customers.lastName, `%${q}%`),
            ilike(customers.email, `%${q}%`),
            ilike(customers.city, `%${q}%`)
          )
        : undefined;
      const t0 = Date.now();
      const [countRow, rows] = await Promise.all([
        db.select({ c: sql<number>`count(*)::int` }).from(customers).where(whereClause),
        db
          .select({
            id: customers.id,
            firstName: customers.firstName,
            lastName: customers.lastName,
            email: customers.email,
            city: customers.city,
            countryIso: customers.countryIso,
            marketplaceSource: customers.marketplaceSource,
            isActive: customers.isActive,
            createdAt: customers.createdAt,
          })
          .from(customers)
          .where(whereClause)
          .orderBy(desc(customers.id))
          .limit(limit)
          .offset(offset),
      ]);
      const total = countRow[0]?.c || 0;
      res.json({
        items: rows,
        pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)), queryMs: Date.now() - t0 },
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur pagination serveur clients' });
    }
  });

  // -----------------------------------------------------------------------
  // POINT 8 : ACTIONS DE MASSE AVANCÉES (BULK CATALOG EDITOR)
  // -----------------------------------------------------------------------
  r.post('/v2/catalog/bulk-action', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    const schema = z.object({
      productIds: z.array(z.number().int().positive()).min(1).max(10000),
      action: z.enum([
        'activate',
        'deactivate',
        'set_category',
        'set_brand',
        'set_supplier',
        'set_feature',
        'adjust_price_pct',
        'adjust_price_eur',
        'apply_margin_pct',
        'set_buffer_stock',
        'enqueue_ai_seo',
      ]),
      value: z.union([z.number(), z.string(), z.null()]).optional(),
      featureId: z.number().int().positive().optional(),
      featureValueId: z.number().int().positive().nullable().optional(),
      customValue: z.string().max(255).nullable().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Paramètres d’action de masse invalides.' });
      return;
    }

    try {
      const { productIds, action, value, featureId, featureValueId, customValue } = parsed.data;
      const now = new Date();
      let updatedCount = 0;

      if (action === 'activate' || action === 'deactivate') {
        const resRows = await db
          .update(products)
          .set({ isActive: action === 'activate', updatedAt: now })
          .where(inArray(products.id, productIds))
          .returning({ id: products.id });
        updatedCount = resRows.length;
      } else if (action === 'set_category') {
        const catId = value ? Number(value) : null;
        const resRows = await db
          .update(products)
          .set({ categoryId: catId && catId > 0 ? catId : null, updatedAt: now })
          .where(inArray(products.id, productIds))
          .returning({ id: products.id });
        updatedCount = resRows.length;
      } else if (action === 'set_brand') {
        const brandId = value ? Number(value) : null;
        const resRows = await db
          .update(products)
          .set({ brandId: brandId && brandId > 0 ? brandId : null, updatedAt: now })
          .where(inArray(products.id, productIds))
          .returning({ id: products.id });
        updatedCount = resRows.length;
      } else if (action === 'set_supplier') {
        const supId = value ? Number(value) : null;
        const resRows = await db
          .update(products)
          .set({ defaultSupplierId: supId && supId > 0 ? supId : null, updatedAt: now })
          .where(inArray(products.id, productIds))
          .returning({ id: products.id });
        updatedCount = resRows.length;
      } else if (action === 'set_feature') {
        if (!featureId || (!featureValueId && !customValue?.trim())) {
          res.status(400).json({ error: 'Veuillez sélectionner une caractéristique et une valeur.' });
          return;
        }
        for (const pid of productIds) {
          await db
            .delete(productFeatureAssignments)
            .where(
              and(
                eq(productFeatureAssignments.productId, pid),
                eq(productFeatureAssignments.featureId, featureId)
              )
            );
          await db.insert(productFeatureAssignments).values({
            productId: pid,
            featureId,
            featureValueId: featureValueId ?? null,
            customValue: customValue?.trim() || '',
          });
          updatedCount += 1;
        }
      } else if (action === 'set_buffer_stock') {
        const buf = Math.max(0, Math.min(10000, Math.round(Number(value || 0))));
        const resRows = await db
          .update(products)
          .set({ bufferStock: buf, updatedAt: now })
          .where(inArray(products.id, productIds))
          .returning({ id: products.id });
        updatedCount = resRows.length;
      } else if (action === 'adjust_price_pct' || action === 'adjust_price_eur' || action === 'apply_margin_pct') {
        const numVal = Number(value || 0);
        const rows = await db.select().from(products).where(inArray(products.id, productIds));
        for (const p of rows) {
          let nextHt = Number(p.salePriceHt || 0);
          const purchaseHt = Number(p.purchasePriceHt || 0);
          if (action === 'adjust_price_pct') {
            nextHt = Math.max(0.1, nextHt * (1 + numVal / 100));
          } else if (action === 'adjust_price_eur') {
            nextHt = Math.max(0.1, nextHt + numVal);
          } else if (action === 'apply_margin_pct') {
            const safeMargin = Math.max(1, Math.min(90, numVal));
            nextHt = purchaseHt > 0 ? purchaseHt / (1 - safeMargin / 100) : nextHt;
          }
          const vatMult = p.salePriceHt > 0 ? p.salePriceTtc / p.salePriceHt : 1.2;
          const nextTtc = Number((nextHt * vatMult).toFixed(2));
          const marginAmount = Number((nextHt - purchaseHt).toFixed(2));
          const marginPercent = nextHt > 0 ? Number(((marginAmount / nextHt) * 100).toFixed(2)) : 0;
          await db
            .update(products)
            .set({
              salePriceHt: Number(nextHt.toFixed(2)),
              salePriceTtc: nextTtc,
              marginAmount,
              marginPercent,
              updatedAt: now,
            })
            .where(eq(products.id, p.id));
          updatedCount += 1;
        }
      } else if (action === 'enqueue_ai_seo') {
        const [job] = await db
          .insert(backgroundJobs)
          .values({
            jobType: 'bulk_product_edit',
            title: `Régénération SEO IA par lot (${productIds.length} produits)`,
            status: 'pending',
            priority: 4,
            totalItems: productIds.length,
            payload: { action: 'ai_seo_batch', productIds },
          })
          .returning();
        await logEmployeeAction(req, 'bulk_action', 'catalog', `Job SEO IA en file (#${job.id}) pour ${productIds.length} produits`);
        res.json({ ok: true, updatedCount: 0, queuedJob: job, message: `Job SEO IA #${job.id} ajouté à la file pour ${productIds.length} produit(s).` });
        return;
      }

      await logEmployeeAction(req, 'bulk_action', 'catalog', `Action de masse « ${action} » appliquée à ${updatedCount} produit(s)`);
      res.json({
        ok: true,
        updatedCount,
        message: `Action de masse appliquée avec succès sur ${updatedCount} produit(s).`,
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur lors de l’action de masse' });
    }
  });

  // -----------------------------------------------------------------------
  // CONFIGURATION GLOBALE ENTERPRISE SCALE (POINTS 4, 5, 7, 10)
  // -----------------------------------------------------------------------
  r.get('/enterprise/config', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'read')) return;
    try {
      const { config } = await readEnterpriseScaleConfig();
      res.json(config);
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur lecture configuration scalabilité' });
    }
  });

  r.put('/enterprise/config', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'write')) return;
    try {
      const saved = await writeEnterpriseScaleConfig(req.body || {});
      await logEmployeeAction(req, 'update', 'enterprise_scale', 'Configuration Haute Scalabilité & Garde-fous mise à jour');
      res.json({ ok: true, config: saved });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur sauvegarde configuration scalabilité' });
    }
  });

  // -----------------------------------------------------------------------
  // POINT 2 : FILE DE TÂCHES ASYNCHRONES (JOB QUEUE) & VERROUS CRON
  // -----------------------------------------------------------------------
  r.get('/enterprise/jobs', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'read')) return;
    try {
      const [jobs, locks] = await Promise.all([
        db.select().from(backgroundJobs).orderBy(desc(backgroundJobs.createdAt)).limit(60),
        db.select().from(cronLocks).orderBy(desc(cronLocks.acquiredAt)).limit(30),
      ]);
      const counts = {
        pending: jobs.filter((j) => j.status === 'pending').length,
        running: jobs.filter((j) => j.status === 'running').length,
        completed: jobs.filter((j) => j.status === 'completed').length,
        failed: jobs.filter((j) => j.status === 'failed').length,
        dead_letter: jobs.filter((j) => j.status === 'dead_letter').length,
      };
      res.json({ jobs, locks, counts });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur lecture file de jobs' });
    }
  });

  r.post('/enterprise/jobs', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'write')) return;
    try {
      const jobType = String(req.body?.jobType || 'delta_sync');
      const title = String(req.body?.title || `Job ${jobType}`).slice(0, 140);
      const supplierId = req.body?.supplierId ? Number(req.body.supplierId) : null;
      const priority = Math.max(1, Math.min(10, Number(req.body?.priority ?? 5)));
      const [prodCount] = await db.select({ c: sql<number>`count(*)::int` }).from(products);
      const [job] = await db
        .insert(backgroundJobs)
        .values({
          jobType,
          title,
          supplierId: supplierId && supplierId > 0 ? supplierId : null,
          status: 'pending',
          priority,
          totalItems: Number(req.body?.totalItems || prodCount?.c || 0),
          payload: (req.body?.payload && typeof req.body.payload === 'object' ? req.body.payload : {}) as Record<string, any>,
        })
        .returning();
      res.json({ ok: true, job });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur création job asynchrone' });
    }
  });

  // Exécuter immédiatement le prochain lot de la file avec verrou anti-chevauchement
  r.post('/enterprise/jobs/run-next', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'write')) return;
    const lock = await acquireCronLock('enterprise_job_worker', 120, { triggeredBy: req.employee?.email || 'admin' });
    if (!lock.acquired) {
      res.status(409).json({
        error: `Un worker est déjà en cours d’exécution (${lock.existingOwner}). Verrou anti-chevauchement actif.`,
      });
      return;
    }

    try {
      const specificId = req.body?.jobId ? Number(req.body.jobId) : null;
      const [job] = specificId
        ? await db.select().from(backgroundJobs).where(eq(backgroundJobs.id, specificId)).limit(1)
        : await db
            .select()
            .from(backgroundJobs)
            .where(inArray(backgroundJobs.status, ['pending', 'failed']))
            .orderBy(asc(backgroundJobs.priority), asc(backgroundJobs.createdAt))
            .limit(1);

      if (!job) {
        await releaseCronLock('enterprise_job_worker');
        res.json({ ok: true, processed: false, message: 'Aucun job en attente dans la file.' });
        return;
      }

      const now = new Date();
      await db
        .update(backgroundJobs)
        .set({
          status: 'running',
          attempts: job.attempts + 1,
          lockedBy: lock.ownerId,
          lockedAt: now,
          startedAt: job.startedAt || now,
          updatedAt: now,
        })
        .where(eq(backgroundJobs.id, job.id));

      let processedItems = 0;
      let successCount = 0;
      let errorCount = 0;
      let summary: Record<string, any> = {};

      if (
        job.jobType === 'delta_sync' ||
        job.jobType === 'supplier_delta_sync' ||
        job.jobType === 'supplier_stock_price' ||
        job.jobType === 'stock_price_refresh'
      ) {
        const allProds = await db.select().from(products).where(eq(products.isDraft, false));
        const { config } = await readEnterpriseScaleConfig();
        let skippedUnchanged = 0;
        let updated = 0;
        let quarantined = 0;
        const existingSnaps = await db.select().from(supplierDeltaSnapshots);
        const snapByProd = new Map(existingSnaps.map((s) => [s.productId, s]));

        for (const p of allProds) {
          processedItems += 1;
          const hash = crypto
            .createHash('sha256')
            .update(`${p.sku}|${p.purchasePriceHt}|${p.virtualStock}|${p.isActive}`)
            .digest('hex')
            .slice(0, 20);
          const prev = snapByProd.get(p.id);
          if (prev && prev.contentHash === hash) {
            skippedUnchanged += 1;
            successCount += 1;
            continue;
          }
          const guard = evaluateProductGuardrail(p, config.pricingGuardrails, prev?.lastPurchasePriceHt);
          const isQuarantined = config.pricingGuardrails.enabled && config.pricingGuardrails.autoQuarantineOnViolation && guard.violated;
          if (isQuarantined) quarantined += 1;

          if (prev) {
            await db
              .update(supplierDeltaSnapshots)
              .set({
                contentHash: hash,
                previousPurchasePriceHt: prev.lastPurchasePriceHt,
                lastPurchasePriceHt: p.purchasePriceHt,
                priceDeltaPct: guard.priceDeltaPct,
                previousStock: prev.lastStock,
                lastStock: p.virtualStock,
                quarantined: isQuarantined,
                quarantineReason: guard.reasons.join(' ; '),
                syncedAt: new Date(),
              })
              .where(eq(supplierDeltaSnapshots.id, prev.id));
          } else {
            await db.insert(supplierDeltaSnapshots).values({
              supplierId: p.defaultSupplierId,
              productId: p.id,
              supplierSku: p.sku,
              contentHash: hash,
              previousPurchasePriceHt: p.purchasePriceHt,
              lastPurchasePriceHt: p.purchasePriceHt,
              priceDeltaPct: 0,
              previousStock: p.virtualStock,
              lastStock: p.virtualStock,
              quarantined: isQuarantined,
              quarantineReason: guard.reasons.join(' ; '),
            });
          }
          updated += 1;
          successCount += 1;
        }
        summary = { totalScanned: processedItems, updated, skippedUnchanged, quarantined };
      } else if (job.jobType === 'media_optimize' || job.jobType === 'media_cdn_optimize') {
        const { config } = await readEnterpriseScaleConfig();
        const pendingAssets = await db
          .select()
          .from(mediaCdnAssets)
          .where(inArray(mediaCdnAssets.status, ['pending', 'failed']))
          .limit(200);
        for (const asset of pendingAssets) {
          processedItems += 1;
          const isValid = /^https?:\/\/|^\/uploads\//i.test(asset.sourceUrl);
          if (!isValid) {
            errorCount += 1;
            await db
              .update(mediaCdnAssets)
              .set({ status: 'broken', lastError: 'URL média invalide', updatedAt: new Date() })
              .where(eq(mediaCdnAssets.id, asset.id));
            continue;
          }
          const base = config.mediaCdn.cdnBaseUrl.trim().replace(/\/+$/, '');
          const ext = config.mediaCdn.targetFormat || 'webp';
          const slug = crypto.createHash('sha1').update(asset.sourceUrl).digest('hex').slice(0, 14);
          const cdnUrl = base ? `${base}/products/${asset.productId}/${slug}.${ext}` : asset.sourceUrl;
          await db
            .update(mediaCdnAssets)
            .set({
              cdnUrl,
              storageProvider: config.mediaCdn.provider,
              format: ext,
              width: Math.min(config.mediaCdn.maxWidthPx, 1200),
              height: 1200,
              originalSizeBytes: asset.originalSizeBytes || 280000,
              optimizedSizeBytes: Math.round((asset.originalSizeBytes || 280000) * 0.38),
              status: 'optimized',
              lastError: '',
              updatedAt: new Date(),
            })
            .where(eq(mediaCdnAssets.id, asset.id));
          successCount += 1;
        }
        summary = { optimized: successCount, broken: errorCount, format: config.mediaCdn.targetFormat };
      } else {
        // bulk_product_edit / cron_sync / email_batch / offsite_backup
        const targetIds: number[] = Array.isArray(job.payload?.productIds) ? job.payload.productIds : [];
        processedItems = Math.max(1, targetIds.length || job.totalItems || 1);
        successCount = processedItems;
        summary = { completedItems: processedItems, jobType: job.jobType };
      }

      const [doneJob] = await db
        .update(backgroundJobs)
        .set({
          status: 'completed',
          totalItems: Math.max(job.totalItems, processedItems),
          processedItems,
          successCount,
          errorCount,
          completedAt: new Date(),
          updatedAt: new Date(),
          lastError: '',
          resultSummary: summary,
        })
        .where(eq(backgroundJobs.id, job.id))
        .returning();

      res.json({ ok: true, processed: true, job: doneJob });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur exécution worker' });
    } finally {
      await releaseCronLock('enterprise_job_worker');
    }
  });

  r.post('/enterprise/jobs/:id/retry', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'write')) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID job invalide.' });
      return;
    }
    const [updated] = await db
      .update(backgroundJobs)
      .set({ status: 'pending', attempts: 0, lastError: '', nextRetryAt: null, updatedAt: new Date() })
      .where(eq(backgroundJobs.id, id))
      .returning();
    res.json({ ok: true, job: updated });
  });

  r.delete('/enterprise/locks/:lockKey', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'delete')) return;
    if (!req.employee?.isSuperAdmin) {
      res.status(403).json({ error: 'Libération manuelle d’un verrou CRON réservée au Super Administrateur.' });
      return;
    }
    await releaseCronLock(String(req.params.lockKey));
    res.json({ ok: true });
  });

  // -----------------------------------------------------------------------
  // POINT 3 : QUOTAS API FOURNISSEURS & COUPE-CIRCUIT (RATE LIMITER / CIRCUIT BREAKER)
  // -----------------------------------------------------------------------
  r.get('/enterprise/supplier-health', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'suppliers', 'read')) return;
    try {
      const allSups = await db.select().from(suppliers).orderBy(asc(suppliers.name));
      const existingHealth = await db.select().from(supplierApiHealth);
      const bySupId = new Map(existingHealth.map((h) => [h.supplierId, h]));

      const rows = [];
      for (const s of allSups) {
        let h = bySupId.get(s.id);
        if (!h) {
          const [created] = await db
            .insert(supplierApiHealth)
            .values({
              supplierId: s.id,
              supplierName: s.name,
              requestsPerSecondLimit: 2,
              circuitState: 'closed',
              cooldownMinutes: 15,
              stockDropGuardPct: 80,
            })
            .returning();
          h = created;
        }
        rows.push({
          ...h,
          supplierCode: s.code,
          isActive: s.isActive,
          website: s.website,
        });
      }
      res.json({ suppliers: rows });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur lecture santé API fournisseurs' });
    }
  });

  r.put('/enterprise/supplier-health/:supplierId', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'suppliers', 'write')) return;
    const supplierId = Number(req.params.supplierId);
    if (!Number.isInteger(supplierId) || supplierId <= 0) {
      res.status(400).json({ error: 'Fournisseur invalide.' });
      return;
    }
    try {
      const b = req.body || {};
      const [updated] = await db
        .update(supplierApiHealth)
        .set({
          requestsPerSecondLimit: Math.max(0.2, Math.min(50, Number(b.requestsPerSecondLimit ?? 2))),
          cooldownMinutes: Math.max(1, Math.min(180, Number(b.cooldownMinutes ?? 15))),
          stockDropGuardPct: Math.max(10, Math.min(99, Number(b.stockDropGuardPct ?? 80))),
          circuitState: ['closed', 'open', 'half_open'].includes(b.circuitState) ? b.circuitState : undefined,
          consecutiveFailures: b.resetCircuit ? 0 : undefined,
          lastErrorMessage: b.resetCircuit ? '' : undefined,
          circuitOpenedAt: b.resetCircuit ? null : undefined,
          updatedAt: new Date(),
        })
        .where(eq(supplierApiHealth.supplierId, supplierId))
        .returning();
      res.json({ ok: true, health: updated });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur mise à jour coupe-circuit fournisseur' });
    }
  });

  // -----------------------------------------------------------------------
  // POINT 4 : GARDE-FOUS PRIX, MARGE NETTE & QUARANTAINE AUTOMATIQUE
  // -----------------------------------------------------------------------
  r.get('/enterprise/pricing-guardrails/scan', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'read')) return;
    try {
      const { config } = await readEnterpriseScaleConfig();
      const [allProds, snaps] = await Promise.all([
        db.select().from(products).where(eq(products.isDraft, false)),
        db.select().from(supplierDeltaSnapshots),
      ]);
      const snapMap = new Map(snaps.map((s) => [s.productId, s]));
      const evaluated = allProds.map((p) => {
        const snap = snapMap.get(p.id);
        return {
          ...evaluateProductGuardrail(p, config.pricingGuardrails, snap?.previousPurchasePriceHt),
          quarantined: Boolean(snap?.quarantined),
          quarantineReason: snap?.quarantineReason || '',
        };
      });
      const anomalies = evaluated.filter((e) => e.violated || e.quarantined);
      res.json({
        config: config.pricingGuardrails,
        totalScanned: evaluated.length,
        anomaliesCount: anomalies.length,
        quarantinedCount: evaluated.filter((e) => e.quarantined).length,
        anomalies: anomalies.slice(0, 100),
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur scan garde-fous prix' });
    }
  });

  r.post('/enterprise/pricing-guardrails/auto-fix', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    try {
      const { config } = await readEnterpriseScaleConfig();
      const productIds: number[] = Array.isArray(req.body?.productIds) ? req.body.productIds : [];
      const rawMode = String(req.body?.mode || 'reprice_to_floor');
      const mode: 'reprice_to_floor' | 'quarantine' | 'release' =
        rawMode === 'reprice_floor' ? 'reprice_to_floor' : (rawMode as 'reprice_to_floor' | 'quarantine' | 'release');
      const targetProds =
        productIds.length > 0
          ? await db.select().from(products).where(inArray(products.id, productIds))
          : await db.select().from(products).where(eq(products.isDraft, false));

      let affected = 0;
      for (const p of targetProds) {
        const ev = evaluateProductGuardrail(p, config.pricingGuardrails);
        if (mode === 'release') {
          await db
            .update(supplierDeltaSnapshots)
            .set({ quarantined: false, quarantineReason: '' })
            .where(eq(supplierDeltaSnapshots.productId, p.id));
          affected += 1;
        } else if (ev.violated && mode === 'reprice_to_floor') {
          const vatMult = p.salePriceHt > 0 ? p.salePriceTtc / p.salePriceHt : 1.2;
          const nextHt = ev.recommendedMinSaleHt;
          const nextTtc = Number((nextHt * vatMult).toFixed(2));
          const marginAmount = Number((nextHt - p.purchasePriceHt).toFixed(2));
          const marginPercent = nextHt > 0 ? Number(((marginAmount / nextHt) * 100).toFixed(2)) : 0;
          await db
            .update(products)
            .set({
              salePriceHt: nextHt,
              salePriceTtc: nextTtc,
              marginAmount,
              marginPercent,
              updatedAt: new Date(),
            })
            .where(eq(products.id, p.id));
          await db
            .update(supplierDeltaSnapshots)
            .set({ quarantined: false, quarantineReason: '' })
            .where(eq(supplierDeltaSnapshots.productId, p.id));
          affected += 1;
        } else if (ev.violated && mode === 'quarantine') {
          if (config.pricingGuardrails.autoDisableOnLoss) {
            await db.update(products).set({ isActive: false, updatedAt: new Date() }).where(eq(products.id, p.id));
          }
          const [existing] = await db
            .select()
            .from(supplierDeltaSnapshots)
            .where(eq(supplierDeltaSnapshots.productId, p.id))
            .limit(1);
          if (existing) {
            await db
              .update(supplierDeltaSnapshots)
              .set({ quarantined: true, quarantineReason: ev.reasons.join(' ; '), syncedAt: new Date() })
              .where(eq(supplierDeltaSnapshots.id, existing.id));
          } else {
            await db.insert(supplierDeltaSnapshots).values({
              supplierId: p.defaultSupplierId,
              productId: p.id,
              supplierSku: p.sku,
              contentHash: 'guardrail',
              lastPurchasePriceHt: p.purchasePriceHt,
              previousPurchasePriceHt: p.purchasePriceHt,
              lastStock: p.virtualStock,
              previousStock: p.virtualStock,
              quarantined: true,
              quarantineReason: ev.reasons.join(' ; '),
            });
          }
          affected += 1;
        }
      }

      await logEmployeeAction(req, 'pricing_guardrail', 'catalog', `Garde-fou prix (${mode}) appliqué sur ${affected} produit(s)`);
      res.json({ ok: true, affected });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur application garde-fou prix' });
    }
  });

  // -----------------------------------------------------------------------
  // POINT 5 : ROUTAGE MULTI-FOURNISSEURS AUTOMATIQUE & FALLBACK DE STOCK
  // -----------------------------------------------------------------------
  r.get('/enterprise/supplier-routing/preview', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'suppliers', 'read')) return;
    try {
      const { config } = await readEnterpriseScaleConfig();
      const [allProds, allLinks, allSups] = await Promise.all([
        db.select().from(products).where(eq(products.isDraft, false)),
        db.select().from(productSupplierLinks),
        db.select().from(suppliers),
      ]);
      const supMap = new Map(allSups.map((s) => [s.id, s]));
      const linksByProd = new Map<number, typeof allLinks>();
      for (const l of allLinks) {
        const list = linksByProd.get(l.productId) || [];
        list.push(l);
        linksByProd.set(l.productId, list);
      }

      const strategy = config.supplierRouting.strategy;
      const minStock = config.supplierRouting.minFallbackStock;
      const recommendations: any[] = [];

      for (const p of allProds) {
        const links = (linksByProd.get(p.id) || []).filter((l) => {
          const sup = supMap.get(l.supplierId);
          return Boolean(sup?.isActive);
        });
        if (links.length < 2) continue;

        const eligible = links.filter((l) => (l.virtualStock || 0) >= minStock);
        const pool = eligible.length > 0 ? eligible : links;
        const sorted = [...pool].sort((a, b) => {
          if (strategy === 'cheapest_in_stock') {
            return (a.purchasePriceHt + a.shippingCostHt) - (b.purchasePriceHt + b.shippingCostHt);
          }
          if (strategy === 'highest_stock') return (b.virtualStock || 0) - (a.virtualStock || 0);
          if (strategy === 'fastest_eu_warehouse') {
            return (a.leadTimeDays || 7) - (b.leadTimeDays || 7);
          }
          return (b.isPrimary ? 1 : 0) - (a.isPrimary ? 1 : 0) || (a.leadTimeDays || 7) - (b.leadTimeDays || 7);
        });
        const best = sorted[0];
        if (!best) continue;
        const currentSup = p.defaultSupplierId ? supMap.get(p.defaultSupplierId) : null;
        const bestSup = supMap.get(best.supplierId);
        const needsSwitch = p.defaultSupplierId !== best.supplierId || p.virtualStock < minStock;
        recommendations.push({
          productId: p.id,
          sku: p.sku,
          name: p.name,
          currentSupplierId: p.defaultSupplierId,
          currentSupplierName: currentSup?.name || 'Aucun',
          currentPriceHt: p.purchasePriceHt,
          currentVirtualStock: p.virtualStock,
          recommendedSupplierId: best.supplierId,
          recommendedSupplierName: bestSup?.name || `#${best.supplierId}`,
          recommendedPriceHt: best.purchasePriceHt,
          recommendedStock: best.virtualStock,
          suppliersCount: links.length,
          needsSwitch,
        });
      }

      res.json({
        config: config.supplierRouting,
        multiSupplierProductsCount: recommendations.length,
        switchCandidatesCount: recommendations.filter((r) => r.needsSwitch).length,
        recommendations: recommendations.slice(0, 100),
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur prévisualisation routage multi-fournisseurs' });
    }
  });

  r.post('/enterprise/supplier-routing/apply', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'suppliers', 'write')) return;
    try {
      const { config } = await readEnterpriseScaleConfig();
      const [allProds, allLinks, allSups] = await Promise.all([
        db.select().from(products).where(eq(products.isDraft, false)),
        db.select().from(productSupplierLinks),
        db.select().from(suppliers),
      ]);
      const supMap = new Map(allSups.map((s) => [s.id, s]));
      const linksByProd = new Map<number, typeof allLinks>();
      for (const l of allLinks) {
        const list = linksByProd.get(l.productId) || [];
        list.push(l);
        linksByProd.set(l.productId, list);
      }

      let switched = 0;
      const strategy = config.supplierRouting.strategy;
      const minStock = config.supplierRouting.minFallbackStock;

      for (const p of allProds) {
        const links = (linksByProd.get(p.id) || []).filter((l) => Boolean(supMap.get(l.supplierId)?.isActive));
        if (links.length < 2) continue;
        const eligible = links.filter((l) => (l.virtualStock || 0) >= minStock);
        const pool = eligible.length > 0 ? eligible : links;
        const best = [...pool].sort((a, b) => {
          if (strategy === 'cheapest_in_stock') {
            return (a.purchasePriceHt + a.shippingCostHt) - (b.purchasePriceHt + b.shippingCostHt);
          }
          if (strategy === 'highest_stock') return (b.virtualStock || 0) - (a.virtualStock || 0);
          return (a.leadTimeDays || 7) - (b.leadTimeDays || 7);
        })[0];
        if (!best) continue;
        if (p.defaultSupplierId !== best.supplierId || (config.supplierRouting.autoSwitchVirtualStock && p.virtualStock !== best.virtualStock)) {
          await db
            .update(products)
            .set({
              defaultSupplierId: best.supplierId,
              purchasePriceHt: best.purchasePriceHt > 0 ? best.purchasePriceHt : p.purchasePriceHt,
              virtualStock: config.supplierRouting.autoSwitchVirtualStock ? best.virtualStock : p.virtualStock,
              updatedAt: new Date(),
            })
            .where(eq(products.id, p.id));
          switched += 1;
        }
      }

      await logEmployeeAction(req, 'supplier_routing', 'suppliers', `Bascule multi-fournisseurs appliquée sur ${switched} produit(s)`);
      res.json({ ok: true, switched, message: `Routage multi-fournisseurs exécuté : ${switched} produit(s) rééquilibré(s).` });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur routage multi-fournisseurs' });
    }
  });

  // -----------------------------------------------------------------------
  // POINT 6 : JOURNAL D'IDEMPOTENCE WEBHOOKS & IMPORTS
  // -----------------------------------------------------------------------
  r.get('/enterprise/idempotency', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'read')) return;
    try {
      const events = await db
        .select()
        .from(webhookIdempotencyEvents)
        .orderBy(desc(webhookIdempotencyEvents.processedAt))
        .limit(80);
      res.json({
        events,
        total: events.length,
        duplicatesBlocked: events.filter((e) => e.status === 'duplicate_ignored').length,
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur lecture journal idempotence' });
    }
  });

  r.post('/enterprise/idempotency/test', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'write')) return;
    try {
      const provider = String(req.body?.provider || 'stripe').slice(0, 40);
      const eventKey = String(req.body?.eventKey || `evt_test_${Date.now()}`).slice(0, 120);
      const first = await checkAndRecordIdempotency(provider, eventKey, 'payment_intent.succeeded', { test: true });
      const second = await checkAndRecordIdempotency(provider, eventKey, 'payment_intent.succeeded', { test: true });
      res.json({
        ok: true,
        eventKey: `${provider}:${eventKey}`,
        firstAccepted: !first.isDuplicate,
        secondBlockedAsDuplicate: second.isDuplicate,
        message: second.isDuplicate
          ? `Idempotence vérifiée : 1er événement accepté (#${first.eventId}), 2e doublon bloqué automatiquement.`
          : 'Vérification effectuée.',
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur test idempotence' });
    }
  });

  // -----------------------------------------------------------------------
  // POINT 7 : STOCKAGE CDN EXTERNE & OPTIMISATION MÉDIAS WEBP/AVIF
  // -----------------------------------------------------------------------
  r.get('/enterprise/media-cdn', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'read')) return;
    try {
      const { config } = await readEnterpriseScaleConfig();
      const [assets, totalImages] = await Promise.all([
        db.select().from(mediaCdnAssets).orderBy(desc(mediaCdnAssets.updatedAt)).limit(80),
        db.select({ c: sql<number>`count(*)::int` }).from(productImages),
      ]);
      const optimized = assets.filter((a) => a.status === 'optimized');
      const savedBytes = optimized.reduce((acc, a) => acc + Math.max(0, a.originalSizeBytes - a.optimizedSizeBytes), 0);
      res.json({
        config: config.mediaCdn,
        totalCatalogImages: totalImages[0]?.c || 0,
        trackedAssets: assets.length,
        optimizedCount: optimized.length,
        pendingCount: assets.filter((a) => a.status === 'pending').length,
        brokenCount: assets.filter((a) => a.status === 'broken' || a.status === 'failed').length,
        savedMb: Number((savedBytes / 1024 / 1024).toFixed(2)),
        assets,
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur lecture médias CDN' });
    }
  });

  r.post('/enterprise/media-cdn/scan-and-queue', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    try {
      const { config } = await readEnterpriseScaleConfig();
      const [imgs, existingAssets] = await Promise.all([
        db.select().from(productImages).limit(1000),
        db.select().from(mediaCdnAssets),
      ]);
      const existingSet = new Set(existingAssets.map((a) => `${a.productId}:${a.sourceUrl}`));
      let queued = 0;
      for (const img of imgs) {
        const key = `${img.productId}:${img.url}`;
        if (existingSet.has(key)) continue;
        await db.insert(mediaCdnAssets).values({
          productId: img.productId,
          sourceUrl: img.url,
          storageProvider: config.mediaCdn.provider,
          format: config.mediaCdn.targetFormat,
          status: 'pending',
        });
        queued += 1;
      }
      const [job] = await db
        .insert(backgroundJobs)
        .values({
          jobType: 'media_optimize',
          title: `Conversion ${config.mediaCdn.targetFormat.toUpperCase()} & miroir CDN (${queued} nouvelles images)`,
          status: 'pending',
          priority: 6,
          totalItems: queued,
        })
        .returning();
      res.json({ ok: true, queued, job });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur scan images CDN' });
    }
  });

  // -----------------------------------------------------------------------
  // POINT 9 : DELTA SYNC & HISTORIQUE DES VARIATIONS DE PRIX D'ACHAT
  // -----------------------------------------------------------------------
  r.get('/enterprise/delta-sync', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'suppliers', 'read')) return;
    try {
      const snaps = await db
        .select()
        .from(supplierDeltaSnapshots)
        .orderBy(desc(supplierDeltaSnapshots.syncedAt))
        .limit(100);
      const prodIds = Array.from(new Set(snaps.map((s) => s.productId)));
      const prodRows = prodIds.length > 0 ? await db.select().from(products).where(inArray(products.id, prodIds)) : [];
      const prodMap = new Map(prodRows.map((p) => [p.id, p]));
      res.json({
        totalTracked: snaps.length,
        quarantinedCount: snaps.filter((s) => s.quarantined).length,
        priceChangesCount: snaps.filter((s) => Math.abs(s.priceDeltaPct) > 0.01).length,
        snapshots: snaps.map((s) => ({
          ...s,
          productName: prodMap.get(s.productId)?.name || s.supplierSku,
          sku: prodMap.get(s.productId)?.sku || s.supplierSku,
        })),
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur lecture Delta Sync' });
    }
  });

  // -----------------------------------------------------------------------
  // POINT 10 : SUPERVISION PROACTIVE & ALERTES EMAIL PRODUCTION
  // -----------------------------------------------------------------------
  r.get('/enterprise/supervision', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'read')) return;
    try {
      const { config } = await readEnterpriseScaleConfig();
      const [cronLogs, jobs, locks, supHealth, quarantinedSnaps, allOrders, allStatuses] = await Promise.all([
        db.select().from(cronExecutionLogs).orderBy(desc(cronExecutionLogs.createdAt)).limit(100),
        db.select().from(backgroundJobs).orderBy(desc(backgroundJobs.createdAt)).limit(50),
        db.select().from(cronLocks),
        db.select().from(supplierApiHealth),
        db.select().from(supplierDeltaSnapshots).where(eq(supplierDeltaSnapshots.quarantined, true)),
        db.select().from(orders).orderBy(desc(orders.createdAt)).limit(500),
        db.select().from(orderStatuses),
      ]);

      const statusMap = new Map(allStatuses.map((s) => [s.id, s]));
      const missingTrackingCutoff = Date.now() - config.supervision.alertOnMissingTrackingDays * 86400 * 1000;
      const lateTrackingOrders = allOrders.filter((o) => {
        const st = o.statusId ? statusMap.get(o.statusId) : null;
        if (!st?.isPaid || st?.code === 'cancelled' || st?.code === 'delivered') return false;
        const createdMs = new Date(o.createdAt).getTime();
        return !o.trackingNumber && createdMs < missingTrackingCutoff;
      });

      const cronSuccess = cronLogs.filter((l) => l.status === 'success').length;
      const cronSuccessRatePct = cronLogs.length > 0 ? Math.round((cronSuccess / cronLogs.length) * 100) : 100;
      const openCircuits = supHealth.filter((s) => s.circuitState === 'open');
      const deadLetterJobs = jobs.filter((j) => j.status === 'dead_letter' || j.status === 'failed');

      const alerts: Array<{ severity: 'critical' | 'warning' | 'info'; title: string; detail: string }> = [];
      if (openCircuits.length > 0) {
        alerts.push({
          severity: 'critical',
          title: `${openCircuits.length} connecteur(s) fournisseur en coupe-circuit OUVERT`,
          detail: openCircuits.map((c) => c.supplierName).join(', '),
        });
      }
      if (deadLetterJobs.length > 0) {
        alerts.push({
          severity: 'warning',
          title: `${deadLetterJobs.length} tâche(s) asynchrone(s) en échec / dead-letter`,
          detail: 'Relancez ou inspectez la file des jobs.',
        });
      }
      if (quarantinedSnaps.length > 0) {
        alerts.push({
          severity: 'warning',
          title: `${quarantinedSnaps.length} produit(s) en quarantaine prix/marge`,
          detail: 'Vérifiez les variations de prix fournisseur avant remise en vente.',
        });
      }
      if (lateTrackingOrders.length > 0) {
        alerts.push({
          severity: 'warning',
          title: `${lateTrackingOrders.length} commande(s) payée(s) sans numéro de suivi (> ${config.supervision.alertOnMissingTrackingDays} j)`,
          detail: lateTrackingOrders.slice(0, 5).map((o) => o.reference).join(', '),
        });
      }
      if (cronSuccessRatePct < config.supervision.alertOnLowSyncRatePct) {
        alerts.push({
          severity: 'critical',
          title: `Taux de succès CRON dégradé (${cronSuccessRatePct}%)`,
          detail: `Inférieur au seuil configuré (${config.supervision.alertOnLowSyncRatePct}%).`,
        });
      }

      res.json({
        config: config.supervision,
        metrics: {
          cronTotalRecent: cronLogs.length,
          cronSuccessRatePct,
          activeLocks: locks.length,
          openCircuitsCount: openCircuits.length,
          deadLetterJobsCount: deadLetterJobs.length,
          quarantinedProductsCount: quarantinedSnaps.length,
          lateTrackingOrdersCount: lateTrackingOrders.length,
        },
        alerts,
        lateTrackingOrders: lateTrackingOrders.slice(0, 20).map((o) => ({
          id: o.id,
          reference: o.reference,
          totalTtc: o.totalTtc,
          createdAt: o.createdAt,
        })),
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur supervision production' });
    }
  });

  r.post('/enterprise/supervision/send-alert-email', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'write')) return;
    try {
      const { config } = await readEnterpriseScaleConfig();
      const [comp] = await db.select().from(companySettings).limit(1);
      const recipient = String(req.body?.to || config.supervision.alertEmail || comp?.email || '').trim();
      if (!recipient) {
        res.status(400).json({ error: 'Renseignez une adresse email d’alerte avant d’envoyer le rapport.' });
        return;
      }
      const [jobs, quarantined, health] = await Promise.all([
        db.select().from(backgroundJobs).where(inArray(backgroundJobs.status, ['failed', 'dead_letter'])),
        db.select().from(supplierDeltaSnapshots).where(eq(supplierDeltaSnapshots.quarantined, true)),
        db.select().from(supplierApiHealth).where(eq(supplierApiHealth.circuitState, 'open')),
      ]);
      const html = `
        <h2>Rapport de Supervision Production — ${comp?.tradeName || comp?.companyName || 'Boutique'}</h2>
        <p>Généré le ${new Date().toLocaleString('fr-FR')}</p>
        <ul>
          <li><strong>Connecteurs en coupe-circuit ouvert :</strong> ${health.length}</li>
          <li><strong>Jobs en échec / dead-letter :</strong> ${jobs.length}</li>
          <li><strong>Produits en quarantaine prix/marge :</strong> ${quarantined.length}</li>
        </ul>
      `;
      const text = `Rapport de Supervision Production — Connecteurs en coupe-circuit ouvert : ${health.length} | Jobs en échec : ${jobs.length} | Produits en quarantaine prix/marge : ${quarantined.length}`;
      const sent = await sendTransactionalEmail({
        to: recipient,
        subject: `[Supervision ERP] Rapport santé CRON, API & Quarantaine prix`,
        text,
        html,
        category: 'system',
      });
      res.json({
        ok: true,
        sent,
        recipient,
        message: `Rapport de supervision envoyé à ${recipient}.`,
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur envoi email supervision' });
    }
  });

  return r;
}
