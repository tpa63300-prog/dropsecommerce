import express from 'express';
import dns from 'dns/promises';
import net from 'net';
import { z } from 'zod';
import { desc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  orders,
  orderItems,
  orderStatuses,
  products,
  productVariants,
  categories,
  brands,
  suppliers,
  customers,
  carriers,
  documents,
  promotions,
  newsletterSubscribers,
  employeeLogs,
  modules,
  marginRules,
  taxRules,
  pageViews,
  aiUsageLogs,
  supplierImportDrafts,
} from '../db/schema.ts';
import { findGeminiModelMeta, getLiveAiTelemetrySummary } from './ai.ts';

function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts[0] === 10) return true;
    if (parts[0] === 127) return true;
    if (parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const low = ip.toLowerCase();
    if (low === '::1' || low === '::') return true;
    if (low.startsWith('fc') || low.startsWith('fd')) return true;
    if (low.startsWith('fe80:')) return true;
    if (low.startsWith('::ffff:')) {
      return isPrivateIp(low.slice(7));
    }
  }
  return false;
}

async function assertSafePublicUrl(rawUrl: string): Promise<URL> {
  const parsed = new URL(rawUrl.trim());
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Seules les URL http:// ou https:// sont autorisées.');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    throw new Error('Adresse hôte non autorisée.');
  }
  if (net.isIP(host)) {
    if (isPrivateIp(host)) throw new Error('Adresse IP privée ou locale bloquée.');
    return parsed;
  }
  const records = await dns.lookup(host, { all: true });
  if (!records.length) throw new Error('Impossible de résoudre le nom de domaine du fournisseur.');
  for (const r of records) {
    if (isPrivateIp(r.address)) {
      throw new Error('Résolution DNS vers une adresse IP privée ou locale bloquée.');
    }
  }
  return parsed;
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripTags(html: string): string {
  return decodeHtmlEntities(html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' '));
}

function extractMeta(html: string, key: string): string {
  const re1 = new RegExp(`<meta[^>]+(?:property|name)=["']${key}["'][^>]+content=["']([^"']+)["']`, 'i');
  const m1 = html.match(re1);
  if (m1?.[1]) return decodeHtmlEntities(m1[1]);
  const re2 = new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${key}["']`, 'i');
  const m2 = html.match(re2);
  if (m2?.[1]) return decodeHtmlEntities(m2[1]);
  return '';
}

function parsePriceNumber(val: unknown): number {
  if (typeof val === 'number' && Number.isFinite(val) && val > 0) return Number(val.toFixed(2));
  if (typeof val === 'string') {
    const cleaned = val.replace(/[^0-9.,]/g, '').replace(/,(?=\d{1,2}$)/, '.').replace(/,/g, '');
    const n = Number(cleaned);
    if (Number.isFinite(n) && n > 0 && n < 1_000_000) return Number(n.toFixed(2));
  }
  return 0;
}

function computeRecommendedPrice(
  purchasePriceHt: number,
  shippingCostHt: number,
  rules: Array<{
    id: number;
    name: string;
    supplierId: number | null;
    minPurchaseHt: number;
    maxPurchaseHt: number;
    calcType: string;
    value: number;
    includeSupplierShipping: boolean;
    roundingRule: string;
    priority: number;
    isActive: boolean;
  }>,
  supplierId: number,
  vatRate = 20
) {
  const activeRules = rules
    .filter((r) => r.isActive !== false && (r.supplierId === null || r.supplierId === supplierId))
    .sort((a, b) => {
      const aSpec = a.supplierId === supplierId ? 1 : 0;
      const bSpec = b.supplierId === supplierId ? 1 : 0;
      if (aSpec !== bSpec) return bSpec - aSpec;
      return (b.priority || 0) - (a.priority || 0);
    });

  const matched =
    activeRules.find((r) => purchasePriceHt >= (r.minPurchaseHt || 0) && (r.maxPurchaseHt <= 0 || purchasePriceHt <= r.maxPurchaseHt)) ||
    activeRules[0] ||
    null;

  const includeShipping = matched ? Boolean(matched.includeSupplierShipping) : true;
  const baseCost = purchasePriceHt + (includeShipping ? shippingCostHt : 0);
  let salePriceHt = baseCost * 1.8;

  if (matched) {
    if (matched.calcType === 'coefficient' || matched.calcType === 'multiplier') {
      salePriceHt = baseCost * (matched.value || 1.8);
    } else if (matched.calcType === 'fixed' || matched.calcType === 'fixed_margin') {
      salePriceHt = baseCost + (matched.value || 10);
    } else {
      // percentage
      salePriceHt = baseCost * (1 + (matched.value || 45) / 100);
    }
  }

  let salePriceTtc = salePriceHt * (1 + vatRate / 100);
  if ((matched?.roundingRule === '0.99' || matched?.roundingRule === 'nearest_99') && salePriceTtc >= 1) {
    salePriceTtc = Math.floor(salePriceTtc) + 0.99;
    salePriceHt = salePriceTtc / (1 + vatRate / 100);
  } else if ((matched?.roundingRule === '0.90' || matched?.roundingRule === 'nearest_90') && salePriceTtc >= 1) {
    salePriceTtc = Math.floor(salePriceTtc) + 0.9;
    salePriceHt = salePriceTtc / (1 + vatRate / 100);
  }

  const marginHt = Math.max(0, salePriceHt - baseCost);
  const marginPercent = salePriceHt > 0 ? (marginHt / salePriceHt) * 100 : 0;

  return {
    marginRuleId: matched?.id ?? null,
    marginRuleName: matched?.name ?? 'Défaut (×1,80)',
    includeShipping,
    salePriceHt: Number(salePriceHt.toFixed(2)),
    salePriceTtc: Number(salePriceTtc.toFixed(2)),
    marginHt: Number(marginHt.toFixed(2)),
    marginPercent: Number(marginPercent.toFixed(1)),
  };
}

function inferSupplierCountryIso(supplier: { name?: string; notes?: string; currency?: string }): string {
  const txt = `${supplier.name || ''} ${supplier.notes || ''}`.toLowerCase();
  if (txt.includes('chine') || txt.includes('china') || txt.includes('shenzhen') || txt.includes('hong kong') || supplier.currency === 'CNY') {
    return 'CN';
  }
  if (txt.includes('espagne') || txt.includes('spain')) return 'ES';
  if (txt.includes('allemagne') || txt.includes('germany')) return 'DE';
  if (txt.includes('italie') || txt.includes('italy')) return 'IT';
  if (txt.includes('pologne') || txt.includes('poland')) return 'PL';
  if (txt.includes('pays-bas') || txt.includes('netherlands')) return 'NL';
  return 'FR';
}

function buildDefaultSupplierCarriers(supplier: { name: string; notes?: string; currency?: string; defaultLeadTimeDays?: number }, weightKg: number) {
  const countryIso = inferSupplierCountryIso(supplier);
  const leadTimeDays = Math.max(1, Number(supplier.defaultLeadTimeDays || 5));
  const isChina = ['CN', 'HK', 'TW'].includes(countryIso);
  const w = Math.max(0.1, weightKg || 0.35);
  if (isChina) {
    return [
      {
        code: 'cainiao_eu_line',
        label: 'Ligne Spéciale UE (Suivi inclus — DDP TVA incluse)',
        costHt: Number((3.4 + w * 2.9).toFixed(2)),
        minDays: Math.max(5, leadTimeDays - 2),
        maxDays: leadTimeDays + 4,
        tracked: true,
        warehouse: 'Entrepôt Chine / Shenzhen',
      },
      {
        code: 'yunexpress',
        label: 'YunExpress Direct France',
        costHt: Number((4.8 + w * 3.6).toFixed(2)),
        minDays: 6,
        maxDays: 11,
        tracked: true,
        warehouse: 'Entrepôt Chine',
      },
      {
        code: 'dhl_express',
        label: 'DHL Express Aérien Prioritaire',
        costHt: Number((14.5 + w * 8.2).toFixed(2)),
        minDays: 3,
        maxDays: 6,
        tracked: true,
        warehouse: 'Entrepôt Chine / Hong Kong',
      },
      {
        code: 'eu_warehouse_dpd',
        label: 'DPD / GLS depuis Entrepôt Europe (si stock UE)',
        costHt: Number((4.2 + w * 1.4).toFixed(2)),
        minDays: 2,
        maxDays: 5,
        tracked: true,
        warehouse: 'Entrepôt UE (DE / ES / FR)',
      },
    ];
  }
  return [
    {
      code: 'colissimo_eu',
      label: 'Colissimo / La Poste Domicile Suivi',
      costHt: Number((4.2 + w * 1.35).toFixed(2)),
      minDays: Math.max(2, leadTimeDays),
      maxDays: leadTimeDays + 2,
      tracked: true,
      warehouse: `Entrepôt ${countryIso}`,
    },
    {
      code: 'dpd_gls',
      label: 'GLS / DPD Europe Standard',
      costHt: Number((3.9 + w * 1.2).toFixed(2)),
      minDays: 2,
      maxDays: 4,
      tracked: true,
      warehouse: `Entrepôt ${countryIso}`,
    },
    {
      code: 'chronopost_24',
      label: 'Chronopost / UPS Express 24-48h',
      costHt: Number((8.9 + w * 2.4).toFixed(2)),
      minDays: 1,
      maxDays: 2,
      tracked: true,
      warehouse: `Entrepôt ${countryIso}`,
    },
  ];
}

// Public route: track storefront page view (mounted under /api/storefront)
export function createPublicAnalyticsRouter() {
  const router = express.Router();

  router.post('/track-view', async (req, res) => {
    const parsed = z
      .object({
        pageType: z.enum(['home', 'product', 'category', 'cms', 'cart', 'checkout', 'search', 'contact', 'account']).default('home'),
        path: z.string().min(1).max(300).default('/'),
        pageTitle: z.string().max(240).default(''),
        productId: z.number().int().positive().nullable().optional(),
        categoryId: z.number().int().positive().nullable().optional(),
        languageIso: z.string().max(10).default('fr'),
        source: z.enum(['direct', 'seo', 'marketplace', 'social', 'newsletter', 'other']).default('direct'),
        sessionKey: z.string().max(80).default(''),
        durationSec: z.number().int().min(0).max(7200).default(0),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({ error: 'Données de visite invalides.' });
    }

    try {
      await db.insert(pageViews).values({
        pageType: parsed.data.pageType,
        path: parsed.data.path.slice(0, 300),
        pageTitle: parsed.data.pageTitle.slice(0, 240),
        productId: parsed.data.productId ?? null,
        categoryId: parsed.data.categoryId ?? null,
        languageIso: parsed.data.languageIso.slice(0, 10).toLowerCase(),
        source: parsed.data.source,
        sessionKey: parsed.data.sessionKey.slice(0, 80),
        durationSec: parsed.data.durationSec,
      });
      res.status(201).json({ ok: true });
    } catch (err) {
      console.error('[track-view] error:', err);
      res.status(500).json({ error: 'Erreur enregistrement visite.' });
    }
  });

  return router;
}

// Protected admin routes: mounted under /api (already behind Firebase Auth + attachEmployeeContext)
export function createAnalyticsAndClipperAdminRouter(
  enforcePermission: (req: any, res: any, moduleKey: string, action: 'read' | 'write' | 'delete') => boolean,
  logEmployeeAction: (req: any, action: string, resource: string, details: string) => Promise<void>
) {
  const router = express.Router();

  // =========================================================================
  // GET /api/analytics/overview — Module Statistiques & Analytics Pro 360°
  // =========================================================================
  router.get('/analytics/overview', async (req: any, res) => {
    try {
      const periodParam = String(req.query.period || 'year');
      const yearParam = String(req.query.year || new Date().getFullYear());
      const channelParam = String(req.query.channel || 'all');

      const [
        allOrders,
        allItems,
        allStatuses,
        allProducts,
        allVariants,
        allCategories,
        allBrands,
        allSuppliers,
        allCustomers,
        allCarriers,
        allDocuments,
        allPromos,
        allNewsletter,
        allEmpLogs,
        allViews,
        allAiLogs,
        [analyticsMod],
      ] = await Promise.all([
        db.select().from(orders).orderBy(desc(orders.createdAt)),
        db.select().from(orderItems),
        db.select().from(orderStatuses),
        db.select().from(products),
        db.select().from(productVariants),
        db.select().from(categories),
        db.select().from(brands),
        db.select().from(suppliers),
        db.select().from(customers),
        db.select().from(carriers),
        db.select().from(documents),
        db.select().from(promotions),
        db.select().from(newsletterSubscribers),
        db.select().from(employeeLogs).orderBy(desc(employeeLogs.createdAt)).limit(500),
        db.select().from(pageViews).orderBy(desc(pageViews.createdAt)).limit(5000),
        db.select().from(aiUsageLogs).orderBy(desc(aiUsageLogs.createdAt)).limit(5000),
        db.select().from(modules).where(eq(modules.code, 'analytics_pro')).limit(1),
      ]);

      const cfg = (analyticsMod?.config || {}) as Record<string, any>;
      const excludeCancelled = cfg.excludeCancelledOrders !== false;
      const topLimit = Math.max(3, Math.min(50, Number(cfg.topLimit) || 10));
      const costPer1kIn = Number(cfg.costPer1kInputEur ?? 0.00014);
      const costPer1kOut = Number(cfg.costPer1kOutputEur ?? 0.00055);

      const statusById = new Map(allStatuses.map((s) => [s.id, s]));
      const productById = new Map(allProducts.map((p) => [p.id, p]));
      const categoryById = new Map(allCategories.map((c) => [c.id, c]));
      const brandById = new Map(allBrands.map((b) => [b.id, b]));
      const supplierById = new Map(allSuppliers.map((s) => [s.id, s]));
      const customerById = new Map(allCustomers.map((c) => [c.id, c]));
      const carrierById = new Map(allCarriers.map((c) => [c.id, c]));

      const isCancelledOrRefunded = (o: typeof allOrders[number]) => {
        const st = o.statusId ? statusById.get(o.statusId) : undefined;
        const code = (st?.code || '').toLowerCase();
        const name = (st?.name || '').toLowerCase();
        return (
          o.paymentStatus === 'annule' ||
          o.paymentStatus === 'rembourse' ||
          code.includes('cancel') ||
          code.includes('annul') ||
          code.includes('refund') ||
          code.includes('rembours') ||
          name.includes('annul') ||
          (st?.refundMode && st.refundMode !== 'none')
        );
      };

      // Available years across orders, page views, and AI usage
      const yearSet = new Set<number>([new Date().getFullYear()]);
      for (const o of allOrders) yearSet.add(new Date(o.createdAt).getFullYear());
      for (const v of allViews) yearSet.add(new Date(v.createdAt).getFullYear());
      for (const a of allAiLogs) yearSet.add(new Date(a.createdAt).getFullYear());
      const availableYears = Array.from(yearSet).sort((a, b) => b - a);

      const now = new Date();
      const parsedYear = /^\d{4}$/.test(yearParam) ? Number(yearParam) : now.getFullYear();

      const inDateRange = (d: Date | string) => {
        const dt = new Date(d);
        if (periodParam === 'all') return true;
        if (periodParam === '30d') return now.getTime() - dt.getTime() <= 30 * 86400 * 1000;
        if (periodParam === '90d') return now.getTime() - dt.getTime() <= 90 * 86400 * 1000;
        if (periodParam === '12m') return now.getTime() - dt.getTime() <= 365 * 86400 * 1000;
        return dt.getFullYear() === parsedYear;
      };

      const ordersInRangeAll = allOrders.filter(
        (o) => inDateRange(o.createdAt) && (channelParam === 'all' || o.marketplaceSource === channelParam)
      );
      const validOrders = excludeCancelled ? ordersInRangeAll.filter((o) => !isCancelledOrRefunded(o)) : ordersInRangeAll;
      const cancelledOrders = ordersInRangeAll.filter((o) => isCancelledOrRefunded(o));
      const validOrderIds = new Set(validOrders.map((o) => o.id));
      const validItems = allItems.filter((it) => validOrderIds.has(it.orderId));

      // KPIs
      const revenueTtc = validOrders.reduce((s, o) => s + Number(o.totalTtc || 0), 0);
      const revenueHt = validOrders.reduce((s, o) => s + Number(o.subtotalHt || 0), 0);
      const shippingHt = validOrders.reduce((s, o) => s + Number(o.shippingHt || 0), 0);
      const taxTotal = validOrders.reduce((s, o) => s + Number(o.taxTotal || 0), 0);
      const marginHt = validOrders.reduce((s, o) => s + Number(o.estimatedMarginHt || 0), 0);
      const marginRate = revenueHt > 0 ? (marginHt / revenueHt) * 100 : 0;
      const avgBasketTtc = validOrders.length > 0 ? revenueTtc / validOrders.length : 0;
      const unitsSold = validItems.reduce((s, it) => s + Number(it.quantity || 0), 0);
      const deliveredCount = ordersInRangeAll.filter((o) => o.statusId && statusById.get(o.statusId)?.isDelivered).length;
      const deliveryRate = ordersInRangeAll.length > 0 ? (deliveredCount / ordersInRangeAll.length) * 100 : 0;
      const cancelRate = ordersInRangeAll.length > 0 ? (cancelledOrders.length / ordersInRangeAll.length) * 100 : 0;
      const refundedTotal = ordersInRangeAll.reduce(
        (s, o) => s + Number((o.refundDetails as any)?.amount || 0),
        0
      );
      const newCustomersCount = allCustomers.filter((c) => inDateRange(c.createdAt)).length;

      // Multi-year summary (always computed across all years for comparison!)
      const yearlyMap = new Map<
        number,
        { year: number; orders: number; cancelled: number; revenueTtc: number; revenueHt: number; marginHt: number; units: number; views: number; aiTokens: number }
      >();
      for (const yr of availableYears) {
        yearlyMap.set(yr, { year: yr, orders: 0, cancelled: 0, revenueTtc: 0, revenueHt: 0, marginHt: 0, units: 0, views: 0, aiTokens: 0 });
      }
      const orderYearMap = new Map<number, number>();
      const orderValidGlobal = new Set<number>();
      for (const o of allOrders) {
        if (channelParam !== 'all' && o.marketplaceSource !== channelParam) continue;
        const yr = new Date(o.createdAt).getFullYear();
        const row = yearlyMap.get(yr);
        if (!row) continue;
        if (isCancelledOrRefunded(o)) {
          row.cancelled += 1;
          if (excludeCancelled) continue;
        }
        row.orders += 1;
        row.revenueTtc += Number(o.totalTtc || 0);
        row.revenueHt += Number(o.subtotalHt || 0);
        row.marginHt += Number(o.estimatedMarginHt || 0);
        orderYearMap.set(o.id, yr);
        orderValidGlobal.add(o.id);
      }
      for (const it of allItems) {
        if (!orderValidGlobal.has(it.orderId)) continue;
        const yr = orderYearMap.get(it.orderId);
        if (yr && yearlyMap.has(yr)) yearlyMap.get(yr)!.units += Number(it.quantity || 0);
      }
      for (const v of allViews) {
        const yr = new Date(v.createdAt).getFullYear();
        if (yearlyMap.has(yr)) yearlyMap.get(yr)!.views += 1;
      }
      for (const a of allAiLogs) {
        const yr = new Date(a.createdAt).getFullYear();
        if (yearlyMap.has(yr)) yearlyMap.get(yr)!.aiTokens += Number(a.totalTokens || 0);
      }
      const byYear = Array.from(yearlyMap.values()).sort((a, b) => a.year - b.year);

      // Monthly evolution for selected year
      const monthNames = ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin', 'Juil', 'Août', 'Sep', 'Oct', 'Nov', 'Déc'];
      const monthly = monthNames.map((label, idx) => ({
        monthIndex: idx,
        label,
        orders: 0,
        revenueTtc: 0,
        marginHt: 0,
        views: 0,
        aiTokens: 0,
      }));
      for (const o of allOrders) {
        const dt = new Date(o.createdAt);
        if (dt.getFullYear() !== parsedYear) continue;
        if (channelParam !== 'all' && o.marketplaceSource !== channelParam) continue;
        if (excludeCancelled && isCancelledOrRefunded(o)) continue;
        const m = monthly[dt.getMonth()];
        m.orders += 1;
        m.revenueTtc += Number(o.totalTtc || 0);
        m.marginHt += Number(o.estimatedMarginHt || 0);
      }
      for (const v of allViews) {
        const dt = new Date(v.createdAt);
        if (dt.getFullYear() === parsedYear) monthly[dt.getMonth()].views += 1;
      }
      for (const a of allAiLogs) {
        const dt = new Date(a.createdAt);
        if (dt.getFullYear() === parsedYear) monthly[dt.getMonth()].aiTokens += Number(a.totalTokens || 0);
      }

      // Sales by Marketplace / Channel
      const mpMap = new Map<string, { code: string; orders: number; revenueTtc: number; marginHt: number; avgBasket: number; sharePct: number }>();
      for (const o of validOrders) {
        const code = o.marketplaceSource || 'boutique_directe';
        const cur = mpMap.get(code) || { code, orders: 0, revenueTtc: 0, marginHt: 0, avgBasket: 0, sharePct: 0 };
        cur.orders += 1;
        cur.revenueTtc += Number(o.totalTtc || 0);
        cur.marginHt += Number(o.estimatedMarginHt || 0);
        mpMap.set(code, cur);
      }
      const byMarketplace = Array.from(mpMap.values())
        .map((r) => ({
          ...r,
          avgBasket: r.orders > 0 ? r.revenueTtc / r.orders : 0,
          sharePct: revenueTtc > 0 ? (r.revenueTtc / revenueTtc) * 100 : 0,
        }))
        .sort((a, b) => b.revenueTtc - a.revenueTtc);

      // Sales by Supplier (+ Stock Source breakdown)
      const supMap = new Map<string, { supplierId: number | null; name: string; countryIso: string; orders: number; units: number; revenueTtc: number; costHt: number; marginHt: number }>();
      const supOrderSeen = new Map<string, Set<number>>();
      const stockSourceBreakdown = {
        internal: { label: 'Stock interne (Dépôt)', units: 0, revenueTtc: 0 },
        supplier_virtual: { label: 'Stock virtuel fournisseur', units: 0, revenueTtc: 0 },
        marketplace_stock: { label: 'Stock chez Marketplaces', units: 0, revenueTtc: 0 },
      };

      // Top Products / Categories / Brands
      const prodMap = new Map<string, { productId: number | null; sku: string; name: string; units: number; revenueTtc: number; costHt: number; marginHt: number; orders: number }>();
      const catMap = new Map<string, { categoryId: number | null; name: string; units: number; revenueTtc: number; marginHt: number; productCount: number }>();
      const brandMap = new Map<string, { brandId: number | null; name: string; units: number; revenueTtc: number; marginHt: number; productCount: number }>();

      for (const it of validItems) {
        const qty = Number(it.quantity || 0);
        const lineTtc = Number(it.unitPriceTtc || 0) * qty;
        const lineHt = Number(it.unitPriceHt || 0) * qty;
        const lineCost = Number(it.unitCostHt || 0) * qty;
        const lineMargin = lineHt - lineCost;

        // Stock source
        const srcKey = (it.stockSource === 'marketplace_stock' || it.stockSource === 'supplier_virtual' ? it.stockSource : 'internal') as keyof typeof stockSourceBreakdown;
        stockSourceBreakdown[srcKey].units += qty;
        stockSourceBreakdown[srcKey].revenueTtc += lineTtc;

        // Supplier
        const sup = it.supplierId ? supplierById.get(it.supplierId) : undefined;
        const sKey = sup ? String(sup.id) : it.stockSource === 'marketplace_stock' ? 'mp' : 'internal';
        const sName = sup ? sup.name : it.stockSource === 'marketplace_stock' ? 'Entrepôts Marketplaces (FBA/Octopia)' : 'Dépôt interne';
        const sCur = supMap.get(sKey) || { supplierId: sup?.id ?? null, name: sName, countryIso: sup ? inferSupplierCountryIso(sup) : 'FR', orders: 0, units: 0, revenueTtc: 0, costHt: 0, marginHt: 0 };
        sCur.units += qty;
        sCur.revenueTtc += lineTtc;
        sCur.costHt += lineCost;
        sCur.marginHt += lineMargin;
        if (!supOrderSeen.has(sKey)) supOrderSeen.set(sKey, new Set());
        supOrderSeen.get(sKey)!.add(it.orderId);
        sCur.orders = supOrderSeen.get(sKey)!.size;
        supMap.set(sKey, sCur);

        // Product
        const pKey = it.productId ? String(it.productId) : it.sku || it.productName;
        const pCur = prodMap.get(pKey) || { productId: it.productId ?? null, sku: it.sku, name: it.productName, units: 0, revenueTtc: 0, costHt: 0, marginHt: 0, orders: 0 };
        pCur.units += qty;
        pCur.revenueTtc += lineTtc;
        pCur.costHt += lineCost;
        pCur.marginHt += lineMargin;
        pCur.orders += 1;
        prodMap.set(pKey, pCur);

        // Category & Brand
        const prod = it.productId ? productById.get(it.productId) : undefined;
        const cat = prod?.categoryId ? categoryById.get(prod.categoryId) : undefined;
        const cKey = cat ? String(cat.id) : 'none';
        const cCur = catMap.get(cKey) || {
          categoryId: cat?.id ?? null,
          name: cat?.name || 'Sans catégorie',
          units: 0,
          revenueTtc: 0,
          marginHt: 0,
          productCount: cat ? allProducts.filter((p) => !p.isDraft && p.categoryId === cat.id).length : 0,
        };
        cCur.units += qty;
        cCur.revenueTtc += lineTtc;
        cCur.marginHt += lineMargin;
        catMap.set(cKey, cCur);

        const br = prod?.brandId ? brandById.get(prod.brandId) : undefined;
        const bKey = br ? String(br.id) : 'none';
        const bCur = brandMap.get(bKey) || {
          brandId: br?.id ?? null,
          name: br?.name || 'Sans marque',
          units: 0,
          revenueTtc: 0,
          marginHt: 0,
          productCount: br ? allProducts.filter((p) => !p.isDraft && p.brandId === br.id).length : 0,
        };
        bCur.units += qty;
        bCur.revenueTtc += lineTtc;
        bCur.marginHt += lineMargin;
        brandMap.set(bKey, bCur);
      }

      const bySupplier = Array.from(supMap.values()).sort((a, b) => b.revenueTtc - a.revenueTtc);
      const topProducts = Array.from(prodMap.values()).sort((a, b) => b.revenueTtc - a.revenueTtc).slice(0, topLimit);
      const topCategories = Array.from(catMap.values()).sort((a, b) => b.revenueTtc - a.revenueTtc).slice(0, topLimit);
      const topBrands = Array.from(brandMap.values()).sort((a, b) => b.revenueTtc - a.revenueTtc).slice(0, topLimit);

      // Top Customers
      const custMap = new Map<string, { customerId: number | null; name: string; email: string; city: string; countryIso: string; source: string; orders: number; revenueTtc: number; avgBasket: number; lastOrderAt: string }>();
      for (const o of validOrders) {
        const cust = o.customerId ? customerById.get(o.customerId) : undefined;
        const key = cust ? String(cust.id) : `${(o.shippingAddress as any)?.firstName || ''}_${(o.shippingAddress as any)?.lastName || ''}`;
        const cur = custMap.get(key) || {
          customerId: cust?.id ?? null,
          name: cust ? `${cust.firstName} ${cust.lastName}`.trim() : `${(o.shippingAddress as any)?.firstName || 'Client'} ${(o.shippingAddress as any)?.lastName || 'invité'}`.trim(),
          email: cust?.email || '',
          city: cust?.city || (o.shippingAddress as any)?.city || '',
          countryIso: cust?.countryIso || (o.shippingAddress as any)?.countryIso || 'FR',
          source: cust?.marketplaceSource || o.marketplaceSource || 'boutique_directe',
          orders: 0,
          revenueTtc: 0,
          avgBasket: 0,
          lastOrderAt: new Date(o.createdAt).toISOString(),
        };
        cur.orders += 1;
        cur.revenueTtc += Number(o.totalTtc || 0);
        if (new Date(o.createdAt).getTime() > new Date(cur.lastOrderAt).getTime()) {
          cur.lastOrderAt = new Date(o.createdAt).toISOString();
        }
        custMap.set(key, cur);
      }
      const allCustStats = Array.from(custMap.values()).map((c) => ({
        ...c,
        avgBasket: c.orders > 0 ? c.revenueTtc / c.orders : 0,
      }));
      const repeatCustomersCount = allCustStats.filter((c) => c.orders > 1).length;
      const topCustomers = allCustStats.sort((a, b) => b.revenueTtc - a.revenueTtc).slice(0, topLimit);

      // Page Views (real tracked storefront visits)
      const viewsInRange = allViews.filter((v) => inDateRange(v.createdAt));
      const uniqueSessions = new Set(viewsInRange.map((v) => v.sessionKey).filter(Boolean)).size;
      const pageMap = new Map<string, { path: string; title: string; pageType: string; productId: number | null; views: number; avgDurationSec: number; totalDur: number }>();
      const viewSourceMap = new Map<string, number>();
      const viewTypeMap = new Map<string, number>();
      const viewLangMap = new Map<string, number>();
      for (const v of viewsInRange) {
        const key = `${v.pageType}::${v.path}`;
        const cur = pageMap.get(key) || {
          path: v.path,
          title: v.pageTitle || v.path,
          pageType: v.pageType,
          productId: v.productId ?? null,
          views: 0,
          avgDurationSec: 0,
          totalDur: 0,
        };
        cur.views += 1;
        cur.totalDur += Number(v.durationSec || 0);
        if (v.pageTitle && cur.title === cur.path) cur.title = v.pageTitle;
        pageMap.set(key, cur);
        viewSourceMap.set(v.source || 'direct', (viewSourceMap.get(v.source || 'direct') || 0) + 1);
        viewTypeMap.set(v.pageType || 'home', (viewTypeMap.get(v.pageType || 'home') || 0) + 1);
        viewLangMap.set((v.languageIso || 'fr').toUpperCase(), (viewLangMap.get((v.languageIso || 'fr').toUpperCase()) || 0) + 1);
      }
      const topPages = Array.from(pageMap.values())
        .map((p) => ({
          path: p.path,
          title: p.title,
          pageType: p.pageType,
          productId: p.productId,
          views: p.views,
          avgDurationSec: p.views > 0 ? Math.round(p.totalDur / p.views) : 0,
        }))
        .sort((a, b) => b.views - a.views)
        .slice(0, topLimit);
      const topViewedProducts = topPages.filter((p) => p.pageType === 'product').slice(0, topLimit);

      // AI Token Usage
      const aiInRange = allAiLogs.filter((a) => inDateRange(a.createdAt));
      const aiThisMonth = allAiLogs.filter((a) => {
        const dt = new Date(a.createdAt);
        return dt.getFullYear() === now.getFullYear() && dt.getMonth() === now.getMonth();
      });
      const aiPromptTokens = aiInRange.reduce((s, a) => s + Number(a.promptTokens || 0), 0);
      const aiCompletionTokens = aiInRange.reduce((s, a) => s + Number(a.completionTokens || 0), 0);
      const aiTotalTokens = aiInRange.reduce((s, a) => s + Number(a.totalTokens || 0), 0);
      const aiMonthTokens = aiThisMonth.reduce((s, a) => s + Number(a.totalTokens || 0), 0);

      const aiByFeatureMap = new Map<string, { feature: string; calls: number; promptTokens: number; completionTokens: number; totalTokens: number; costEur: number }>();
      const aiByModelMap = new Map<
        string,
        {
          model: string;
          label: string;
          isNew: boolean;
          billingType: 'free' | 'paid';
          family: string;
          calls: number;
          promptTokens: number;
          completionTokens: number;
          totalTokens: number;
          costEur: number;
        }
      >();
      const aiByEmployeeMap = new Map<string, { employee: string; calls: number; totalTokens: number }>();
      let aiEstimatedCostEur = 0;
      let newModelsTokens = 0;
      let legacyModelsTokens = 0;
      let newModelsCalls = 0;
      let legacyModelsCalls = 0;

      for (const a of aiInRange) {
        const meta = findGeminiModelMeta(a.model);
        const storedCost = Number(a.estimatedCostEur || 0);
        const fallbackCost =
          (Number(a.promptTokens || 0) / 1000) * meta.costPer1kInputEur +
          (Number(a.completionTokens || 0) / 1000) * meta.costPer1kOutputEur;
        const c = storedCost > 0 ? storedCost : fallbackCost;
        const tot = Number(a.totalTokens || 0);
        aiEstimatedCostEur += c;
        if (meta.isNew) {
          newModelsTokens += tot;
          newModelsCalls += 1;
        } else {
          legacyModelsTokens += tot;
          legacyModelsCalls += 1;
        }

        const fCur = aiByFeatureMap.get(a.feature) || { feature: a.feature, calls: 0, promptTokens: 0, completionTokens: 0, totalTokens: 0, costEur: 0 };
        fCur.calls += 1;
        fCur.promptTokens += Number(a.promptTokens || 0);
        fCur.completionTokens += Number(a.completionTokens || 0);
        fCur.totalTokens += tot;
        fCur.costEur += c;
        aiByFeatureMap.set(a.feature, fCur);

        const mCur = aiByModelMap.get(a.model) || {
          model: a.model,
          label: meta.label,
          isNew: meta.isNew,
          billingType: meta.billingType,
          family: meta.family,
          calls: 0,
          promptTokens: 0,
          completionTokens: 0,
          totalTokens: 0,
          costEur: 0,
        };
        mCur.calls += 1;
        mCur.promptTokens += Number(a.promptTokens || 0);
        mCur.completionTokens += Number(a.completionTokens || 0);
        mCur.totalTokens += tot;
        mCur.costEur += c;
        aiByModelMap.set(a.model, mCur);

        const eKey = a.employeeEmail || 'admin';
        const eCur = aiByEmployeeMap.get(eKey) || { employee: eKey, calls: 0, totalTokens: 0 };
        eCur.calls += 1;
        eCur.totalTokens += tot;
        aiByEmployeeMap.set(eKey, eCur);
      }
      const liveAiTelemetry = await getLiveAiTelemetrySummary().catch(() => null);

      // Payments, Risk & Refunds
      const payMethodMap = new Map<string, { name: string; count: number; revenueTtc: number }>();
      const refundModeMap = new Map<string, { mode: string; count: number; amount: number }>();
      let riskSum = 0;
      let riskCount = 0;
      let highRiskOrders = 0;
      for (const o of ordersInRangeAll) {
        const pName = o.paymentMethodName || 'Non renseigné';
        const pCur = payMethodMap.get(pName) || { name: pName, count: 0, revenueTtc: 0 };
        pCur.count += 1;
        pCur.revenueTtc += Number(o.totalTtc || 0);
        payMethodMap.set(pName, pCur);

        const score = o.paymentRiskScore ?? (o.paymentDetails as any)?.riskScore ?? null;
        if (typeof score === 'number' && Number.isFinite(score)) {
          riskSum += score;
          riskCount += 1;
          if (score >= 60) highRiskOrders += 1;
        }
        const rd = o.refundDetails as any;
        if (rd && Number(rd.amount || 0) > 0) {
          const m = rd.refundMode || 'virement_rib';
          const rCur = refundModeMap.get(m) || { mode: m, count: 0, amount: 0 };
          rCur.count += 1;
          rCur.amount += Number(rd.amount || 0);
          refundModeMap.set(m, rCur);
        }
      }

      // Carriers & Countries
      const carrierMap = new Map<string, { name: string; count: number; shippingHt: number }>();
      const countryMap = new Map<string, { iso: string; count: number; revenueTtc: number }>();
      for (const o of validOrders) {
        const car = o.carrierId ? carrierById.get(o.carrierId)?.name || 'Autre' : 'Non assigné';
        const cCur = carrierMap.get(car) || { name: car, count: 0, shippingHt: 0 };
        cCur.count += 1;
        cCur.shippingHt += Number(o.shippingHt || 0);
        carrierMap.set(car, cCur);

        const iso = String((o.shippingAddress as any)?.countryIso || 'FR').toUpperCase();
        const coCur = countryMap.get(iso) || { iso, count: 0, revenueTtc: 0 };
        coCur.count += 1;
        coCur.revenueTtc += Number(o.totalTtc || 0);
        countryMap.set(iso, coCur);
      }

      // Stock Valuation (published products only vs drafts count)
      const publishedProducts = allProducts.filter((p) => !p.isDraft);
      const draftProductsCount = allProducts.filter((p) => p.isDraft).length;
      const supplierDraftsPending = (await db.select().from(supplierImportDrafts).where(eq(supplierImportDrafts.status, 'draft'))).length;
      let internalUnits = 0;
      let internalValueCostHt = 0;
      let internalValueSaleTtc = 0;
      let virtualUnits = 0;
      let marketplaceUnits = 0;
      let lowStockCount = 0;

      for (const p of publishedProducts) {
        const intQty = Math.max(0, Number(p.internalStock || 0));
        internalUnits += intQty;
        internalValueCostHt += intQty * Number(p.purchasePriceHt || 0);
        internalValueSaleTtc += intQty * Number(p.salePriceTtc || 0);
        virtualUnits += Math.max(0, Number(p.virtualStock || 0) - Number(p.bufferStock || 0));
        for (const ms of (p.marketplaceStocks || []) as any[]) {
          marketplaceUnits += Math.max(0, Number(ms.quantity || 0));
        }
        if (intQty <= Number(p.lowStockThreshold || 0)) lowStockCount += 1;
      }
      for (const v of allVariants) {
        for (const ms of (v.marketplaceStocks || []) as any[]) {
          marketplaceUnits += Math.max(0, Number(ms.quantity || 0));
        }
      }

      // Team, Documents & Promos
      const docsInRange = allDocuments.filter((d) => inDateRange(d.createdAt));
      const empActionMap = new Map<string, { name: string; count: number }>();
      for (const l of allEmpLogs.filter((x) => inDateRange(x.createdAt))) {
        const k = l.employeeName || l.employeeEmail || 'Admin';
        const cur = empActionMap.get(k) || { name: k, count: 0 };
        cur.count += 1;
        empActionMap.set(k, cur);
      }

      res.json({
        period: periodParam,
        year: parsedYear,
        channel: channelParam,
        availableYears,
        kpis: {
          revenueTtc: Number(revenueTtc.toFixed(2)),
          revenueHt: Number(revenueHt.toFixed(2)),
          shippingHt: Number(shippingHt.toFixed(2)),
          taxTotal: Number(taxTotal.toFixed(2)),
          marginHt: Number(marginHt.toFixed(2)),
          marginRate: Number(marginRate.toFixed(1)),
          avgBasketTtc: Number(avgBasketTtc.toFixed(2)),
          ordersCount: validOrders.length,
          totalOrdersWithCancelled: ordersInRangeAll.length,
          cancelledCount: cancelledOrders.length,
          unitsSold,
          deliveryRate: Number(deliveryRate.toFixed(1)),
          cancelRate: Number(cancelRate.toFixed(1)),
          refundedTotal: Number(refundedTotal.toFixed(2)),
          customersTotal: allCustomers.length,
          newCustomersCount,
          repeatCustomersCount,
          conversionRate: uniqueSessions > 0 ? Number(((validOrders.length / uniqueSessions) * 100).toFixed(2)) : 0,
        },
        byYear,
        monthly,
        byMarketplace,
        bySupplier,
        stockSourceBreakdown: Object.values(stockSourceBreakdown),
        topProducts,
        topCategories,
        topBrands,
        topCustomers,
        traffic: {
          totalViews: viewsInRange.length,
          uniqueSessions,
          topPages,
          topViewedProducts,
          bySource: Array.from(viewSourceMap.entries()).map(([source, count]) => ({ source, count })).sort((a, b) => b.count - a.count),
          byPageType: Array.from(viewTypeMap.entries()).map(([pageType, count]) => ({ pageType, count })).sort((a, b) => b.count - a.count),
          byLanguage: Array.from(viewLangMap.entries()).map(([lang, count]) => ({ lang, count })).sort((a, b) => b.count - a.count),
        },
        ai: {
          totalCalls: aiInRange.length,
          promptTokens: aiPromptTokens,
          completionTokens: aiCompletionTokens,
          totalTokens: aiTotalTokens,
          estimatedCostEur: Number(aiEstimatedCostEur.toFixed(4)),
          currentMonthTokens: aiMonthTokens,
          monthlyBudget: Number(cfg.monthlyAiTokenBudget || liveAiTelemetry?.freeDailyTokenLimit || 500000),
          newModelsTokens,
          legacyModelsTokens,
          newModelsCalls,
          legacyModelsCalls,
          telemetry: liveAiTelemetry,
          byFeature: Array.from(aiByFeatureMap.values()).sort((a, b) => b.totalTokens - a.totalTokens),
          byModel: Array.from(aiByModelMap.values()).sort((a, b) => b.totalTokens - a.totalTokens),
          byEmployee: Array.from(aiByEmployeeMap.values()).sort((a, b) => b.totalTokens - a.totalTokens),
        },
        payments: {
          byMethod: Array.from(payMethodMap.values()).sort((a, b) => b.revenueTtc - a.revenueTtc),
          avgRiskScore: riskCount > 0 ? Number((riskSum / riskCount).toFixed(1)) : null,
          evaluatedCount: riskCount,
          highRiskOrders,
          refundedTotal: Number(refundedTotal.toFixed(2)),
          refundsByMode: Array.from(refundModeMap.values()).sort((a, b) => b.amount - a.amount),
        },
        logistics: {
          byCarrier: Array.from(carrierMap.values()).sort((a, b) => b.count - a.count),
          byCountry: Array.from(countryMap.values()).sort((a, b) => b.revenueTtc - a.revenueTtc),
        },
        stock: {
          publishedProducts: publishedProducts.length,
          activeProducts: publishedProducts.filter((p) => p.isActive).length,
          draftProductsCount,
          supplierDraftsPending,
          internalUnits,
          internalValueCostHt: Number(internalValueCostHt.toFixed(2)),
          internalValueSaleTtc: Number(internalValueSaleTtc.toFixed(2)),
          virtualUnits,
          marketplaceUnits,
          lowStockCount,
        },
        operations: {
          documentsCount: docsInRange.length,
          invoicesCount: docsInRange.filter((d) => d.type === 'invoice').length,
          deliverySlipsCount: docsInRange.filter((d) => d.type === 'delivery_slip').length,
          creditSlipsCount: docsInRange.filter((d) => d.type === 'credit_slip').length,
          activePromotions: allPromos.filter((p) => p.isActive).length,
          totalPromoUses: allPromos.reduce((s, p) => s + Number(p.usedCount || 0), 0),
          newsletterActive: allNewsletter.filter((n) => n.status === 'subscribed').length,
          newsletterTotal: allNewsletter.length,
          topEmployees: Array.from(empActionMap.values()).sort((a, b) => b.count - a.count).slice(0, 8),
        },
      });
    } catch (err) {
      console.error('[analytics/overview] error:', err);
      res.status(500).json({ error: 'Erreur lors du calcul des statistiques.' });
    }
  });

  // =========================================================================
  // POST /api/suppliers/:id/clip-product — Clipper Web Fournisseur (SSRF-safe)
  // Extrait automatiquement titre, prix achat, description, poids, images,
  // variantes/attributs, règle de marge calculée & transporteurs fournisseur.
  // =========================================================================
  router.post('/suppliers/:id/clip-product', async (req: any, res) => {
    if (!enforcePermission(req, res, 'suppliers', 'write')) return;
    const supplierId = Number(req.params.id);
    if (!Number.isInteger(supplierId) || supplierId <= 0) {
      return res.status(400).json({ error: 'Fournisseur invalide.' });
    }

    const parsed = z
      .object({
        productUrl: z.string().min(8).max(1500),
        selectedVariant: z.string().max(180).optional(),
        importMode: z.enum(['full_product', 'single_attribute']).default('full_product'),
        fallbackTitle: z.string().max(260).optional(),
        fallbackPrice: z.number().min(0).optional(),
        fallbackWeightKg: z.number().min(0).optional(),
        fallbackDescription: z.string().max(5000).optional(),
        fallbackImages: z.array(z.string().max(1000)).max(12).optional(),
        fallbackSku: z.string().max(120).optional(),
        saveAsDraft: z.boolean().default(true),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({ error: 'Paramètres de capture produit invalides.' });
    }

    try {
      const [supplier] = await db.select().from(suppliers).where(eq(suppliers.id, supplierId)).limit(1);
      if (!supplier) return res.status(404).json({ error: 'Fournisseur introuvable.' });

      let safeUrl: URL;
      try {
        safeUrl = await assertSafePublicUrl(parsed.data.productUrl);
      } catch (urlErr: any) {
        return res.status(400).json({ error: urlErr.message || 'URL fournisseur non autorisée.' });
      }

      let title = parsed.data.fallbackTitle?.trim() || '';
      let description = parsed.data.fallbackDescription?.trim() || '';
      let sku = parsed.data.fallbackSku?.trim() || '';
      let purchasePriceHt = parsed.data.fallbackPrice || 0;
      let weightKg = parsed.data.fallbackWeightKg || 0;
      const imagesSet = new Set<string>(
        (parsed.data.fallbackImages || []).filter((u) => /^https?:\/\//i.test(u))
      );
      const variantsFound: Array<{ label: string; sku: string; priceHt: number }> = [];
      let fetchWarning = '';

      // Server-side safe HTML metadata fetch (hop-by-hop SSRF validation on redirects, 9s timeout, 1.5 Mo max)
      try {
        let currentFetchUrl = safeUrl.toString();
        let resp: globalThis.Response | null = null;
        const MAX_REDIRECTS = 3;
        for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
          const hopSafeUrl = await assertSafePublicUrl(currentFetchUrl);
          const controller = new AbortController();
          const timeout = setTimeout(() => controller.abort(), 9000);
          try {
            resp = await fetch(hopSafeUrl.toString(), {
              method: 'GET',
              redirect: 'manual',
              signal: controller.signal,
              headers: {
                'User-Agent': 'Mozilla/5.0 (compatible; ERP-ProductClipper/1.0)',
                Accept: 'text/html,application/xhtml+xml',
              },
            });
          } finally {
            clearTimeout(timeout);
          }
          if (resp.status >= 300 && resp.status < 400) {
            const loc = resp.headers.get('location');
            if (!loc) break;
            currentFetchUrl = new URL(loc, hopSafeUrl).toString();
            resp = null;
            continue;
          }
          break;
        }

        if (resp && resp.ok) {
          const rawBuf = await resp.arrayBuffer();
          const html = new TextDecoder('utf-8', { fatal: false }).decode(rawBuf.slice(0, 1_500_000));

          // 1. JSON-LD Product blocks
          const ldMatches = html.match(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi) || [];
          for (const block of ldMatches.slice(0, 8)) {
            const inner = block.replace(/^<script[^>]*>/i, '').replace(/<\/script>$/i, '').trim();
            try {
              const json = JSON.parse(inner);
              const nodes = Array.isArray(json) ? json : json['@graph'] ? json['@graph'] : [json];
              for (const node of nodes) {
                if (!node || typeof node !== 'object') continue;
                const t = String(node['@type'] || '').toLowerCase();
                if (!t.includes('product')) continue;
                if (!title && node.name) title = decodeHtmlEntities(String(node.name));
                if (!description && node.description) description = stripTags(String(node.description));
                if (!sku && (node.sku || node.mpn || node.gtin13)) {
                  sku = String(node.sku || node.mpn || node.gtin13).trim();
                }
                if (node.weight) {
                  const wVal = typeof node.weight === 'object' ? node.weight.value : node.weight;
                  const wUnit = String(typeof node.weight === 'object' ? node.weight.unitCode || node.weight.unitText || '' : '').toLowerCase();
                  const wn = parsePriceNumber(wVal);
                  if (wn > 0 && !weightKg) {
                    weightKg = wUnit.includes('g') && !wUnit.includes('kg') ? Number((wn / 1000).toFixed(3)) : wn;
                  }
                }
                const imgs = Array.isArray(node.image) ? node.image : node.image ? [node.image] : [];
                for (const im of imgs) {
                  const u = typeof im === 'string' ? im : im?.url;
                  if (u && /^https?:\/\//i.test(u)) imagesSet.add(u);
                }
                const offers = Array.isArray(node.offers) ? node.offers : node.offers ? [node.offers] : [];
                for (const off of offers) {
                  const p = parsePriceNumber(off?.price ?? off?.lowPrice);
                  if (p > 0 && !purchasePriceHt) purchasePriceHt = p;
                  if (off?.name && p > 0) {
                    variantsFound.push({
                      label: decodeHtmlEntities(String(off.name)).slice(0, 120),
                      sku: String(off.sku || `${sku || 'VAR'}-${variantsFound.length + 1}`),
                      priceHt: p,
                    });
                  }
                }
              }
            } catch {
              // ignore malformed json-ld block
            }
          }

          // 2. OpenGraph / Meta tags fallback
          if (!title) title = extractMeta(html, 'og:title') || extractMeta(html, 'twitter:title');
          if (!title) {
            const tm = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
            if (tm?.[1]) title = decodeHtmlEntities(tm[1]);
          }
          if (!description) {
            description = extractMeta(html, 'og:description') || extractMeta(html, 'description');
          }
          const ogImg = extractMeta(html, 'og:image');
          if (ogImg && /^https?:\/\//i.test(ogImg)) imagesSet.add(ogImg);
          if (!purchasePriceHt) {
            const metaPrice = extractMeta(html, 'product:price:amount') || extractMeta(html, 'og:price:amount');
            purchasePriceHt = parsePriceNumber(metaPrice);
          }
          if (!weightKg) {
            const wm = html.match(/(?:weight|poids)[^0-9]{0,20}(\d+(?:[.,]\d+)?)\s*(kg|g|gr)/i);
            if (wm) {
              const n = parsePriceNumber(wm[1]);
              weightKg = wm[2].toLowerCase().startsWith('k') ? n : Number((n / 1000).toFixed(3));
            }
          }
        } else {
          fetchWarning = `Le site fournisseur a répondu ${resp ? `HTTP ${resp.status}` : 'par trop de redirections'} (protection anti-robot fréquente). Les données transmises par le clipper navigateur ont été conservées et restent 100 % éditables.`;
        }
      } catch {
        fetchWarning = 'Extraction HTML directe limitée par le site fournisseur (protection anti-bot ou délai). Les informations saisies / capturées par votre navigateur ont été pré-remplies.';
      }

      if (!title) {
        const slugPart = safeUrl.pathname.split('/').filter(Boolean).pop() || 'produit-fournisseur';
        title = decodeURIComponent(slugPart).replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim();
        title = title.charAt(0).toUpperCase() + title.slice(1);
      }
      if (!sku) {
        const codePart = supplier.code.replace(/[^A-Z0-9]/gi, '').slice(0, 4).toUpperCase() || 'SUP';
        sku = `${codePart}-${Date.now().toString().slice(-6)}`;
      }
      if (!weightKg) weightKg = 0.35;
      if (!purchasePriceHt) purchasePriceHt = 12.5;

      const supplierCarriers = buildDefaultSupplierCarriers(supplier, weightKg);
      const defaultCarrier = supplierCarriers[0];
      const shippingCostHt = defaultCarrier?.costHt ?? 4.5;

      const [allMarginRules, allTaxRules] = await Promise.all([
        db.select().from(marginRules),
        db.select().from(taxRules),
      ]);
      const defaultTax = allTaxRules.find((t) => t.isDefault && t.isActive) || allTaxRules[0];
      const vatRate = Number(defaultTax?.rate ?? 20);
      const pricing = computeRecommendedPrice(purchasePriceHt, shippingCostHt, allMarginRules, supplier.id, vatRate);

      const finalTitle =
        parsed.data.importMode === 'single_attribute' && parsed.data.selectedVariant
          ? `${title} — ${parsed.data.selectedVariant}`
          : title;

      const selectedVariants =
        parsed.data.selectedVariant
          ? [
              {
                sku: `${sku}-V1`,
                ean13: '',
                label: parsed.data.selectedVariant,
                attributes: { Option: parsed.data.selectedVariant },
                purchasePriceHt,
                supplierShippingCostHt: shippingCostHt,
                salePriceHt: pricing.salePriceHt,
                salePriceTtc: pricing.salePriceTtc,
                internalStock: 0,
                virtualStock: 50,
                bufferStock: 3,
                stockActivationMode: 'internal_or_virtual',
                weightKg,
                isDefault: true,
                isActive: true,
              },
            ]
          : variantsFound.slice(0, 12).map((vf, idx) => {
              const vp = computeRecommendedPrice(vf.priceHt, shippingCostHt, allMarginRules, supplier.id, vatRate);
              return {
                sku: vf.sku || `${sku}-V${idx + 1}`,
                ean13: '',
                label: vf.label,
                attributes: { Modèle: vf.label },
                purchasePriceHt: vf.priceHt,
                supplierShippingCostHt: shippingCostHt,
                salePriceHt: vp.salePriceHt,
                salePriceTtc: vp.salePriceTtc,
                internalStock: 0,
                virtualStock: 50,
                bufferStock: 3,
                stockActivationMode: 'internal_or_virtual',
                weightKg,
                isDefault: idx === 0,
                isActive: true,
              };
            });

      const payload: Record<string, any> = {
        rawTitle: finalTitle,
        name: finalTitle,
        sku,
        supplierSku: sku,
        supplierProductUrl: safeUrl.toString(),
        rawDescription: description || `Produit pré-importé depuis ${supplier.name} (${safeUrl.hostname}).`,
        shortDescription: (description || finalTitle).slice(0, 220),
        description: description || `Produit pré-importé depuis ${supplier.name}.`,
        purchasePriceHt,
        shippingCostHt,
        supplierShippingCostHt: shippingCostHt,
        includeShippingInPrice: pricing.includeShipping,
        marginRuleId: pricing.marginRuleId,
        marginRuleName: pricing.marginRuleName,
        taxRuleId: defaultTax?.id ?? null,
        salePriceHt: pricing.salePriceHt,
        salePriceTtc: pricing.salePriceTtc,
        marginHt: pricing.marginHt,
        marginPercent: pricing.marginPercent,
        weightKg,
        virtualStock: 50,
        bufferStock: 3,
        importMode: parsed.data.importMode,
        selectedVariant: parsed.data.selectedVariant || '',
        clipSource: 'web_clipper',
        supplierCarriers,
        selectedCarrierCode: defaultCarrier?.code || '',
        images: Array.from(imagesSet).slice(0, 10).map((url, idx) => ({
          id: `clip_${idx}_${Date.now()}`,
          url,
          selected: true,
          metaTitle: finalTitle,
        })),
        variants: selectedVariants,
        warehouseStocks: [
          {
            countryCode: inferSupplierCountryIso(supplier),
            label: `Entrepôt ${supplier.name} (${inferSupplierCountryIso(supplier)})`,
            stock: 50,
            leadTimeDays: supplier.defaultLeadTimeDays || 5,
          },
        ],
        clippedAt: new Date().toISOString(),
        fetchWarning,
      };

      const [existingProdsClip, existingVarsClip] = await Promise.all([
        db.select({ sku: products.sku, externalProductId: products.externalProductId }).from(products),
        db.select({ sku: productVariants.sku }).from(productVariants),
      ]);
      const clipCatalogSkus = new Set(
        [
          ...existingProdsClip.map((p) => (p.sku || '').trim().toUpperCase()),
          ...existingProdsClip.map((p) => (p.externalProductId || '').trim().toUpperCase()),
          ...existingVarsClip.map((v) => (v.sku || '').trim().toUpperCase()),
        ].filter(Boolean)
      );
      const hasClipDuplicate =
        clipCatalogSkus.has(sku.trim().toUpperCase()) ||
        selectedVariants.some((v: any) => v.sku && clipCatalogSkus.has(String(v.sku).trim().toUpperCase()));
      if (hasClipDuplicate) {
        return res.status(409).json({
          error: 'Import bloqué : Doublon SKU déjà présent dans le catalogue',
        });
      }

      let savedDraft: any = null;
      if (parsed.data.saveAsDraft) {
        const [inserted] = await db
          .insert(supplierImportDrafts)
          .values({
            supplierId: supplier.id,
            title: finalTitle,
            supplierSku: sku,
            status: 'draft',
            payload,
          })
          .returning();
        savedDraft = inserted;
        await logEmployeeAction(
          req,
          'create',
          'supplier_import_draft',
          `Pré-import Clipper Web (${supplier.name}) : ${finalTitle}`
        );
      }

      res.status(201).json({
        draft: savedDraft,
        extracted: payload,
        warning: fetchWarning || null,
      });
    } catch (err) {
      console.error('[clip-product] error:', err);
      res.status(500).json({ error: 'Erreur lors de l’extraction du produit fournisseur.' });
    }
  });

  return router;
}
