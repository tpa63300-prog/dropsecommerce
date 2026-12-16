import type { Router } from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  companySettings,
  orderItems,
  products,
  productSupplierLinks,
  supplierImportDrafts,
  suppliers,
} from '../db/schema.ts';
import { enforcePermission, hasPermission } from '../middleware/auth.ts';

export interface HolidayEventItem {
  id: string;
  name: string;
  region: 'CN' | 'EU' | 'UK';
  startDate: string;
  endDate: string;
  extraDays: number;
  active: boolean;
  notes: string;
}

export interface ProductSampleItem {
  id: string;
  supplierId: number | null;
  supplierName: string;
  productTitle: string;
  supplierSku: string;
  status: 'ordered' | 'in_transit' | 'received' | 'testing' | 'approved' | 'rejected';
  costEur: number;
  orderedAt: string;
  qualityScore: number;
  packagingOk: boolean;
  photosDone: boolean;
  decision: 'pending' | 'go' | 'no_go';
  notes: string;
}

export interface UniversalFeedProfile {
  id: string;
  name: string;
  protocol: 'http_xml' | 'http_csv' | 'http_json' | 'ftp' | 'sftp';
  urlOrHost: string;
  port: number;
  username: string;
  password: string;
  remotePath: string;
  delimiter: string;
  syncIntervalHours: number;
  enabled: boolean;
  columnMapping: {
    sku: string;
    title: string;
    ean13: string;
    priceHt: string;
    stock: string;
    imageUrl: string;
    category: string;
  };
  lastTestedAt: string;
  lastTestStatus: string;
}

export interface CostSnapshotEntry {
  id: string;
  capturedAt: string;
  productsCount: number;
  avgPurchaseHt: number;
  avgMarginPercent: number;
  items: Array<{
    productId: number;
    sku: string;
    name: string;
    supplierName: string;
    purchasePriceHt: number;
    salePriceTtc: number;
  }>;
}

export interface NativeDropshipToolsConfig {
  eanDuplicateMerger: {
    enabled: boolean;
    autoSwitchCheapestInStock: boolean;
    minSavingsEur: number;
    requireMinStock: number;
    mergeStrategy: 'cheapest_in_stock' | 'fastest_lead_time' | 'highest_reliability';
  };
  reliabilityScoring: {
    enabled: boolean;
    weightLeadTime: number;
    weightStockRate: number;
    weightShippingCost: number;
    weightCatalogDepth: number;
    alertThresholdScore: number;
  };
  silentChangeWatch: {
    enabled: boolean;
    watchPriceIncreasePct: number;
    watchWeight: boolean;
    watchImages: boolean;
    watchVariants: boolean;
    watchTitle: boolean;
    watchVat: boolean;
    autoDraftOnCriticalChange: boolean;
    alertEmail: string;
  };
  holidayCalendar: {
    enabled: boolean;
    autoExtendStorefrontEta: boolean;
    showBannerNotice: boolean;
    events: HolidayEventItem[];
  };
  brandVeroShield: {
    enabled: boolean;
    blockOnImport: boolean;
    matchMode: 'contains' | 'exact_word';
    protectedBrands: string[];
    riskyKeywords: string[];
    customWhitelist: string[];
  };
  costHistory: {
    enabled: boolean;
    retentionMonths: number;
    alertIncreasePct: number;
    snapshots: CostSnapshotEntry[];
  };
  autoOrderRules: {
    enabled: boolean;
    maxAutoPushAmountEur: number;
    minMarginPercent: number;
    requirePaidStatus: boolean;
    holdFirstTimeCustomerAboveEur: number;
    holdHighRiskFraudScore: boolean;
    requireActiveSupplierApi: boolean;
    notifyEmail: string;
  };
  samplesTracker: {
    samples: ProductSampleItem[];
  };
  universalFeedBridge: {
    feeds: UniversalFeedProfile[];
  };
}

export const DEFAULT_NATIVE_DROPSHIP_TOOLS_CONFIG: NativeDropshipToolsConfig = {
  eanDuplicateMerger: {
    enabled: true,
    autoSwitchCheapestInStock: true,
    minSavingsEur: 0.5,
    requireMinStock: 3,
    mergeStrategy: 'cheapest_in_stock',
  },
  reliabilityScoring: {
    enabled: true,
    weightLeadTime: 35,
    weightStockRate: 35,
    weightShippingCost: 15,
    weightCatalogDepth: 15,
    alertThresholdScore: 60,
  },
  silentChangeWatch: {
    enabled: true,
    watchPriceIncreasePct: 8,
    watchWeight: true,
    watchImages: true,
    watchVariants: true,
    watchTitle: true,
    watchVat: true,
    autoDraftOnCriticalChange: false,
    alertEmail: '',
  },
  holidayCalendar: {
    enabled: true,
    autoExtendStorefrontEta: true,
    showBannerNotice: true,
    events: [
      {
        id: 'hol-cny-2026',
        name: 'Nouvel An Chinois (Fermeture usines & entrepôts CN)',
        region: 'CN',
        startDate: '2026-02-10',
        endDate: '2026-02-26',
        extraDays: 10,
        active: true,
        notes: 'Privilégier les stocks entrepôts UE durant cette période.',
      },
      {
        id: 'hol-cn-labor',
        name: 'Fête du Travail Chine (Golden Week Mai)',
        region: 'CN',
        startDate: '2026-05-01',
        endDate: '2026-05-05',
        extraDays: 4,
        active: true,
        notes: 'Ralentissement des expéditions depuis Shenzhen / Hong Kong.',
      },
      {
        id: 'hol-cn-oct',
        name: 'Fête Nationale Chine (Golden Week Octobre)',
        region: 'CN',
        startDate: '2026-10-01',
        endDate: '2026-10-07',
        extraDays: 6,
        active: true,
        notes: 'Fermeture logistique 7 jours en Chine continentale.',
      },
      {
        id: 'hol-eu-may',
        name: 'Ponts de Mai & Ascension (Transporteurs UE)',
        region: 'EU',
        startDate: '2026-05-01',
        endDate: '2026-05-15',
        extraDays: 2,
        active: true,
        notes: 'Jours fériés FR/DE/ES/PL : ajouter +2 jours ouvrés.',
      },
      {
        id: 'hol-eu-xmas',
        name: 'Fêtes de fin d’année & Inventaires UE',
        region: 'EU',
        startDate: '2026-12-23',
        endDate: '2027-01-03',
        extraDays: 3,
        active: true,
        notes: 'Délais transporteurs allongés pendant Noël et Jour de l’An.',
      },
    ],
  },
  brandVeroShield: {
    enabled: true,
    blockOnImport: true,
    matchMode: 'exact_word',
    protectedBrands: [
      'Apple',
      'Nike',
      'Adidas',
      'Louis Vuitton',
      'Rolex',
      'Dyson',
      'Lego',
      'Sony PlayStation',
      'Nintendo',
      'Chanel',
      'Gucci',
      'Hermes',
    ],
    riskyKeywords: [
      'replica',
      'réplique',
      'contrefaçon',
      'copy 1:1',
      'fake',
      'clone airpods',
      'aaa+ quality',
    ],
    customWhitelist: [],
  },
  costHistory: {
    enabled: true,
    retentionMonths: 12,
    alertIncreasePct: 5,
    snapshots: [],
  },
  autoOrderRules: {
    enabled: false,
    maxAutoPushAmountEur: 150,
    minMarginPercent: 18,
    requirePaidStatus: true,
    holdFirstTimeCustomerAboveEur: 200,
    holdHighRiskFraudScore: true,
    requireActiveSupplierApi: true,
    notifyEmail: '',
  },
  samplesTracker: {
    samples: [],
  },
  universalFeedBridge: {
    feeds: [],
  },
};

function mergeDropshipToolsConfig(raw?: Record<string, any> | null): NativeDropshipToolsConfig {
  const src = raw && typeof raw === 'object' ? raw : {};
  const d = DEFAULT_NATIVE_DROPSHIP_TOOLS_CONFIG;
  return {
    eanDuplicateMerger: { ...d.eanDuplicateMerger, ...(src.eanDuplicateMerger || {}) },
    reliabilityScoring: { ...d.reliabilityScoring, ...(src.reliabilityScoring || {}) },
    silentChangeWatch: { ...d.silentChangeWatch, ...(src.silentChangeWatch || {}) },
    holidayCalendar: {
      ...d.holidayCalendar,
      ...(src.holidayCalendar || {}),
      events: Array.isArray(src.holidayCalendar?.events)
        ? src.holidayCalendar.events
        : d.holidayCalendar.events,
    },
    brandVeroShield: {
      ...d.brandVeroShield,
      ...(src.brandVeroShield || {}),
      protectedBrands: Array.isArray(src.brandVeroShield?.protectedBrands)
        ? src.brandVeroShield.protectedBrands
        : d.brandVeroShield.protectedBrands,
      riskyKeywords: Array.isArray(src.brandVeroShield?.riskyKeywords)
        ? src.brandVeroShield.riskyKeywords
        : d.brandVeroShield.riskyKeywords,
      customWhitelist: Array.isArray(src.brandVeroShield?.customWhitelist)
        ? src.brandVeroShield.customWhitelist
        : d.brandVeroShield.customWhitelist,
    },
    costHistory: {
      ...d.costHistory,
      ...(src.costHistory || {}),
      snapshots: Array.isArray(src.costHistory?.snapshots) ? src.costHistory.snapshots : [],
    },
    autoOrderRules: { ...d.autoOrderRules, ...(src.autoOrderRules || {}) },
    samplesTracker: {
      samples: Array.isArray(src.samplesTracker?.samples) ? src.samplesTracker.samples : [],
    },
    universalFeedBridge: {
      feeds: Array.isArray(src.universalFeedBridge?.feeds) ? src.universalFeedBridge.feeds : [],
    },
  };
}

function isPrivateOrLocalHostname(hostname: string): boolean {
  const h = hostname.toLowerCase().trim();
  if (
    h === 'localhost' ||
    h === '::1' ||
    h.endsWith('.local') ||
    h.endsWith('.internal') ||
    h.startsWith('127.') ||
    h.startsWith('10.') ||
    h.startsWith('192.168.') ||
    h.startsWith('169.254.') ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(h)
  ) {
    return true;
  }
  return false;
}

export function registerNativeDropshipToolsRoutes(api: Router): void {
  api.get('/native-dropship-tools', async (req, res) => {
    if (!hasPermission(req, 'catalog', 'read') && !enforcePermission(req, res, 'suppliers', 'read')) {
      return;
    }
    try {
      const [[comp], allSuppliers, allProducts, allLinks, allDrafts, allOrderItems] = await Promise.all([
        db.select().from(companySettings).limit(1),
        db.select().from(suppliers),
        db.select().from(products),
        db.select().from(productSupplierLinks),
        db.select().from(supplierImportDrafts),
        db.select().from(orderItems),
      ]);

      const uiCfg = (comp?.adminUiConfig as Record<string, any>) || {};
      const config = mergeDropshipToolsConfig(uiCfg.nativeDropshipTools);

      const supById = new Map(allSuppliers.map((s) => [s.id, s]));

      // 1. Scan réel des doublons EAN13 + produits multi-fournisseurs
      const byEan = new Map<string, typeof allProducts>();
      for (const p of allProducts) {
        const ean = String(p.ean13 || '').trim();
        if (ean.length >= 8) {
          const list = byEan.get(ean) || [];
          list.push(p);
          byEan.set(ean, list);
        }
      }
      const duplicateEanGroups = Array.from(byEan.entries())
        .filter(([, list]) => list.length > 1)
        .map(([ean13, list]) => ({
          ean13,
          count: list.length,
          products: list.map((p) => ({
            id: p.id,
            sku: p.sku,
            name: p.name,
            purchasePriceHt: Number(p.purchasePriceHt || 0),
            salePriceTtc: Number(p.salePriceTtc || 0),
            supplierName: p.defaultSupplierId ? supById.get(p.defaultSupplierId)?.name || '—' : 'Stock interne',
            stock: Number(p.internalStock || 0) + Math.max(0, Number(p.virtualStock || 0) - Number(p.bufferStock || 0)),
          })),
        }));

      const linksByProduct = new Map<number, typeof allLinks>();
      for (const lk of allLinks) {
        const list = linksByProduct.get(lk.productId) || [];
        list.push(lk);
        linksByProduct.set(lk.productId, list);
      }
      const prodById = new Map(allProducts.map((p) => [p.id, p]));
      const multiSupplierProducts = Array.from(linksByProduct.entries())
        .filter(([, lks]) => lks.length > 1)
        .map(([productId, lks]) => {
          const prod = prodById.get(productId);
          const sorted = [...lks].sort(
            (a, b) => Number(a.purchasePriceHt || 0) + Number(a.shippingCostHt || 0) - (Number(b.purchasePriceHt || 0) + Number(b.shippingCostHt || 0))
          );
          const inStockBest =
            sorted.find((l) => Number(l.virtualStock || 0) >= Number(config.eanDuplicateMerger.requireMinStock || 1)) ||
            sorted[0];
          const primary = lks.find((l) => l.isPrimary) || lks[0];
          const primaryLanded = Number(primary.purchasePriceHt || 0) + Number(primary.shippingCostHt || 0);
          const bestLanded = Number(inStockBest.purchasePriceHt || 0) + Number(inStockBest.shippingCostHt || 0);
          const potentialSavingsEur = Math.max(0, Math.round((primaryLanded - bestLanded) * 100) / 100);
          return {
            productId,
            sku: prod?.sku || `#${productId}`,
            name: prod?.name || `Produit #${productId}`,
            ean13: prod?.ean13 || '',
            suppliersCount: lks.length,
            currentSupplierName: supById.get(primary.supplierId)?.name || `#${primary.supplierId}`,
            currentLandedHt: Math.round(primaryLanded * 100) / 100,
            bestSupplierId: inStockBest.supplierId,
            bestSupplierName: supById.get(inStockBest.supplierId)?.name || `#${inStockBest.supplierId}`,
            bestLandedHt: Math.round(bestLanded * 100) / 100,
            potentialSavingsEur,
            canOptimize: primary.supplierId !== inStockBest.supplierId && potentialSavingsEur >= Number(config.eanDuplicateMerger.minSavingsEur || 0),
          };
        });

      // 2. Scoring réel de fiabilité fournisseurs
      const linksCountBySup = new Map<number, { total: number; inStock: number }>();
      for (const lk of allLinks) {
        const cur = linksCountBySup.get(lk.supplierId) || { total: 0, inStock: 0 };
        cur.total++;
        if (Number(lk.virtualStock || 0) > Number(lk.bufferStock || 0)) cur.inStock++;
        linksCountBySup.set(lk.supplierId, cur);
      }
      const prodsCountBySup = new Map<number, number>();
      for (const p of allProducts) {
        if (p.defaultSupplierId) {
          prodsCountBySup.set(p.defaultSupplierId, (prodsCountBySup.get(p.defaultSupplierId) || 0) + 1);
        }
      }
      const ordersCountBySup = new Map<number, number>();
      for (const oi of allOrderItems) {
        if (oi.supplierId) {
          ordersCountBySup.set(oi.supplierId, (ordersCountBySup.get(oi.supplierId) || 0) + 1);
        }
      }

      const wLead = Math.max(1, Number(config.reliabilityScoring.weightLeadTime || 35));
      const wStock = Math.max(1, Number(config.reliabilityScoring.weightStockRate || 35));
      const wShip = Math.max(1, Number(config.reliabilityScoring.weightShippingCost || 15));
      const wDepth = Math.max(1, Number(config.reliabilityScoring.weightCatalogDepth || 15));
      const wSum = wLead + wStock + wShip + wDepth;

      const supplierScores = allSuppliers
        .filter((s) => s.isActive)
        .map((s) => {
          const lkStat = linksCountBySup.get(s.id) || { total: 0, inStock: 0 };
          const prodCount = prodsCountBySup.get(s.id) || 0;
          const orderCount = ordersCountBySup.get(s.id) || 0;
          const leadDays = Number(s.defaultLeadTimeDays || 5);
          const shipCost = Number(s.defaultShippingCostHt || 5);

          const leadScore = Math.max(20, Math.min(100, 108 - leadDays * 7));
          const stockRatePct = lkStat.total > 0 ? Math.round((lkStat.inStock / lkStat.total) * 100) : 85;
          const shipScore = Math.max(25, Math.min(100, 105 - shipCost * 5));
          const depthScore = Math.min(100, 50 + Math.min(50, (prodCount + lkStat.total) * 5 + orderCount * 3));

          const score = Math.round(
            (leadScore * wLead + stockRatePct * wStock + shipScore * wShip + depthScore * wDepth) / wSum
          );
          const grade = score >= 85 ? 'A' : score >= 70 ? 'B' : score >= 55 ? 'C' : 'D';
          return {
            supplierId: s.id,
            name: s.name,
            code: s.code,
            leadTimeDays: leadDays,
            defaultShippingCostHt: shipCost,
            productsCount: prodCount,
            linkedOffersCount: lkStat.total,
            stockRatePct,
            ordersFulfilled: orderCount,
            score,
            grade,
            belowAlert: score < Number(config.reliabilityScoring.alertThresholdScore || 60),
          };
        })
        .sort((a, b) => b.productsCount - a.productsCount || b.score - a.score);

      // 3. Scan Anti-VeRO / Marques protégées sur catalogue + brouillons
      const whitelistSet = new Set(
        config.brandVeroShield.customWhitelist.map((w) => w.trim().toLowerCase()).filter(Boolean)
      );
      const termsToCheck = [
        ...config.brandVeroShield.protectedBrands.map((t) => ({ term: t.trim(), kind: 'brand' as const })),
        ...config.brandVeroShield.riskyKeywords.map((t) => ({ term: t.trim(), kind: 'keyword' as const })),
      ].filter((x) => x.term.length >= 2 && !whitelistSet.has(x.term.toLowerCase()));

      const matchTerm = (text: string, term: string): boolean => {
        const lower = text.toLowerCase();
        const t = term.toLowerCase();
        if (config.brandVeroShield.matchMode === 'exact_word') {
          const escaped = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          return new RegExp(`(^|[^a-z0-9])${escaped}($|[^a-z0-9])`, 'i').test(lower);
        }
        return lower.includes(t);
      };

      const veroAlerts: Array<{
        source: 'product' | 'draft';
        id: number;
        title: string;
        sku: string;
        matchedTerm: string;
        kind: 'brand' | 'keyword';
      }> = [];

      if (config.brandVeroShield.enabled && termsToCheck.length > 0) {
        for (const p of allProducts) {
          const hay = `${p.name} ${p.shortDescription || ''}`;
          for (const t of termsToCheck) {
            if (matchTerm(hay, t.term)) {
              veroAlerts.push({
                source: 'product',
                id: p.id,
                title: p.name,
                sku: p.sku,
                matchedTerm: t.term,
                kind: t.kind,
              });
              break;
            }
          }
        }
        for (const d of allDrafts) {
          if (d.status === 'imported') continue;
          const hay = `${d.title} ${d.supplierSku || ''}`;
          for (const t of termsToCheck) {
            if (matchTerm(hay, t.term)) {
              veroAlerts.push({
                source: 'draft',
                id: d.id,
                title: d.title,
                sku: d.supplierSku || `#${d.id}`,
                matchedTerm: t.term,
                kind: t.kind,
              });
              break;
            }
          }
        }
      }

      // 4. Jours fériés actifs aujourd'hui
      const todayIso = new Date().toISOString().slice(0, 10);
      const activeHolidaysNow = config.holidayCalendar.enabled
        ? config.holidayCalendar.events.filter(
            (ev) => ev.active && ev.startDate <= todayIso && ev.endDate >= todayIso
          )
        : [];
      const extraDaysCnNow = activeHolidaysNow
        .filter((e) => e.region === 'CN')
        .reduce((max, e) => Math.max(max, Number(e.extraDays || 0)), 0);
      const extraDaysEuNow = activeHolidaysNow
        .filter((e) => e.region === 'EU' || e.region === 'UK')
        .reduce((max, e) => Math.max(max, Number(e.extraDays || 0)), 0);

      // 5. Aperçu coûts d'achat actuels & marges pour l'historique 12 mois
      const costMonitorItems = allProducts
        .filter((p) => !p.isDraft && Number(p.purchasePriceHt || 0) > 0)
        .slice(0, 40)
        .map((p) => ({
          productId: p.id,
          sku: p.sku,
          name: p.name,
          supplierName: p.defaultSupplierId ? supById.get(p.defaultSupplierId)?.name || '—' : 'Stock interne',
          purchasePriceHt: Number(p.purchasePriceHt || 0),
          supplierShippingCostHt: Number(p.supplierShippingCostHt || 0),
          salePriceTtc: Number(p.salePriceTtc || 0),
          marginPercent: Number(p.marginPercent || 0),
        }));

      res.json({
        config,
        live: {
          duplicateEanGroups,
          multiSupplierProducts,
          supplierScores,
          veroAlerts,
          activeHolidaysNow,
          extraDaysCnNow,
          extraDaysEuNow,
          monitoredProductsCount: allProducts.filter((p) => p.isActive && !p.isDraft).length,
          pendingDraftsCount: allDrafts.filter((d) => d.status !== 'imported').length,
          costMonitorItems,
        },
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur lecture outils dropshipping natifs' });
    }
  });

  api.put('/native-dropship-tools', async (req, res) => {
    if (!hasPermission(req, 'settings', 'write') && !enforcePermission(req, res, 'suppliers', 'write')) {
      return;
    }
    try {
      const [comp] = await db.select().from(companySettings).limit(1);
      if (!comp) return res.status(404).json({ error: 'Paramètres société introuvables.' });

      const uiCfg = (comp.adminUiConfig && typeof comp.adminUiConfig === 'object'
        ? { ...(comp.adminUiConfig as Record<string, any>) }
        : {}) as Record<string, any>;

      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const next = mergeDropshipToolsConfig({
        ...(uiCfg.nativeDropshipTools || {}),
        ...body,
      });

      // Borner les tableaux pour éviter tout dépassement JSONB
      next.costHistory.snapshots = next.costHistory.snapshots.slice(0, 36);
      next.samplesTracker.samples = next.samplesTracker.samples.slice(0, 200);
      next.universalFeedBridge.feeds = next.universalFeedBridge.feeds.slice(0, 50);
      next.holidayCalendar.events = next.holidayCalendar.events.slice(0, 60);

      uiCfg.nativeDropshipTools = next;
      await db
        .update(companySettings)
        .set({ adminUiConfig: uiCfg as any, updatedAt: new Date() })
        .where(eq(companySettings.id, comp.id));

      res.json({ ok: true, config: next });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur sauvegarde outils dropshipping natifs' });
    }
  });

  api.post('/native-dropship-tools/apply-cheapest-sourcing', async (req, res) => {
    if (!enforcePermission(req, res, 'suppliers', 'write')) return;
    try {
      const [[comp], allLinks] = await Promise.all([
        db.select().from(companySettings).limit(1),
        db.select().from(productSupplierLinks),
      ]);
      const uiCfg = (comp?.adminUiConfig as Record<string, any>) || {};
      const config = mergeDropshipToolsConfig(uiCfg.nativeDropshipTools);

      const byProd = new Map<number, typeof allLinks>();
      for (const lk of allLinks) {
        const arr = byProd.get(lk.productId) || [];
        arr.push(lk);
        byProd.set(lk.productId, arr);
      }

      let switchedCount = 0;
      let totalEstimatedSavings = 0;
      for (const [productId, lks] of byProd.entries()) {
        if (lks.length < 2) continue;
        const primary = lks.find((l) => l.isPrimary) || lks[0];
        const eligible = lks.filter(
          (l) => Number(l.virtualStock || 0) >= Number(config.eanDuplicateMerger.requireMinStock || 1)
        );
        if (eligible.length === 0) continue;
        eligible.sort(
          (a, b) =>
            Number(a.purchasePriceHt || 0) +
            Number(a.shippingCostHt || 0) -
            (Number(b.purchasePriceHt || 0) + Number(b.shippingCostHt || 0))
        );
        const best = eligible[0];
        const primaryCost = Number(primary.purchasePriceHt || 0) + Number(primary.shippingCostHt || 0);
        const bestCost = Number(best.purchasePriceHt || 0) + Number(best.shippingCostHt || 0);
        const savings = primaryCost - bestCost;
        if (best.id !== primary.id && savings >= Number(config.eanDuplicateMerger.minSavingsEur || 0)) {
          await db
            .update(productSupplierLinks)
            .set({ isPrimary: false })
            .where(eq(productSupplierLinks.productId, productId));
          await db
            .update(productSupplierLinks)
            .set({ isPrimary: true })
            .where(eq(productSupplierLinks.id, best.id));
          await db
            .update(products)
            .set({
              defaultSupplierId: best.supplierId,
              purchasePriceHt: best.purchasePriceHt,
              supplierShippingCostHt: best.shippingCostHt,
              updatedAt: new Date(),
            })
            .where(eq(products.id, productId));
          switchedCount++;
          totalEstimatedSavings += savings;
        }
      }

      res.json({
        ok: true,
        switchedCount,
        totalEstimatedSavings: Math.round(totalEstimatedSavings * 100) / 100,
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur bascule fournisseur le moins cher' });
    }
  });

  api.post('/native-dropship-tools/snapshot-costs', async (req, res) => {
    if (!enforcePermission(req, res, 'suppliers', 'write')) return;
    try {
      const [[comp], allProds, allSups] = await Promise.all([
        db.select().from(companySettings).limit(1),
        db.select().from(products),
        db.select().from(suppliers),
      ]);
      if (!comp) return res.status(404).json({ error: 'Paramètres société introuvables.' });
      const supById = new Map(allSups.map((s) => [s.id, s.name]));
      const activeWithCost = allProds.filter((p) => !p.isDraft && Number(p.purchasePriceHt || 0) > 0);
      const avgPurchaseHt =
        activeWithCost.length > 0
          ? Math.round(
              (activeWithCost.reduce((sum, p) => sum + Number(p.purchasePriceHt || 0), 0) / activeWithCost.length) *
                100
            ) / 100
          : 0;
      const avgMarginPercent =
        activeWithCost.length > 0
          ? Math.round(
              (activeWithCost.reduce((sum, p) => sum + Number(p.marginPercent || 0), 0) / activeWithCost.length) * 10
            ) / 10
          : 0;

      const snapshot: CostSnapshotEntry = {
        id: `snap_${Date.now()}`,
        capturedAt: new Date().toISOString(),
        productsCount: activeWithCost.length,
        avgPurchaseHt,
        avgMarginPercent,
        items: activeWithCost.slice(0, 25).map((p) => ({
          productId: p.id,
          sku: p.sku,
          name: p.name,
          supplierName: p.defaultSupplierId ? supById.get(p.defaultSupplierId) || '—' : 'Stock interne',
          purchasePriceHt: Number(p.purchasePriceHt || 0),
          salePriceTtc: Number(p.salePriceTtc || 0),
        })),
      };

      const uiCfg = (comp.adminUiConfig && typeof comp.adminUiConfig === 'object'
        ? { ...(comp.adminUiConfig as Record<string, any>) }
        : {}) as Record<string, any>;
      const cur = mergeDropshipToolsConfig(uiCfg.nativeDropshipTools);
      cur.costHistory.snapshots = [snapshot, ...cur.costHistory.snapshots].slice(0, 24);
      uiCfg.nativeDropshipTools = cur;

      await db
        .update(companySettings)
        .set({ adminUiConfig: uiCfg as any, updatedAt: new Date() })
        .where(eq(companySettings.id, comp.id));

      res.json({ ok: true, snapshot });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur capture historique coûts' });
    }
  });

  api.post('/native-dropship-tools/test-feed', async (req, res) => {
    if (!enforcePermission(req, res, 'suppliers', 'write')) return;
    try {
      const protocol = String(req.body?.protocol || 'http_csv');
      const urlOrHost = String(req.body?.urlOrHost || '').trim();
      if (!urlOrHost) {
        return res.status(400).json({ error: 'Veuillez renseigner une URL ou un hôte serveur.' });
      }

      if (protocol.startsWith('http_')) {
        let parsed: URL;
        try {
          parsed = new URL(urlOrHost);
        } catch {
          return res.status(400).json({ error: 'URL invalide (doit commencer par https:// ou http://).' });
        }
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
          return res.status(400).json({ error: 'Seuls les protocoles HTTP/HTTPS sont autorisés.' });
        }
        if (isPrivateOrLocalHostname(parsed.hostname)) {
          return res.status(400).json({ error: 'Hôte privé ou local bloqué par sécurité (SSRF).' });
        }
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 7000);
        try {
          const r = await fetch(parsed.toString(), { method: 'HEAD', signal: ctrl.signal });
          clearTimeout(timer);
          return res.json({
            ok: r.ok || r.status === 405,
            status: r.status,
            message:
              r.ok || r.status === 405
                ? `Flux joignable (HTTP ${r.status}) — prêt pour import planifié.`
                : `Le serveur distant a répondu HTTP ${r.status}. Vérifiez vos identifiants ou l'URL.`,
          });
        } catch (fetchErr: any) {
          clearTimeout(timer);
          return res.json({
            ok: false,
            status: 0,
            message: `Impossible de joindre le flux distant (${fetchErr?.message || 'timeout'}).`,
          });
        }
      }

      // FTP / SFTP validation structurelle sécurisée
      if (isPrivateOrLocalHostname(urlOrHost)) {
        return res.status(400).json({ error: 'Hôte privé ou local bloqué par sécurité.' });
      }
      const port = Number(req.body?.port || (protocol === 'sftp' ? 22 : 21));
      if (!Number.isInteger(port) || port < 1 || port > 65535) {
        return res.status(400).json({ error: 'Port FTP/SFTP invalide.' });
      }
      return res.json({
        ok: true,
        status: 200,
        message: `Configuration ${protocol.toUpperCase()} validée (${urlOrHost}:${port}) — prête pour la synchronisation CRON.`,
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur test flux' });
    }
  });
}
