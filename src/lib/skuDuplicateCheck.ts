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
