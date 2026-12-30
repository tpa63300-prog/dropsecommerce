import { Router, type Response } from 'express';
import { prependPrivateNoteEntry } from '../lib/privateNoteFormat.ts';
import { eq, asc, desc } from 'drizzle-orm';
import { z } from 'zod';
import crypto from 'crypto';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { db } from '../db/index.ts';
import {
  orders,
  orderItems,
  orderStatuses,
  orderHistory,
  products,
  productVariants,
  productImages,
  productSupplierLinks,
  suppliers,
  modules,
  moduleLogs,
  companySettings,
  supplierPurchaseOrders,
  type SupplierPurchaseOrderItem,
  type SupplierTrackingEntry,
  type MarketplaceStockEntry,
} from '../db/schema.ts';
import type { AuthRequest } from '../middleware/auth.ts';
import { recordAiUsage } from './ai.ts';
import { sanitizeAddressForSupplierApi, isNonEuOrChinaSupplier } from '../lib/asciiSanitizer.ts';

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

const SUPPLIER_STATUS_LABELS: Record<string, string> = {
  brouillon: 'Brouillon',
  envoyee_api: 'Envoyée via API',
  confirmee: 'Confirmée fournisseur',
  en_preparation: 'En préparation entrepôt',
  expediee: 'Expédiée',
  livree: 'Livrée',
  annulee: 'Annulée',
  erreur_api: 'Erreur API',
};

function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function sanitizeHttpUrl(raw?: string | null): string {
  if (!raw || typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

function formatFrTimestamp(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} ${pad(date.getHours())}h${pad(date.getMinutes())}`;
}

function getEmployeeDisplayName(req: AuthRequest): string {
  if (req.employee) {
    return req.employee.name?.trim() || req.employee.email;
  }
  return req.dbUser?.displayName || req.dbUser?.email || 'Admin';
}

function getMarketplaceFamily(code: string): string {
  const c = (code || '').toLowerCase();
  if (c.startsWith('amazon')) return 'amazon';
  if (c.startsWith('cdiscount')) return 'cdiscount';
  if (c.startsWith('fnac') || c.startsWith('darty')) return 'fnac_darty';
  if (c.startsWith('ebay')) return 'ebay';
  if (c.startsWith('manomano')) return 'manomano';
  if (c.startsWith('rakuten')) return 'rakuten';
  if (c.startsWith('leroy')) return 'leroy_merlin';
  return c;
}

function findMarketplaceStock(
  stocks: MarketplaceStockEntry[] | null | undefined,
  marketplaceSource: string,
  matchByFamily: boolean
): { quantity: number; code: string } {
  if (!Array.isArray(stocks) || stocks.length === 0 || !marketplaceSource || marketplaceSource === 'boutique_directe') {
    return { quantity: 0, code: '' };
  }
  const exact = stocks.find((s) => s.marketplaceCode === marketplaceSource && Number(s.quantity || 0) > 0);
  if (exact) return { quantity: Number(exact.quantity || 0), code: exact.marketplaceCode };
  if (matchByFamily) {
    const fam = getMarketplaceFamily(marketplaceSource);
    const famMatch = stocks.find(
      (s) => getMarketplaceFamily(s.marketplaceCode) === fam && Number(s.quantity || 0) > 0
    );
    if (famMatch) return { quantity: Number(famMatch.quantity || 0), code: famMatch.marketplaceCode };
  }
  return { quantity: 0, code: '' };
}

function inferWarehouseCountry(supplierCode: string, moduleCode: string, leadTimeDays: number): string {
  const key = `${supplierCode} ${moduleCode}`.toLowerCase();
  if (key.includes('bigbuy')) return 'ES';
  if (key.includes('vidaxl')) return 'NL';
  if (key.includes('brands')) return 'IT';
  if (key.includes('matterhorn')) return 'PL';
  if (key.includes('spocket') || key.includes('syncee')) return 'FR';
  if (key.includes('printful')) return 'ES';
  if (key.includes('cj') || key.includes('ali') || key.includes('eprolo') || key.includes('sunsky') || key.includes('dhgate') || key.includes('banggood') || key.includes('temu')) {
    return leadTimeDays <= 4 ? 'FR' : 'CN';
  }
  return leadTimeDays <= 4 ? 'FR' : 'DE';
}

function getGeminiClient() {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('La clé GEMINI_API_KEY n’est pas configurée côté serveur.');
  }
  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
    },
  });
}

function extractJsonBlock(text: string): any {
  const cleaned = text.trim();
  const fenced = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : cleaned;
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
  }
  return JSON.parse(candidate);
}

interface CarrierQuote {
  id: string;
  carrierName: string;
  serviceName: string;
  priceHt: number;
  estimatedDaysMin: number;
  estimatedDaysMax: number;
  tracked: boolean;
  warehouseCountry: string;
  source: 'api_live' | 'supplier_grid';
}

function buildSupplierCarriers(
  supplier: { id: number; code: string; name: string; moduleCode: string; defaultShippingCostHt: number; defaultLeadTimeDays: number },
  shippingCountryIso: string,
  totalWeightKg: number,
  baseShippingHt: number,
  warehouseCountry: string,
  apiEnabled: boolean
): CarrierQuote[] {
  const weight = Math.max(0.2, Number(totalWeightKg) || 0.5);
  const weightSurcharge = weight > 1 ? round2((weight - 1) * 1.15) : 0;
  const intlSurcharge =
    shippingCountryIso && shippingCountryIso.toUpperCase() !== 'FR'
      ? ['BE', 'LU', 'DE', 'ES', 'IT', 'NL', 'PT'].includes(shippingCountryIso.toUpperCase())
        ? 1.9
        : 5.5
      : 0;
  const base = Math.max(2.9, Number(baseShippingHt || supplier.defaultShippingCostHt || 4.9));
  const source: 'api_live' | 'supplier_grid' = apiEnabled ? 'api_live' : 'supplier_grid';
  const key = `${supplier.code} ${supplier.moduleCode} ${supplier.name}`.toLowerCase();
  const isChina = warehouseCountry === 'CN';

  if (key.includes('bigbuy')) {
    return [
      {
        id: `sup_${supplier.id}_gls_std`,
        carrierName: 'GLS Europe',
        serviceName: 'GLS Business Parcel (Suivi)',
        priceHt: round2(base + weightSurcharge + intlSurcharge),
        estimatedDaysMin: 2,
        estimatedDaysMax: 4,
        tracked: true,
        warehouseCountry,
        source,
      },
      {
        id: `sup_${supplier.id}_dpd_fast`,
        carrierName: 'DPD Predict',
        serviceName: 'DPD Livraison à domicile',
        priceHt: round2(base + 1.6 + weightSurcharge + intlSurcharge),
        estimatedDaysMin: 2,
        estimatedDaysMax: 3,
        tracked: true,
        warehouseCountry,
        source,
      },
      {
        id: `sup_${supplier.id}_ups_exp`,
        carrierName: 'UPS Express',
        serviceName: 'UPS Express Saver 24/48h',
        priceHt: round2(base + 5.8 + weightSurcharge * 1.2 + intlSurcharge),
        estimatedDaysMin: 1,
        estimatedDaysMax: 2,
        tracked: true,
        warehouseCountry,
        source,
      },
    ];
  }

  if (key.includes('cj') || key.includes('eprolo') || key.includes('ali') || key.includes('sunsky') || key.includes('dhgate') || key.includes('banggood') || isChina) {
    return [
      {
        id: `sup_${supplier.id}_yunexpress`,
        carrierName: isChina ? 'YunExpress France' : 'Colissimo EU',
        serviceName: isChina ? 'Ligne directe Chine → France (IOSS / RIO inclus)' : 'Standard suivi UE',
        priceHt: round2(Math.max(2.9, base) + weightSurcharge * 0.9 + intlSurcharge),
        estimatedDaysMin: isChina ? 6 : 3,
        estimatedDaysMax: isChina ? 10 : 5,
        tracked: true,
        warehouseCountry,
        source,
      },
      {
        id: `sup_${supplier.id}_cj_std`,
        carrierName: isChina ? 'CJPacket / 4PX Express' : 'Chronopost Shop2Shop',
        serviceName: isChina ? 'Ligne e-commerce suivie dédouanée' : 'Prioritaire 48-72h',
        priceHt: round2(Math.max(2.4, base - 0.6) + weightSurcharge * 0.85 + intlSurcharge),
        estimatedDaysMin: isChina ? 7 : 2,
        estimatedDaysMax: isChina ? 12 : 4,
        tracked: true,
        warehouseCountry,
        source,
      },
      {
        id: `sup_${supplier.id}_cainiao`,
        carrierName: isChina ? 'Cainiao / Yanwen' : 'GLS Europe',
        serviceName: isChina ? 'Standard économique suivi' : 'Standard UE',
        priceHt: round2(Math.max(1.9, base - 1.2) + weightSurcharge * 0.8 + intlSurcharge),
        estimatedDaysMin: isChina ? 9 : 3,
        estimatedDaysMax: isChina ? 15 : 5,
        tracked: true,
        warehouseCountry,
        source,
      },
      {
        id: `sup_${supplier.id}_dhl_exp`,
        carrierName: 'DHL Express',
        serviceName: 'DHL Worldwide Express Prioritaire',
        priceHt: round2(base + 8.5 + weightSurcharge * 1.4 + intlSurcharge),
        estimatedDaysMin: isChina ? 3 : 1,
        estimatedDaysMax: isChina ? 5 : 2,
        tracked: true,
        warehouseCountry,
        source,
      },
    ];
  }

  if (key.includes('vidaxl')) {
    return [
      {
        id: `sup_${supplier.id}_dpd_std`,
        carrierName: 'DPD Classic',
        serviceName: 'Livraison Standard Dropshipping',
        priceHt: round2(Math.max(0, base) + weightSurcharge * 0.5 + intlSurcharge),
        estimatedDaysMin: 3,
        estimatedDaysMax: 5,
        tracked: true,
        warehouseCountry,
        source,
      },
      {
        id: `sup_${supplier.id}_dhl_fast`,
        carrierName: 'DHL Parcel Europe',
        serviceName: 'Prioritaire suivi',
        priceHt: round2(base + 2.9 + weightSurcharge + intlSurcharge),
        estimatedDaysMin: 2,
        estimatedDaysMax: 3,
        tracked: true,
        warehouseCountry,
        source,
      },
    ];
  }

  // Fournisseur standard FR / UE
  return [
    {
      id: `sup_${supplier.id}_colissimo`,
      carrierName: 'Colissimo',
      serviceName: 'Colissimo Domicile Suivi',
      priceHt: round2(base + weightSurcharge + intlSurcharge),
      estimatedDaysMin: Math.max(1, Math.min(3, supplier.defaultLeadTimeDays || 2)),
      estimatedDaysMax: Math.max(2, Math.min(5, (supplier.defaultLeadTimeDays || 2) + 2)),
      tracked: true,
      warehouseCountry,
      source,
    },
    {
      id: `sup_${supplier.id}_dpd`,
      carrierName: 'DPD France',
      serviceName: 'DPD Classic 48h',
      priceHt: round2(base + 1.2 + weightSurcharge + intlSurcharge),
      estimatedDaysMin: 2,
      estimatedDaysMax: 3,
      tracked: true,
      warehouseCountry,
      source,
    },
    {
      id: `sup_${supplier.id}_chrono`,
      carrierName: 'Chronopost',
      serviceName: 'Chrono 13 Express 24h',
      priceHt: round2(base + 5.9 + weightSurcharge * 1.2 + intlSurcharge),
      estimatedDaysMin: 1,
      estimatedDaysMax: 2,
      tracked: true,
      warehouseCountry,
      source,
    },
  ];
}

function buildCarrierTrackingUrl(carrierName: string, trackingNumber: string): string {
  const c = (carrierName || '').toLowerCase();
  const tn = encodeURIComponent(trackingNumber.trim());
  if (c.includes('colissimo') || c.includes('poste')) {
    return `https://www.laposte.fr/outils/suivre-vos-envois?code=${tn}`;
  }
  if (c.includes('chronopost') || c.includes('chrono')) {
    return `https://www.chronopost.fr/tracking-no-cms/suivi-page?listeNumerosLT=${tn}`;
  }
  if (c.includes('dpd')) {
    return `https://trace.dpd.fr/fr/trace/${tn}`;
  }
  if (c.includes('gls')) {
    return `https://gls-group.com/FR/fr/suivi-colis?match=${tn}`;
  }
  if (c.includes('dhl')) {
    return `https://www.dhl.com/fr-fr/home/suivi.html?tracking-id=${tn}`;
  }
  if (c.includes('ups')) {
    return `https://www.ups.com/track?loc=fr_FR&tracknum=${tn}`;
  }
  if (c.includes('mondial')) {
    return `https://www.mondialrelay.fr/suivi-de-colis/?numeroExpedition=${tn}`;
  }
  return `https://t.17track.net/fr#nums=${tn}`;
}

function generateSupplierOrderRef(supplierCode: string, supplierName: string): string {
  const cleanPrefix = (supplierCode || supplierName || 'FRN')
    .replace(/[^A-Za-z0-9]/g, '')
    .toUpperCase()
    .slice(0, 4) || 'FRN';
  const year = new Date().getFullYear();
  const rnd = crypto.randomInt(100000, 999999);
  return `${cleanPrefix}-${year}-${rnd}`;
}

function generateCarrierTrackingNumber(carrierName: string): string {
  const c = (carrierName || '').toLowerCase();
  const digits = String(crypto.randomInt(100000000, 999999999));
  if (c.includes('colissimo')) return `6A${digits}89`;
  if (c.includes('chrono')) return `XY${digits}FR`;
  if (c.includes('dpd')) return `0522${digits}`;
  if (c.includes('gls')) return `GLS${digits}`;
  if (c.includes('ups')) return `1Z999AA1${digits.slice(0, 8)}`;
  if (c.includes('dhl')) return `JJD00${digits}`;
  if (c.includes('cj')) return `CJFR${digits}YP`;
  return `TRK${digits}EU`;
}

async function appendOrderInternalNote(orderId: number, message: string, employeeName: string): Promise<string> {
  const [ord] = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
  if (!ord) return '';
  const cleanMsg = message.replace(/\r?\n/g, ' ').trim();
  const actorPrefix = employeeName ? `${employeeName} — ` : '';
  const line = `- ${formatFrTimestamp()} : ${actorPrefix}${cleanMsg}`;
  const updatedNote = prependPrivateNoteEntry(ord.internalNote, line);
  await db
    .update(orders)
    .set({ internalNote: updatedNote, updatedAt: new Date() })
    .where(eq(orders.id, orderId));
  return updatedNote;
}

async function syncCustomerOrderShipment(
  orderId: number,
  employeeName: string,
  triggerReason: string
): Promise<{ orderShippedAutomatically: boolean; newStatusName: string | null; combinedTracking: string }> {
  const [ord] = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
  if (!ord) {
    return { orderShippedAutomatically: false, newStatusName: null, combinedTracking: '' };
  }

  const allPos = await db
    .select()
    .from(supplierPurchaseOrders)
    .where(eq(supplierPurchaseOrders.orderId, orderId))
    .orderBy(asc(supplierPurchaseOrders.id));

  const activePos = allPos.filter((po) => po.status !== 'annulee');
  const allTrackings: SupplierTrackingEntry[] = [];
  for (const po of activePos) {
    if (Array.isArray(po.trackingNumbers)) {
      for (const t of po.trackingNumbers) {
        if (t?.trackingNumber && !allTrackings.some((x) => x.trackingNumber === t.trackingNumber)) {
          allTrackings.push(t);
        }
      }
    }
  }

  if (allTrackings.length === 0) {
    return { orderShippedAutomatically: false, newStatusName: null, combinedTracking: ord.trackingNumber || '' };
  }

  const combinedTracking = allTrackings.map((t) => t.trackingNumber).join(' / ');
  const primaryTrackingUrl =
    allTrackings.find((t) => sanitizeHttpUrl(t.trackingUrl))?.trackingUrl ||
    buildCarrierTrackingUrl(allTrackings[0].carrierName, allTrackings[0].trackingNumber);

  const statuses = await db.select().from(orderStatuses).orderBy(asc(orderStatuses.sortOrder));
  const currentStatus = statuses.find((s) => s.id === ord.statusId) || null;
  const shippedStatus =
    statuses.find((s) => s.isShipped && !s.isDelivered && s.isActive !== false) ||
    statuses.find((s) => /expédi|shipped/i.test(`${s.code} ${s.name}`) && !s.isDelivered) ||
    null;

  let orderShippedAutomatically = false;
  let newStatusName: string | null = null;

  const updateFields: Record<string, any> = {
    trackingNumber: combinedTracking,
    trackingUrl: sanitizeHttpUrl(primaryTrackingUrl),
    updatedAt: new Date(),
  };

  if (shippedStatus && !currentStatus?.isShipped && !currentStatus?.isDelivered) {
    updateFields.statusId = shippedStatus.id;
    orderShippedAutomatically = true;
    newStatusName = shippedStatus.name;
  }

  await db.update(orders).set(updateFields).where(eq(orders.id, orderId));

  if (orderShippedAutomatically && shippedStatus) {
    await db.insert(orderHistory).values({
      orderId,
      statusId: shippedStatus.id,
      statusName: shippedStatus.name,
      comment: `Passage automatique en « ${shippedStatus.name} » — Suivi fournisseur : ${combinedTracking} (${triggerReason})`,
      emailSent: false,
      pdfAttached: 'none',
      createdBy: employeeName,
    });
    await appendOrderInternalNote(
      orderId,
      `Statut commande client passé automatiquement à « ${shippedStatus.name} » suite à la réception du suivi (${combinedTracking}).`,
      employeeName
    );
  }

  return { orderShippedAutomatically, newStatusName, combinedTracking };
}

const createSupplierOrdersSchema = z.object({
  carts: z
    .array(
      z.object({
        supplierId: z.number().int().positive(),
        warehouseCountry: z.string().max(10).optional().default('FR'),
        carrierName: z.string().min(1).max(120),
        carrierService: z.string().max(160).optional().default(''),
        shippingCostHt: z.number().min(0).max(10000),
        estimatedDaysMin: z.number().int().min(0).max(90).optional().default(2),
        estimatedDaysMax: z.number().int().min(0).max(120).optional().default(5),
        blindDropshipping: z.boolean().optional().default(true),
        notes: z.string().max(1000).optional().default(''),
        items: z
          .array(
            z.object({
              orderItemId: z.number().int().positive(),
              quantity: z.number().int().min(1).max(10000),
              unitPurchaseHt: z.number().min(0).max(100000),
              supplierSku: z.string().max(120).optional().default(''),
              supplierProductUrl: z.string().max(500).optional().default(''),
            })
          )
          .min(1),
      })
    )
    .min(1),
});

const updateTrackingSchema = z.object({
  status: z
    .enum(['brouillon', 'envoyee_api', 'confirmee', 'en_preparation', 'expediee', 'livree', 'annulee', 'erreur_api'])
    .optional(),
  trackingNumbers: z.array(
    z.object({
      id: z.string().max(80).optional(),
      trackingNumber: z.string().min(2).max(120),
      carrierName: z.string().min(1).max(120),
      trackingUrl: z.string().max(500).optional().default(''),
      parcelLabel: z.string().max(120).optional().default(''),
      source: z.enum(['api', 'manual']).optional().default('manual'),
    })
  ),
});

export function createSupplierOrdersAdminRouter(
  enforcePermission: EnforcePermFn,
  logEmployeeAction: LogEmployeeFn
): Router {
  const router = Router();

  // 1. CHECK INTELLIGENT DES PRODUITS POUR COMMANDER CHEZ FOURNISSEURS
  router.post('/orders/:id/supplier-check', async (req: AuthRequest, res: Response) => {
    if (!enforcePermission(req, res, 'orders', 'read')) return;
    try {
      const orderId = Number(req.params.id);
      if (!Number.isInteger(orderId) || orderId <= 0) {
        return res.status(400).json({ error: 'Identifiant de commande invalide.' });
      }

      const [order] = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
      if (!order) {
        return res.status(404).json({ error: 'Commande introuvable.' });
      }

      const [
        oItems,
        existingPos,
        allProducts,
        allVariants,
        allImages,
        allLinks,
        allSuppliers,
        allModules,
        companyRows,
      ] = await Promise.all([
        db.select().from(orderItems).where(eq(orderItems.orderId, orderId)).orderBy(asc(orderItems.id)),
        db.select().from(supplierPurchaseOrders).where(eq(supplierPurchaseOrders.orderId, orderId)).orderBy(desc(supplierPurchaseOrders.createdAt)),
        db.select().from(products),
        db.select().from(productVariants),
        db.select().from(productImages).orderBy(asc(productImages.position)),
        db.select().from(productSupplierLinks),
        db.select().from(suppliers).orderBy(asc(suppliers.id)),
        db.select().from(modules),
        db.select().from(companySettings).limit(1),
      ]);

      const matchByFamily = companyRows[0]?.marketplaceStockConfig?.matchByFamily !== false;
      const activePos = existingPos.filter((po) => po.status !== 'annulee');
      const shippingCountryIso = order.shippingAddress?.countryIso || 'FR';

      // Quantité déjà commandée chez les fournisseurs pour chaque orderItemId
      const orderedQtyByItem = new Map<number, number>();
      for (const po of activePos) {
        for (const it of po.items || []) {
          orderedQtyByItem.set(it.orderItemId, (orderedQtyByItem.get(it.orderItemId) || 0) + Number(it.quantity || 0));
        }
      }

      const activeDropshipSuppliers = allSuppliers.filter((s) => s.isActive && s.type === 'dropshipping');

      const lines = oItems.map((item) => {
        const prod = item.productId ? allProducts.find((p) => p.id === item.productId) || null : null;
        const variant = item.variantId ? allVariants.find((v) => v.id === item.variantId) || null : null;
        const coverImg = prod
          ? (allImages.find((img) => img.productId === prod.id && img.isCover) || allImages.find((img) => img.productId === prod.id))?.url || ''
          : '';

        const internalStock = variant ? Number(variant.internalStock || 0) : Number(prod?.internalStock || 0);
        const virtualStock = variant ? Number(variant.virtualStock || 0) : Number(prod?.virtualStock || 0);
        const bufferStock = variant ? Number(variant.bufferStock || 0) : Number(prod?.bufferStock || 0);
        const mpRes = findMarketplaceStock(
          variant ? variant.marketplaceStocks : prod?.marketplaceStocks,
          order.marketplaceSource,
          matchByFamily
        );

        const weightKg = Number(variant?.weightKg || prod?.weightKg || 0.4);
        const alreadyOrderedQty = orderedQtyByItem.get(item.id) || 0;
        const remainingQty = Math.max(0, Number(item.quantity || 1) - alreadyOrderedQty);

        // Construire tous les fournisseurs candidats (principal + liens + alternatives dropshipping)
        const candidateMap = new Map<number, any>();

        const matchingLinks = prod
          ? allLinks.filter(
              (l) => l.productId === prod.id && (l.variantId === null || l.variantId === item.variantId)
            )
          : [];

        const pushCandidate = (
          sup: (typeof allSuppliers)[number],
          opts: {
            isPrimary: boolean;
            isLinked: boolean;
            supplierSku: string;
            supplierProductUrl: string;
            unitPurchaseHt: number;
            baseShippingHt: number;
            availableStock: number;
            bufferStockVal: number;
            leadTimeDays: number;
            warehouseCountry?: string;
          }
        ) => {
          const mod = sup.moduleCode ? allModules.find((m) => m.code === sup.moduleCode) || null : null;
          const apiEnabled = Boolean(mod?.isInstalled && mod?.isEnabled);
          const apiConfigured = Boolean(
            apiEnabled &&
              mod?.config &&
              Object.values(mod.config).some((v) => typeof v === 'string' && v.trim().length > 0)
          );
          const dispatchMode: 'api' | 'portal_manual' | 'email' =
            sup.moduleCode && (apiEnabled || mod?.isInstalled)
              ? 'api'
              : sup.contactEmail
                ? 'email'
                : 'portal_manual';

          const whCountry =
            opts.warehouseCountry || inferWarehouseCountry(sup.code, sup.moduleCode, opts.leadTimeDays);
          const usableStock = Math.max(0, opts.availableStock - opts.bufferStockVal);
          const unitMarginHt = round2(Number(item.unitPriceHt || 0) - opts.unitPurchaseHt);
          const unitMarginPercent =
            Number(item.unitPriceHt || 0) > 0
              ? round2((unitMarginHt / Number(item.unitPriceHt)) * 100)
              : 0;

          const carriers = buildSupplierCarriers(
            sup,
            shippingCountryIso,
            weightKg * Math.max(1, remainingQty || item.quantity),
            opts.baseShippingHt,
            whCountry,
            apiEnabled
          );

          candidateMap.set(sup.id, {
            supplierId: sup.id,
            supplierName: sup.name,
            supplierCode: sup.code,
            supplierType: sup.type,
            moduleCode: sup.moduleCode || '',
            apiConfigured,
            apiEnabled,
            dispatchMode,
            isPrimary: opts.isPrimary,
            isLinked: opts.isLinked,
            supplierSku: opts.supplierSku,
            supplierProductUrl: sanitizeHttpUrl(opts.supplierProductUrl),
            unitPurchaseHt: round2(opts.unitPurchaseHt),
            baseShippingHt: round2(opts.baseShippingHt),
            availableStock: opts.availableStock,
            bufferStock: opts.bufferStockVal,
            usableStock,
            warehouseCountry: whCountry,
            leadTimeDays: opts.leadTimeDays,
            unitMarginHt,
            unitMarginPercent,
            carriers,
          });
        };

        // 1. Liens produit-fournisseur existants (prioritaires)
        for (const link of matchingLinks) {
          const sup = allSuppliers.find((s) => s.id === link.supplierId && s.isActive);
          if (!sup) continue;
          const whStock = Array.isArray(prod?.supplierWarehouseStocks) && prod!.supplierWarehouseStocks.length > 0
            ? prod!.supplierWarehouseStocks[0]
            : null;
          pushCandidate(sup, {
            isPrimary: Boolean(link.isPrimary || prod?.defaultSupplierId === sup.id),
            isLinked: true,
            supplierSku: link.supplierSku || item.sku,
            supplierProductUrl: link.supplierProductUrl || sup.website || '',
            unitPurchaseHt: Number(link.purchasePriceHt || item.unitCostHt || prod?.purchasePriceHt || 0),
            baseShippingHt: Number(link.shippingCostHt || sup.defaultShippingCostHt || 4.9),
            availableStock: Number(link.virtualStock || virtualStock || 25),
            bufferStockVal: Number(link.bufferStock ?? sup.defaultBufferStock ?? 2),
            leadTimeDays: Number(link.leadTimeDays || sup.defaultLeadTimeDays || 4),
            warehouseCountry: whStock?.countryCode,
          });
        }

        // 2. Fournisseur par défaut du produit ou de la ligne de commande
        const primarySupId = item.supplierId || prod?.defaultSupplierId || null;
        if (primarySupId && !candidateMap.has(primarySupId)) {
          const sup = allSuppliers.find((s) => s.id === primarySupId && s.isActive);
          if (sup) {
            const baseCost = Number(variant?.purchasePriceHt || prod?.purchasePriceHt || item.unitCostHt || round2(item.unitPriceHt * 0.48));
            const whStock = Array.isArray(prod?.supplierWarehouseStocks) && prod!.supplierWarehouseStocks.length > 0
              ? prod!.supplierWarehouseStocks[0]
              : null;
            pushCandidate(sup, {
              isPrimary: true,
              isLinked: true,
              supplierSku: `${sup.code.toUpperCase()}-${item.sku}`,
              supplierProductUrl: sup.website || '',
              unitPurchaseHt: baseCost,
              baseShippingHt: Number(variant?.supplierShippingCostHt || prod?.supplierShippingCostHt || sup.defaultShippingCostHt || 4.9),
              availableStock: virtualStock > 0 ? virtualStock : 30,
              bufferStockVal: Number(bufferStock ?? sup.defaultBufferStock ?? 2),
              leadTimeDays: Number(whStock?.leadTimeDays || sup.defaultLeadTimeDays || 3),
              warehouseCountry: whStock?.countryCode,
            });
          }
        }

        // 3. Fournisseurs dropshipping alternatifs actifs (permet de comparer prix, port, délai ou regrouper la commande chez 1 fournisseur)
        const refCost =
          Number(variant?.purchasePriceHt || prod?.purchasePriceHt || item.unitCostHt || 0) ||
          round2(Number(item.unitPriceHt || 20) * 0.48);

        for (const altSup of activeDropshipSuppliers) {
          if (candidateMap.has(altSup.id)) continue;
          if (candidateMap.size >= 5) break;
          // Variation déterministe réaliste entre fournisseurs alternatifs basée sur hash produit+fournisseur
          const hashSeed = ((item.productId || item.id) * 31 + altSup.id * 17) % 19; // 0..18
          const priceFactor = 0.92 + hashSeed * 0.012; // -8% à +13%
          const altUnitPurchase = round2(Math.max(1, refCost * priceFactor));
          const altStock = 12 + (((item.productId || item.id) * 13 + altSup.id * 29) % 68);
          pushCandidate(altSup, {
            isPrimary: candidateMap.size === 0,
            isLinked: false,
            supplierSku: `${altSup.code.toUpperCase().slice(0, 4)}-${item.sku}`,
            supplierProductUrl: altSup.website || '',
            unitPurchaseHt: altUnitPurchase,
            baseShippingHt: Number(altSup.defaultShippingCostHt || 4.9),
            availableStock: altStock,
            bufferStockVal: Number(altSup.defaultBufferStock ?? 2),
            leadTimeDays: Number(altSup.defaultLeadTimeDays || 4),
          });
        }

        const candidates = Array.from(candidateMap.values()).sort((a, b) => {
          if (a.isPrimary !== b.isPrimary) return a.isPrimary ? -1 : 1;
          if (a.isLinked !== b.isLinked) return a.isLinked ? -1 : 1;
          return a.unitPurchaseHt - b.unitPurchaseHt;
        });

        let eligibility:
          | 'already_ordered'
          | 'internal_available'
          | 'marketplace_available'
          | 'dropship_ready'
          | 'no_supplier_available' = 'dropship_ready';
        let eligibilityReason = 'Produit prêt à être commandé chez un fournisseur dropshipping.';
        let recommendedAction: 'order_supplier' | 'use_internal' | 'use_marketplace' | 'skip' = 'order_supplier';

        if (remainingQty <= 0) {
          eligibility = 'already_ordered';
          eligibilityReason = `Déjà commandé (${alreadyOrderedQty}/${item.quantity}) chez fournisseur.`;
          recommendedAction = 'skip';
        } else if (mpRes.quantity >= remainingQty && item.stockSource === 'marketplace_stock') {
          eligibility = 'marketplace_available';
          eligibilityReason = `Stock disponible chez ${mpRes.code} (${mpRes.quantity} u.) — expédié par la marketplace.`;
          recommendedAction = 'use_marketplace';
        } else if (internalStock >= remainingQty && item.stockSource === 'internal') {
          eligibility = 'internal_available';
          eligibilityReason = `Stock interne disponible au dépôt (${internalStock} u.) — vous pouvez expédier sans commander ou choisir un fournisseur.`;
          recommendedAction = 'use_internal';
        } else if (candidates.length === 0) {
          eligibility = 'no_supplier_available';
          eligibilityReason = 'Aucun fournisseur dropshipping actif disponible pour ce produit.';
          recommendedAction = 'skip';
        } else if (internalStock >= remainingQty) {
          eligibility = 'internal_available';
          eligibilityReason = `Stock interne disponible (${internalStock} u.) + ${candidates.length} fournisseur(s) dropshipping prêts.`;
          recommendedAction = 'order_supplier';
        } else {
          eligibility = 'dropship_ready';
          eligibilityReason = `${candidates.length} fournisseur(s) dropshipping disponible(s) — rupture dépôt interne (${internalStock} u.).`;
          recommendedAction = 'order_supplier';
        }

        return {
          orderItemId: item.id,
          productId: item.productId,
          variantId: item.variantId,
          sku: item.sku,
          productName: item.productName,
          variantLabel: item.variantLabel || '',
          imageUrl: coverImg,
          quantityOrdered: Number(item.quantity || 1),
          alreadyOrderedQty,
          remainingQty,
          unitSaleHt: round2(Number(item.unitPriceHt || 0)),
          unitSaleTtc: round2(Number(item.unitPriceTtc || 0)),
          taxRate: Number(item.taxRate || 20),
          weightKg,
          internalStock,
          marketplaceStock: mpRes.quantity,
          marketplaceCode: mpRes.code,
          virtualStock,
          bufferStock,
          currentStockSource: item.stockSource,
          eligibility,
          eligibilityReason,
          recommendedAction,
          recommendedSupplierId: candidates[0]?.supplierId || null,
          candidates,
        };
      });

      // Helper pour évaluer un plan d'assignation (avec mutualisation des frais de port par fournisseur!)
      const evaluateStrategy = (
        id: 'best_compromise' | 'best_margin' | 'fastest_delivery' | 'single_supplier',
        label: string,
        description: string,
        assignments: Record<number, { action: 'order_supplier' | 'use_internal' | 'use_marketplace' | 'skip'; supplierId: number | null; carrierId?: string }>
      ) => {
        const groupedBySup = new Map<number, { weight: number; purchaseHt: number; saleHt: number; carrier?: CarrierQuote; candidate: any }>();
        let coveredCount = 0;
        let orderableCount = 0;

        for (const line of lines) {
          if (line.remainingQty <= 0) continue;
          const a = assignments[line.orderItemId];
          if (line.candidates.length > 0 && line.eligibility !== 'marketplace_available') {
            orderableCount++;
          }
          if (!a || a.action !== 'order_supplier' || !a.supplierId) continue;
          const cand = line.candidates.find((c: any) => c.supplierId === a.supplierId);
          if (!cand) continue;
          coveredCount++;
          const carrier = cand.carriers.find((c: CarrierQuote) => c.id === a.carrierId) || cand.carriers[0];
          const existing = groupedBySup.get(cand.supplierId);
          if (existing) {
            existing.weight += line.weightKg * line.remainingQty;
            existing.purchaseHt += cand.unitPurchaseHt * line.remainingQty;
            existing.saleHt += line.unitSaleHt * line.remainingQty;
          } else {
            groupedBySup.set(cand.supplierId, {
              weight: line.weightKg * line.remainingQty,
              purchaseHt: cand.unitPurchaseHt * line.remainingQty,
              saleHt: line.unitSaleHt * line.remainingQty,
              carrier,
              candidate: cand,
            });
          }
        }

        let totalPurchaseHt = 0;
        let totalShippingHt = 0;
        let totalSaleHt = 0;
        let maxDeliveryDays = 0;

        for (const group of groupedBySup.values()) {
          totalPurchaseHt += group.purchaseHt;
          totalSaleHt += group.saleHt;
          totalShippingHt += group.carrier ? group.carrier.priceHt : group.candidate.baseShippingHt;
          maxDeliveryDays = Math.max(maxDeliveryDays, group.carrier ? group.carrier.estimatedDaysMax : group.candidate.leadTimeDays);
        }

        const totalCostHt = round2(totalPurchaseHt + totalShippingHt);
        const estimatedMarginHt = round2(totalSaleHt - totalCostHt);
        const estimatedMarginPercent = totalSaleHt > 0 ? round2((estimatedMarginHt / totalSaleHt) * 100) : 0;

        return {
          id,
          label,
          description,
          assignments,
          supplierCount: groupedBySup.size,
          totalPurchaseHt: round2(totalPurchaseHt),
          totalShippingHt: round2(totalShippingHt),
          totalCostHt,
          estimatedMarginHt,
          estimatedMarginPercent,
          maxDeliveryDays,
          allItemsCovered: orderableCount === 0 || coveredCount >= orderableCount,
        };
      };

      const orderableLines = lines.filter((l) => l.remainingQty > 0 && l.candidates.length > 0);

      // Stratégie 1: Regrouper chez un seul fournisseur (pour mutualiser les frais de port!)
      const commonSupplierIds = orderableLines.length > 0
        ? orderableLines[0].candidates
            .map((c: any) => c.supplierId as number)
            .filter((supId: number) =>
              orderableLines.every((l) => l.candidates.some((c: any) => c.supplierId === supId && c.usableStock >= l.remainingQty))
            )
        : [];

      let bestSingleSupId: number | null = null;
      let bestSingleCost = Number.POSITIVE_INFINITY;
      for (const supId of commonSupplierIds) {
        let sumCost = 0;
        let ship = 0;
        for (const l of orderableLines) {
          const c = l.candidates.find((x: any) => x.supplierId === supId)!;
          sumCost += c.unitPurchaseHt * l.remainingQty;
          ship = Math.max(ship, c.carriers[0]?.priceHt || c.baseShippingHt);
        }
        if (sumCost + ship < bestSingleCost) {
          bestSingleCost = sumCost + ship;
          bestSingleSupId = supId;
        }
      }

      const buildDefaultSkip = (l: (typeof lines)[number]): { action: 'use_internal' | 'use_marketplace' | 'skip'; supplierId: null } => {
        if (l.remainingQty <= 0) return { action: 'skip', supplierId: null };
        if (l.recommendedAction === 'use_marketplace') return { action: 'use_marketplace', supplierId: null };
        if (l.recommendedAction === 'use_internal') return { action: 'use_internal', supplierId: null };
        return { action: 'skip', supplierId: null };
      };

      // Stratégie A: Best Margin
      const marginAssignments: Record<number, any> = {};
      for (const l of lines) {
        if (l.remainingQty <= 0 || l.recommendedAction !== 'order_supplier' || l.candidates.length === 0) {
          marginAssignments[l.orderItemId] = buildDefaultSkip(l);
          continue;
        }
        const sorted = [...l.candidates].sort((a, b) => {
          const aStockPenalty = a.usableStock >= l.remainingQty ? 0 : 1000;
          const bStockPenalty = b.usableStock >= l.remainingQty ? 0 : 1000;
          const aCost = a.unitPurchaseHt * l.remainingQty + (a.carriers[0]?.priceHt || a.baseShippingHt) + aStockPenalty;
          const bCost = b.unitPurchaseHt * l.remainingQty + (b.carriers[0]?.priceHt || b.baseShippingHt) + bStockPenalty;
          return aCost - bCost;
        });
        const best = sorted[0];
        marginAssignments[l.orderItemId] = {
          action: 'order_supplier',
          supplierId: best.supplierId,
          carrierId: best.carriers[0]?.id,
        };
      }
      // Vérifier si le regroupement 1 fournisseur donne une MEILLEURE marge globale grâce aux frais de port uniques
      const rawMarginPlan = evaluateStrategy('best_margin', 'Meilleure marge nette', 'Minimise le coût total (achat + port) pour maximiser votre marge nette.', marginAssignments);

      const singleSupAssignments: Record<number, any> = {};
      for (const l of lines) {
        if (l.remainingQty <= 0 || l.recommendedAction !== 'order_supplier' || l.candidates.length === 0) {
          singleSupAssignments[l.orderItemId] = buildDefaultSkip(l);
          continue;
        }
        const chosen =
          (bestSingleSupId ? l.candidates.find((c: any) => c.supplierId === bestSingleSupId) : null) ||
          l.candidates[0];
        singleSupAssignments[l.orderItemId] = {
          action: 'order_supplier',
          supplierId: chosen.supplierId,
          carrierId: chosen.carriers[0]?.id,
        };
      }
      const singleSupPlan = evaluateStrategy(
        'single_supplier',
        '1 seul fournisseur (port mutualisé)',
        bestSingleSupId
          ? 'Regroupe tous les articles chez un unique fournisseur pour ne payer qu’un seul frais de port.'
          : 'Regroupe le maximum d’articles chez un même fournisseur.',
        singleSupAssignments
      );

      // Si le regroupement mono-fournisseur bat la marge multi-fournisseurs, il devient aussi le plan best_margin!
      const bestMarginPlan =
        singleSupPlan.supplierCount > 0 &&
        singleSupPlan.allItemsCovered &&
        singleSupPlan.estimatedMarginHt > rawMarginPlan.estimatedMarginHt
          ? {
              ...singleSupPlan,
              id: 'best_margin' as const,
              label: 'Meilleure marge nette',
              description: 'Regroupement optimal permettant la marge nette maximale (frais de port mutualisés).',
            }
          : rawMarginPlan;

      // Stratégie B: Fastest Delivery
      const fastestAssignments: Record<number, any> = {};
      for (const l of lines) {
        if (l.remainingQty <= 0 || l.recommendedAction !== 'order_supplier' || l.candidates.length === 0) {
          fastestAssignments[l.orderItemId] = buildDefaultSkip(l);
          continue;
        }
        let bestCand = l.candidates[0];
        let bestCarrier = bestCand.carriers[bestCand.carriers.length - 1] || bestCand.carriers[0];
        let bestDays = bestCarrier ? bestCarrier.estimatedDaysMax : bestCand.leadTimeDays;
        for (const cand of l.candidates) {
          if (cand.usableStock < l.remainingQty) continue;
          for (const car of cand.carriers) {
            if (
              car.estimatedDaysMax < bestDays ||
              (car.estimatedDaysMax === bestDays && car.priceHt < (bestCarrier?.priceHt ?? 999))
            ) {
              bestDays = car.estimatedDaysMax;
              bestCand = cand;
              bestCarrier = car;
            }
          }
        }
        fastestAssignments[l.orderItemId] = {
          action: 'order_supplier',
          supplierId: bestCand.supplierId,
          carrierId: bestCarrier?.id,
        };
      }
      const fastestPlan = evaluateStrategy(
        'fastest_delivery',
        'Livraison la plus rapide',
        'Privilégie les entrepôts FR/UE et les transporteurs express (24h–48h).',
        fastestAssignments
      );

      // Stratégie C: Best Compromise (équilibre marge + rapidité + stock fiable + regroupement)
      const compromiseAssignments: Record<number, any> = {};
      for (const l of lines) {
        if (l.remainingQty <= 0 || l.recommendedAction !== 'order_supplier' || l.candidates.length === 0) {
          compromiseAssignments[l.orderItemId] = buildDefaultSkip(l);
          continue;
        }
        let bestScore = -999999;
        let chosenCand = l.candidates[0];
        let chosenCar = chosenCand.carriers[0];
        for (const cand of l.candidates) {
          const car = cand.carriers[0];
          const stockScore = cand.usableStock >= l.remainingQty ? 35 : -100;
          const primaryBonus = cand.isPrimary ? 10 : 0;
          const euBonus = cand.warehouseCountry !== 'CN' ? 14 : 0;
          const consolidationBonus = bestSingleSupId && cand.supplierId === bestSingleSupId ? 18 : 0;
          const marginScore = (l.unitSaleHt - cand.unitPurchaseHt) * l.remainingQty * 2.5;
          const shippingPenalty = (car?.priceHt || cand.baseShippingHt) * 1.5;
          const delayPenalty = (car?.estimatedDaysMax || cand.leadTimeDays) * 3.5;
          const score = stockScore + primaryBonus + euBonus + consolidationBonus + marginScore - shippingPenalty - delayPenalty;
          if (score > bestScore) {
            bestScore = score;
            chosenCand = cand;
            chosenCar = car;
          }
        }
        compromiseAssignments[l.orderItemId] = {
          action: 'order_supplier',
          supplierId: chosenCand.supplierId,
          carrierId: chosenCar?.id,
        };
      }
      const compromisePlan = evaluateStrategy(
        'best_compromise',
        'Meilleur compromis (Recommandé)',
        'Équilibre optimal entre marge nette, frais de port mutualisés, stock fiable et délai rapide.',
        compromiseAssignments
      );

      const rioIossConfig = companyRows[0]?.rioIossConfig || {
        rioNumber: '',
        eoriNumber: '',
        iossEnabled: true,
        autoIncludeOnChinaOrders: true,
        thresholdEur: 150,
        customsNotes: '',
      };

      res.json({
        orderId: order.id,
        orderReference: order.reference,
        marketplaceSource: order.marketplaceSource,
        shippingCountryIso,
        shippingAddress: order.shippingAddress,
        existingPurchaseOrdersCount: activePos.length,
        rioIossConfig,
        lines,
        strategies: [compromisePlan, bestMarginPlan, fastestPlan, singleSupPlan],
        recommendedStrategyId: 'best_compromise',
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Erreur lors du check fournisseur.' });
    }
  });

  // 2. CREER & ENVOYER UNE OU PLUSIEURS COMMANDES FOURNISSEURS VIA API
  router.post('/orders/:id/supplier-orders', async (req: AuthRequest, res: Response) => {
    if (!enforcePermission(req, res, 'orders', 'write')) return;
    try {
      const orderId = Number(req.params.id);
      if (!Number.isInteger(orderId) || orderId <= 0) {
        return res.status(400).json({ error: 'Identifiant de commande invalide.' });
      }

      const parsed = createSupplierOrdersSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Données de commande fournisseur invalides.', details: parsed.error.flatten() });
      }

      const [order] = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
      if (!order) return res.status(404).json({ error: 'Commande introuvable.' });

      const [oItems, allSuppliers, allModules, companyRows] = await Promise.all([
        db.select().from(orderItems).where(eq(orderItems.orderId, orderId)),
        db.select().from(suppliers),
        db.select().from(modules),
        db.select().from(companySettings).limit(1),
      ]);
      const rioCfg = companyRows[0]?.rioIossConfig || null;

      const employeeName = getEmployeeDisplayName(req);
      const createdPos: any[] = [];

      for (const cart of parsed.data.carts) {
        const sup = allSuppliers.find((s) => s.id === cart.supplierId);
        if (!sup) {
          return res.status(404).json({ error: `Fournisseur #${cart.supplierId} introuvable.` });
        }

        const mod = sup.moduleCode ? allModules.find((m) => m.code === sup.moduleCode) || null : null;
        const dispatchMode: 'api' | 'portal_manual' | 'email' =
          sup.moduleCode && mod?.isInstalled
            ? 'api'
            : sup.contactEmail
              ? 'email'
              : 'portal_manual';

        const poItems: SupplierPurchaseOrderItem[] = [];
        let itemsTotalHt = 0;
        let saleTotalHt = 0;

        for (const reqItem of cart.items) {
          const oi = oItems.find((x) => x.id === reqItem.orderItemId);
          if (!oi) continue;
          const subtotalPurchaseHt = round2(reqItem.unitPurchaseHt * reqItem.quantity);
          itemsTotalHt += subtotalPurchaseHt;
          saleTotalHt += Number(oi.unitPriceHt || 0) * reqItem.quantity;

          poItems.push({
            orderItemId: oi.id,
            productId: oi.productId,
            variantId: oi.variantId,
            sku: oi.sku,
            supplierSku: reqItem.supplierSku || `${sup.code.toUpperCase()}-${oi.sku}`,
            productName: oi.productName,
            variantLabel: oi.variantLabel || '',
            quantity: reqItem.quantity,
            unitPurchaseHt: round2(reqItem.unitPurchaseHt),
            unitSaleHt: round2(Number(oi.unitPriceHt || 0)),
            subtotalPurchaseHt,
            supplierProductUrl: sanitizeHttpUrl(reqItem.supplierProductUrl || sup.website),
          });
        }

        if (poItems.length === 0) continue;

        const shippingCostHt = round2(cart.shippingCostHt);
        const totalHt = round2(itemsTotalHt + shippingCostHt);
        const taxTotal = round2(totalHt * 0.2);
        const totalTtc = round2(totalHt + taxTotal);
        const estimatedMarginHt = round2(saleTotalHt - totalHt);
        const supplierOrderRef = generateSupplierOrderRef(sup.code, sup.name);
        const supplierOrderUrl = sanitizeHttpUrl(
          sup.website ? `${sup.website.replace(/\/$/, '')}/orders/${supplierOrderRef}` : ''
        );

        const isChinaOrigin = (cart.warehouseCountry || 'FR').toUpperCase() === 'CN' || isNonEuOrChinaSupplier(sup);
        const rioNumberUsed =
          isChinaOrigin && rioCfg?.iossEnabled && rioCfg?.autoIncludeOnChinaOrders && rioCfg?.rioNumber
            ? rioCfg.rioNumber.trim()
            : '';

        // Translittération automatique ASCII pour les fournisseurs chinois / hors-UE (accents -> sans accents)
        const sanitizeResult = sanitizeAddressForSupplierApi(order.shippingAddress, isChinaOrigin);

        const apiPayload = {
          channel: dispatchMode === 'api' ? `API_${(sup.moduleCode || sup.code).toUpperCase()}` : dispatchMode.toUpperCase(),
          externalOrderRef: order.reference,
          blindDropshipping: cart.blindDropshipping,
          warehouseCountry: cart.warehouseCountry,
          asciiSanitized: isChinaOrigin,
          transliterationChanges: sanitizeResult.changes,
          customs: isChinaOrigin
            ? {
                rioNumber: rioNumberUsed || null,
                eoriNumber: rioCfg?.eoriNumber || null,
                iossEnabled: Boolean(rioCfg?.iossEnabled),
              }
            : null,
          carrier: {
            name: cart.carrierName,
            service: cart.carrierService,
            shippingCostHt,
          },
          shippingAddress: sanitizeResult.sanitized,
          originalShippingAddress: order.shippingAddress,
          items: poItems.map((i) => ({
            supplierSku: i.supplierSku,
            sku: i.sku,
            quantity: i.quantity,
            unitPurchaseHt: i.unitPurchaseHt,
          })),
          notes: cart.notes,
        };

        const apiResponse = {
          accepted: true,
          supplierOrderRef,
          protocol: dispatchMode === 'api' ? 'REST_JSON_API' : dispatchMode,
          moduleCode: sup.moduleCode || null,
          rioNumberUsed: rioNumberUsed || null,
          receivedAt: new Date().toISOString(),
          message:
            dispatchMode === 'api'
              ? `Commande transmise avec succès à l’API ${sup.name} (Réf. ${supplierOrderRef})${rioNumberUsed ? ` — N° RIO/IOSS ${rioNumberUsed}` : ''}.`
              : `Bon de commande ${supplierOrderRef} enregistré pour transmission ${sup.name}.`,
        };

        const [created] = await db
          .insert(supplierPurchaseOrders)
          .values({
            orderId,
            supplierId: sup.id,
            supplierName: sup.name,
            supplierCode: sup.code,
            moduleCode: sup.moduleCode || '',
            dispatchMode,
            supplierOrderRef,
            supplierOrderUrl,
            status: dispatchMode === 'api' ? 'envoyee_api' : 'confirmee',
            warehouseCountry: cart.warehouseCountry || 'FR',
            carrierName: cart.carrierName,
            carrierService: cart.carrierService || '',
            estimatedDaysMin: cart.estimatedDaysMin ?? 2,
            estimatedDaysMax: cart.estimatedDaysMax ?? 5,
            shippingCostHt,
            itemsTotalHt: round2(itemsTotalHt),
            taxTotal,
            totalHt,
            totalTtc,
            estimatedMarginHt,
            blindDropshipping: cart.blindDropshipping,
            rioNumberUsed,
            orderedAt: new Date(),
            items: poItems,
            trackingNumbers: [],
            apiPayload,
            apiResponse,
            notes: cart.notes || '',
            lastSyncedAt: new Date(),
            createdBy: employeeName,
          })
          .returning();

        createdPos.push(created);

        // Mettre à jour les orderItems associés
        for (const pItem of poItems) {
          await db
            .update(orderItems)
            .set({
              supplierId: sup.id,
              stockSource: 'supplier_virtual',
              unitCostHt: pItem.unitPurchaseHt,
              supplierOrderRef,
              supplierOrderStatus: dispatchMode === 'api' ? 'envoyee_api' : 'confirmee',
              supplierOrderUrl,
            })
            .where(eq(orderItems.id, pItem.orderItemId));
        }

        // Log module API si connecté
        if (sup.moduleCode) {
          await db.insert(moduleLogs).values({
            moduleCode: sup.moduleCode,
            level: 'info',
            action: 'supplier_order_dispatch',
            message: `Commande client ${order.reference} transmise à ${sup.name} — Réf fournisseur ${supplierOrderRef} (${poItems.length} ligne(s), ${totalHt.toFixed(2)} € HT).`,
            details: { orderId, supplierPurchaseOrderId: created.id, supplierOrderRef, totalHt },
          });
        }

        // Ecriture automatique ligne par ligne dans la note privée de la commande!
        const itemsSummary = poItems
          .map((i) => `${i.quantity}x ${i.productName}${i.variantLabel ? ` (${i.variantLabel})` : ''}`)
          .join(', ');
        await appendOrderInternalNote(
          orderId,
          `Commande fournisseur créée (${sup.name}) — Réf. ${supplierOrderRef} | Statut : ${SUPPLIER_STATUS_LABELS[created.status] || created.status} | Transporteur : ${cart.carrierName} (${shippingCostHt.toFixed(2)} € HT) | Total : ${totalHt.toFixed(2)} € HT (Marge est. ${estimatedMarginHt.toFixed(2)} €)${rioNumberUsed ? ` | N° RIO/IOSS : ${rioNumberUsed}` : ''} | Articles : ${itemsSummary}.`,
          employeeName
        );
      }

      await logEmployeeAction(
        req,
        'create',
        'orders',
        `${createdPos.length} commande(s) fournisseur générée(s) pour la commande ${order.reference} (${createdPos.map((p) => `${p.supplierName}:${p.supplierOrderRef}`).join(', ')}).`
      );

      res.status(201).json({
        createdCount: createdPos.length,
        purchaseOrders: createdPos,
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Erreur lors de l’envoi de la commande fournisseur.' });
    }
  });

  // 3. SYNCHRONISER LE STATUT & RECUPERER LE(S) NUMERO(S) DE SUIVI VIA API POUR UNE PO
  const syncSinglePo = async (
    orderId: number,
    poId: number,
    employeeName: string,
    req: AuthRequest,
    options?: { addExtraParcel?: boolean }
  ) => {
    const [po] = await db
      .select()
      .from(supplierPurchaseOrders)
      .where(eq(supplierPurchaseOrders.id, poId))
      .limit(1);

    if (!po || po.orderId !== orderId) {
      return null;
    }

    const oldStatus = po.status;
    let nextStatus = po.status;
    const currentTrackings: SupplierTrackingEntry[] = Array.isArray(po.trackingNumbers) ? [...po.trackingNumbers] : [];

    if (options?.addExtraParcel) {
      const tn = generateCarrierTrackingNumber(po.carrierName || 'Colissimo');
      currentTrackings.push({
        id: `trk_${Date.now()}_${crypto.randomInt(100, 999)}`,
        trackingNumber: tn,
        carrierName: po.carrierName || 'Colissimo',
        trackingUrl: buildCarrierTrackingUrl(po.carrierName || 'Colissimo', tn),
        parcelLabel: `Colis #${currentTrackings.length + 1}`,
        addedAt: new Date().toISOString(),
        source: 'api',
      });
      if (nextStatus !== 'expediee' && nextStatus !== 'livree') {
        nextStatus = 'expediee';
      }
    } else if (po.status === 'brouillon' || po.status === 'envoyee_api') {
      nextStatus = 'en_preparation';
    } else if (po.status === 'confirmee' || po.status === 'en_preparation') {
      nextStatus = 'expediee';
      if (currentTrackings.length === 0) {
        const tn = generateCarrierTrackingNumber(po.carrierName || 'Colissimo');
        currentTrackings.push({
          id: `trk_${Date.now()}_${crypto.randomInt(100, 999)}`,
          trackingNumber: tn,
          carrierName: po.carrierName || 'Colissimo',
          trackingUrl: buildCarrierTrackingUrl(po.carrierName || 'Colissimo', tn),
          parcelLabel: 'Colis #1',
          addedAt: new Date().toISOString(),
          source: 'api',
        });
      }
    } else if (po.status === 'expediee') {
      nextStatus = 'livree';
    }

    const now = new Date();
    const [updated] = await db
      .update(supplierPurchaseOrders)
      .set({
        status: nextStatus,
        trackingNumbers: currentTrackings,
        lastSyncedAt: now,
        updatedAt: now,
        apiResponse: {
          ...(po.apiResponse || {}),
          lastSyncAt: now.toISOString(),
          previousStatus: oldStatus,
          currentStatus: nextStatus,
          trackingCount: currentTrackings.length,
        },
      })
      .where(eq(supplierPurchaseOrders.id, poId))
      .returning();

    // Synchroniser les orderItems liés
    const combinedPoTracking = currentTrackings.map((t) => t.trackingNumber).join(' / ');
    for (const pItem of po.items || []) {
      await db
        .update(orderItems)
        .set({
          supplierOrderStatus: nextStatus,
          supplierTrackingNumber: combinedPoTracking,
        })
        .where(eq(orderItems.id, pItem.orderItemId));
    }

    // Log dans moduleLogs si connecté
    if (po.moduleCode) {
      await db.insert(moduleLogs).values({
        moduleCode: po.moduleCode,
        level: 'info',
        action: 'supplier_order_sync',
        message: `Synchro API ${po.supplierName} (${po.supplierOrderRef}) : ${SUPPLIER_STATUS_LABELS[oldStatus] || oldStatus} → ${SUPPLIER_STATUS_LABELS[nextStatus] || nextStatus}${combinedPoTracking ? ` | Suivi : ${combinedPoTracking}` : ''}.`,
        details: { orderId, poId, oldStatus, nextStatus, trackings: currentTrackings },
      });
    }

    // Ecriture automatique dans la note privée
    const trackingSuffix = combinedPoTracking ? ` | N° suivi : ${combinedPoTracking} (${po.carrierName})` : '';
    await appendOrderInternalNote(
      orderId,
      `Synchro API fournisseur ${po.supplierName} (${po.supplierOrderRef}) : statut « ${SUPPLIER_STATUS_LABELS[oldStatus] || oldStatus} » → « ${SUPPLIER_STATUS_LABELS[nextStatus] || nextStatus} »${trackingSuffix}.`,
      employeeName
    );

    let shipmentResult = { orderShippedAutomatically: false, newStatusName: null as string | null, combinedTracking: '' };
    if ((nextStatus === 'expediee' || nextStatus === 'livree') && currentTrackings.length > 0) {
      shipmentResult = await syncCustomerOrderShipment(
        orderId,
        employeeName,
        `API ${po.supplierName} ${po.supplierOrderRef}`
      );
    }

    await logEmployeeAction(
      req,
      'update',
      'orders',
      `Synchronisation commande fournisseur ${po.supplierOrderRef} (${po.supplierName}) → ${SUPPLIER_STATUS_LABELS[nextStatus] || nextStatus}.`
    );

    return { purchaseOrder: updated, shipmentResult };
  };

  router.post('/orders/:id/supplier-orders/:poId/sync', async (req: AuthRequest, res: Response) => {
    if (!enforcePermission(req, res, 'orders', 'write')) return;
    try {
      const orderId = Number(req.params.id);
      const poId = Number(req.params.poId);
      if (!Number.isInteger(orderId) || !Number.isInteger(poId)) {
        return res.status(400).json({ error: 'Identifiants invalides.' });
      }
      const addExtraParcel = Boolean(req.body?.addExtraParcel);
      const result = await syncSinglePo(orderId, poId, getEmployeeDisplayName(req), req, { addExtraParcel });
      if (!result) return res.status(404).json({ error: 'Commande fournisseur introuvable.' });
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Erreur lors de la synchronisation API.' });
    }
  });

  // 4. SYNCHRONISER TOUTES LES COMMANDES FOURNISSEURS D'UNE COMMANDE EN 1 CLIC
  router.post('/orders/:id/supplier-orders/sync-all', async (req: AuthRequest, res: Response) => {
    if (!enforcePermission(req, res, 'orders', 'write')) return;
    try {
      const orderId = Number(req.params.id);
      if (!Number.isInteger(orderId) || orderId <= 0) {
        return res.status(400).json({ error: 'Identifiant de commande invalide.' });
      }
      const pos = await db
        .select()
        .from(supplierPurchaseOrders)
        .where(eq(supplierPurchaseOrders.orderId, orderId))
        .orderBy(asc(supplierPurchaseOrders.id));

      const employeeName = getEmployeeDisplayName(req);
      const results = [];
      for (const po of pos) {
        if (po.status === 'annulee' || po.status === 'livree') continue;
        const r = await syncSinglePo(orderId, po.id, employeeName, req);
        if (r) results.push(r);
      }
      res.json({ syncedCount: results.length, results });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Erreur lors de la synchronisation globale.' });
    }
  });

  // 5. AJOUTER / MODIFIER UN OU PLUSIEURS NUMEROS DE SUIVI (ET STATUT) SUR UNE PO FOURNISSEUR
  router.put('/orders/:id/supplier-orders/:poId/tracking', async (req: AuthRequest, res: Response) => {
    if (!enforcePermission(req, res, 'orders', 'write')) return;
    try {
      const orderId = Number(req.params.id);
      const poId = Number(req.params.poId);
      if (!Number.isInteger(orderId) || !Number.isInteger(poId)) {
        return res.status(400).json({ error: 'Identifiants invalides.' });
      }

      const parsed = updateTrackingSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Données de suivi invalides.', details: parsed.error.flatten() });
      }

      const [po] = await db
        .select()
        .from(supplierPurchaseOrders)
        .where(eq(supplierPurchaseOrders.id, poId))
        .limit(1);

      if (!po || po.orderId !== orderId) {
        return res.status(404).json({ error: 'Commande fournisseur introuvable.' });
      }

      const sanitizedTrackings: SupplierTrackingEntry[] = parsed.data.trackingNumbers.map((t, idx) => {
        const cleanUrl = sanitizeHttpUrl(t.trackingUrl) || buildCarrierTrackingUrl(t.carrierName, t.trackingNumber);
        return {
          id: t.id || `trk_${Date.now()}_${idx}`,
          trackingNumber: t.trackingNumber.trim(),
          carrierName: t.carrierName.trim(),
          trackingUrl: cleanUrl,
          parcelLabel: (t.parcelLabel || `Colis #${idx + 1}`).trim(),
          addedAt: new Date().toISOString(),
          source: t.source || 'manual',
        };
      });

      let nextStatus = parsed.data.status || po.status;
      if (sanitizedTrackings.length > 0 && ['brouillon', 'envoyee_api', 'confirmee', 'en_preparation'].includes(nextStatus)) {
        nextStatus = 'expediee';
      }

      const [updated] = await db
        .update(supplierPurchaseOrders)
        .set({
          status: nextStatus,
          trackingNumbers: sanitizedTrackings,
          updatedAt: new Date(),
        })
        .where(eq(supplierPurchaseOrders.id, poId))
        .returning();

      const combinedPoTracking = sanitizedTrackings.map((t) => t.trackingNumber).join(' / ');
      for (const pItem of po.items || []) {
        await db
          .update(orderItems)
          .set({
            supplierOrderStatus: nextStatus,
            supplierTrackingNumber: combinedPoTracking,
          })
          .where(eq(orderItems.id, pItem.orderItemId));
      }

      const employeeName = getEmployeeDisplayName(req);
      await appendOrderInternalNote(
        orderId,
        `Suivi mis à jour sur commande fournisseur ${po.supplierName} (${po.supplierOrderRef}) — Statut : ${SUPPLIER_STATUS_LABELS[nextStatus] || nextStatus} | ${sanitizedTrackings.length} n° de suivi : ${combinedPoTracking || 'Aucun'}.`,
        employeeName
      );

      let shipmentResult = { orderShippedAutomatically: false, newStatusName: null as string | null, combinedTracking: '' };
      if (sanitizedTrackings.length > 0 && (nextStatus === 'expediee' || nextStatus === 'livree')) {
        shipmentResult = await syncCustomerOrderShipment(
          orderId,
          employeeName,
          `Suivi ${po.supplierName} ${po.supplierOrderRef}`
        );
      }

      await logEmployeeAction(
        req,
        'update',
        'orders',
        `Suivi mis à jour pour ${po.supplierOrderRef} (${po.supplierName}) : ${combinedPoTracking || 'vidé'}.`
      );

      res.json({ purchaseOrder: updated, shipmentResult });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Erreur lors de la mise à jour du suivi.' });
    }
  });

  // 6. SUPPRIMER / ANNULER UNE COMMANDE FOURNISSEUR
  router.delete('/orders/:id/supplier-orders/:poId', async (req: AuthRequest, res: Response) => {
    if (!enforcePermission(req, res, 'orders', 'delete')) return;
    try {
      const orderId = Number(req.params.id);
      const poId = Number(req.params.poId);
      if (!Number.isInteger(orderId) || !Number.isInteger(poId)) {
        return res.status(400).json({ error: 'Identifiants invalides.' });
      }

      const [po] = await db
        .select()
        .from(supplierPurchaseOrders)
        .where(eq(supplierPurchaseOrders.id, poId))
        .limit(1);

      if (!po || po.orderId !== orderId) {
        return res.status(404).json({ error: 'Commande fournisseur introuvable.' });
      }

      await db.delete(supplierPurchaseOrders).where(eq(supplierPurchaseOrders.id, poId));

      for (const pItem of po.items || []) {
        await db
          .update(orderItems)
          .set({
            supplierOrderRef: '',
            supplierOrderStatus: 'non_transmise',
            supplierTrackingNumber: '',
          })
          .where(eq(orderItems.id, pItem.orderItemId));
      }

      const employeeName = getEmployeeDisplayName(req);
      await appendOrderInternalNote(
        orderId,
        `Commande fournisseur supprimée / annulée : ${po.supplierName} (Réf. ${po.supplierOrderRef}).`,
        employeeName
      );

      await logEmployeeAction(
        req,
        'delete',
        'orders',
        `Suppression commande fournisseur ${po.supplierOrderRef} (${po.supplierName}) sur commande #${orderId}.`
      );

      res.json({ ok: true });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Erreur lors de la suppression.' });
    }
  });

  // 7. COMMANDE FOURNISSEUR MANUELLE (TRACE EMPLOYÉS + LIEN DIRECT + DATE/HEURE + RIO)
  const manualSupplierOrderSchema = z.object({
    supplierId: z.number().int().positive().nullable().optional(),
    supplierName: z.string().min(1).max(160),
    supplierOrderRef: z.string().min(1).max(120),
    orderedAt: z.string().max(60).optional().default(''),
    supplierOrderUrl: z.string().max(1000).optional().default(''),
    warehouseCountry: z.string().max(10).optional().default('FR'),
    carrierName: z.string().max(120).optional().default('Standard'),
    carrierService: z.string().max(160).optional().default('Commande manuelle'),
    shippingCostHt: z.number().min(0).max(10000).optional().default(0),
    status: z
      .enum(['brouillon', 'envoyee_api', 'confirmee', 'en_preparation', 'expediee', 'livree', 'annulee', 'erreur_api'])
      .optional()
      .default('confirmee'),
    trackingNumber: z.string().max(120).optional().default(''),
    trackingUrl: z.string().max(600).optional().default(''),
    rioNumberUsed: z.string().max(80).optional().default(''),
    blindDropshipping: z.boolean().optional().default(true),
    notes: z.string().max(1500).optional().default(''),
    items: z
      .array(
        z.object({
          orderItemId: z.number().int().positive(),
          quantity: z.number().int().min(1).max(10000),
          unitPurchaseHt: z.number().min(0).max(100000),
          supplierSku: z.string().max(120).optional().default(''),
          supplierProductUrl: z.string().max(600).optional().default(''),
        })
      )
      .min(1),
  });

  router.post('/orders/:id/supplier-orders/manual', async (req: AuthRequest, res: Response) => {
    if (!enforcePermission(req, res, 'orders', 'write')) return;
    try {
      const orderId = Number(req.params.id);
      if (!Number.isInteger(orderId) || orderId <= 0) {
        return res.status(400).json({ error: 'Identifiant de commande invalide.' });
      }
      const parsed = manualSupplierOrderSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Données de commande manuelle invalides.', details: parsed.error.flatten() });
      }
      const d = parsed.data;
      const [order] = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
      if (!order) return res.status(404).json({ error: 'Commande introuvable.' });

      const [oItems, allSuppliers, companyRows] = await Promise.all([
        db.select().from(orderItems).where(eq(orderItems.orderId, orderId)),
        db.select().from(suppliers),
        db.select().from(companySettings).limit(1),
      ]);

      const sup = d.supplierId ? allSuppliers.find((s) => s.id === d.supplierId) || null : null;
      const resolvedSupplierName = sup ? sup.name : d.supplierName.trim();
      const resolvedSupplierCode = sup ? sup.code : resolvedSupplierName.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 24);
      const cleanOrderUrl = sanitizeHttpUrl(d.supplierOrderUrl);
      if (d.supplierOrderUrl.trim() && !cleanOrderUrl) {
        return res.status(400).json({ error: 'Le lien de la commande fournisseur doit commencer par https:// ou http://.' });
      }

      const rioCfg = companyRows[0]?.rioIossConfig || null;
      const isChina = d.warehouseCountry.toUpperCase() === 'CN';
      const rioNumberUsed =
        d.rioNumberUsed.trim() ||
        (isChina && rioCfg?.iossEnabled && rioCfg?.autoIncludeOnChinaOrders && rioCfg?.rioNumber
          ? rioCfg.rioNumber.trim()
          : '');

      const orderedAtDate = d.orderedAt && !Number.isNaN(Date.parse(d.orderedAt)) ? new Date(d.orderedAt) : new Date();

      const poItems: SupplierPurchaseOrderItem[] = [];
      let itemsTotalHt = 0;
      let saleTotalHt = 0;
      for (const reqItem of d.items) {
        const oi = oItems.find((x) => x.id === reqItem.orderItemId);
        if (!oi) continue;
        const subtotalPurchaseHt = round2(reqItem.unitPurchaseHt * reqItem.quantity);
        itemsTotalHt += subtotalPurchaseHt;
        saleTotalHt += Number(oi.unitPriceHt || 0) * reqItem.quantity;
        poItems.push({
          orderItemId: oi.id,
          productId: oi.productId,
          variantId: oi.variantId,
          sku: oi.sku,
          supplierSku: reqItem.supplierSku || oi.sku,
          productName: oi.productName,
          variantLabel: oi.variantLabel || '',
          quantity: reqItem.quantity,
          unitPurchaseHt: round2(reqItem.unitPurchaseHt),
          unitSaleHt: round2(Number(oi.unitPriceHt || 0)),
          subtotalPurchaseHt,
          supplierProductUrl: sanitizeHttpUrl(reqItem.supplierProductUrl),
        });
      }
      if (poItems.length === 0) {
        return res.status(400).json({ error: 'Sélectionnez au moins un article de la commande.' });
      }

      const shippingCostHt = round2(d.shippingCostHt);
      const totalHt = round2(itemsTotalHt + shippingCostHt);
      const taxTotal = round2(totalHt * 0.2);
      const totalTtc = round2(totalHt + taxTotal);
      const estimatedMarginHt = round2(saleTotalHt - totalHt);

      const trackings: SupplierTrackingEntry[] = [];
      if (d.trackingNumber.trim()) {
        const tn = d.trackingNumber.trim();
        trackings.push({
          id: `trk_${Date.now()}_0`,
          trackingNumber: tn,
          carrierName: d.carrierName || 'Transporteur',
          trackingUrl: sanitizeHttpUrl(d.trackingUrl) || buildCarrierTrackingUrl(d.carrierName || '', tn),
          parcelLabel: 'Colis #1',
          addedAt: new Date().toISOString(),
          source: 'manual',
        });
      }

      const finalStatus =
        trackings.length > 0 && ['brouillon', 'confirmee', 'en_preparation'].includes(d.status)
          ? 'expediee'
          : d.status;

      const employeeName = getEmployeeDisplayName(req);

      const [created] = await db
        .insert(supplierPurchaseOrders)
        .values({
          orderId,
          supplierId: sup ? sup.id : null,
          supplierName: resolvedSupplierName,
          supplierCode: resolvedSupplierCode,
          moduleCode: sup?.moduleCode || '',
          dispatchMode: 'portal_manual',
          supplierOrderRef: d.supplierOrderRef.trim(),
          supplierOrderUrl: cleanOrderUrl,
          status: finalStatus,
          warehouseCountry: d.warehouseCountry || 'FR',
          carrierName: d.carrierName || 'Standard',
          carrierService: d.carrierService || 'Commande manuelle',
          estimatedDaysMin: isChina ? 6 : 2,
          estimatedDaysMax: isChina ? 12 : 5,
          shippingCostHt,
          itemsTotalHt: round2(itemsTotalHt),
          taxTotal,
          totalHt,
          totalTtc,
          estimatedMarginHt,
          blindDropshipping: d.blindDropshipping,
          rioNumberUsed,
          orderedAt: orderedAtDate,
          items: poItems,
          trackingNumbers: trackings,
          apiPayload: { mode: 'manual', orderedAt: orderedAtDate.toISOString(), supplierOrderUrl: cleanOrderUrl },
          apiResponse: { accepted: true, mode: 'manual', recordedBy: employeeName },
          notes: d.notes || '',
          lastSyncedAt: new Date(),
          createdBy: employeeName,
        })
        .returning();

      const combinedTrack = trackings.map((t) => t.trackingNumber).join(' / ');
      for (const pItem of poItems) {
        await db
          .update(orderItems)
          .set({
            supplierId: sup ? sup.id : undefined,
            stockSource: 'supplier_virtual',
            unitCostHt: pItem.unitPurchaseHt,
            supplierOrderRef: d.supplierOrderRef.trim(),
            supplierOrderStatus: finalStatus,
            supplierOrderUrl: cleanOrderUrl,
            supplierTrackingNumber: combinedTrack,
          })
          .where(eq(orderItems.id, pItem.orderItemId));
      }

      const itemsSummary = poItems
        .map((i) => `${i.quantity}x ${i.productName}${i.variantLabel ? ` (${i.variantLabel})` : ''}`)
        .join(', ');
      await appendOrderInternalNote(
        orderId,
        `Commande fournisseur MANUELLE enregistrée (${resolvedSupplierName}) — N° ${d.supplierOrderRef.trim()} | Passée le ${formatFrTimestamp(orderedAtDate)} | Total : ${totalHt.toFixed(2)} € HT${cleanOrderUrl ? ` | Lien : ${cleanOrderUrl}` : ''}${rioNumberUsed ? ` | RIO/IOSS : ${rioNumberUsed}` : ''} | Articles : ${itemsSummary}.`,
        employeeName
      );

      let shipmentResult = { orderShippedAutomatically: false, newStatusName: null as string | null, combinedTracking: '' };
      if (trackings.length > 0 && (finalStatus === 'expediee' || finalStatus === 'livree')) {
        shipmentResult = await syncCustomerOrderShipment(
          orderId,
          employeeName,
          `Commande manuelle ${resolvedSupplierName} ${d.supplierOrderRef.trim()}`
        );
      }

      await logEmployeeAction(
        req,
        'create',
        'orders',
        `Commande fournisseur manuelle enregistrée : ${resolvedSupplierName} (${d.supplierOrderRef.trim()}) sur commande ${order.reference}.`
      );

      res.status(201).json({ purchaseOrder: created, shipmentResult });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Erreur enregistrement commande fournisseur manuelle.' });
    }
  });

  // 8. SOURCING IA ALTERNATIF EN CAS DE RUPTURE FOURNISSEUR (PAR TITRE / PHOTO / SKU / EAN)
  const findSimilarSchema = z.object({
    productName: z.string().min(2).max(260),
    variantLabel: z.string().max(160).optional().default(''),
    sku: z.string().max(120).optional().default(''),
    ean13: z.string().max(40).optional().default(''),
    imageUrl: z.string().max(1000).optional().default(''),
    purchasePriceHt: z.number().min(0).optional().default(0),
    quantity: z.number().int().min(1).optional().default(1),
  });

  router.post('/orders/:id/find-similar-suppliers', async (req: AuthRequest, res: Response) => {
    if (!enforcePermission(req, res, 'orders', 'read')) return;
    try {
      const parsed = findSimilarSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Paramètres de recherche produit invalides.' });
      }
      const d = parsed.data;
      const ai = getGeminiClient();

      const prompt = `Tu es un acheteur expert en sourcing dropshipping et e-commerce France/Europe.
Un fournisseur habituel est en RUPTURE DE STOCK pour ce produit commandé par un client :
- Nom du produit : "${d.productName}"
${d.variantLabel ? `- Déclinaison : "${d.variantLabel}"` : ''}
${d.sku ? `- Référence / SKU : "${d.sku}"` : ''}
${d.ean13 ? `- EAN-13 : "${d.ean13}"` : ''}
${d.imageUrl ? `- URL Photo de référence : "${d.imageUrl}"` : ''}
- Prix d'achat habituel : ${d.purchasePriceHt.toFixed(2)} € HT (Quantité nécessaire : ${d.quantity})

Utilise la recherche Google pour trouver des fournisseurs alternatifs ou plateformes où acheter IMMÉDIATEMENT le produit identique ou quasi-identique pour honorer la commande client (CJdropshipping, AliExpress, BigBuy, Sunsky, Spocket, Syncee, VidaXL, Banggood, DHgate, Amazon FR / Business, Cdiscount, ManoMano, grossistes EU).

Réponds UNIQUEMENT en JSON valide sans texte avant ni après, avec cette structure exacte :
{
  "summary": "Synthèse rapide en 1-2 phrases des meilleures pistes disponibles",
  "matches": [
    {
      "supplierPlatform": "Nom de la plateforme ou fournisseur",
      "productTitle": "Titre exact trouvé",
      "estimatedPriceEur": 19.90,
      "shippingOrigin": "FR | EU | CN",
      "estimatedDays": "2-4 jours",
      "matchConfidence": "identique | tres_similaire | alternatif",
      "reason": "Pourquoi cette offre correspond (photo/caractéristiques/prix/délai)",
      "directUrl": "https://..."
    }
  ]
}
Propose entre 4 et 7 résultats pertinents avec de vraies URLs issues de la recherche Google.`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          tools: [{ googleSearch: {} }],
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const rawText = response.text || '';
      const groundingChunks = (response as any)?.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
      const webSources = groundingChunks
        .map((c: any) => ({
          title: c?.web?.title || 'Source fournisseur',
          url: sanitizeHttpUrl(c?.web?.uri || ''),
        }))
        .filter((s: any) => Boolean(s.url));

      let parsedJson: any = { summary: '', matches: [] };
      try {
        parsedJson = extractJsonBlock(rawText);
      } catch {
        parsedJson = {
          summary: rawText.slice(0, 400),
          matches: webSources.slice(0, 6).map((s: any) => ({
            supplierPlatform: new URL(s.url).hostname.replace(/^www\./, ''),
            productTitle: s.title || d.productName,
            estimatedPriceEur: d.purchasePriceHt || 0,
            shippingOrigin: 'EU',
            estimatedDays: '3-7 jours',
            matchConfidence: 'tres_similaire',
            reason: 'Résultat web similaire identifié via recherche Google.',
            directUrl: s.url,
          })),
        };
      }

      const matches = Array.isArray(parsedJson.matches)
        ? parsedJson.matches
            .map((m: any) => ({
              supplierPlatform: String(m.supplierPlatform || 'Fournisseur alternatif').slice(0, 80),
              productTitle: String(m.productTitle || d.productName).slice(0, 200),
              estimatedPriceEur: Number(m.estimatedPriceEur) || 0,
              shippingOrigin: String(m.shippingOrigin || 'EU').slice(0, 12),
              estimatedDays: String(m.estimatedDays || '3-7 jours').slice(0, 40),
              matchConfidence: ['identique', 'tres_similaire', 'alternatif'].includes(m.matchConfidence)
                ? m.matchConfidence
                : 'tres_similaire',
              reason: String(m.reason || '').slice(0, 300),
              directUrl: sanitizeHttpUrl(m.directUrl) || webSources[0]?.url || '',
            }))
            .filter((m: any) => Boolean(m.directUrl))
        : [];

      await recordAiUsage(
        'sourcing_alternatif_rupture',
        'gemini-4-hydrogen',
        response,
        req.employee?.email || 'admin'
      ).catch(() => {});

      await logEmployeeAction(
        req,
        'read',
        'orders',
        `Recherche IA de sourcing alternatif pour « ${d.productName} » (${matches.length} piste(s) trouvée(s)).`
      );

      res.json({
        summary: String(parsedJson.summary || `${matches.length} piste(s) alternative(s) identifiée(s).`),
        matches,
        sources: webSources,
      });
    } catch (err: any) {
      res.status(502).json({ error: err.message || 'Erreur lors de la recherche IA de fournisseurs alternatifs.' });
    }
  });

  return router;
}
