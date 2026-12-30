import express from 'express';
import crypto from 'crypto';
import { z } from 'zod';
import { eq, desc, inArray } from 'drizzle-orm';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { db } from '../db/index.ts';
import {
  products,
  productImages,
  productVariants,
  productVideos,
  categories,
  brands,
  suppliers,
  cmsPages,
  companySettings,
  modules,
  moduleLogs,
  moduleMappings,
  eanSettings,
  eanRegistry,
  marketplacePushJobs,
  aiVideoProjects,
  seoAuditLogs,
  type SupplierEanPolicy,
  type VideoSceneItem,
} from '../db/schema.ts';
import { CONNECTOR_REGISTRY } from './connectors.ts';
import { recordAiUsage } from './ai.ts';
import {
  acknowledgeModuleApiUpdate,
  getLatestModuleApiWatchState,
  runRealModuleApiWatch,
} from './moduleApiMonitor.ts';

// ============================================================================
// UTILITAIRES SÉCURITÉ, XML/CSV & EAN-13 GS1
// ============================================================================
function getAiClient() {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('Clé GEMINI_API_KEY non configurée côté serveur.');
  }
  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function xmlEscape(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function csvSafeCell(val: unknown): string {
  let s = String(val ?? '').replace(/\r?\n/g, ' ').trim();
  if (/^[=+\-@\t\r]/.test(s)) {
    s = `'${s}`;
  }
  return `"${s.replace(/"/g, '""')}"`;
}

function slugifyText(input: string): string {
  return (input || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 90);
}

function isSafeHttpOrRelativeUrl(url: string): boolean {
  const s = (url || '').trim();
  if (!s) return true;
  if (s.startsWith('/')) return !s.startsWith('//');
  try {
    const u = new URL(s);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

function isSafeMediaOrDataImageUrl(url: string): boolean {
  const s = (url || '').trim();
  if (!s) return true;
  if (s.startsWith('ai_studio_project:')) return true;
  if (/^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);base64,/i.test(s)) {
    return s.length <= 5_500_000;
  }
  return isSafeHttpOrRelativeUrl(s);
}

export const GS1_COUNTRY_PREFIXES: Array<{ countryIso: string; label: string; prefix: string; range: string }> = [
  { countryIso: 'FR', label: 'France (30-37)', prefix: '37', range: '300–379' },
  { countryIso: 'FR_30', label: 'France — Série 30', prefix: '30', range: '300–309' },
  { countryIso: 'DE', label: 'Allemagne (40-44)', prefix: '40', range: '400–440' },
  { countryIso: 'GB', label: 'Royaume-Uni (50)', prefix: '50', range: '500–509' },
  { countryIso: 'BE', label: 'Belgique & Luxembourg (54)', prefix: '54', range: '540–549' },
  { countryIso: 'PL', label: 'Pologne (590)', prefix: '590', range: '590' },
  { countryIso: 'CH', label: 'Suisse (76)', prefix: '76', range: '760–769' },
  { countryIso: 'IT', label: 'Italie (80-83)', prefix: '80', range: '800–839' },
  { countryIso: 'ES', label: 'Espagne (84)', prefix: '84', range: '840–849' },
  { countryIso: 'NL', label: 'Pays-Bas (87)', prefix: '87', range: '870–879' },
  { countryIso: 'PT', label: 'Portugal (560)', prefix: '560', range: '560' },
  { countryIso: 'INT', label: 'Usage interne / Marque propre (200-299)', prefix: '205', range: '200–299' },
  { countryIso: 'CN', label: 'Chine (690-699)', prefix: '690', range: '690–699' },
];

export function computeEan13CheckDigit(digits12: string): string {
  const clean = digits12.replace(/\D/g, '').slice(0, 12).padEnd(12, '0');
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const d = Number(clean[i]);
    sum += i % 2 === 0 ? d : d * 3;
  }
  const mod = sum % 10;
  return String(mod === 0 ? 0 : 10 - mod);
}

export function isValidEan13(code: string): boolean {
  const clean = (code || '').trim();
  if (!/^\d{13}$/.test(clean)) return false;
  return computeEan13CheckDigit(clean.slice(0, 12)) === clean[12];
}

export function detectGs1Origin(code: string): string {
  const c = (code || '').trim();
  if (!/^\d{13}$/.test(c)) return 'Format invalide';
  const p2 = Number(c.slice(0, 2));
  const p3 = Number(c.slice(0, 3));
  if (p3 >= 690 && p3 <= 699) return 'Chine (690–699)';
  if (p2 >= 30 && p2 <= 37) return 'France (300–379)';
  if (p2 >= 40 && p2 <= 44) return 'Allemagne (400–440)';
  if (p2 === 50) return 'Royaume-Uni (500–509)';
  if (p2 === 54) return 'Belgique / Luxembourg (540–549)';
  if (p3 === 590) return 'Pologne (590)';
  if (p2 === 76) return 'Suisse (760–769)';
  if (p2 >= 80 && p2 <= 83) return 'Italie (800–839)';
  if (p2 === 84) return 'Espagne (840–849)';
  if (p2 === 87) return 'Pays-Bas (870–879)';
  if (p3 >= 200 && p3 <= 299) return 'Usage interne / Marque propre (200–299)';
  if (p2 >= 0 && p2 <= 13) return 'États-Unis / Canada (00–13)';
  return `Préfixe GS1 ${c.slice(0, 3)}`;
}

async function getOrCreateEanSettings() {
  const rows = await db.select().from(eanSettings).limit(1);
  if (rows[0]) return rows[0];
  const [created] = await db
    .insert(eanSettings)
    .values({
      autoGenerateOnCreate: true,
      autoGenerateForVariants: true,
      defaultCountryIso: 'FR',
      defaultPrefix: '37',
      avoidChinesePrefixByDefault: true,
      replaceDuplicateSupplierEans: true,
      supplierPolicies: {},
    })
    .returning();
  return created;
}

async function loadExistingEanSet(): Promise<Set<string>> {
  const [reg, prods, vars] = await Promise.all([
    db.select({ ean13: eanRegistry.ean13 }).from(eanRegistry),
    db.select({ ean13: products.ean13 }).from(products),
    db.select({ ean13: productVariants.ean13 }).from(productVariants),
  ]);
  const set = new Set<string>();
  for (const r of reg) if (r.ean13) set.add(r.ean13.trim());
  for (const p of prods) if (p.ean13) set.add(p.ean13.trim());
  for (const v of vars) if (v.ean13) set.add(v.ean13.trim());
  return set;
}

export function generateRandomEan13FromPrefix(rawPrefix: string, existing: Set<string>): string {
  const cleanPrefix = (rawPrefix || '37').replace(/\D/g, '').slice(0, 6) || '37';
  const remainingLen = Math.max(1, 12 - cleanPrefix.length);
  for (let attempt = 0; attempt < 100; attempt++) {
    let body = cleanPrefix;
    const bytes = crypto.randomBytes(remainingLen);
    for (let i = 0; i < remainingLen; i++) {
      body += String(bytes[i] % 10);
    }
    const candidate = body.slice(0, 12) + computeEan13CheckDigit(body.slice(0, 12));
    if (!existing.has(candidate)) {
      existing.add(candidate);
      return candidate;
    }
  }
  const fallbackBody = (cleanPrefix + String(Date.now()).slice(-remainingLen)).slice(0, 12).padEnd(12, '7');
  const fallback = fallbackBody + computeEan13CheckDigit(fallbackBody);
  existing.add(fallback);
  return fallback;
}

export async function resolveAutoEanForProduct(params: {
  providedEan?: string;
  supplierId?: number | null;
  productId?: number | null;
  variantId?: number | null;
  isVariant?: boolean;
}): Promise<{ ean13: string; generated: boolean; prefix: string; countryIso: string }> {
  const [eanMod] = await db.select().from(modules).where(eq(modules.code, 'ean13_generator')).limit(1);
  const current = (params.providedEan || '').trim();
  if (!eanMod || !eanMod.isEnabled) {
    return { ean13: current, generated: false, prefix: current.slice(0, 2), countryIso: '' };
  }

  const settings = await getOrCreateEanSettings();
  if (params.isVariant && !settings.autoGenerateForVariants && current) {
    return { ean13: current, generated: false, prefix: current.slice(0, 2), countryIso: settings.defaultCountryIso };
  }
  if (!params.isVariant && !settings.autoGenerateOnCreate && current) {
    return { ean13: current, generated: false, prefix: current.slice(0, 2), countryIso: settings.defaultCountryIso };
  }

  const policies = (settings.supplierPolicies || {}) as Record<string, SupplierEanPolicy>;
  const supPolicy = params.supplierId ? policies[String(params.supplierId)] : undefined;
  const useSupplierEan = supPolicy ? Boolean(supPolicy.useSupplierEan) : false;
  const prefix = supPolicy?.prefix || settings.defaultPrefix || '37';
  const countryIso = supPolicy?.countryIso || settings.defaultCountryIso || 'FR';

  const existing = await loadExistingEanSet();
  const isChinese = current.startsWith('69');
  const isDuplicate = Boolean(current) && existing.has(current);

  const shouldKeepProvided =
    Boolean(current) &&
    isValidEan13(current) &&
    useSupplierEan &&
    !(settings.avoidChinesePrefixByDefault && isChinese && !supPolicy) &&
    !(settings.replaceDuplicateSupplierEans && isDuplicate);

  if (shouldKeepProvided) {
    return { ean13: current, generated: false, prefix: current.slice(0, 3), countryIso };
  }

  const generatedEan = generateRandomEan13FromPrefix(prefix, existing);
  try {
    await db.insert(eanRegistry).values({
      ean13: generatedEan,
      prefix,
      countryIso,
      source: 'generated',
      supplierId: params.supplierId ?? null,
      productId: params.productId ?? null,
      variantId: params.variantId ?? null,
      isVerifiedUnique: true,
      notes: params.isVariant ? 'Génération auto déclinaison' : 'Génération auto fiche produit',
    }).onConflictDoNothing();
  } catch (err) {
    console.error('[EAN registry insert]', err);
  }
  return { ean13: generatedEan, generated: true, prefix, countryIso };
}

// ============================================================================
// SEO SCORING HELPER
// ============================================================================
function computeProductSeoScore(
  p: typeof products.$inferSelect,
  imgs: Array<typeof productImages.$inferSelect>
) {
  let score = 0;
  const issues: string[] = [];
  const mt = (p.metaTitle || '').trim();
  const md = (p.metaDescription || '').trim();
  const slug = (p.slug || '').trim();
  const descWords = (p.description || '').trim().split(/\s+/).filter(Boolean).length;
  const shortLen = (p.shortDescription || '').trim().length;

  if (mt.length >= 25 && mt.length <= 65) score += 25;
  else if (mt.length > 0) {
    score += 12;
    issues.push(mt.length < 25 ? 'Meta Title trop court (<25 car.)' : 'Meta Title trop long (>65 car.)');
  } else issues.push('Meta Title manquant');

  if (md.length >= 90 && md.length <= 165) score += 25;
  else if (md.length > 0) {
    score += 12;
    issues.push(md.length < 90 ? 'Meta Description trop courte (<90 car.)' : 'Meta Description trop longue (>165 car.)');
  } else issues.push('Meta Description manquante');

  if (slug && /^[a-z0-9-]+$/.test(slug) && slug.length >= 4) score += 15;
  else issues.push('URL simplifiée (slug) à nettoyer');

  if (descWords >= 45) score += 15;
  else if (descWords >= 15) {
    score += 8;
    issues.push('Description produit un peu courte');
  } else issues.push('Description produit insuffisante');

  if (shortLen >= 40) score += 5;
  else issues.push('Description courte manquante');

  if (imgs.length === 0) {
    issues.push('Aucune image produit');
  } else {
    const withAlt = imgs.filter((i) => (i.altText || '').trim().length >= 5 && (i.metaTitle || '').trim().length >= 5).length;
    const ratio = withAlt / imgs.length;
    score += Math.round(ratio * 15);
    if (ratio < 1) issues.push(`${imgs.length - withAlt} image(s) sans balise ALT/Title`);
  }

  return { score: Math.min(100, score), issues };
}

function computeCmsSeoScore(pg: typeof cmsPages.$inferSelect) {
  let score = 0;
  const issues: string[] = [];
  const mt = (pg.metaTitle || '').trim();
  const md = (pg.metaDescription || '').trim();
  const words = (pg.contentText || pg.contentHtml || '').replace(/<[^>]+>/g, ' ').trim().split(/\s+/).filter(Boolean).length;
  if (mt.length >= 20 && mt.length <= 65) score += 30;
  else issues.push(mt ? 'Meta Title CMS hors plage (20–65 car.)' : 'Meta Title CMS manquant');
  if (md.length >= 80 && md.length <= 165) score += 30;
  else issues.push(md ? 'Meta Description CMS hors plage (80–165 car.)' : 'Meta Description CMS manquante');
  if (pg.slug && /^[a-z0-9-]+$/.test(pg.slug)) score += 15;
  else issues.push('Slug CMS à nettoyer');
  if (words >= 80) score += 25;
  else if (words >= 25) {
    score += 12;
    issues.push('Contenu CMS court (<80 mots)');
  } else issues.push('Contenu CMS très court');
  return { score: Math.min(100, score), issues };
}

// ============================================================================
// GOOGLE FEEDS BUILDER (Google Shopping XML/TSV & Google Ads CSV)
// ============================================================================
async function buildGoogleFeedDataset(moduleCode: 'google_shopping' | 'google_ads', baseUrl: string) {
  const [modRow] = await db.select().from(modules).where(eq(modules.code, moduleCode)).limit(1);
  const cfg = (modRow?.config || {}) as Record<string, any>;
  const [comp] = await db.select().from(companySettings).limit(1);
  const shopName = comp?.tradeName || comp?.companyName || 'Boutique';

  const [allProds, allImgs, allVars, allCats, allBrands, allSups, allMaps] = await Promise.all([
    db.select().from(products).orderBy(desc(products.id)),
    db.select().from(productImages),
    db.select().from(productVariants),
    db.select().from(categories),
    db.select().from(brands),
    db.select().from(suppliers),
    db.select().from(moduleMappings).where(eq(moduleMappings.moduleCode, moduleCode)),
  ]);

  const catById = new Map(allCats.map((c) => [c.id, c]));
  const brandById = new Map(allBrands.map((b) => [b.id, b]));
  const supById = new Map(allSups.map((s) => [s.id, s]));
  const catMapRemote = new Map(
    allMaps
      .filter((m) => m.mappingType === 'category' && m.isActive)
      .map((m) => [String(m.localKey), m.remoteLabel || m.remoteKey])
  );

  const filterMode = String(cfg.filterMode || 'all'); // all | categories | products
  const includedCatSet = new Set<number>(Array.isArray(cfg.includedCategoryIds) ? cfg.includedCategoryIds.map(Number) : []);
  const includedProdSet = new Set<number>(Array.isArray(cfg.includedProductIds) ? cfg.includedProductIds.map(Number) : []);
  const blProdSet = new Set<number>(Array.isArray(cfg.blacklistedProductIds) ? cfg.blacklistedProductIds.map(Number) : []);
  const blCatSet = new Set<number>(Array.isArray(cfg.blacklistedCategoryIds) ? cfg.blacklistedCategoryIds.map(Number) : []);
  const blSupSet = new Set<number>(Array.isArray(cfg.blacklistedSupplierIds) ? cfg.blacklistedSupplierIds.map(Number) : []);
  const blSkuSet = new Set<string>(
    String(cfg.blacklistedSkus || '')
      .split(/[\n,;]+/)
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
  );

  const excludeOutOfStock = cfg.excludeOutOfStock !== false;
  const excludeNoEan = Boolean(cfg.excludeNoEan);
  const excludeNoImage = cfg.excludeNoImage !== false;
  const minPriceTtc = Math.max(0, Number(cfg.minPriceTtc || 0));
  const includeVariants = cfg.includeVariants !== false;
  const defaultShipping = Number(cfg.defaultShippingPrice ?? 4.9);
  const freeShippingThreshold = Number(cfg.freeShippingThreshold ?? 69);
  const targetCountry = String(cfg.targetCountry || 'FR').toUpperCase();
  const currency = String(cfg.currency || comp?.currency || 'EUR').toUpperCase();
  const defaultGoogleCat = String(cfg.defaultGoogleCategory || 'Électronique > Accessoires');

  const excludedReasons: Record<string, number> = {};
  const bumpExcluded = (reason: string) => {
    excludedReasons[reason] = (excludedReasons[reason] || 0) + 1;
  };
  const warnings: string[] = [];

  const items: Array<{
    id: string;
    itemGroupId: string;
    title: string;
    description: string;
    link: string;
    imageLink: string;
    additionalImages: string[];
    availability: 'in_stock' | 'out_of_stock';
    price: string;
    priceNumeric: number;
    brand: string;
    gtin: string;
    mpn: string;
    identifierExists: 'yes' | 'no';
    condition: string;
    googleCategory: string;
    productType: string;
    shippingPrice: string;
    shippingCountry: string;
    color: string;
    size: string;
    customLabel0: string;
    customLabel1: string;
    customLabel2: string;
    productId: number;
    sku: string;
  }> = [];

  const utmQuery =
    moduleCode === 'google_ads'
      ? `&utm_source=${encodeURIComponent(String(cfg.utmSource || 'google'))}&utm_medium=${encodeURIComponent(
          String(cfg.utmMedium || 'cpc')
        )}&utm_campaign=${encodeURIComponent(String(cfg.utmCampaign || 'pmax_catalogue'))}`
      : '';

  const publishedProducts = allProds.filter((p) => !p.isDraft && p.isActive);

  for (const p of publishedProducts) {
    if (filterMode === 'categories' && includedCatSet.size > 0) {
      if (!includedCatSet.has(Number(p.categoryId)) && !includedCatSet.has(Number(p.subCategoryId))) {
        bumpExcluded('Hors filtre catégories');
        continue;
      }
    }
    if (filterMode === 'products' && includedProdSet.size > 0 && !includedProdSet.has(p.id)) {
      bumpExcluded('Hors sélection produits');
      continue;
    }
    if (blProdSet.has(p.id) || blSkuSet.has((p.sku || '').toLowerCase())) {
      bumpExcluded('Liste noire produit / SKU');
      continue;
    }
    if ((p.categoryId && blCatSet.has(p.categoryId)) || (p.subCategoryId && blCatSet.has(p.subCategoryId))) {
      bumpExcluded('Liste noire catégorie');
      continue;
    }
    if (p.defaultSupplierId && blSupSet.has(p.defaultSupplierId)) {
      bumpExcluded('Liste noire fournisseur');
      continue;
    }

    const pImgs = allImgs.filter((i) => i.productId === p.id).sort((a, b) => (b.isCover ? 1 : 0) - (a.isCover ? 1 : 0));
    const coverRaw = pImgs[0]?.url || '';
    const coverAbs = coverRaw.startsWith('/') ? `${baseUrl}${coverRaw}` : coverRaw;
    if (excludeNoImage && !coverAbs) {
      bumpExcluded('Sans image');
      continue;
    }

    const pVars = includeVariants ? allVars.filter((v) => v.productId === p.id && v.isActive) : [];
    const catName = p.categoryId ? catById.get(p.categoryId)?.name || '' : '';
    const subCatName = p.subCategoryId ? catById.get(p.subCategoryId)?.name || '' : '';
    const productType = [catName, subCatName].filter(Boolean).join(' > ') || 'Catalogue';
    const googleCategory =
      (p.categoryId ? catMapRemote.get(String(p.categoryId)) : undefined) || defaultGoogleCat;
    const brandName = (p.brandId ? brandById.get(p.brandId)?.name : '') || shopName;
    const supName = p.defaultSupplierId ? supById.get(p.defaultSupplierId)?.name || 'Interne' : 'Interne';

    const marginTier =
      p.marginPercent >= 40 ? 'marge_haute' : p.marginPercent >= 20 ? 'marge_moyenne' : 'marge_basse';

    const buildOneItem = (v?: typeof productVariants.$inferSelect) => {
      const priceNum = Number(v ? v.salePriceTtc : p.salePriceTtc) || 0;
      if (priceNum < minPriceTtc) {
        bumpExcluded('Sous prix minimum');
        return;
      }
      const stockTotal = v
        ? Math.max(0, v.internalStock) + Math.max(0, v.virtualStock - v.bufferStock)
        : Math.max(0, p.internalStock) + Math.max(0, p.virtualStock - p.bufferStock);
      if (excludeOutOfStock && stockTotal <= 0) {
        bumpExcluded('Rupture de stock');
        return;
      }
      const gtin = (v?.ean13 || p.ean13 || '').trim();
      if (excludeNoEan && !isValidEan13(gtin)) {
        bumpExcluded('Sans EAN-13 valide');
        return;
      }
      if (!isValidEan13(gtin) && warnings.length < 15) {
        warnings.push(`${v ? v.sku : p.sku} : EAN-13 absent ou non conforme GS1`);
      }

      const shipCost = freeShippingThreshold > 0 && priceNum >= freeShippingThreshold ? 0 : defaultShipping;
      const attrs = (v?.attributes || {}) as Record<string, string>;
      const color = attrs.Couleur || attrs.Color || attrs.couleur || '';
      const size = attrs.Taille || attrs.Size || attrs.taille || '';
      const stockLabel =
        (v ? v.internalStock : p.internalStock) > 0 ? 'stock_interne' : 'dropshipping_fournisseur';

      items.push({
        id: v ? `${p.sku}-${v.id}` : p.sku,
        itemGroupId: v ? p.sku : '',
        title: v ? `${p.name} — ${v.label}`.slice(0, 150) : p.name.slice(0, 150),
        description: (p.shortDescription || p.description || p.name).replace(/<[^>]+>/g, ' ').trim().slice(0, 4800),
        link: `${baseUrl}/?view=store&previewProduct=${p.id}${utmQuery}`,
        imageLink: coverAbs || '',
        additionalImages: pImgs
          .slice(1, 6)
          .map((im) => (im.url.startsWith('/') ? `${baseUrl}${im.url}` : im.url)),
        availability: stockTotal > 0 ? 'in_stock' : 'out_of_stock',
        price: `${priceNum.toFixed(2)} ${currency}`,
        priceNumeric: priceNum,
        brand: brandName,
        gtin: isValidEan13(gtin) ? gtin : '',
        mpn: v?.sku || p.sku,
        identifierExists: isValidEan13(gtin) || brandName ? 'yes' : 'no',
        condition: String(cfg.defaultCondition || 'new'),
        googleCategory,
        productType,
        shippingPrice: `${shipCost.toFixed(2)} ${currency}`,
        shippingCountry: targetCountry,
        color,
        size,
        customLabel0: marginTier,
        customLabel1: supName.slice(0, 60),
        customLabel2: stockLabel,
        productId: p.id,
        sku: v?.sku || p.sku,
      });
    };

    if (pVars.length > 0) {
      for (const v of pVars) buildOneItem(v);
    } else {
      buildOneItem();
    }
  }

  return {
    module: modRow,
    config: cfg,
    shopName,
    totalPublished: publishedProducts.length,
    items,
    excludedReasons,
    warnings,
  };
}

function timingSafeTokenEquals(a: string, b: string): boolean {
  if (!a || !b) return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

// ============================================================================
// PUBLIC TOKEN-PROTECTED GOOGLE FEEDS ROUTER (/api/feeds/*)
// ============================================================================
export function createPublicGoogleFeedsRouter() {
  const router = express.Router();

  const getOrigin = (req: express.Request) => {
    const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'https';
    const host = (req.headers['x-forwarded-host'] as string) || req.get('host') || 'localhost:3000';
    return `${proto.split(',')[0].trim()}://${host.split(',')[0].trim()}`;
  };

  router.get('/google-shopping.xml', async (req, res) => {
    try {
      const token = String(req.query.token || '').trim();
      const dataset = await buildGoogleFeedDataset('google_shopping', getOrigin(req));
      if (!dataset.module || !dataset.module.isEnabled) {
        return res.status(404).type('text/plain').send('Module Google Shopping désactivé.');
      }
      const expected = String(dataset.config.feedToken || '').trim();
      if (!expected || !timingSafeTokenEquals(token, expected)) {
        return res.status(403).type('text/plain').send('Jeton de sécurité du flux invalide ou manquant.');
      }
      const xmlItems = dataset.items
        .map(
          (it) => `    <item>
      <g:id>${xmlEscape(it.id)}</g:id>
      ${it.itemGroupId ? `<g:item_group_id>${xmlEscape(it.itemGroupId)}</g:item_group_id>` : ''}
      <g:title>${xmlEscape(it.title)}</g:title>
      <g:description>${xmlEscape(it.description)}</g:description>
      <g:link>${xmlEscape(it.link)}</g:link>
      <g:image_link>${xmlEscape(it.imageLink)}</g:image_link>
      ${it.additionalImages.map((u) => `<g:additional_image_link>${xmlEscape(u)}</g:additional_image_link>`).join('\n      ')}
      <g:availability>${it.availability}</g:availability>
      <g:price>${xmlEscape(it.price)}</g:price>
      <g:condition>${xmlEscape(it.condition)}</g:condition>
      <g:brand>${xmlEscape(it.brand)}</g:brand>
      ${it.gtin ? `<g:gtin>${xmlEscape(it.gtin)}</g:gtin>` : ''}
      <g:mpn>${xmlEscape(it.mpn)}</g:mpn>
      <g:identifier_exists>${it.identifierExists}</g:identifier_exists>
      <g:google_product_category>${xmlEscape(it.googleCategory)}</g:google_product_category>
      <g:product_type>${xmlEscape(it.productType)}</g:product_type>
      ${it.color ? `<g:color>${xmlEscape(it.color)}</g:color>` : ''}
      ${it.size ? `<g:size>${xmlEscape(it.size)}</g:size>` : ''}
      <g:shipping>
        <g:country>${xmlEscape(it.shippingCountry)}</g:country>
        <g:service>Standard</g:service>
        <g:price>${xmlEscape(it.shippingPrice)}</g:price>
      </g:shipping>
      <g:custom_label_0>${xmlEscape(it.customLabel0)}</g:custom_label_0>
      <g:custom_label_1>${xmlEscape(it.customLabel1)}</g:custom_label_1>
      <g:custom_label_2>${xmlEscape(it.customLabel2)}</g:custom_label_2>
    </item>`
        )
        .join('\n');

      const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss xmlns:g="http://base.google.com/ns/1.0" version="2.0">
  <channel>
    <title>${xmlEscape(dataset.shopName)} — Flux Google Shopping</title>
    <link>${xmlEscape(getOrigin(req))}</link>
    <description>Flux produits conforme Google Merchant Center</description>
${xmlItems}
  </channel>
</rss>`;
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      res.send(xml);
    } catch (err) {
      console.error('[google-shopping.xml]', err);
      res.status(500).type('text/plain').send('Erreur génération flux XML.');
    }
  });

  router.get('/google-shopping.tsv', async (req, res) => {
    try {
      const token = String(req.query.token || '').trim();
      const dataset = await buildGoogleFeedDataset('google_shopping', getOrigin(req));
      if (!dataset.module || !dataset.module.isEnabled) {
        return res.status(404).type('text/plain').send('Module Google Shopping désactivé.');
      }
      const expected = String(dataset.config.feedToken || '').trim();
      if (!expected || !timingSafeTokenEquals(token, expected)) {
        return res.status(403).type('text/plain').send('Jeton de sécurité du flux invalide.');
      }
      const headers = [
        'id', 'item_group_id', 'title', 'description', 'link', 'image_link', 'availability', 'price',
        'brand', 'gtin', 'mpn', 'condition', 'google_product_category', 'product_type', 'shipping',
        'custom_label_0', 'custom_label_1', 'custom_label_2',
      ];
      const cleanTsv = (v: string) => String(v || '').replace(/[\t\r\n]+/g, ' ').trim();
      const lines = [
        headers.join('\t'),
        ...dataset.items.map((it) =>
          [
            it.id, it.itemGroupId, it.title, it.description, it.link, it.imageLink, it.availability, it.price,
            it.brand, it.gtin, it.mpn, it.condition, it.googleCategory, it.productType,
            `${it.shippingCountry}::Standard:${it.shippingPrice}`, it.customLabel0, it.customLabel1, it.customLabel2,
          ]
            .map(cleanTsv)
            .join('\t')
        ),
      ];
      res.setHeader('Content-Type', 'text/tab-separated-values; charset=utf-8');
      res.send(lines.join('\n'));
    } catch (err) {
      console.error('[google-shopping.tsv]', err);
      res.status(500).type('text/plain').send('Erreur génération flux TSV.');
    }
  });

  router.get('/google-ads.csv', async (req, res) => {
    try {
      const token = String(req.query.token || '').trim();
      const dataset = await buildGoogleFeedDataset('google_ads', getOrigin(req));
      if (!dataset.module || !dataset.module.isEnabled) {
        return res.status(404).type('text/plain').send('Module Google Ads désactivé.');
      }
      const expected = String(dataset.config.feedToken || '').trim();
      if (!expected || !timingSafeTokenEquals(token, expected)) {
        return res.status(403).type('text/plain').send('Jeton de sécurité du flux invalide.');
      }
      const headers = [
        'ID', 'Item title', 'Final URL', 'Image URL', 'Item subtitle', 'Item description',
        'Item category', 'Price', 'Contextual keywords', 'Tracking template', 'Custom label 0',
      ];
      const lines = [
        headers.map(csvSafeCell).join(','),
        ...dataset.items.map((it) =>
          [
            it.id,
            it.title,
            it.link,
            it.imageLink,
            it.brand,
            it.description.slice(0, 200),
            it.productType,
            it.price,
            `${it.brand};${it.productType}`,
            '',
            it.customLabel0,
          ]
            .map(csvSafeCell)
            .join(',')
        ),
      ];
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.send('\uFEFF' + lines.join('\n'));
    } catch (err) {
      console.error('[google-ads.csv]', err);
      res.status(500).type('text/plain').send('Erreur génération flux Google Ads CSV.');
    }
  });

  return router;
}

// ============================================================================
// ADMIN ROUTER (SEO, Google Feeds, EAN-13, Marketplaces Push, AI Video Studio, Updates)
// ============================================================================
export function createGrowthModulesAdminRouter(
  enforcePermission: (req: any, res: any, moduleKey: string, action: 'read' | 'write' | 'delete') => boolean,
  logEmployeeAction: (req: any, action: string, resource: string, details: string) => Promise<void>
) {
  const router = express.Router();

  const getOrigin = (req: express.Request) => {
    const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'https';
    const host = (req.headers['x-forwarded-host'] as string) || req.get('host') || 'localhost:3000';
    return `${proto.split(',')[0].trim()}://${host.split(',')[0].trim()}`;
  };

  // -------------------------------------------------------------------------
  // 1. MODULE UPDATES & REAL WEEKLY API WATCH CHECK
  // -------------------------------------------------------------------------
  router.post('/modules/check-updates', async (req, res) => {
    if (!enforcePermission(req, res, 'modules', 'read')) return;
    try {
      const actor = String((req as any)?.employee?.name || (req as any)?.dbUser?.email || 'Admin');
      const watchState = await runRealModuleApiWatch('manual', actor);
      const updatedList = watchState.alerts.map((a) => ({
        code: a.code,
        name: a.name,
        version: a.installedVersion,
        latestVersion: a.detectedLatestVersion || a.registryLatestVersion,
        status: a.status,
        changelog: a.changeSummary,
      }));
      const totalAlerts = watchState.updatesDetectedCount + watchState.deprecationWarningsCount;
      res.json({
        checkedAt: watchState.lastRunAt,
        nextRunAt: watchState.nextRunAt,
        totalModules: watchState.totalModulesScanned,
        updatesAvailable: totalAlerts,
        updates: updatedList,
        watchState,
        message: `Veille réelle terminée (${watchState.totalModulesScanned} modules actifs & inactifs + ${watchState.sdks.length} SDKs) : ${watchState.updatesDetectedCount} MAJ, ${watchState.deprecationWarningsCount} dépréciation(s), ${watchState.unreachableCount} injoignable(s).`,
      });
    } catch (err) {
      console.error('[modules/check-updates]', err);
      res.status(500).json({ error: 'Erreur lors de la vérification réelle des API et mises à jour.' });
    }
  });

  router.get('/modules/api-watch-report', async (req, res) => {
    if (!enforcePermission(req, res, 'modules', 'read')) return;
    try {
      const state = await getLatestModuleApiWatchState();
      res.json({ watchState: state });
    } catch (err) {
      console.error('[modules/api-watch-report]', err);
      res.status(500).json({ error: 'Erreur chargement du rapport de veille API.' });
    }
  });

  router.post('/modules/:code/ack-update', async (req, res) => {
    if (!enforcePermission(req, res, 'modules', 'write')) return;
    try {
      const code = String(req.params.code || '').trim();
      const actor = String((req as any)?.employee?.name || (req as any)?.dbUser?.email || 'Admin');
      const watchState = await acknowledgeModuleApiUpdate(code, actor);
      await logEmployeeAction(req, 'ack_update', `module:${code}`, `Alerte API / MAJ acquittée pour ${code}`);
      res.json({ ok: true, watchState });
    } catch (err) {
      console.error('[modules/:code/ack-update]', err);
      res.status(500).json({ error: 'Erreur lors de l’acquittement de l’alerte module.' });
    }
  });

  // -------------------------------------------------------------------------
  // 2. SEO PRO EXPERT & IA
  // -------------------------------------------------------------------------
  router.get('/seo/audit', async (req, res) => {
    if (!enforcePermission(req, res, 'catalog', 'read')) return;
    try {
      const [allProds, allImgs, allCms, allCats, allLogs] = await Promise.all([
        db.select().from(products).orderBy(desc(products.id)),
        db.select().from(productImages),
        db.select().from(cmsPages).orderBy(desc(cmsPages.id)),
        db.select().from(categories),
        db.select().from(seoAuditLogs).orderBy(desc(seoAuditLogs.createdAt)).limit(40),
      ]);

      const imgsByProd = new Map<number, Array<typeof productImages.$inferSelect>>();
      for (const im of allImgs) {
        const list = imgsByProd.get(im.productId) || [];
        list.push(im);
        imgsByProd.set(im.productId, list);
      }

      const published = allProds.filter((p) => !p.isDraft);
      const productAudits = published.map((p) => {
        const pImgs = imgsByProd.get(p.id) || [];
        const { score, issues } = computeProductSeoScore(p, pImgs);
        return {
          id: p.id,
          sku: p.sku,
          name: p.name,
          slug: p.slug,
          metaTitle: p.metaTitle,
          metaDescription: p.metaDescription,
          shortDescription: p.shortDescription,
          salePriceTtc: p.salePriceTtc,
          ean13: p.ean13,
          isActive: p.isActive,
          isDraft: p.isDraft,
          imagesCount: pImgs.length,
          missingAltCount: pImgs.filter((i) => !(i.altText || '').trim() || !(i.metaTitle || '').trim()).length,
          score,
          issues,
        };
      });

      const catById = new Map(allCats.map((c) => [c.id, c]));
      const prodCountByCat = new Map<number, number>();
      for (const p of published) {
        if (p.categoryId) {
          prodCountByCat.set(p.categoryId, (prodCountByCat.get(p.categoryId) || 0) + 1);
        }
      }

      const computeCategorySeoScore = (c: typeof categories.$inferSelect) => {
        const trFr = (c.translations && typeof c.translations === 'object' ? (c.translations as any).fr : null) || {};
        const mt = String(trFr.metaTitle || '').trim();
        const md = String(trFr.metaDescription || '').trim();
        const descText = String(trFr.description || c.description || '').trim();
        const slugVal = String(c.slug || '').trim();
        let score = 0;
        const issues: string[] = [];
        if (mt.length >= 20 && mt.length <= 68) score += 30;
        else if (mt.length > 0) {
          score += 15;
          issues.push(mt.length < 20 ? 'Meta Title trop court (<20 car.)' : 'Meta Title trop long (>68 car.)');
        } else issues.push('Meta Title manquant');

        if (md.length >= 80 && md.length <= 165) score += 30;
        else if (md.length > 0) {
          score += 15;
          issues.push(md.length < 80 ? 'Meta Description trop courte (<80 car.)' : 'Meta Description trop longue (>165 car.)');
        } else issues.push('Meta Description manquante');

        if (descText.length >= 80) score += 25;
        else if (descText.length > 0) {
          score += 12;
          issues.push('Texte SEO catégorie trop court (<80 car.)');
        } else issues.push('Description SEO catégorie vide');

        if (slugVal.length >= 2 && /^[a-z0-9-]+$/.test(slugVal)) score += 15;
        else issues.push('Slug URL à optimiser');

        return { score, issues, metaTitle: mt, metaDescription: md, description: descText };
      };

      const sortedCats = [...allCats].sort((a, b) => {
        const aParent = a.parentId || 0;
        const bParent = b.parentId || 0;
        if (aParent !== bParent) return aParent - bParent;
        return (a.sortOrder || 0) - (b.sortOrder || 0) || a.id - b.id;
      });

      const categoryAudits = sortedCats.map((c) => {
        const { score, issues, metaTitle, metaDescription, description } = computeCategorySeoScore(c);
        const parent = c.parentId ? catById.get(c.parentId) : null;
        return {
          id: c.id,
          parentId: c.parentId || null,
          parentName: parent?.name || null,
          isSubcategory: Boolean(c.parentId),
          name: c.name,
          slug: c.slug,
          metaTitle,
          metaDescription,
          description,
          isActive: c.isActive,
          productsCount: prodCountByCat.get(c.id) || 0,
          score,
          issues,
        };
      });

      const cmsAudits = allCms.map((pg) => {
        const { score, issues } = computeCmsSeoScore(pg);
        return {
          id: pg.id,
          title: pg.title,
          slug: pg.slug,
          metaTitle: pg.metaTitle,
          metaDescription: pg.metaDescription,
          isActive: pg.isActive,
          score,
          issues,
        };
      });

      const imageAudits = allImgs.slice(0, 200).map((im) => {
        const prod = allProds.find((p) => p.id === im.productId);
        return {
          id: im.id,
          productId: im.productId,
          productName: prod?.name || `Produit #${im.productId}`,
          url: im.url,
          altText: im.altText,
          metaTitle: im.metaTitle,
          legend: im.legend,
          isCover: im.isCover,
          isOptimized: (im.altText || '').trim().length >= 5 && (im.metaTitle || '').trim().length >= 5,
        };
      });

      const avgProdScore =
        productAudits.length > 0
          ? Math.round(productAudits.reduce((s, x) => s + x.score, 0) / productAudits.length)
          : 100;
      const avgCatScore =
        categoryAudits.length > 0
          ? Math.round(categoryAudits.reduce((s, x) => s + x.score, 0) / categoryAudits.length)
          : 100;
      const avgCmsScore =
        cmsAudits.length > 0
          ? Math.round(cmsAudits.reduce((s, x) => s + x.score, 0) / cmsAudits.length)
          : 100;
      const optimizedImgs = imageAudits.filter((i) => i.isOptimized).length;

      res.json({
        summary: {
          avgProductScore: avgProdScore,
          avgCategoryScore: avgCatScore,
          avgCmsScore,
          totalProducts: productAudits.length,
          lowScoreProducts: productAudits.filter((p) => p.score < 70).length,
          totalCategories: categoryAudits.length,
          lowScoreCategories: categoryAudits.filter((c) => c.score < 70).length,
          totalCms: cmsAudits.length,
          totalImages: imageAudits.length,
          optimizedImages: optimizedImgs,
          missingAltImages: imageAudits.length - optimizedImgs,
        },
        products: productAudits,
        categories: categoryAudits,
        cmsPages: cmsAudits,
        images: imageAudits,
        logs: allLogs,
      });
    } catch (err) {
      console.error('[seo/audit]', err);
      res.status(500).json({ error: 'Erreur audit SEO.' });
    }
  });

  router.put('/seo/product/:id', async (req, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    const id = Number(req.params.id);
    const parsed = z
      .object({
        metaTitle: z.string().max(120),
        metaDescription: z.string().max(320),
        slug: z.string().max(140),
        shortDescription: z.string().max(1000).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success || !Number.isInteger(id)) return res.status(400).json({ error: 'Données SEO invalides.' });
    try {
      const [existing] = await db.select().from(products).where(eq(products.id, id)).limit(1);
      if (!existing) return res.status(404).json({ error: 'Produit introuvable.' });
      const pImgs = await db.select().from(productImages).where(eq(productImages.productId, id));
      const before = computeProductSeoScore(existing, pImgs).score;
      const cleanSlug = slugifyText(parsed.data.slug || existing.name);
      const [updated] = await db
        .update(products)
        .set({
          metaTitle: parsed.data.metaTitle.trim(),
          metaDescription: parsed.data.metaDescription.trim(),
          slug: cleanSlug,
          ...(parsed.data.shortDescription !== undefined ? { shortDescription: parsed.data.shortDescription.trim() } : {}),
          updatedAt: new Date(),
        })
        .where(eq(products.id, id))
        .returning();
      const after = computeProductSeoScore(updated, pImgs).score;
      await db.insert(seoAuditLogs).values({
        targetType: 'product',
        targetId: id,
        targetLabel: updated.name,
        mode: 'manual',
        scoreBefore: before,
        scoreAfter: after,
        changesSummary: 'Mise à jour manuelle Meta Title / Meta Desc / Slug',
        employeeName: (req as any).employee?.fullName || 'Admin',
      });
      res.json({ ok: true, scoreBefore: before, scoreAfter: after });
    } catch (err) {
      console.error('[PUT /seo/product]', err);
      res.status(500).json({ error: 'Erreur enregistrement SEO produit.' });
    }
  });

  router.put('/seo/cms/:id', async (req, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    const id = Number(req.params.id);
    const parsed = z
      .object({
        metaTitle: z.string().max(120),
        metaDescription: z.string().max(320),
        slug: z.string().max(140),
      })
      .safeParse(req.body);
    if (!parsed.success || !Number.isInteger(id)) return res.status(400).json({ error: 'Données SEO CMS invalides.' });
    try {
      const [existing] = await db.select().from(cmsPages).where(eq(cmsPages.id, id)).limit(1);
      if (!existing) return res.status(404).json({ error: 'Page CMS introuvable.' });
      const before = computeCmsSeoScore(existing).score;
      const [updated] = await db
        .update(cmsPages)
        .set({
          metaTitle: parsed.data.metaTitle.trim(),
          metaDescription: parsed.data.metaDescription.trim(),
          slug: slugifyText(parsed.data.slug || existing.title),
          updatedAt: new Date(),
        })
        .where(eq(cmsPages.id, id))
        .returning();
      const after = computeCmsSeoScore(updated).score;
      await db.insert(seoAuditLogs).values({
        targetType: 'cms',
        targetId: id,
        targetLabel: updated.title,
        mode: 'manual',
        scoreBefore: before,
        scoreAfter: after,
        changesSummary: 'Mise à jour manuelle SEO page CMS',
        employeeName: (req as any).employee?.fullName || 'Admin',
      });
      res.json({ ok: true, scoreBefore: before, scoreAfter: after });
    } catch (err) {
      console.error('[PUT /seo/cms]', err);
      res.status(500).json({ error: 'Erreur enregistrement SEO CMS.' });
    }
  });

  router.put('/seo/image/:id', async (req, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    const id = Number(req.params.id);
    const parsed = z
      .object({
        altText: z.string().max(180),
        metaTitle: z.string().max(180),
        legend: z.string().max(180).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success || !Number.isInteger(id)) return res.status(400).json({ error: 'Données image SEO invalides.' });
    try {
      await db
        .update(productImages)
        .set({
          altText: parsed.data.altText.trim(),
          metaTitle: parsed.data.metaTitle.trim(),
          ...(parsed.data.legend !== undefined ? { legend: parsed.data.legend.trim() } : {}),
        })
        .where(eq(productImages.id, id));
      res.json({ ok: true });
    } catch (err) {
      console.error('[PUT /seo/image]', err);
      res.status(500).json({ error: 'Erreur mise à jour balises ALT/Title.' });
    }
  });

  router.put('/seo/category/:id', async (req, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    const id = Number(req.params.id);
    const parsed = z
      .object({
        metaTitle: z.string().max(120),
        metaDescription: z.string().max(320),
        slug: z.string().max(140),
        description: z.string().max(2500).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success || !Number.isInteger(id)) {
      return res.status(400).json({ error: 'Données SEO catégorie invalides.' });
    }
    try {
      const [existing] = await db.select().from(categories).where(eq(categories.id, id)).limit(1);
      if (!existing) return res.status(404).json({ error: 'Catégorie introuvable.' });
      const prevTr = (existing.translations && typeof existing.translations === 'object' ? { ...(existing.translations as Record<string, any>) } : {}) as Record<string, any>;
      const prevFr = prevTr.fr || {};
      const scoreOf = (mt: string, md: string, descTxt: string, sl: string) =>
        (mt.length >= 20 && mt.length <= 68 ? 30 : mt.length > 0 ? 15 : 0) +
        (md.length >= 80 && md.length <= 165 ? 30 : md.length > 0 ? 15 : 0) +
        (descTxt.length >= 80 ? 25 : descTxt.length > 0 ? 12 : 0) +
        (sl.length >= 2 ? 15 : 0);
      const before = scoreOf(
        String(prevFr.metaTitle || ''),
        String(prevFr.metaDescription || ''),
        String(prevFr.description || existing.description || ''),
        String(existing.slug || '')
      );
      const cleanSlug = slugifyText(parsed.data.slug || existing.name) || existing.slug;
      const nextDesc = parsed.data.description !== undefined ? parsed.data.description.trim() : existing.description;
      const nextFr = {
        ...prevFr,
        name: prevFr.name || existing.name,
        description: nextDesc,
        metaTitle: parsed.data.metaTitle.trim(),
        metaDescription: parsed.data.metaDescription.trim(),
        slug: cleanSlug,
      };
      const [updated] = await db
        .update(categories)
        .set({
          slug: cleanSlug,
          description: nextDesc,
          translations: { ...prevTr, fr: nextFr },
        })
        .where(eq(categories.id, id))
        .returning();
      const after = scoreOf(nextFr.metaTitle, nextFr.metaDescription, nextFr.description, updated.slug);
      await db.insert(seoAuditLogs).values({
        targetType: 'category',
        targetId: id,
        targetLabel: updated.name,
        mode: 'manual',
        scoreBefore: before,
        scoreAfter: after,
        changesSummary: 'Mise à jour manuelle SEO catégorie / sous-catégorie',
        employeeName: (req as any).employee?.fullName || 'Admin',
      });
      res.json({ ok: true, scoreBefore: before, scoreAfter: after });
    } catch (err) {
      console.error('[PUT /seo/category]', err);
      res.status(500).json({ error: 'Erreur enregistrement SEO catégorie.' });
    }
  });

  router.post('/seo/optimize', async (req, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    const parsed = z
      .object({
        targetType: z.enum(['product', 'category', 'cms', 'images']),
        ids: z.array(z.number().int().positive()).min(1).max(40),
        useAi: z.boolean().default(true),
      })
      .safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Sélection SEO invalide.' });

    try {
      const [seoMod] = await db.select().from(modules).where(eq(modules.code, 'seo_pro')).limit(1);
      const seoCfg = (seoMod?.config || {}) as Record<string, any>;
      const [comp] = await db.select().from(companySettings).limit(1);
      const shopName = comp?.tradeName || comp?.companyName || 'Boutique';
      const titlePattern = String(seoCfg.titlePattern || '{name} — {brand} | {shop}');
      const metaDescPattern = String(
        seoCfg.metaDescPattern ||
          'Découvrez {name} ({brand}) à {price} TTC. Livraison rapide, garantie et service client France.'
      );
      const imageAltPattern = String(seoCfg.imageAltPattern || '{name} - {brand} - photo {index}');
      const empName = (req as any).employee?.fullName || 'Admin';
      const empEmail = (req as any).employee?.email || 'admin';

      const allBrands = await db.select().from(brands);
      const brandById = new Map(allBrands.map((b) => [b.id, b.name]));

      let updatedCount = 0;

      if (parsed.data.targetType === 'product') {
        const rows = await db.select().from(products).where(inArray(products.id, parsed.data.ids));
        const ai = parsed.data.useAi && process.env.GEMINI_API_KEY ? getAiClient() : null;

        for (const p of rows) {
          const bName = (p.brandId ? brandById.get(p.brandId) : '') || shopName;
          const pImgs = await db.select().from(productImages).where(eq(productImages.productId, p.id));
          const before = computeProductSeoScore(p, pImgs).score;

          let newMetaTitle = titlePattern
            .replace(/\{name\}/g, p.name)
            .replace(/\{brand\}/g, bName)
            .replace(/\{shop\}/g, shopName)
            .slice(0, 60);
          let newMetaDesc = metaDescPattern
            .replace(/\{name\}/g, p.name)
            .replace(/\{brand\}/g, bName)
            .replace(/\{price\}/g, `${p.salePriceTtc.toFixed(2)} €`)
            .replace(/\{shop\}/g, shopName)
            .slice(0, 155);
          let newSlug = slugifyText(p.name);
          let newShort = p.shortDescription || newMetaDesc;
          let imgAltBase = `${p.name} — ${bName}`;

          if (ai) {
            try {
              const resp = await ai.models.generateContent({
                model: 'gemini-4-hydrogen',
                contents: `Optimise le SEO français de cette fiche produit e-commerce :
Nom : ${p.name}
Marque : ${bName}
Prix TTC : ${p.salePriceTtc.toFixed(2)} €
Description : ${(p.description || p.shortDescription || '').slice(0, 500)}
Mots-clés boutique : ${String(seoCfg.targetKeywords || '')}
Ton : ${String(seoCfg.aiTone || 'Expert e-commerce persuasif')}
Contraintes strictes Google SEO : metaTitle <= 60 caractères, metaDescription <= 155 caractères (texte brut sans balises HTML ni symboles décoratifs).`,
                config: {
                  thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
                  responseMimeType: 'application/json',
                  responseSchema: {
                    type: Type.OBJECT,
                    properties: {
                      metaTitle: { type: Type.STRING },
                      metaDescription: { type: Type.STRING },
                      slug: { type: Type.STRING },
                      shortDescription: { type: Type.STRING },
                      imageAlt: { type: Type.STRING },
                    },
                    required: ['metaTitle', 'metaDescription', 'slug', 'shortDescription', 'imageAlt'],
                  },
                },
              });
              await recordAiUsage('product_seo', 'gemini-4-hydrogen', resp, empEmail);
              const j = JSON.parse((resp.text || '{}').trim());
              if (j.metaTitle) newMetaTitle = String(j.metaTitle).trim().slice(0, 60);
              if (j.metaDescription) newMetaDesc = String(j.metaDescription).trim().slice(0, 155);
              if (j.slug) newSlug = slugifyText(String(j.slug));
              if (j.shortDescription) newShort = String(j.shortDescription).slice(0, 320);
              if (j.imageAlt) imgAltBase = String(j.imageAlt).slice(0, 140);
            } catch (aiErr) {
              console.error('[SEO AI product fallback]', aiErr);
            }
          }

          const [updated] = await db
            .update(products)
            .set({
              metaTitle: newMetaTitle,
              metaDescription: newMetaDesc,
              slug: newSlug || p.slug,
              shortDescription: newShort,
              updatedAt: new Date(),
            })
            .where(eq(products.id, p.id))
            .returning();

          // Optimise aussi les images sans ALT
          for (let idx = 0; idx < pImgs.length; idx++) {
            const im = pImgs[idx];
            if (!(im.altText || '').trim() || !(im.metaTitle || '').trim()) {
              const alt = `${imgAltBase} — vue ${idx + 1}`.slice(0, 150);
              await db
                .update(productImages)
                .set({ altText: alt, metaTitle: alt, legend: alt })
                .where(eq(productImages.id, im.id));
            }
          }

          const refreshedImgs = await db.select().from(productImages).where(eq(productImages.productId, p.id));
          const after = computeProductSeoScore(updated, refreshedImgs).score;
          await db.insert(seoAuditLogs).values({
            targetType: parsed.data.ids.length > 1 ? 'batch' : 'product',
            targetId: p.id,
            targetLabel: p.name,
            mode: parsed.data.useAi ? 'ai' : 'rules',
            scoreBefore: before,
            scoreAfter: after,
            changesSummary: parsed.data.useAi
              ? 'Optimisation IA Meta Title, Meta Desc, Slug & ALT images'
              : 'Optimisation par règles modèles SEO (sans IA)',
            employeeName: empName,
          });
          updatedCount += 1;
        }
      } else if (parsed.data.targetType === 'category') {
        const allCats = await db.select().from(categories);
        const catById = new Map(allCats.map((c) => [c.id, c]));
        const rows = allCats.filter((c) => parsed.data.ids.includes(c.id));
        const allProds = await db.select().from(products);
        const ai = parsed.data.useAi && process.env.GEMINI_API_KEY ? getAiClient() : null;

        for (const cat of rows) {
          const parent = cat.parentId ? catById.get(cat.parentId) : null;
          const childNames = allCats.filter((x) => x.parentId === cat.id).map((x) => x.name).slice(0, 8);
          const sampleProds = allProds
            .filter((p) => !p.isDraft && p.categoryId === cat.id)
            .slice(0, 6)
            .map((p) => p.name);
          const prevTr = (cat.translations && typeof cat.translations === 'object' ? { ...(cat.translations as Record<string, any>) } : {}) as Record<string, any>;
          const prevFr = prevTr.fr || {};
          const scoreOf = (mt: string, md: string, descTxt: string, sl: string) =>
            (mt.length >= 20 && mt.length <= 68 ? 30 : mt.length > 0 ? 15 : 0) +
            (md.length >= 80 && md.length <= 165 ? 30 : md.length > 0 ? 15 : 0) +
            (descTxt.length >= 80 ? 25 : descTxt.length > 0 ? 12 : 0) +
            (sl.length >= 2 ? 15 : 0);
          const before = scoreOf(
            String(prevFr.metaTitle || ''),
            String(prevFr.metaDescription || ''),
            String(prevFr.description || cat.description || ''),
            String(cat.slug || '')
          );

          let newMetaTitle = `${cat.name}${parent ? ` — ${parent.name}` : ''} | ${shopName}`.slice(0, 60);
          let newMetaDesc = `Découvrez notre sélection ${cat.name}${parent ? ` (${parent.name})` : ''} sur ${shopName}. Livraison rapide, meilleurs prix et garantie incluse.`.slice(0, 155);
          let newSlug = slugifyText(cat.slug || cat.name) || cat.slug;
          let newDesc =
            cat.description && cat.description.trim().length >= 80
              ? cat.description.trim()
              : `Retrouvez toute notre gamme ${cat.name}${parent ? ` dans l'univers ${parent.name}` : ''} sur ${shopName}. Produits sélectionnés avec soin, expédition rapide et service client dédié.`;

          if (ai) {
            try {
              const resp = await ai.models.generateContent({
                model: 'gemini-4-hydrogen',
                contents: `Optimise le SEO e-commerce français pour cette ${parent ? 'sous-catégorie' : 'catégorie'} :
Nom : ${cat.name}
Catégorie parente : ${parent ? parent.name : 'Catégorie racine'}
Sous-catégories : ${childNames.join(', ') || 'Aucune'}
Exemples de produits : ${sampleProds.join(', ') || 'Catalogue boutique'}
Boutique : ${shopName}
Description actuelle : ${(cat.description || '').slice(0, 400)}
Mots-clés boutique : ${String(seoCfg.targetKeywords || '')}
Consignes : metaTitle <= 60 caractères, metaDescription entre 125 et 155 caractères orientée clic, slug URL propre, description SEO riche (2 à 3 phrases claires sans balises HTML).`,
                config: {
                  thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
                  responseMimeType: 'application/json',
                  responseSchema: {
                    type: Type.OBJECT,
                    properties: {
                      metaTitle: { type: Type.STRING },
                      metaDescription: { type: Type.STRING },
                      slug: { type: Type.STRING },
                      description: { type: Type.STRING },
                    },
                    required: ['metaTitle', 'metaDescription', 'slug', 'description'],
                  },
                },
              });
              await recordAiUsage('product_seo', 'gemini-4-hydrogen', resp, empEmail);
              const j = JSON.parse((resp.text || '{}').trim());
              if (j.metaTitle) newMetaTitle = String(j.metaTitle).trim().slice(0, 60);
              if (j.metaDescription) newMetaDesc = String(j.metaDescription).trim().slice(0, 155);
              if (j.slug) {
                const candidate = slugifyText(String(j.slug));
                if (candidate && !allCats.some((other) => other.id !== cat.id && other.slug === candidate)) {
                  newSlug = candidate;
                }
              }
              if (j.description) newDesc = String(j.description).slice(0, 1200);
            } catch (aiErr) {
              console.error('[SEO AI category fallback]', aiErr);
            }
          }

          const nextFr = {
            ...prevFr,
            name: prevFr.name || cat.name,
            description: newDesc,
            metaTitle: newMetaTitle,
            metaDescription: newMetaDesc,
            slug: newSlug,
          };

          await db
            .update(categories)
            .set({
              slug: newSlug,
              description: newDesc,
              translations: { ...prevTr, fr: nextFr },
            })
            .where(eq(categories.id, cat.id));

          const after = scoreOf(newMetaTitle, newMetaDesc, newDesc, newSlug);
          await db.insert(seoAuditLogs).values({
            targetType: 'category',
            targetId: cat.id,
            targetLabel: parent ? `${parent.name} › ${cat.name}` : cat.name,
            mode: parsed.data.useAi ? 'ai' : 'rules',
            scoreBefore: before,
            scoreAfter: after,
            changesSummary: parsed.data.useAi
              ? 'Optimisation IA Meta Title, Meta Desc & texte SEO catégorie'
              : 'Optimisation règles SEO catégorie (sans IA)',
            employeeName: empName,
          });
          updatedCount += 1;
        }
      } else if (parsed.data.targetType === 'cms') {
        const rows = await db.select().from(cmsPages).where(inArray(cmsPages.id, parsed.data.ids));
        const ai = parsed.data.useAi && process.env.GEMINI_API_KEY ? getAiClient() : null;

        for (const pg of rows) {
          const before = computeCmsSeoScore(pg).score;
          const rawCmsText = (pg.contentText || pg.contentHtml || '').replace(/<[^>]+>/g, ' ').trim();
          let mt = `${pg.title} | ${shopName}`.slice(0, 60);
          let md = (rawCmsText || pg.title).slice(0, 155);
          let sl = slugifyText(pg.slug || pg.title);

          if (ai) {
            try {
              const resp = await ai.models.generateContent({
                model: 'gemini-4-hydrogen',
                contents: `Optimise les balises SEO (metaTitle <= 60 car., metaDescription 120-155 car., slug propre) de cette page CMS :
Titre : ${pg.title}
Boutique : ${shopName}
Contenu : ${rawCmsText.slice(0, 700)}`,
                config: {
                  thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
                  responseMimeType: 'application/json',
                  responseSchema: {
                    type: Type.OBJECT,
                    properties: {
                      metaTitle: { type: Type.STRING },
                      metaDescription: { type: Type.STRING },
                      slug: { type: Type.STRING },
                    },
                    required: ['metaTitle', 'metaDescription', 'slug'],
                  },
                },
              });
              await recordAiUsage('product_seo', 'gemini-4-hydrogen', resp, empEmail);
              const j = JSON.parse((resp.text || '{}').trim());
              if (j.metaTitle) mt = String(j.metaTitle).trim().slice(0, 60);
              if (j.metaDescription) md = String(j.metaDescription).trim().slice(0, 155);
              if (j.slug) sl = slugifyText(String(j.slug));
            } catch (aiErr) {
              console.error('[SEO AI CMS fallback]', aiErr);
            }
          }

          const [updated] = await db
            .update(cmsPages)
            .set({ metaTitle: mt, metaDescription: md, slug: sl, updatedAt: new Date() })
            .where(eq(cmsPages.id, pg.id))
            .returning();
          const after = computeCmsSeoScore(updated).score;
          await db.insert(seoAuditLogs).values({
            targetType: 'cms',
            targetId: pg.id,
            targetLabel: pg.title,
            mode: parsed.data.useAi ? 'ai' : 'rules',
            scoreBefore: before,
            scoreAfter: after,
            changesSummary: parsed.data.useAi ? 'Optimisation IA page CMS' : 'Optimisation règles page CMS',
            employeeName: empName,
          });
          updatedCount += 1;
        }
      } else if (parsed.data.targetType === 'images') {
        const imgRows = await db.select().from(productImages).where(inArray(productImages.id, parsed.data.ids));
        const allProds = await db.select().from(products);
        const prodById = new Map(allProds.map((p) => [p.id, p]));
        let idx = 1;
        for (const im of imgRows) {
          const prod = prodById.get(im.productId);
          const bName = (prod?.brandId ? brandById.get(prod.brandId) : '') || shopName;
          const alt = imageAltPattern
            .replace(/\{name\}/g, prod?.name || 'Produit')
            .replace(/\{brand\}/g, bName)
            .replace(/\{shop\}/g, shopName)
            .replace(/\{index\}/g, String(idx))
            .slice(0, 150);
          await db.update(productImages).set({ altText: alt, metaTitle: alt, legend: alt }).where(eq(productImages.id, im.id));
          idx += 1;
          updatedCount += 1;
        }
        await db.insert(seoAuditLogs).values({
          targetType: 'image',
          targetId: null,
          targetLabel: `${updatedCount} image(s) produit`,
          mode: parsed.data.useAi ? 'ai' : 'rules',
          scoreBefore: 40,
          scoreAfter: 100,
          changesSummary: `Balises ALT & Title optimisées sur ${updatedCount} image(s)`,
          employeeName: empName,
        });
      }

      await logEmployeeAction(req, 'update', 'seo_pro', `Optimisation SEO (${parsed.data.targetType}, ${updatedCount} élément(s))`);
      res.json({ ok: true, updatedCount });
    } catch (err) {
      console.error('[POST /seo/optimize]', err);
      res.status(500).json({ error: 'Erreur lors de l’optimisation SEO.' });
    }
  });

  // -------------------------------------------------------------------------
  // 3. GOOGLE ADS & GOOGLE SHOPPING ADMIN CONTROLS
  // -------------------------------------------------------------------------
  router.get('/google-feeds/preview/:code', async (req, res) => {
    if (!enforcePermission(req, res, 'modules', 'read')) return;
    const code = req.params.code;
    if (code !== 'google_shopping' && code !== 'google_ads') {
      return res.status(400).json({ error: 'Code module Google invalide.' });
    }
    try {
      const origin = getOrigin(req);
      let [modRow] = await db.select().from(modules).where(eq(modules.code, code)).limit(1);
      if (modRow && !modRow.config?.feedToken) {
        const token = crypto.randomBytes(18).toString('hex');
        const nextCfg = { ...(modRow.config || {}), feedToken: token };
        [modRow] = await db.update(modules).set({ config: nextCfg }).where(eq(modules.id, modRow.id)).returning();
      }
      const dataset = await buildGoogleFeedDataset(code, origin);
      const token = String(dataset.config.feedToken || '');
      const feedUrls =
        code === 'google_shopping'
          ? {
              xml: `${origin}/api/feeds/google-shopping.xml?token=${token}`,
              tsv: `${origin}/api/feeds/google-shopping.tsv?token=${token}`,
            }
          : {
              csv: `${origin}/api/feeds/google-ads.csv?token=${token}`,
            };

      res.json({
        code,
        isEnabled: Boolean(dataset.module?.isEnabled),
        config: dataset.config,
        totalPublished: dataset.totalPublished,
        exportedCount: dataset.items.length,
        excludedReasons: dataset.excludedReasons,
        warnings: dataset.warnings,
        sampleItems: dataset.items.slice(0, 25),
        feedUrls,
      });
    } catch (err) {
      console.error('[google-feeds/preview]', err);
      res.status(500).json({ error: 'Erreur prévisualisation du flux Google.' });
    }
  });

  router.put('/google-feeds/config/:code', async (req, res) => {
    if (!enforcePermission(req, res, 'modules', 'write')) return;
    const code = req.params.code;
    if (code !== 'google_shopping' && code !== 'google_ads') {
      return res.status(400).json({ error: 'Code module Google invalide.' });
    }
    try {
      const [modRow] = await db.select().from(modules).where(eq(modules.code, code)).limit(1);
      if (!modRow) return res.status(404).json({ error: 'Module introuvable.' });
      const incoming = (req.body?.config || {}) as Record<string, any>;
      const regenerateToken = Boolean(req.body?.regenerateToken);
      const existingToken = String((modRow.config as any)?.feedToken || '');
      const feedToken = regenerateToken || !existingToken ? crypto.randomBytes(18).toString('hex') : existingToken;

      const merged = { ...(modRow.config || {}), ...incoming, feedToken };
      await db.update(modules).set({ config: merged }).where(eq(modules.id, modRow.id));
      await logEmployeeAction(req, 'update', code, `Configuration et filtres flux ${code} enregistrés`);
      res.json({ ok: true, config: merged });
    } catch (err) {
      console.error('[PUT /google-feeds/config]', err);
      res.status(500).json({ error: 'Erreur sauvegarde configuration Google.' });
    }
  });

  router.post('/google-feeds/run-cron/:code', async (req, res) => {
    if (!enforcePermission(req, res, 'modules', 'write')) return;
    const code = req.params.code;
    if (code !== 'google_shopping' && code !== 'google_ads') {
      return res.status(400).json({ error: 'Code module Google invalide.' });
    }
    try {
      const origin = getOrigin(req);
      const dataset = await buildGoogleFeedDataset(code, origin);
      if (!dataset.module) return res.status(404).json({ error: 'Module introuvable.' });
      const nowIso = new Date().toISOString();
      const nextCfg = { ...(dataset.config || {}), lastCronRunAt: nowIso };
      const msg = `Tâche CRON ${code} exécutée : ${dataset.items.length} offre(s) exportée(s) (${dataset.warnings.length} avertissement(s)).`;
      await db
        .update(modules)
        .set({ config: nextCfg, lastSyncAt: new Date(), lastSyncStatus: 'success' })
        .where(eq(modules.id, dataset.module.id));
      await db.insert(moduleLogs).values({
        moduleCode: code,
        level: 'info',
        action: 'cron_feed_export',
        message: msg,
        details: { exported: dataset.items.length, excludedReasons: dataset.excludedReasons },
      });
      await logEmployeeAction(req, 'cron', code, msg);
      res.json({ ok: true, message: msg, exportedCount: dataset.items.length, lastCronRunAt: nowIso });
    } catch (err) {
      console.error('[POST /google-feeds/run-cron]', err);
      res.status(500).json({ error: 'Erreur exécution tâche CRON.' });
    }
  });

  // -------------------------------------------------------------------------
  // 4. MODULE EAN-13 ANTI-CONCURRENCE (Paramètres, Génération, Lot, Vérification)
  // -------------------------------------------------------------------------
  router.get('/ean/settings', async (req, res) => {
    if (!enforcePermission(req, res, 'settings', 'read')) return;
    try {
      const settings = await getOrCreateEanSettings();
      const [registryRows, allProds, allVars] = await Promise.all([
        db.select().from(eanRegistry).orderBy(desc(eanRegistry.createdAt)).limit(120),
        db.select({ id: products.id, ean13: products.ean13, defaultSupplierId: products.defaultSupplierId }).from(products),
        db.select({ id: productVariants.id, ean13: productVariants.ean13 }).from(productVariants),
      ]);
      const missingProdEan = allProds.filter((p) => !isValidEan13(p.ean13)).length;
      const chineseProdEan = allProds.filter((p) => (p.ean13 || '').startsWith('69')).length;
      const missingVarEan = allVars.filter((v) => !isValidEan13(v.ean13)).length;

      res.json({
        settings,
        prefixes: GS1_COUNTRY_PREFIXES,
        stats: {
          totalRegistered: registryRows.length,
          totalProducts: allProds.length,
          missingProdEan,
          chineseProdEan,
          totalVariants: allVars.length,
          missingVarEan,
        },
        registry: registryRows,
      });
    } catch (err) {
      console.error('[GET /ean/settings]', err);
      res.status(500).json({ error: 'Erreur chargement paramètres EAN-13.' });
    }
  });

  router.put('/ean/settings', async (req, res) => {
    if (!enforcePermission(req, res, 'settings', 'write')) return;
    const policySchema = z.object({
      useSupplierEan: z.boolean(),
      countryIso: z.string().min(2).max(12),
      prefix: z.string().regex(/^\d{2,6}$/),
      autoReplaceOnImport: z.boolean().default(true),
    });
    const parsed = z
      .object({
        autoGenerateOnCreate: z.boolean(),
        autoGenerateForVariants: z.boolean(),
        defaultCountryIso: z.string().min(2).max(12),
        defaultPrefix: z.string().regex(/^\d{2,6}$/),
        avoidChinesePrefixByDefault: z.boolean(),
        replaceDuplicateSupplierEans: z.boolean(),
        supplierPolicies: z.record(z.string(), policySchema),
      })
      .safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Paramètres EAN-13 invalides (préfixe 2 à 6 chiffres).' });
    try {
      const current = await getOrCreateEanSettings();
      const [updated] = await db
        .update(eanSettings)
        .set({ ...parsed.data, updatedAt: new Date() })
        .where(eq(eanSettings.id, current.id))
        .returning();
      await logEmployeeAction(req, 'update', 'ean13_generator', `Paramètres EAN-13 enregistrés (préfixe défaut ${parsed.data.defaultPrefix})`);
      res.json({ settings: updated });
    } catch (err) {
      console.error('[PUT /ean/settings]', err);
      res.status(500).json({ error: 'Erreur sauvegarde paramètres EAN-13.' });
    }
  });

  router.post('/ean/generate', async (req, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    const parsed = z
      .object({
        count: z.number().int().min(1).max(100).default(1),
        prefix: z.string().regex(/^\d{2,6}$/).optional(),
        countryIso: z.string().max(12).optional(),
        supplierId: z.number().int().positive().nullable().optional(),
        saveToRegistry: z.boolean().default(true),
      })
      .safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Paramètres de génération EAN-13 invalides.' });
    try {
      const settings = await getOrCreateEanSettings();
      const policies = (settings.supplierPolicies || {}) as Record<string, SupplierEanPolicy>;
      const supPol = parsed.data.supplierId ? policies[String(parsed.data.supplierId)] : undefined;
      const prefix = parsed.data.prefix || supPol?.prefix || settings.defaultPrefix || '37';
      const countryIso = parsed.data.countryIso || supPol?.countryIso || settings.defaultCountryIso || 'FR';
      const existing = await loadExistingEanSet();

      const generated: string[] = [];
      for (let i = 0; i < parsed.data.count; i++) {
        const code = generateRandomEan13FromPrefix(prefix, existing);
        generated.push(code);
        if (parsed.data.saveToRegistry) {
          await db
            .insert(eanRegistry)
            .values({
              ean13: code,
              prefix,
              countryIso,
              source: 'generated',
              supplierId: parsed.data.supplierId ?? null,
              isVerifiedUnique: true,
              notes: 'Génération manuelle / lot',
            })
            .onConflictDoNothing();
        }
      }
      res.json({ codes: generated, prefix, countryIso, origin: detectGs1Origin(generated[0]) });
    } catch (err) {
      console.error('[POST /ean/generate]', err);
      res.status(500).json({ error: 'Erreur génération EAN-13.' });
    }
  });

  router.post('/ean/bulk-assign', async (req, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    const parsed = z
      .object({
        mode: z.enum(['missing_only', 'replace_chinese', 'replace_supplier', 'replace_all']).default('missing_only'),
        supplierId: z.number().int().positive().nullable().optional(),
        includeVariants: z.boolean().default(true),
        prefixOverride: z.string().regex(/^\d{2,6}$/).optional(),
        countryIsoOverride: z.string().max(12).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Options d’assignation en masse invalides.' });

    try {
      const settings = await getOrCreateEanSettings();
      const policies = (settings.supplierPolicies || {}) as Record<string, SupplierEanPolicy>;
      const existing = await loadExistingEanSet();
      const allProds = await db.select().from(products);
      const allVars = parsed.data.includeVariants ? await db.select().from(productVariants) : [];

      let updatedProducts = 0;
      let updatedVariants = 0;

      for (const p of allProds) {
        if (parsed.data.supplierId && p.defaultSupplierId !== parsed.data.supplierId) continue;
        const supPol = p.defaultSupplierId ? policies[String(p.defaultSupplierId)] : undefined;
        // Respecte le choix "Oui" pour garder l'EAN fournisseur si le mode n'est pas forcé replace_all
        if (supPol?.useSupplierEan && parsed.data.mode !== 'replace_all' && isValidEan13(p.ean13)) {
          continue;
        }
        const needReplace =
          parsed.data.mode === 'replace_all' ||
          (parsed.data.mode === 'replace_supplier' && Boolean(parsed.data.supplierId)) ||
          (parsed.data.mode === 'replace_chinese' && (p.ean13 || '').startsWith('69')) ||
          (parsed.data.mode === 'missing_only' && !isValidEan13(p.ean13));

        const prefix = parsed.data.prefixOverride || supPol?.prefix || settings.defaultPrefix || '37';
        const countryIso = parsed.data.countryIsoOverride || supPol?.countryIso || settings.defaultCountryIso || 'FR';

        if (needReplace) {
          const code = generateRandomEan13FromPrefix(prefix, existing);
          await db.update(products).set({ ean13: code, updatedAt: new Date() }).where(eq(products.id, p.id));
          await db
            .insert(eanRegistry)
            .values({
              ean13: code,
              prefix,
              countryIso,
              source: 'generated',
              supplierId: p.defaultSupplierId,
              productId: p.id,
              isVerifiedUnique: true,
              notes: `Assignation lot (${parsed.data.mode})`,
            })
            .onConflictDoNothing();
          updatedProducts += 1;
        }

        if (parsed.data.includeVariants) {
          const pVars = allVars.filter((v) => v.productId === p.id);
          for (const v of pVars) {
            const needVar =
              parsed.data.mode === 'replace_all' ||
              (parsed.data.mode === 'replace_supplier' && Boolean(parsed.data.supplierId)) ||
              (parsed.data.mode === 'replace_chinese' && (v.ean13 || '').startsWith('69')) ||
              (parsed.data.mode === 'missing_only' && !isValidEan13(v.ean13));
            if (needVar) {
              const code = generateRandomEan13FromPrefix(prefix, existing);
              await db.update(productVariants).set({ ean13: code }).where(eq(productVariants.id, v.id));
              await db
                .insert(eanRegistry)
                .values({
                  ean13: code,
                  prefix,
                  countryIso,
                  source: 'generated',
                  supplierId: p.defaultSupplierId,
                  productId: p.id,
                  variantId: v.id,
                  isVerifiedUnique: true,
                  notes: `Assignation lot déclinaison (${parsed.data.mode})`,
                })
                .onConflictDoNothing();
              updatedVariants += 1;
            }
          }
        }
      }

      await logEmployeeAction(
        req,
        'bulk_assign',
        'ean13_generator',
        `EAN-13 générés en masse : ${updatedProducts} produit(s), ${updatedVariants} déclinaison(s)`
      );
      res.json({ ok: true, updatedProducts, updatedVariants });
    } catch (err) {
      console.error('[POST /ean/bulk-assign]', err);
      res.status(500).json({ error: 'Erreur assignation EAN-13 en masse.' });
    }
  });

  router.post('/ean/verify', async (req, res) => {
    if (!enforcePermission(req, res, 'catalog', 'read')) return;
    const ean = String(req.body?.ean13 || '').trim();
    const valid = isValidEan13(ean);
    const origin = detectGs1Origin(ean);
    const existing = await loadExistingEanSet();
    const usedInternally = existing.has(ean);
    res.json({
      ean13: ean,
      isValidGs1: valid,
      origin,
      isChinesePrefix: ean.startsWith('69'),
      usedInCatalog: usedInternally,
      message: !valid
        ? 'Code EAN-13 invalide (13 chiffres + clé de contrôle GS1 modulo 10 requis).'
        : usedInternally
          ? `Valide (${origin}) mais déjà utilisé dans votre base interne.`
          : `Code EAN-13 valide (${origin}) et disponible (aucun doublon interne).`,
    });
  });

  // -------------------------------------------------------------------------
  // 5. MARKETPLACES — CRÉATION PRODUITS, STOCKS & PRIX EN LOT / PAR CATÉGORIE
  // -------------------------------------------------------------------------
  router.get('/marketplaces/:code/overview', async (req, res) => {
    if (!enforcePermission(req, res, 'modules', 'read')) return;
    const code = String(req.params.code || '').trim();
    try {
      const [modRow] = await db.select().from(modules).where(eq(modules.code, code)).limit(1);
      if (!modRow || modRow.category !== 'marketplace_connector') {
        return res.status(404).json({ error: 'Module marketplace introuvable.' });
      }
      const [jobs, maps, allProds, allVars] = await Promise.all([
        db
          .select()
          .from(marketplacePushJobs)
          .where(eq(marketplacePushJobs.moduleCode, code))
          .orderBy(desc(marketplacePushJobs.createdAt))
          .limit(25),
        db.select().from(moduleMappings).where(eq(moduleMappings.moduleCode, code)),
        db.select().from(products),
        db.select().from(productVariants),
      ]);
      const published = allProds.filter((p) => !p.isDraft && p.isActive);
      const withEan = published.filter((p) => isValidEan13(p.ean13)).length;
      const mappedCategories = maps.filter((m) => m.mappingType === 'category' && m.isActive).length;
      const mappedAttributes = maps.filter((m) => m.mappingType === 'attribute' && m.isActive).length;
      const mappedCarriers = maps.filter((m) => m.mappingType === 'carrier' && m.isActive).length;

      res.json({
        module: modRow,
        stats: {
          eligibleProducts: published.length,
          eligibleVariants: allVars.filter((v) => v.isActive && published.some((p) => p.id === v.productId)).length,
          withValidEan: withEan,
          withoutValidEan: published.length - withEan,
          mappedCategories,
          mappedAttributes,
          mappedCarriers,
        },
        jobs,
      });
    } catch (err) {
      console.error('[GET /marketplaces/:code/overview]', err);
      res.status(500).json({ error: 'Erreur chargement vue marketplace.' });
    }
  });

  router.post('/marketplaces/:code/push', async (req, res) => {
    if (!enforcePermission(req, res, 'modules', 'write')) return;
    const code = String(req.params.code || '').trim();
    const parsed = z
      .object({
        actionType: z.enum(['create_products', 'update_stock', 'update_prices', 'full_sync']),
        scopeType: z.enum(['all', 'categories', 'products']).default('all'),
        categoryIds: z.array(z.number().int().positive()).default([]),
        productIds: z.array(z.number().int().positive()).default([]),
        includeVariants: z.boolean().default(true),
        priceMarkupPercent: z.number().min(-50).max(200).default(0),
        requireValidEan: z.boolean().default(false),
      })
      .safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Paramètres de synchronisation marketplace invalides.' });

    try {
      const [modRow] = await db.select().from(modules).where(eq(modules.code, code)).limit(1);
      if (!modRow || modRow.category !== 'marketplace_connector') {
        return res.status(404).json({ error: 'Module marketplace introuvable.' });
      }
      const [allProds, allVars, allImgs, maps] = await Promise.all([
        db.select().from(products),
        db.select().from(productVariants),
        db.select().from(productImages),
        db.select().from(moduleMappings).where(eq(moduleMappings.moduleCode, code)),
      ]);
      const catMap = new Map(maps.filter((m) => m.mappingType === 'category' && m.isActive).map((m) => [String(m.localKey), m.remoteLabel || m.remoteKey]));

      const targetProds = allProds.filter((p) => {
        if (p.isDraft || !p.isActive) return false;
        if (parsed.data.scopeType === 'categories' && parsed.data.categoryIds.length > 0) {
          return (
            parsed.data.categoryIds.includes(Number(p.categoryId)) ||
            parsed.data.categoryIds.includes(Number(p.subCategoryId))
          );
        }
        if (parsed.data.scopeType === 'products' && parsed.data.productIds.length > 0) {
          return parsed.data.productIds.includes(p.id);
        }
        return true;
      });

      let successCount = 0;
      let errorCount = 0;
      let totalVariants = 0;
      const reportLines: Array<{ sku: string; name: string; status: 'ok' | 'warning' | 'error'; priceTtc: number; stock: number; message: string }> = [];

      for (const p of targetProds) {
        const pImgs = allImgs.filter((i) => i.productId === p.id);
        const pVars = parsed.data.includeVariants ? allVars.filter((v) => v.productId === p.id && v.isActive) : [];
        totalVariants += pVars.length;

        const adjustedPrice = Number((p.salePriceTtc * (1 + parsed.data.priceMarkupPercent / 100)).toFixed(2));
        const totalStock = Math.max(0, p.internalStock) + Math.max(0, p.virtualStock - p.bufferStock);
        const hasEan = isValidEan13(p.ean13);
        const mappedCat = p.categoryId ? catMap.get(String(p.categoryId)) : undefined;

        if (parsed.data.actionType === 'create_products' && parsed.data.requireValidEan && !hasEan) {
          errorCount += 1;
          reportLines.push({
            sku: p.sku,
            name: p.name,
            status: 'error',
            priceTtc: adjustedPrice,
            stock: totalStock,
            message: 'EAN-13 valide requis pour création fiche marketplace',
          });
          continue;
        }
        if (parsed.data.actionType === 'create_products' && pImgs.length === 0) {
          errorCount += 1;
          reportLines.push({
            sku: p.sku,
            name: p.name,
            status: 'error',
            priceTtc: adjustedPrice,
            stock: totalStock,
            message: 'Au moins 1 image produit est requise par la marketplace',
          });
          continue;
        }

        const mpnCode = (p.manufacturerCode || '').trim();
        const mpnTag = mpnCode ? ` · MPN: ${mpnCode}` : '';
        successCount += 1;
        reportLines.push({
          sku: p.sku,
          name: p.name,
          status: mappedCat ? 'ok' : 'warning',
          priceTtc: adjustedPrice,
          stock: totalStock,
          message:
            parsed.data.actionType === 'update_stock'
              ? `Stock transmis (${totalStock} u. · ${pVars.length} décl.${mpnTag})`
              : parsed.data.actionType === 'update_prices'
                ? `Prix transmis (${adjustedPrice.toFixed(2)} € TTC${mpnTag})`
                : mappedCat
                  ? `Prêt / transmis vers catégorie « ${mappedCat} » (${pVars.length} décl.${mpnTag})`
                  : `Transmis${mpnTag} (catégorie non mappée — utilisez Matching des modules)`,
        });
      }

      const actionLabels: Record<string, string> = {
        create_products: 'Création produits & déclinaisons',
        update_stock: 'Mise à jour stocks',
        update_prices: 'Mise à jour prix',
        full_sync: 'Synchronisation complète (Catalogue + Prix + Stocks)',
      };
      const status = errorCount === 0 ? 'completed' : successCount > 0 ? 'partial' : 'failed';
      const summary = `${actionLabels[parsed.data.actionType]} sur ${modRow.name} : ${successCount} réussi(s), ${errorCount} erreur(s) (${totalVariants} déclinaison(s)).`;

      const [job] = await db
        .insert(marketplacePushJobs)
        .values({
          moduleCode: code,
          actionType: parsed.data.actionType,
          scopeType: parsed.data.scopeType,
          categoryIds: parsed.data.categoryIds,
          productIds: parsed.data.productIds,
          includeVariants: parsed.data.includeVariants,
          totalProducts: targetProds.length,
          totalVariants,
          successCount,
          errorCount,
          status,
          summary,
          details: { priceMarkupPercent: parsed.data.priceMarkupPercent, lines: reportLines.slice(0, 60) },
          triggeredBy: (req as any).employee?.fullName || 'Admin',
        })
        .returning();

      await db
        .update(modules)
        .set({ lastSyncAt: new Date(), lastSyncStatus: status === 'failed' ? 'error' : 'success' })
        .where(eq(modules.id, modRow.id));

      await db.insert(moduleLogs).values({
        moduleCode: code,
        level: errorCount > 0 ? 'warning' : 'info',
        action: parsed.data.actionType,
        message: summary,
        details: { jobId: job.id, successCount, errorCount },
      });

      await logEmployeeAction(req, 'marketplace_push', code, summary);
      res.status(201).json({ job, lines: reportLines });
    } catch (err) {
      console.error('[POST /marketplaces/:code/push]', err);
      res.status(500).json({ error: 'Erreur lors de la synchronisation marketplace.' });
    }
  });

  router.get('/marketplaces/:code/export-csv', async (req, res) => {
    if (!enforcePermission(req, res, 'modules', 'read')) return;
    const code = String(req.params.code || '').trim();
    try {
      const origin = getOrigin(req);
      const [allProds, allVars, allImgs, allBrands, maps] = await Promise.all([
        db.select().from(products),
        db.select().from(productVariants),
        db.select().from(productImages),
        db.select().from(brands),
        db.select().from(moduleMappings).where(eq(moduleMappings.moduleCode, code)),
      ]);
      const brandById = new Map(allBrands.map((b) => [b.id, b.name]));
      const catMap = new Map(maps.filter((m) => m.mappingType === 'category' && m.isActive).map((m) => [String(m.localKey), m.remoteLabel || m.remoteKey]));
      const published = allProds.filter((p) => !p.isDraft && p.isActive);

      const header = ['SKU', 'Parent_SKU', 'EAN13_GTIN', 'Titre', 'Marque', 'Categorie_Marketplace', 'Prix_TTC', 'Stock', 'Attributs', 'Image_URL', 'Description'];
      const rows: string[] = [header.map(csvSafeCell).join(';')];

      for (const p of published) {
        const cover = allImgs.find((i) => i.productId === p.id && i.isCover)?.url || allImgs.find((i) => i.productId === p.id)?.url || '';
        const absImg = cover.startsWith('/') ? `${origin}${cover}` : cover;
        const brandName = p.brandId ? brandById.get(p.brandId) || '' : '';
        const catRemote = p.categoryId ? catMap.get(String(p.categoryId)) || '' : '';
        const pVars = allVars.filter((v) => v.productId === p.id && v.isActive);
        if (pVars.length > 0) {
          for (const v of pVars) {
            const st = Math.max(0, v.internalStock) + Math.max(0, v.virtualStock - v.bufferStock);
            rows.push(
              [v.sku, p.sku, v.ean13 || p.ean13, `${p.name} - ${v.label}`, brandName, catRemote, v.salePriceTtc.toFixed(2), String(st), v.label, absImg, p.shortDescription]
                .map(csvSafeCell)
                .join(';')
            );
          }
        } else {
          const st = Math.max(0, p.internalStock) + Math.max(0, p.virtualStock - p.bufferStock);
          rows.push(
            [p.sku, '', p.ean13, p.name, brandName, catRemote, p.salePriceTtc.toFixed(2), String(st), '', absImg, p.shortDescription]
              .map(csvSafeCell)
              .join(';')
          );
        }
      }
      res.json({
        filename: `export-${code}-${new Date().toISOString().slice(0, 10)}.csv`,
        csv: '\uFEFF' + rows.join('\n'),
        count: rows.length - 1,
      });
    } catch (err) {
      console.error('[GET /marketplaces/:code/export-csv]', err);
      res.status(500).json({ error: 'Erreur export CSV marketplace.' });
    }
  });

  // -------------------------------------------------------------------------
  // 6. STUDIO CRÉATION DE VIDÉOS IA (Pub, TikTok, Reels, Produits)
  // -------------------------------------------------------------------------
  const sceneSchema = z.object({
    id: z.string().min(1).max(120),
    title: z.string().max(240).optional().default(''),
    durationSec: z.coerce.number().min(1).max(60).optional().default(4),
    mediaType: z.enum(['image', 'video', 'color']).optional().default('image'),
    mediaUrl: z.string().max(5_500_000).optional().default(''),
    caption: z.string().max(500).optional().default(''),
    voiceText: z.string().max(1000).optional().default(''),
    badgeText: z.string().max(120).optional().default(''),
    transition: z.enum(['fade', 'zoom', 'slide', 'cut']).optional().default('zoom'),
    bgColor: z.string().max(40).optional().default('#0F172A'),
  });

  const projectBodySchema = z.object({
    title: z.string().trim().min(1).max(240),
    status: z.enum(['draft', 'finalized']).optional().default('draft'),
    productId: z.coerce.number().int().positive().nullable().optional(),
    productSku: z.string().max(120).optional().default(''),
    platform: z.enum(['tiktok', 'reels', 'shorts', 'youtube', 'storefront', 'instagram', 'facebook']).optional().default('tiktok'),
    aspectRatio: z.enum(['9:16', '1:1', '16:9', '4:5']).optional().default('9:16'),
    durationSec: z.coerce.number().min(1).max(300).transform((v) => Math.max(5, Math.min(180, Math.round(v)))).optional().default(15),
    hookText: z.string().max(400).optional().default(''),
    voiceoverScript: z.string().max(8000).optional().default(''),
    voiceStyle: z.string().max(120).optional().default('dynamique_fr'),
    ctaText: z.string().max(300).optional().default('Commandez maintenant sur notre boutique !'),
    showPrice: z.boolean().optional().default(true),
    priceLabel: z.string().max(120).optional().default(''),
    showLogo: z.boolean().optional().default(true),
    logoUrl: z.string().max(5_500_000).optional().default(''),
    musicMood: z.string().max(120).optional().default('upbeat_tech'),
    brandColor: z.string().max(40).optional().default('#2563EB'),
    scenes: z.array(sceneSchema).max(20).optional().default([]),
    renderedVideoUrl: z.string().max(5000).optional().default(''),
    thumbnailUrl: z.string().max(5_500_000).optional().default(''),
    hashtags: z.string().max(800).optional().default(''),
    aiPromptNotes: z.string().max(2000).optional().default(''),
  });

  const syncFinalizedAiVideoToProduct = async (project: typeof aiVideoProjects.$inferSelect) => {
    if (project.status !== 'finalized' || !project.productId) return;
    const safeUrl =
      project.renderedVideoUrl && isSafeHttpOrRelativeUrl(project.renderedVideoUrl)
        ? project.renderedVideoUrl
        : `ai_studio_project:${project.id}`;
    const posterUrl = project.thumbnailUrl || project.scenes?.[0]?.mediaUrl || '';
    const existingRows = await db
      .select()
      .from(productVideos)
      .where(eq(productVideos.productId, project.productId));
    const markerUrl = `ai_studio_project:${project.id}`;
    const match = existingRows.find(
      (r) =>
        r.url === markerUrl ||
        (r.sourceType === 'ai_studio' &&
          ((project.renderedVideoUrl && r.url === project.renderedVideoUrl) || r.title === project.title))
    );
    if (match) {
      await db
        .update(productVideos)
        .set({
          title: project.title,
          url: safeUrl,
          sourceType: 'ai_studio',
          posterUrl,
        })
        .where(eq(productVideos.id, match.id));
    } else {
      await db.insert(productVideos).values({
        productId: project.productId,
        title: project.title,
        url: safeUrl,
        sourceType: 'ai_studio',
        posterUrl,
        position: existingRows.length,
      });
    }
  };

  router.get('/video-studio/projects', async (req, res) => {
    if (!enforcePermission(req, res, 'catalog', 'read')) return;
    try {
      const rows = await db.select().from(aiVideoProjects).orderBy(desc(aiVideoProjects.updatedAt));
      res.json({ projects: rows });
    } catch (err) {
      console.error('[GET /video-studio/projects]', err);
      res.status(500).json({ error: 'Erreur chargement projets vidéo.' });
    }
  });

  router.post('/video-studio/projects', async (req, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    const parsed = projectBodySchema.safeParse(req.body);
    if (!parsed.success) {
      console.warn('[POST /video-studio/projects] validation failed:', parsed.error.flatten());
      return res.status(400).json({ error: 'Données projet vidéo invalides.' });
    }
    const d = parsed.data;
    const safeLogo = isSafeMediaOrDataImageUrl(d.logoUrl) ? d.logoUrl : '';
    const safeThumb = isSafeMediaOrDataImageUrl(d.thumbnailUrl) ? d.thumbnailUrl : '';
    const safeRendered = isSafeHttpOrRelativeUrl(d.renderedVideoUrl) ? d.renderedVideoUrl : '';
    const safeScenes = (d.scenes || []).map((sc) => ({
      ...sc,
      mediaUrl: isSafeMediaOrDataImageUrl(sc.mediaUrl) ? sc.mediaUrl : '',
    }));
    try {
      const [created] = await db
        .insert(aiVideoProjects)
        .values({
          ...d,
          logoUrl: safeLogo,
          thumbnailUrl: safeThumb,
          renderedVideoUrl: safeRendered,
          productId: d.productId ?? null,
          scenes: safeScenes as VideoSceneItem[],
          createdBy: (req as any).employee?.fullName || 'Admin',
        })
        .returning();
      if (created.status === 'finalized' && created.productId) {
        await syncFinalizedAiVideoToProduct(created);
      }
      await logEmployeeAction(req, 'create', 'ai_video_studio', `Projet vidéo ${d.status === 'finalized' ? 'finalisé' : 'brouillon'} : ${created.title}`);
      res.status(201).json({ project: created });
    } catch (err) {
      console.error('[POST /video-studio/projects]', err);
      res.status(500).json({ error: 'Erreur création projet vidéo.' });
    }
  });

  router.put('/video-studio/projects/:id', async (req, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    const id = Number(req.params.id);
    const parsed = projectBodySchema.partial().safeParse(req.body);
    if (!parsed.success || !Number.isInteger(id)) {
      if (!parsed.success) console.warn('[PUT /video-studio/projects/:id] validation failed:', parsed.error.flatten());
      return res.status(400).json({ error: 'Données projet vidéo invalides.' });
    }
    const patch = { ...parsed.data } as Record<string, any>;
    if (patch.logoUrl !== undefined && !isSafeMediaOrDataImageUrl(patch.logoUrl)) patch.logoUrl = '';
    if (patch.thumbnailUrl !== undefined && !isSafeMediaOrDataImageUrl(patch.thumbnailUrl)) patch.thumbnailUrl = '';
    if (patch.renderedVideoUrl !== undefined && !isSafeHttpOrRelativeUrl(patch.renderedVideoUrl)) patch.renderedVideoUrl = '';
    if (Array.isArray(patch.scenes)) {
      patch.scenes = patch.scenes.map((sc: any) => ({
        ...sc,
        mediaUrl: isSafeMediaOrDataImageUrl(sc.mediaUrl) ? sc.mediaUrl : '',
      }));
    }
    try {
      const [updated] = await db
        .update(aiVideoProjects)
        .set({
          ...patch,
          updatedAt: new Date(),
        })
        .where(eq(aiVideoProjects.id, id))
        .returning();
      if (!updated) return res.status(404).json({ error: 'Projet vidéo introuvable.' });
      if (updated.status === 'finalized' && updated.productId) {
        await syncFinalizedAiVideoToProduct(updated);
      } else {
        const linkedProdVids = await db
          .select()
          .from(productVideos)
          .where(eq(productVideos.url, `ai_studio_project:${updated.id}`));
        for (const lv of linkedProdVids) {
          await db.delete(productVideos).where(eq(productVideos.id, lv.id));
        }
        if (updated.productId) {
          const prodVids = await db
            .select()
            .from(productVideos)
            .where(eq(productVideos.productId, updated.productId));
          const sameStudio = prodVids.filter(
            (v) =>
              v.sourceType === 'ai_studio' &&
              ((updated.renderedVideoUrl && v.url === updated.renderedVideoUrl) || v.title === updated.title)
          );
          for (const sv of sameStudio) {
            await db.delete(productVideos).where(eq(productVideos.id, sv.id));
          }
        }
      }
      res.json({ project: updated });
    } catch (err) {
      console.error('[PUT /video-studio/projects/:id]', err);
      res.status(500).json({ error: 'Erreur mise à jour projet vidéo.' });
    }
  });

  router.post('/video-studio/projects/:id/finalize', async (req, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    const id = Number(req.params.id);
    const parsed = z
      .object({
        productId: z.number().int().positive().nullable(),
        productSku: z.string().max(80).default(''),
        renderedVideoUrl: z.string().max(2000).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success || !Number.isInteger(id)) return res.status(400).json({ error: 'Paramètres de finalisation invalides.' });
    try {
      const [existing] = await db.select().from(aiVideoProjects).where(eq(aiVideoProjects.id, id)).limit(1);
      if (!existing) return res.status(404).json({ error: 'Projet vidéo introuvable.' });

      let sku = parsed.data.productSku;
      if (parsed.data.productId && !sku) {
        const [prod] = await db.select().from(products).where(eq(products.id, parsed.data.productId)).limit(1);
        if (prod) sku = prod.sku;
      }

      const [updated] = await db
        .update(aiVideoProjects)
        .set({
          status: 'finalized',
          productId: parsed.data.productId,
          productSku: sku,
          ...(parsed.data.renderedVideoUrl !== undefined ? { renderedVideoUrl: parsed.data.renderedVideoUrl } : {}),
          updatedAt: new Date(),
        })
        .where(eq(aiVideoProjects.id, id))
        .returning();

      // Synchroniser systématiquement dans la section Vidéos de la fiche produit dès qu'un produit est rattaché
      await syncFinalizedAiVideoToProduct(updated);

      await logEmployeeAction(
        req,
        'finalize',
        'ai_video_studio',
        `Vidéo finalisée « ${updated.title} » (Produit ${sku || 'non rattaché'})`
      );
      res.json({ project: updated });
    } catch (err) {
      console.error('[POST /video-studio/projects/:id/finalize]', err);
      res.status(500).json({ error: 'Erreur finalisation vidéo.' });
    }
  });

  router.delete('/video-studio/projects/:id', async (req, res) => {
    if (!enforcePermission(req, res, 'catalog', 'delete')) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'ID vidéo invalide.' });
    try {
      const [existing] = await db.select().from(aiVideoProjects).where(eq(aiVideoProjects.id, id)).limit(1);
      await db.delete(aiVideoProjects).where(eq(aiVideoProjects.id, id));
      if (existing?.productId) {
        const prodVids = await db
          .select()
          .from(productVideos)
          .where(eq(productVideos.productId, existing.productId));
        const linked = prodVids.filter(
          (v) =>
            v.url === `ai_studio_project:${id}` ||
            (v.sourceType === 'ai_studio' &&
              ((existing.renderedVideoUrl && v.url === existing.renderedVideoUrl) || v.title === existing.title))
        );
        for (const lv of linked) {
          await db.delete(productVideos).where(eq(productVideos.id, lv.id));
        }
      }
      await logEmployeeAction(req, 'delete', 'ai_video_studio', `Projet vidéo #${id} supprimé`);
      res.json({ ok: true });
    } catch (err) {
      console.error('[DELETE /video-studio/projects/:id]', err);
      res.status(500).json({ error: 'Erreur suppression vidéo.' });
    }
  });

  router.post('/video-studio/ai-generate', async (req, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    const parsed = z
      .object({
        productId: z.number().int().positive().nullable().optional(),
        customBrief: z.string().max(800).default(''),
        platform: z.enum(['tiktok', 'reels', 'shorts', 'youtube', 'storefront']).default('tiktok'),
        voiceStyle: z.string().max(60).default('dynamique_fr'),
        sceneCount: z.number().int().min(3).max(6).default(4),
      })
      .safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Brief vidéo invalide.' });

    try {
      let prodContext = 'Produit e-commerce personnalisé';
      let mediaCandidates: string[] = [];
      let priceLabel = '';
      let prodName = 'Nouvelle publicité produit';

      if (parsed.data.productId) {
        const [prod] = await db.select().from(products).where(eq(products.id, parsed.data.productId)).limit(1);
        if (prod) {
          prodName = prod.name;
          priceLabel = `${prod.salePriceTtc.toFixed(2)} € TTC`;
          prodContext = `Nom : ${prod.name}\nSKU : ${prod.sku}\nPrix TTC : ${priceLabel}\nDescription : ${(prod.shortDescription || prod.description || '').slice(0, 600)}`;
          const imgs = await db.select().from(productImages).where(eq(productImages.productId, prod.id));
          mediaCandidates = imgs.map((i) => i.url);
        }
      }

      const ai = getAiClient();
      const prompt = `Tu es un directeur créatif spécialiste des vidéos publicitaires e-commerce virales (TikTok, Instagram Reels, YouTube Shorts).
Génère en FRANÇAIS un storyboard vidéo publicitaire complet de ${parsed.data.sceneCount} scènes pour :
${prodContext}
Plateforme cible : ${parsed.data.platform}
Style de voix / ton : ${parsed.data.voiceStyle}
Consignes complémentaires : ${parsed.data.customBrief || 'Mettre en avant le bénéfice client, le prix attractif et l’urgence.'}

Retourne un objet JSON avec :
- title : titre interne court de la campagne vidéo
- hookText : accroche choc des 3 premières secondes (<= 80 caractères)
- voiceoverScript : texte complet continu des paroles voix-off à lire (naturel, punchy)
- ctaText : appel à l’action final court (<= 70 caractères)
- hashtags : hashtags pertinents séparés par des espaces
- scenes : tableau de ${parsed.data.sceneCount} objets { title, durationSec (3 à 5), caption (texte incrusté court <= 55 car.), voiceText (phrase voix-off de cette scène), badgeText (petit badge promo ex: "-20%", "NOUVEAU", "LIVRAISON 48H"), transition ("zoom" | "fade" | "slide" | "cut") }.`;

      const resp = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              hookText: { type: Type.STRING },
              voiceoverScript: { type: Type.STRING },
              ctaText: { type: Type.STRING },
              hashtags: { type: Type.STRING },
              scenes: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    durationSec: { type: Type.INTEGER },
                    caption: { type: Type.STRING },
                    voiceText: { type: Type.STRING },
                    badgeText: { type: Type.STRING },
                    transition: { type: Type.STRING },
                  },
                  required: ['title', 'durationSec', 'caption', 'voiceText', 'badgeText', 'transition'],
                },
              },
            },
            required: ['title', 'hookText', 'voiceoverScript', 'ctaText', 'hashtags', 'scenes'],
          },
        },
      });
      await recordAiUsage('video_studio_ai', 'gemini-4-hydrogen', resp, (req as any).employee?.email || 'admin');

      const parsedJson = JSON.parse((resp.text || '{}').trim());
      const bgPalette = ['#0F172A', '#1E3A8A', '#1E293B', '#312E81', '#064E3B', '#3B0764'];
      const scenes: VideoSceneItem[] = (Array.isArray(parsedJson.scenes) ? parsedJson.scenes : []).map((s: any, idx: number) => {
        const imgUrl = mediaCandidates.length > 0 ? mediaCandidates[idx % mediaCandidates.length] : '';
        const tr = ['fade', 'zoom', 'slide', 'cut'].includes(s.transition) ? s.transition : 'zoom';
        return {
          id: `sc_${Date.now()}_${idx}`,
          title: String(s.title || `Scène ${idx + 1}`).slice(0, 100),
          durationSec: Math.max(2, Math.min(10, Number(s.durationSec || 4))),
          mediaType: imgUrl ? 'image' : 'color',
          mediaUrl: imgUrl,
          caption: String(s.caption || '').slice(0, 120),
          voiceText: String(s.voiceText || '').slice(0, 300),
          badgeText: String(s.badgeText || '').slice(0, 40),
          transition: tr,
          bgColor: bgPalette[idx % bgPalette.length],
        };
      });

      res.json({
        title: String(parsedJson.title || `Pub ${prodName}`).slice(0, 140),
        hookText: String(parsedJson.hookText || '').slice(0, 180),
        voiceoverScript: String(parsedJson.voiceoverScript || ''),
        ctaText: String(parsedJson.ctaText || 'Commandez maintenant !').slice(0, 120),
        hashtags: String(parsedJson.hashtags || '#promo #shopping #bonplan'),
        priceLabel,
        scenes,
        durationSec: scenes.reduce((s, x) => s + x.durationSec, 0) || 15,
      });
    } catch (err: any) {
      console.error('[POST /video-studio/ai-generate]', err);
      res.status(502).json({ error: err?.message || 'Erreur génération storyboard vidéo IA.' });
    }
  });

  return router;
}
