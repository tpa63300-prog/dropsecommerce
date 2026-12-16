export interface PricingInput {
  purchasePriceHt: number;
  supplierShippingCostHt: number;
  taxRate: number;
  calcType: string; // percentage | fixed | coefficient | target_margin_rate | percentage_plus_fixed
  ruleValue: number;
  extraFixedFeeHt?: number;
  marketplaceFeePercent?: number;
  minMarginAmountHt?: number;
  minSalePriceTtc?: number | null;
  maxSalePriceTtc?: number | null;
  includeSupplierShipping: boolean;
  freeShippingByAddingCost: boolean;
  roundingRule: string; // none | 0.90 | 0.95 | 0.99 | integer | nearest_5
}

export interface PricingResult {
  salePriceHt: number;
  salePriceTtc: number;
  marginAmount: number;
  marginPercent: number;
}

export interface MarginRuleLike {
  id: number;
  name: string;
  priority: number;
  sourceType?: string | null;
  conditionMatch?: string | null;
  calcType: string;
  value: number;
  extraFixedFeeHt?: number | null;
  marketplaceFeePercent?: number | null;
  minMarginAmountHt?: number | null;
  minSalePriceTtc?: number | null;
  maxSalePriceTtc?: number | null;
  minPurchaseHt: number;
  maxPurchaseHt: number;
  categoryId: number | null;
  categoryOperator?: string | null;
  subCategoryId?: number | null;
  brandId?: number | null;
  brandOperator?: string | null;
  supplierId: number | null;
  supplierOperator?: string | null;
  externalSiteDomain?: string | null;
  externalSiteMatchMode?: string | null;
  onlyInStock?: string | null;
  hasVariantsCondition?: string | null;
  isPackCondition?: string | null;
  hasShippingCondition?: string | null;
  minShippingHt?: number | null;
  minStockQty?: number | null;
  maxStockQty?: number | null;
  minWeightKg?: number | null;
  maxWeightKg?: number | null;
  keywordContains?: string | null;
  keywordExcludes?: string | null;
  warehouseCountryIso?: string | null;
  includeSupplierShipping: boolean;
  freeShippingByAddingCost: boolean;
  roundingRule: string;
  isActive: boolean;
}

export interface MarginMatchContext {
  sourceType?: 'dropshipping_supplier' | 'external_site' | 'manual' | string;
  purchasePriceHt: number;
  supplierShippingCostHt?: number;
  supplierId?: number | null;
  externalSiteDomain?: string;
  categoryId?: number | null;
  subCategoryId?: number | null;
  brandId?: number | null;
  inStock?: boolean;
  stockQty?: number;
  hasVariants?: boolean;
  isPack?: boolean;
  weightKg?: number;
  productName?: string;
  sku?: string;
  warehouseCountryIso?: string;
}

export interface RuleEvaluationResult {
  matched: boolean;
  reasons: string[];
  matchedConditionsCount: number;
}

function applyRounding(value: number, rule: string): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (rule === '0.90') {
    const floor = Math.floor(value);
    return value - floor <= 0.9 ? Number((floor + 0.9).toFixed(2)) : Number((floor + 1.9).toFixed(2));
  }
  if (rule === '0.95') {
    const floor = Math.floor(value);
    return value - floor <= 0.95 ? Number((floor + 0.95).toFixed(2)) : Number((floor + 1.95).toFixed(2));
  }
  if (rule === '0.99') {
    const floor = Math.floor(value);
    return Number((floor + 0.99).toFixed(2));
  }
  if (rule === 'integer') {
    return Math.ceil(value);
  }
  if (rule === 'nearest_5') {
    return Math.ceil(value / 5) * 5;
  }
  return Number(value.toFixed(2));
}

export function normalizeDomain(raw: string): string {
  const cleaned = String(raw || '').trim().toLowerCase();
  if (!cleaned) return '';
  try {
    const withScheme = cleaned.includes('://') ? cleaned : `https://${cleaned}`;
    return new URL(withScheme).hostname.replace(/^www\./, '');
  } catch {
    return cleaned.replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0] || '';
  }
}

export function calculateProductPricing(input: PricingInput): PricingResult {
  const purchase = Math.max(0, Number(input.purchasePriceHt) || 0);
  const shipping = Math.max(0, Number(input.supplierShippingCostHt) || 0);
  const taxRate = Math.max(0, Number(input.taxRate) || 0);
  const val = Number(input.ruleValue) || 0;
  const extraFixed = Math.max(0, Number(input.extraFixedFeeHt) || 0);
  const mpFeePct = Math.min(85, Math.max(0, Number(input.marketplaceFeePercent) || 0));
  const minMargin = Math.max(0, Number(input.minMarginAmountHt) || 0);

  const baseCost = input.includeSupplierShipping ? purchase + shipping : purchase;
  let rawSaleHt = baseCost;

  if (input.calcType === 'percentage') {
    rawSaleHt = baseCost * (1 + val / 100) + extraFixed;
  } else if (input.calcType === 'fixed') {
    rawSaleHt = baseCost + val + extraFixed;
  } else if (input.calcType === 'coefficient') {
    rawSaleHt = baseCost * (val > 0 ? val : 1) + extraFixed;
  } else if (input.calcType === 'percentage_plus_fixed') {
    rawSaleHt = baseCost * (1 + val / 100) + extraFixed;
  } else if (input.calcType === 'target_margin_rate') {
    const targetRate = Math.min(90, Math.max(0, val)) / 100;
    rawSaleHt = targetRate < 0.99 ? (baseCost + extraFixed) / (1 - targetRate) : (baseCost + extraFixed) * 2;
  }

  if (input.freeShippingByAddingCost && !input.includeSupplierShipping) {
    rawSaleHt += shipping;
  }

  if (mpFeePct > 0) {
    rawSaleHt = rawSaleHt / (1 - mpFeePct / 100);
  }

  const totalCost = purchase + (input.includeSupplierShipping || input.freeShippingByAddingCost ? shipping : 0);
  if (minMargin > 0 && rawSaleHt - totalCost < minMargin) {
    rawSaleHt = totalCost + minMargin;
  }

  let rawTtc = rawSaleHt * (1 + taxRate / 100);
  if (input.minSalePriceTtc != null && Number.isFinite(Number(input.minSalePriceTtc)) && Number(input.minSalePriceTtc) > 0) {
    rawTtc = Math.max(rawTtc, Number(input.minSalePriceTtc));
  }
  if (input.maxSalePriceTtc != null && Number.isFinite(Number(input.maxSalePriceTtc)) && Number(input.maxSalePriceTtc) > 0) {
    rawTtc = Math.min(rawTtc, Number(input.maxSalePriceTtc));
  }

  const roundedTtc = applyRounding(rawTtc, input.roundingRule);
  const finalHt = Number((roundedTtc / (1 + taxRate / 100)).toFixed(2));
  const marginAmount = Number((finalHt - totalCost).toFixed(2));
  const marginPercent = finalHt > 0 ? Number(((marginAmount / finalHt) * 100).toFixed(1)) : 0;

  return {
    salePriceHt: finalHt,
    salePriceTtc: roundedTtc,
    marginAmount,
    marginPercent,
  };
}

export function calculateWithMarginRule(
  rule: MarginRuleLike,
  params: { purchasePriceHt: number; supplierShippingCostHt: number; taxRate: number }
): PricingResult {
  return calculateProductPricing({
    purchasePriceHt: params.purchasePriceHt,
    supplierShippingCostHt: params.supplierShippingCostHt,
    taxRate: params.taxRate,
    calcType: rule.calcType,
    ruleValue: rule.value,
    extraFixedFeeHt: rule.extraFixedFeeHt ?? 0,
    marketplaceFeePercent: rule.marketplaceFeePercent ?? 0,
    minMarginAmountHt: rule.minMarginAmountHt ?? 0,
    minSalePriceTtc: rule.minSalePriceTtc ?? null,
    maxSalePriceTtc: rule.maxSalePriceTtc ?? null,
    includeSupplierShipping: rule.includeSupplierShipping,
    freeShippingByAddingCost: rule.freeShippingByAddingCost,
    roundingRule: rule.roundingRule,
  });
}

function checkTriState(flag: string | null | undefined, actual: boolean): boolean {
  if (!flag || flag === 'any') return true;
  if (flag === 'yes') return actual === true;
  if (flag === 'no') return actual === false;
  return true;
}

export function evaluateMarginRuleMatch(rule: MarginRuleLike, ctx: MarginMatchContext): RuleEvaluationResult {
  if (!rule.isActive) {
    return { matched: false, reasons: ['Règle inactive'], matchedConditionsCount: 0 };
  }

  // Source type is a hard scope filter
  const ruleSource = rule.sourceType || 'all';
  if (ruleSource !== 'all') {
    const ctxSource = ctx.sourceType || 'manual';
    if (ruleSource !== ctxSource) {
      return { matched: false, reasons: [`Source différente (${ctxSource} ≠ ${ruleSource})`], matchedConditionsCount: 0 };
    }
  }

  const checks: Array<{ ok: boolean; label: string }> = [];

  // 1. Price range (always checked if customized or non-default)
  const minP = Number(rule.minPurchaseHt) || 0;
  const maxP = Number(rule.maxPurchaseHt) || 99999;
  const priceOk = ctx.purchasePriceHt >= minP && ctx.purchasePriceHt <= maxP;
  checks.push({ ok: priceOk, label: `Prix d'achat HT dans [${minP}€, ${maxP}€]` });

  // 2. Dropshipping supplier condition
  if (rule.supplierId != null) {
    const op = rule.supplierOperator || 'is';
    const ok = op === 'is_not' ? ctx.supplierId !== rule.supplierId : ctx.supplierId === rule.supplierId;
    checks.push({ ok, label: op === 'is_not' ? `Fournisseur ≠ #${rule.supplierId}` : `Fournisseur = #${rule.supplierId}` });
  }

  // 3. External scraped site domain condition
  const ruleDomain = normalizeDomain(rule.externalSiteDomain || '');
  if (ruleDomain) {
    const ctxDomain = normalizeDomain(ctx.externalSiteDomain || '');
    const mode = rule.externalSiteMatchMode || 'contains';
    let ok = false;
    if (mode === 'exact') ok = ctxDomain === ruleDomain;
    else if (mode === 'not_equals') ok = Boolean(ctxDomain) && ctxDomain !== ruleDomain && !ctxDomain.includes(ruleDomain);
    else ok = Boolean(ctxDomain) && (ctxDomain.includes(ruleDomain) || ruleDomain.includes(ctxDomain));
    checks.push({ ok, label: `Site externe (${mode}) « ${ruleDomain} »` });
  }

  // 4. Category / Sub-category
  if (rule.categoryId != null) {
    const op = rule.categoryOperator || 'is';
    const ok = op === 'is_not' ? ctx.categoryId !== rule.categoryId : ctx.categoryId === rule.categoryId;
    checks.push({ ok, label: op === 'is_not' ? `Catégorie ≠ #${rule.categoryId}` : `Catégorie = #${rule.categoryId}` });
  }
  if (rule.subCategoryId != null) {
    checks.push({ ok: ctx.subCategoryId === rule.subCategoryId, label: `Sous-catégorie = #${rule.subCategoryId}` });
  }

  // 5. Brand
  if (rule.brandId != null) {
    const op = rule.brandOperator || 'is';
    const ok = op === 'is_not' ? ctx.brandId !== rule.brandId : ctx.brandId === rule.brandId;
    checks.push({ ok, label: op === 'is_not' ? `Marque ≠ #${rule.brandId}` : `Marque = #${rule.brandId}` });
  }

  // 6. Boolean Yes/No conditions
  if (rule.onlyInStock && rule.onlyInStock !== 'any') {
    const actualInStock = ctx.inStock !== undefined ? ctx.inStock : (ctx.stockQty ?? 1) > 0;
    checks.push({
      ok: checkTriState(rule.onlyInStock, actualInStock),
      label: rule.onlyInStock === 'yes' ? 'Produit en stock = Oui' : 'Produit en stock = Non',
    });
  }
  if (rule.hasVariantsCondition && rule.hasVariantsCondition !== 'any') {
    checks.push({
      ok: checkTriState(rule.hasVariantsCondition, Boolean(ctx.hasVariants)),
      label: rule.hasVariantsCondition === 'yes' ? 'Avec déclinaisons = Oui' : 'Avec déclinaisons = Non',
    });
  }
  if (rule.isPackCondition && rule.isPackCondition !== 'any') {
    checks.push({
      ok: checkTriState(rule.isPackCondition, Boolean(ctx.isPack)),
      label: rule.isPackCondition === 'yes' ? 'Pack produit = Oui' : 'Pack produit = Non',
    });
  }
  if (rule.hasShippingCondition && rule.hasShippingCondition !== 'any') {
    const hasShipping = (ctx.supplierShippingCostHt ?? 0) > 0;
    checks.push({
      ok: checkTriState(rule.hasShippingCondition, hasShipping),
      label: rule.hasShippingCondition === 'yes' ? 'Frais de port > 0€ = Oui' : 'Frais de port gratuits',
    });
  }
  if ((rule.minShippingHt ?? 0) > 0) {
    checks.push({
      ok: (ctx.supplierShippingCostHt ?? 0) >= Number(rule.minShippingHt),
      label: `Frais de port ≥ ${rule.minShippingHt}€`,
    });
  }

  // 7. Stock quantity range
  if (rule.minStockQty != null) {
    checks.push({ ok: (ctx.stockQty ?? 0) >= rule.minStockQty, label: `Quantité stock ≥ ${rule.minStockQty}` });
  }
  if (rule.maxStockQty != null) {
    checks.push({ ok: (ctx.stockQty ?? 0) <= rule.maxStockQty, label: `Quantité stock ≤ ${rule.maxStockQty}` });
  }

  // 8. Weight range
  if (rule.minWeightKg != null) {
    checks.push({ ok: (ctx.weightKg ?? 0) >= rule.minWeightKg, label: `Poids ≥ ${rule.minWeightKg} kg` });
  }
  if (rule.maxWeightKg != null) {
    checks.push({ ok: (ctx.weightKg ?? 0) <= rule.maxWeightKg, label: `Poids ≤ ${rule.maxWeightKg} kg` });
  }

  // 9. Keywords (comma-separated)
  const haystack = `${ctx.productName || ''} ${ctx.sku || ''}`.toLowerCase();
  if (rule.keywordContains && rule.keywordContains.trim()) {
    const terms = rule.keywordContains.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean);
    const ok = terms.length === 0 || terms.some((t) => haystack.includes(t));
    checks.push({ ok, label: `Contient mot-clé (${terms.join(', ')})` });
  }
  if (rule.keywordExcludes && rule.keywordExcludes.trim()) {
    const terms = rule.keywordExcludes.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean);
    const ok = terms.every((t) => !haystack.includes(t));
    checks.push({ ok, label: `Exclut mot-clé (${terms.join(', ')})` });
  }

  // 10. Warehouse country
  if (rule.warehouseCountryIso && rule.warehouseCountryIso.trim()) {
    const target = rule.warehouseCountryIso.trim().toUpperCase();
    const actual = (ctx.warehouseCountryIso || '').trim().toUpperCase();
    checks.push({ ok: actual === target, label: `Entrepôt pays = ${target}` });
  }

  const mode = rule.conditionMatch === 'any' ? 'any' : 'all';
  const matched = mode === 'any' ? checks.some((c) => c.ok) : checks.every((c) => c.ok);
  const reasons = checks.filter((c) => (matched ? c.ok : !c.ok)).map((c) => c.label);
  return {
    matched,
    reasons,
    matchedConditionsCount: checks.filter((c) => c.ok).length,
  };
}

export function findBestMarginRule<T extends MarginRuleLike>(
  rules: T[],
  ctx: MarginMatchContext
): { rule: T | null; evaluation: RuleEvaluationResult | null } {
  const sorted = [...rules]
    .filter((r) => r.isActive)
    .sort((a, b) => (a.priority ?? 10) - (b.priority ?? 10) || a.id - b.id);

  for (const rule of sorted) {
    const evaluation = evaluateMarginRuleMatch(rule, ctx);
    if (evaluation.matched) {
      return { rule, evaluation };
    }
  }
  return { rule: null, evaluation: null };
}
