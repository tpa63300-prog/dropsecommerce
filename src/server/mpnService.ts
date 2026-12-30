import { eq, isNull, or } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { brands, categories, modules, products, productVariants, suppliers } from '../db/schema.ts';

export interface MpnSettings {
  // Options historiques du module manufacturer_code_mpn
  showInProductForm: boolean;
  showInVariants: boolean;
  exportToMarketplaces: boolean;
  exportToGoogleShopping: boolean;
  fallbackToSkuIfEmpty: boolean;
  uppercaseNormalize: boolean;

  // Règles de génération / formatage MPN
  prefix: string;
  suffix: string;
  separator: string;
  pattern: string;
  seqNext: number;
  seqPadding: number;
  stripSpecialChars: boolean;
  maxLength: number;

  // Automatisation globale
  autoGenerateOnCreate: boolean;
  autoGenerateOnImport: boolean;
  autoGenerateOnBulk: boolean;
  autoGenerateForVariants: boolean;
  overwriteExisting: boolean;
}

export const DEFAULT_MPN_SETTINGS: MpnSettings = {
  showInProductForm: true,
  showInVariants: true,
  exportToMarketplaces: true,
  exportToGoogleShopping: true,
  fallbackToSkuIfEmpty: false,
  uppercaseNormalize: true,

  prefix: 'MPN',
  suffix: '',
  separator: '-',
  pattern: '{PREFIX}-{BRAND}-{SEQ}',
  seqNext: 1001,
  seqPadding: 4,
  stripSpecialChars: true,
  maxLength: 40,

  autoGenerateOnCreate: true,
  autoGenerateOnImport: true,
  autoGenerateOnBulk: true,
  autoGenerateForVariants: true,
  overwriteExisting: false,
};

export function resolveMpnSettings(raw: unknown): MpnSettings {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, any>) : {};
  const bool = (key: keyof MpnSettings, fallback: boolean) =>
    typeof src[key] === 'boolean' ? src[key] : fallback;
  const num = (key: keyof MpnSettings, fallback: number, min: number, max: number) => {
    const n = Number(src[key]);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, Math.floor(n)));
  };
  const str = (key: keyof MpnSettings, fallback: string, maxLen = 60) => {
    if (typeof src[key] !== 'string') return fallback;
    return src[key].slice(0, maxLen);
  };

  const sep = str('separator', DEFAULT_MPN_SETTINGS.separator, 3);
  const pattern = str('pattern', DEFAULT_MPN_SETTINGS.pattern, 80).trim() || DEFAULT_MPN_SETTINGS.pattern;

  return {
    showInProductForm: bool('showInProductForm', DEFAULT_MPN_SETTINGS.showInProductForm),
    showInVariants: bool('showInVariants', DEFAULT_MPN_SETTINGS.showInVariants),
    exportToMarketplaces: bool('exportToMarketplaces', DEFAULT_MPN_SETTINGS.exportToMarketplaces),
    exportToGoogleShopping: bool('exportToGoogleShopping', DEFAULT_MPN_SETTINGS.exportToGoogleShopping),
    fallbackToSkuIfEmpty: bool('fallbackToSkuIfEmpty', DEFAULT_MPN_SETTINGS.fallbackToSkuIfEmpty),
    uppercaseNormalize: bool('uppercaseNormalize', DEFAULT_MPN_SETTINGS.uppercaseNormalize),

    prefix: str('prefix', DEFAULT_MPN_SETTINGS.prefix, 16).trim(),
    suffix: str('suffix', DEFAULT_MPN_SETTINGS.suffix, 16).trim(),
    separator: sep,
    pattern,
    seqNext: num('seqNext', DEFAULT_MPN_SETTINGS.seqNext, 1, 99999999),
    seqPadding: num('seqPadding', DEFAULT_MPN_SETTINGS.seqPadding, 1, 10),
    stripSpecialChars: bool('stripSpecialChars', DEFAULT_MPN_SETTINGS.stripSpecialChars),
    maxLength: num('maxLength', DEFAULT_MPN_SETTINGS.maxLength, 6, 70),

    autoGenerateOnCreate: bool('autoGenerateOnCreate', DEFAULT_MPN_SETTINGS.autoGenerateOnCreate),
    autoGenerateOnImport: bool('autoGenerateOnImport', DEFAULT_MPN_SETTINGS.autoGenerateOnImport),
    autoGenerateOnBulk: bool('autoGenerateOnBulk', DEFAULT_MPN_SETTINGS.autoGenerateOnBulk),
    autoGenerateForVariants: bool('autoGenerateForVariants', DEFAULT_MPN_SETTINGS.autoGenerateForVariants),
    overwriteExisting: bool('overwriteExisting', DEFAULT_MPN_SETTINGS.overwriteExisting),
  };
}

function sanitizeToken(value: string, maxLen = 8, uppercase = true, stripSpecial = true): string {
  let out = String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
  if (stripSpecial) {
    out = out.replace(/[^a-zA-Z0-9]+/g, '');
  }
  if (uppercase) out = out.toUpperCase();
  return out.slice(0, maxLen);
}

export function normalizeMpnValue(raw: string, settings: MpnSettings): string {
  let out = String(raw || '').trim();
  if (!out) return '';
  if (settings.stripSpecialChars) {
    out = out
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9\-_/.]+/g, '');
  }
  if (settings.uppercaseNormalize) {
    out = out.toUpperCase();
  }
  if (settings.maxLength > 0) {
    out = out.slice(0, settings.maxLength);
  }
  return out;
}

export function formatMpnFromPattern(
  settings: MpnSettings,
  ctx: {
    brandName?: string;
    categoryName?: string;
    supplierCode?: string;
    sku?: string;
    seq: number;
    year?: number;
  }
): string {
  const sep = settings.separator ?? '-';
  const year = String(ctx.year ?? new Date().getFullYear());
  const seqStr = String(Math.max(1, Math.floor(ctx.seq))).padStart(settings.seqPadding || 4, '0');
  const brandTok = sanitizeToken(ctx.brandName || 'GEN', 4, settings.uppercaseNormalize, true) || 'GEN';
  const catTok = sanitizeToken(ctx.categoryName || 'CAT', 4, settings.uppercaseNormalize, true) || 'CAT';
  const supTok = sanitizeToken(ctx.supplierCode || 'SUP', 4, settings.uppercaseNormalize, true) || 'SUP';
  const skuTok = sanitizeToken(ctx.sku || 'ITEM', 12, settings.uppercaseNormalize, true) || 'ITEM';
  const prefTok = sanitizeToken(settings.prefix || '', 12, settings.uppercaseNormalize, settings.stripSpecialChars);
  const sufTok = sanitizeToken(settings.suffix || '', 12, settings.uppercaseNormalize, settings.stripSpecialChars);

  let built = (settings.pattern || DEFAULT_MPN_SETTINGS.pattern)
    .replace(/\{PREFIX\}/gi, prefTok)
    .replace(/\{BRAND\}/gi, brandTok)
    .replace(/\{CAT\}/gi, catTok)
    .replace(/\{CATEGORY\}/gi, catTok)
    .replace(/\{SUPPLIER\}/gi, supTok)
    .replace(/\{SUP\}/gi, supTok)
    .replace(/\{SKU\}/gi, skuTok)
    .replace(/\{SEQ\}/gi, seqStr)
    .replace(/\{YEAR\}/gi, year)
    .replace(/\{SUFFIX\}/gi, sufTok);

  if (sep !== '-') {
    built = built.replace(/-/g, sep);
  }

  // Collapse repeated separators and trim edges
  if (sep) {
    const escapedSep = sep.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    built = built.replace(new RegExp(`${escapedSep}{2,}`, 'g'), sep);
    built = built.replace(new RegExp(`^${escapedSep}+|${escapedSep}+$`, 'g'), '');
  } else {
    built = built.replace(/^[-_]+|[-_]+$/g, '');
  }

  if (settings.uppercaseNormalize) {
    built = built.toUpperCase();
  }
  if (settings.maxLength > 0 && built.length > settings.maxLength) {
    built = built.slice(0, settings.maxLength);
  }
  return built;
}

export async function getMpnModuleRecord(): Promise<{
  id: number | null;
  isEnabled: boolean;
  settings: MpnSettings;
  rawConfig: Record<string, any>;
}> {
  const [mod] = await db.select().from(modules).where(eq(modules.code, 'manufacturer_code_mpn')).limit(1);
  if (!mod) {
    return { id: null, isEnabled: false, settings: { ...DEFAULT_MPN_SETTINGS }, rawConfig: {} };
  }
  const rawConfig = mod.config && typeof mod.config === 'object' ? (mod.config as Record<string, any>) : {};
  return {
    id: mod.id,
    isEnabled: Boolean(mod.isEnabled),
    settings: resolveMpnSettings(rawConfig),
    rawConfig,
  };
}

export async function saveMpnSettings(patch: Partial<MpnSettings>): Promise<{ isEnabled: boolean; settings: MpnSettings }> {
  const current = await getMpnModuleRecord();
  const merged = resolveMpnSettings({ ...current.rawConfig, ...current.settings, ...patch });
  if (current.id !== null) {
    await db
      .update(modules)
      .set({
        config: { ...current.rawConfig, ...merged },
        updatedAt: new Date(),
      })
      .where(eq(modules.id, current.id));
  }
  return { isEnabled: current.isEnabled, settings: merged };
}

async function resolveContextLabels(params: {
  brandId?: number | null;
  categoryId?: number | null;
  supplierId?: number | null;
  brandName?: string;
  categoryName?: string;
  supplierCode?: string;
}) {
  let brandName = params.brandName || '';
  let categoryName = params.categoryName || '';
  let supplierCode = params.supplierCode || '';

  if (!brandName && params.brandId) {
    const [b] = await db.select({ name: brands.name }).from(brands).where(eq(brands.id, params.brandId)).limit(1);
    if (b) brandName = b.name;
  }
  if (!categoryName && params.categoryId) {
    const [c] = await db.select({ name: categories.name }).from(categories).where(eq(categories.id, params.categoryId)).limit(1);
    if (c) categoryName = c.name;
  }
  if (!supplierCode && params.supplierId) {
    const [s] = await db.select({ code: suppliers.code }).from(suppliers).where(eq(suppliers.id, params.supplierId)).limit(1);
    if (s) supplierCode = s.code;
  }
  return { brandName, categoryName, supplierCode };
}

export async function generateNextMpnCode(params: {
  brandId?: number | null;
  categoryId?: number | null;
  supplierId?: number | null;
  brandName?: string;
  categoryName?: string;
  supplierCode?: string;
  sku?: string;
  reserve?: boolean;
  existingCodes?: Set<string>;
  overrideSettings?: MpnSettings;
}): Promise<{ mpn: string; nextSeq: number; settings: MpnSettings }> {
  const mod = await getMpnModuleRecord();
  const settings = params.overrideSettings ? resolveMpnSettings(params.overrideSettings) : mod.settings;
  const labels = await resolveContextLabels(params);

  let used = params.existingCodes;
  if (!used) {
    const existingProds = await db.select({ mpn: products.manufacturerCode }).from(products);
    const existingVars = await db.select({ mpn: productVariants.manufacturerCode }).from(productVariants);
    used = new Set<string>();
    for (const r of existingProds) {
      if (r.mpn) used.add(r.mpn.trim().toUpperCase());
    }
    for (const r of existingVars) {
      if (r.mpn) used.add(r.mpn.trim().toUpperCase());
    }
  }

  let seq = settings.seqNext || 1;
  let candidate = '';
  for (let attempts = 0; attempts < 500; attempts++) {
    candidate = formatMpnFromPattern(settings, {
      brandName: labels.brandName,
      categoryName: labels.categoryName,
      supplierCode: labels.supplierCode,
      sku: params.sku,
      seq,
    });
    const norm = candidate.toUpperCase();
    if (!candidate) {
      candidate = `MPN-${String(seq).padStart(settings.seqPadding || 4, '0')}`;
    }
    if (!used.has(candidate.toUpperCase()) && !used.has(norm)) {
      used.add(candidate.toUpperCase());
      break;
    }
    seq += 1;
  }

  const nextSeq = seq + 1;
  if (params.reserve !== false && mod.id !== null) {
    await db
      .update(modules)
      .set({
        config: { ...mod.rawConfig, ...settings, seqNext: nextSeq },
        updatedAt: new Date(),
      })
      .where(eq(modules.id, mod.id));
  }

  return { mpn: candidate, nextSeq, settings };
}

export async function resolveAutoMpnForProduct(params: {
  providedMpn?: string | null;
  source: 'create' | 'import' | 'bulk' | 'variant';
  sku?: string;
  brandId?: number | null;
  categoryId?: number | null;
  supplierId?: number | null;
  brandName?: string;
  categoryName?: string;
  supplierCode?: string;
  existingCodes?: Set<string>;
  forceGenerate?: boolean;
}): Promise<string> {
  const mod = await getMpnModuleRecord();
  const provided = normalizeMpnValue(params.providedMpn || '', mod.settings);

  if (!mod.isEnabled && !params.forceGenerate) {
    return provided;
  }

  if (params.forceGenerate) {
    if (provided && !mod.settings.overwriteExisting && params.source !== 'import' && params.source !== 'bulk') {
      return provided;
    }
    const res = await generateNextMpnCode({
      brandId: params.brandId,
      categoryId: params.categoryId,
      supplierId: params.supplierId,
      brandName: params.brandName,
      categoryName: params.categoryName,
      supplierCode: params.supplierCode,
      sku: params.sku,
      reserve: true,
      existingCodes: params.existingCodes,
    });
    return res.mpn;
  }

  const shouldAuto =
    params.source === 'create'
      ? mod.settings.autoGenerateOnCreate
      : params.source === 'import'
        ? mod.settings.autoGenerateOnImport
        : params.source === 'bulk'
          ? mod.settings.autoGenerateOnBulk
          : mod.settings.autoGenerateForVariants;

  if (provided && !mod.settings.overwriteExisting) {
    return provided;
  }

  if (!shouldAuto) {
    if (provided) return provided;
    return mod.settings.fallbackToSkuIfEmpty ? normalizeMpnValue(params.sku || '', mod.settings) : '';
  }

  const res = await generateNextMpnCode({
    brandId: params.brandId,
    categoryId: params.categoryId,
    supplierId: params.supplierId,
    brandName: params.brandName,
    categoryName: params.categoryName,
    supplierCode: params.supplierCode,
    sku: params.sku,
    reserve: true,
    existingCodes: params.existingCodes,
  });
  return res.mpn;
}

export async function getMpnCatalogStats() {
  const allProds = await db.select({ id: products.id, mpn: products.manufacturerCode }).from(products);
  const allVars = await db.select({ id: productVariants.id, mpn: productVariants.manufacturerCode }).from(productVariants);
  const missingProdMpn = allProds.filter((p) => !(p.mpn || '').trim()).length;
  const missingVarMpn = allVars.filter((v) => !(v.mpn || '').trim()).length;

  const seen = new Map<string, number>();
  for (const p of allProds) {
    const code = (p.mpn || '').trim().toUpperCase();
    if (!code) continue;
    seen.set(code, (seen.get(code) || 0) + 1);
  }
  const duplicateCount = Array.from(seen.values()).filter((c) => c > 1).length;

  return {
    totalProducts: allProds.length,
    missingProdMpn,
    filledProdMpn: allProds.length - missingProdMpn,
    totalVariants: allVars.length,
    missingVarMpn,
    duplicateCount,
  };
}

export async function backfillMissingMpns(options: {
  mode: 'missing_only' | 'replace_all';
  includeVariants: boolean;
}) {
  const mod = await getMpnModuleRecord();
  const settings = mod.settings;

  const allBrands = await db.select({ id: brands.id, name: brands.name }).from(brands);
  const allCats = await db.select({ id: categories.id, name: categories.name }).from(categories);
  const allSups = await db.select({ id: suppliers.id, code: suppliers.code }).from(suppliers);
  const brandMap = new Map(allBrands.map((b) => [b.id, b.name]));
  const catMap = new Map(allCats.map((c) => [c.id, c.name]));
  const supMap = new Map(allSups.map((s) => [s.id, s.code]));

  const targetProds =
    options.mode === 'replace_all'
      ? await db.select().from(products)
      : await db
          .select()
          .from(products)
          .where(or(isNull(products.manufacturerCode), eq(products.manufacturerCode, '')));

  const allExisting = await db.select({ mpn: products.manufacturerCode }).from(products);
  const used = new Set<string>();
  if (options.mode !== 'replace_all') {
    for (const r of allExisting) {
      if (r.mpn) used.add(r.mpn.trim().toUpperCase());
    }
  }

  let seq = settings.seqNext || 1;
  let updatedProducts = 0;
  for (const p of targetProds) {
    let candidate = '';
    for (let attempt = 0; attempt < 500; attempt++) {
      candidate = formatMpnFromPattern(settings, {
        brandName: p.brandId ? brandMap.get(p.brandId) : undefined,
        categoryName: p.categoryId ? catMap.get(p.categoryId) : undefined,
        supplierCode: p.defaultSupplierId ? supMap.get(p.defaultSupplierId) : undefined,
        sku: p.sku,
        seq,
      });
      if (!used.has(candidate.toUpperCase())) {
        used.add(candidate.toUpperCase());
        break;
      }
      seq += 1;
    }
    seq += 1;
    await db
      .update(products)
      .set({ manufacturerCode: candidate, updatedAt: new Date() })
      .where(eq(products.id, p.id));
    updatedProducts += 1;
  }

  let updatedVariants = 0;
  if (options.includeVariants) {
    const targetVars =
      options.mode === 'replace_all'
        ? await db.select().from(productVariants)
        : await db
            .select()
            .from(productVariants)
            .where(or(isNull(productVariants.manufacturerCode), eq(productVariants.manufacturerCode, '')));

    for (const v of targetVars) {
      let candidate = '';
      for (let attempt = 0; attempt < 500; attempt++) {
        candidate = formatMpnFromPattern(settings, {
          sku: v.sku,
          seq,
        });
        if (!used.has(candidate.toUpperCase())) {
          used.add(candidate.toUpperCase());
          break;
        }
        seq += 1;
      }
      seq += 1;
      await db
        .update(productVariants)
        .set({ manufacturerCode: candidate })
        .where(eq(productVariants.id, v.id));
      updatedVariants += 1;
    }
  }

  if (mod.id !== null) {
    await db
      .update(modules)
      .set({
        config: { ...mod.rawConfig, ...settings, seqNext: seq },
        updatedAt: new Date(),
      })
      .where(eq(modules.id, mod.id));
  }

  return { updatedProducts, updatedVariants, nextSeq: seq };
}
