import type { Product } from '../types/erp.ts';

export const DUPLICATE_SKU_BLOCK_MESSAGE =
  'Import bloqué : Doublon SKU déjà présent dans le catalogue';

export interface SkuDuplicateHit {
  sku: string;
  scope: 'product' | 'variant';
  matchedProductId: number;
  matchedProductName: string;
  matchedProductSku: string;
  matchedVariantSku?: string;
}

export interface BatchSkuDuplicateResult {
  hasDuplicate: boolean;
  hits: SkuDuplicateHit[];
  duplicateInternalSkus: string[];
  message: string | null;
}

export interface SingleApiImportOptions {
  generateEan13: boolean;
  generateMpn?: boolean;
  autoCreateMissingBrands: boolean;
  defaultBrandId: number | null;
  importDocsOfflineByDefault: boolean;
  matchedCategoryId: number | null;
  warrantyId: number | null;
  conditionId: number | null;
  carrierId: number | null;
  importRuleId: string | null;
}

function normalizeSku(raw: string | null | undefined): string {
  return String(raw || '').trim().toUpperCase();
}

/**
 * Vérifie si un SKU candidat (produit principal ou SKU de combinaison/variante)
 * existe déjà dans le catalogue (SKU principal, externalProductId, liens fournisseurs, ou déclinaisons).
 */
export function findCatalogSkuDuplicate(
  candidateSku: string,
  products: Product[],
  excludeProductId?: number | null
): SkuDuplicateHit | null {
  const target = normalizeSku(candidateSku);
  if (!target) return null;

  for (const prod of products || []) {
    if (excludeProductId != null && prod.id === excludeProductId) continue;

    if (normalizeSku(prod.sku) === target) {
      return {
        sku: candidateSku.trim(),
        scope: 'product',
        matchedProductId: prod.id,
        matchedProductName: prod.name,
        matchedProductSku: prod.sku,
      };
    }

    if (prod.externalProductId && normalizeSku(prod.externalProductId) === target) {
      return {
        sku: candidateSku.trim(),
        scope: 'product',
        matchedProductId: prod.id,
        matchedProductName: prod.name,
        matchedProductSku: prod.sku,
      };
    }

    for (const link of prod.supplierLinks || []) {
      if (normalizeSku(link.supplierSku) === target) {
        return {
          sku: candidateSku.trim(),
          scope: 'product',
          matchedProductId: prod.id,
          matchedProductName: prod.name,
          matchedProductSku: prod.sku,
        };
      }
    }

    for (const variant of prod.variants || []) {
      if (normalizeSku(variant.sku) === target) {
        return {
          sku: candidateSku.trim(),
          scope: 'variant',
          matchedProductId: prod.id,
          matchedProductName: prod.name,
          matchedProductSku: prod.sku,
          matchedVariantSku: variant.sku,
        };
      }
    }
  }

  return null;
}

/**
 * Vérifie en une passe le SKU principal ET tous les SKU de combinaisons / déclinaisons
 * contre le catalogue existant ainsi que les doublons internes dans le même produit.
 */
export function findBatchSkuDuplicates(
  mainSku: string,
  variantSkus: string[],
  products: Product[],
  excludeProductId?: number | null
): BatchSkuDuplicateResult {
  const hits: SkuDuplicateHit[] = [];
  const seenLocal = new Set<string>();
  const duplicateInternalSkus: string[] = [];

  const normMain = normalizeSku(mainSku);
  if (normMain) {
    seenLocal.add(normMain);
    const mainHit = findCatalogSkuDuplicate(mainSku, products, excludeProductId);
    if (mainHit) hits.push(mainHit);
  }

  for (const rawVarSku of variantSkus || []) {
    const normVar = normalizeSku(rawVarSku);
    if (!normVar) continue;

    if (seenLocal.has(normVar)) {
      duplicateInternalSkus.push(rawVarSku.trim());
    } else {
      seenLocal.add(normVar);
    }

    const varHit = findCatalogSkuDuplicate(rawVarSku, products, excludeProductId);
    if (varHit) {
      hits.push({ ...varHit, scope: 'variant' });
    }
  }

  const hasDuplicate = hits.length > 0 || duplicateInternalSkus.length > 0;
  return {
    hasDuplicate,
    hits,
    duplicateInternalSkus,
    message: hasDuplicate ? DUPLICATE_SKU_BLOCK_MESSAGE : null,
  };
}

/**
 * Génère un code EAN-13 GS1 valide (clé de contrôle modulo 10) avec préfixe interne 376.
 */
export function generateValidEan13(seed?: string): string {
  let digits = '376';
  const source = `${seed || ''}${Date.now()}${Math.floor(Math.random() * 1_000_000)}`;
  let hash = 2166136261;
  for (let i = 0; i < source.length; i++) {
    hash ^= source.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const numeric = `${Math.abs(hash)}${Math.floor(100000000 + Math.random() * 899999999)}`.replace(/\D/g, '');
  digits += numeric.slice(0, 9).padEnd(9, '0');

  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const n = Number(digits[i]);
    sum += i % 2 === 0 ? n : n * 3;
  }
  const checkDigit = (10 - (sum % 10)) % 10;
  return `${digits}${checkDigit}`;
}

export interface IdentifierDuplicateHit {
  field: 'sku' | 'ean13' | 'mpn' | 'supplierSku' | 'supplierEan13' | 'supplierMpn';
  value: string;
  scope: 'product' | 'variant';
  matchedProductId: number;
  matchedProductName: string;
  matchedProductSku: string;
  matchedVariantSku?: string;
}

export function findCatalogEanDuplicate(
  candidateEan: string,
  products: Product[],
  excludeProductId?: number | null
): IdentifierDuplicateHit | null {
  const target = normalizeSku(candidateEan);
  if (!target) return null;

  for (const prod of products || []) {
    if (excludeProductId != null && prod.id === excludeProductId) continue;

    if (normalizeSku(prod.ean13) === target || normalizeSku(prod.supplierEan13) === target) {
      return {
        field: 'ean13',
        value: candidateEan.trim(),
        scope: 'product',
        matchedProductId: prod.id,
        matchedProductName: prod.name,
        matchedProductSku: prod.sku,
      };
    }

    for (const v of prod.variants || []) {
      if (normalizeSku(v.ean13) === target || normalizeSku(v.supplierEan13) === target) {
        return {
          field: 'ean13',
          value: candidateEan.trim(),
          scope: 'variant',
          matchedProductId: prod.id,
          matchedProductName: prod.name,
          matchedProductSku: prod.sku,
          matchedVariantSku: v.sku,
        };
      }
    }
  }
  return null;
}

export function findCatalogSupplierIdentifierDuplicate(
  field: 'supplierSku' | 'supplierEan13' | 'supplierMpn',
  candidateValue: string,
  products: Product[],
  excludeProductId?: number | null
): IdentifierDuplicateHit | null {
  const target = normalizeSku(candidateValue);
  if (!target) return null;

  for (const prod of products || []) {
    if (excludeProductId != null && prod.id === excludeProductId) continue;

    if (field === 'supplierSku') {
      if (
        normalizeSku(prod.supplierSku) === target ||
        normalizeSku(prod.sku) === target ||
        (prod.supplierLinks || []).some((l) => normalizeSku(l.supplierSku) === target)
      ) {
        return {
          field,
          value: candidateValue.trim(),
          scope: 'product',
          matchedProductId: prod.id,
          matchedProductName: prod.name,
          matchedProductSku: prod.sku,
        };
      }
      for (const v of prod.variants || []) {
        if (normalizeSku(v.supplierSku) === target || normalizeSku(v.sku) === target) {
          return {
            field,
            value: candidateValue.trim(),
            scope: 'variant',
            matchedProductId: prod.id,
            matchedProductName: prod.name,
            matchedProductSku: prod.sku,
            matchedVariantSku: v.sku,
          };
        }
      }
    } else if (field === 'supplierEan13') {
      if (normalizeSku(prod.supplierEan13) === target || normalizeSku(prod.ean13) === target) {
        return {
          field,
          value: candidateValue.trim(),
          scope: 'product',
          matchedProductId: prod.id,
          matchedProductName: prod.name,
          matchedProductSku: prod.sku,
        };
      }
      for (const v of prod.variants || []) {
        if (normalizeSku(v.supplierEan13) === target || normalizeSku(v.ean13) === target) {
          return {
            field,
            value: candidateValue.trim(),
            scope: 'variant',
            matchedProductId: prod.id,
            matchedProductName: prod.name,
            matchedProductSku: prod.sku,
            matchedVariantSku: v.sku,
          };
        }
      }
    } else if (field === 'supplierMpn') {
      if (normalizeSku(prod.supplierMpn) === target) {
        return {
          field,
          value: candidateValue.trim(),
          scope: 'product',
          matchedProductId: prod.id,
          matchedProductName: prod.name,
          matchedProductSku: prod.sku,
        };
      }
      for (const v of prod.variants || []) {
        if (normalizeSku(v.supplierMpn) === target) {
          return {
            field,
            value: candidateValue.trim(),
            scope: 'variant',
            matchedProductId: prod.id,
            matchedProductName: prod.name,
            matchedProductSku: prod.sku,
            matchedVariantSku: v.sku,
          };
        }
      }
    }
  }
  return null;
}

export function findCatalogMpnDuplicate(
  candidateMpn: string,
  products: Product[],
  excludeProductId?: number | null
): IdentifierDuplicateHit | null {
  const target = normalizeSku(candidateMpn);
  if (!target) return null;

  for (const prod of products || []) {
    if (excludeProductId != null && prod.id === excludeProductId) continue;

    if (normalizeSku(prod.manufacturerCode) === target || normalizeSku(prod.supplierMpn) === target) {
      return {
        field: 'mpn',
        value: candidateMpn.trim(),
        scope: 'product',
        matchedProductId: prod.id,
        matchedProductName: prod.name,
        matchedProductSku: prod.sku,
      };
    }

    for (const v of prod.variants || []) {
      if (normalizeSku(v.manufacturerCode) === target || normalizeSku(v.supplierMpn) === target) {
        return {
          field: 'mpn',
          value: candidateMpn.trim(),
          scope: 'variant',
          matchedProductId: prod.id,
          matchedProductName: prod.name,
          matchedProductSku: prod.sku,
          matchedVariantSku: v.sku,
        };
      }
    }
  }
  return null;
}

/**
 * Retourne les identifiants fournisseur qui correspondent à une requête admin (pour badge/surlignage jaune).
 */
export function getMatchedSupplierIdentifiers(
  prod: Product,
  rawQuery: string
): Array<{ label: string; value: string }> {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return [];
  const matches: Array<{ label: string; value: string }> = [];
  const seen = new Set<string>();
  const add = (label: string, value?: string | null) => {
    const v = (value || '').trim();
    if (!v || !v.toLowerCase().includes(q)) return;
    const key = `${label}:${v}`;
    if (seen.has(key)) return;
    seen.add(key);
    matches.push({ label, value: v });
  };

  add('SKU Fourn.', prod.supplierSku);
  add('EAN Fourn.', prod.supplierEan13);
  add('MPN Fourn.', prod.supplierMpn);
  for (const l of prod.supplierLinks || []) {
    add('SKU Fourn.', l.supplierSku);
  }
  for (const v of prod.variants || []) {
    add(`SKU Fourn. (${v.label})`, v.supplierSku);
    add(`EAN Fourn. (${v.label})`, v.supplierEan13);
    add(`MPN Fourn. (${v.label})`, v.supplierMpn);
  }
  return matches;
}

export interface SupplierBlacklistBlocker {
  ruleType: 'sku' | 'category' | 'brand' | 'keyword';
  matchedRule: string;
  reason: string;
  supplierName?: string;
}

export interface SupplierBlacklistConfigLike {
  supplierName?: string;
  blacklistedSkus?: string[];
  blacklistedCategories?: string[];
  blacklistedBrands?: string[];
  blacklistedKeywords?: string[];
}

export function evaluateSupplierImportBlockRules(
  candidate: {
    name?: string;
    description?: string;
    sku?: string;
    supplierSku?: string;
    categoryName?: string;
    brandName?: string;
    variantSkus?: string[];
  },
  config?: SupplierBlacklistConfigLike | null
): SupplierBlacklistBlocker[] {
  if (!config) return [];
  const blockers: SupplierBlacklistBlocker[] = [];
  const supLabel = config.supplierName ? ` (${config.supplierName})` : '';

  const skusToCheck = [candidate.sku || '', candidate.supplierSku || '', ...(candidate.variantSkus || [])]
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  for (const rawRule of config.blacklistedSkus || []) {
    const rule = rawRule.trim().toLowerCase();
    if (!rule) continue;
    const hit = skusToCheck.find((s) => s === rule || s.includes(rule));
    if (hit) {
      blockers.push({
        ruleType: 'sku',
        matchedRule: rawRule.trim(),
        supplierName: config.supplierName,
        reason: `SKU exclu par la liste noire${supLabel} : règle « ${rawRule.trim()} » (trouvé dans « ${hit.toUpperCase()} »).`,
      });
    }
  }

  const catLower = (candidate.categoryName || '').trim().toLowerCase();
  if (catLower) {
    for (const rawRule of config.blacklistedCategories || []) {
      const rule = rawRule.trim().toLowerCase();
      if (!rule) continue;
      if (catLower === rule || catLower.includes(rule)) {
        blockers.push({
          ruleType: 'category',
          matchedRule: rawRule.trim(),
          supplierName: config.supplierName,
          reason: `Catégorie exclue par la liste noire${supLabel} : « ${rawRule.trim()} ».`,
        });
      }
    }
  }

  const brandLower = (candidate.brandName || '').trim().toLowerCase();
  if (brandLower) {
    for (const rawRule of config.blacklistedBrands || []) {
      const rule = rawRule.trim().toLowerCase();
      if (!rule) continue;
      if (brandLower === rule || brandLower.includes(rule)) {
        blockers.push({
          ruleType: 'brand',
          matchedRule: rawRule.trim(),
          supplierName: config.supplierName,
          reason: `Marque interdite / exclue${supLabel} : « ${rawRule.trim()} ».`,
        });
      }
    }
  }

  const textBlob = `${candidate.name || ''} ${candidate.description || ''}`.toLowerCase();
  if (textBlob.trim()) {
    for (const rawRule of config.blacklistedKeywords || []) {
      const rule = rawRule.trim().toLowerCase();
      if (!rule) continue;
      if (textBlob.includes(rule)) {
        blockers.push({
          ruleType: 'keyword',
          matchedRule: rawRule.trim(),
          supplierName: config.supplierName,
          reason: `Mot-clé interdit détecté${supLabel} : « ${rawRule.trim()} ».`,
        });
      }
    }
  }

  return blockers;
}

export function extractSupplierBlacklistConfig(
  moduleConfig: Record<string, any> | undefined | null,
  supplierName?: string
): SupplierBlacklistConfigLike {
  const cfg = moduleConfig && typeof moduleConfig === 'object' ? moduleConfig : {};
  const hub = cfg.hub && typeof cfg.hub === 'object' ? cfg.hub : cfg;
  const toArr = (v: unknown): string[] =>
    Array.isArray(v) ? v.map((x) => String(x || '').trim()).filter(Boolean) : [];
  return {
    supplierName,
    blacklistedSkus: toArr(hub.blacklistedSkus || cfg.blacklistedSkus),
    blacklistedCategories: toArr(hub.blacklistedCategories || cfg.blacklistedCategories),
    blacklistedBrands: toArr(hub.blacklistedBrands || cfg.blacklistedBrands),
    blacklistedKeywords: toArr(hub.blacklistedKeywords || cfg.blacklistedKeywords),
  };
}
