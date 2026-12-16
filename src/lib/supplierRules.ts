/**
 * Moteur unifié de règles fournisseurs dropshipping (Sunsky Online & tous modules fournisseurs actifs) :
 * - Multi-conditions SI illimitées + multi-actions ALORS illimitées (marges, frais port offerts, arrondis...)
 * - Formatage SKU & MPN (préfixe/suffixe, depuis SKU/EAN/réf fournisseur, simple et combinaisons)
 * - Nettoyage/remplacement de texte multilingue par langue
 * - Sélection intelligente du transporteur (compromis rapidité + sans douane / DDP / IOSS)
 */

export interface SupplierRuleCondition {
  id: string;
  field:
    | 'purchase_price_ht'
    | 'shipping_cost_ht'
    | 'weight_kg'
    | 'category_id'
    | 'supplier_category'
    | 'brand_name'
    | 'has_variants'
    | 'in_stock'
    | 'warehouse_country'
    | 'title_contains'
    | 'title_not_contains'
    | 'sku_contains';
  operator: 'eq' | 'neq' | 'gt' | 'gte' | 'lt' | 'lte' | 'contains' | 'not_contains' | 'is_true' | 'is_false';
  value: string;
}

export interface SupplierRuleAction {
  id: string;
  actionType:
    | 'margin_percent_gross'
    | 'margin_percent_net'
    | 'coefficient'
    | 'fixed_markup_ht'
    | 'include_supplier_shipping'
    | 'free_shipping_add_cost'
    | 'set_rounding'
    | 'set_min_margin_ht'
    | 'set_warranty_id'
    | 'set_condition_id'
    | 'set_virtual_stock_qty'
    | 'set_draft_mode';
  value: string;
}

export interface SupplierTextReplacementRule {
  id: string;
  langIso: string; // 'all' | 'fr' | 'en' | 'de' | 'es' | 'it' ...
  findText: string;
  replaceWith: string; // '' = supprimer
  caseSensitive?: boolean;
}

export interface SupplierCreationRule {
  id: string;
  name: string;
  priority: number;
  isActive: boolean;
  matchMode: 'all' | 'any'; // ET / OU
  conditions: SupplierRuleCondition[];
  actions: SupplierRuleAction[];
  // Options globales de la règle
  skuPrefix: string;
  skuSuffix: string;
  mpnSource: 'sku' | 'supplier_sku' | 'ean13' | 'custom_pattern';
  mpnPrefix: string;
  mpnSuffix: string;
  mpnApplyToVariants: boolean;
  autoGenerateEan13: boolean;
  ignoreSupplierEan: boolean;
  binaryStockDefaultQty: number; // Quantité virtuelle si fournisseur renvoie "en stock" sans quantité précise
  setZeroWhenOutOfStock: boolean;
  createAsDraft: boolean;
  downloadDocsDisabledByDefault: boolean; // RoHS & manuels hors ligne par défaut
  defaultWarrantyId: number | null;
  defaultConditionId: number | null;
  textReplacements: SupplierTextReplacementRule[];
  notes?: string;
}

export interface SupplierUpdateRule {
  id: string;
  name: string;
  isActive: boolean;
  frequency: '1h' | '3h' | '6h' | '12h' | '24h' | 'weekly';
  updateStock: boolean;
  updateVariantsStock: boolean;
  updatePurchasePrice: boolean;
  updateShippingRates: boolean;
  recalculateSalePrice: boolean;
  disableIfOutOfStock: boolean;
  setQtyZeroWhenOos: boolean;
  binaryInStockQty: number;
  applyCreationPricingRules: boolean;
  notes?: string;
}

export interface SupplierOrderApiRule {
  autoSendOnPaidOrder: boolean;
  sanitizeAsciiForNonEu: boolean;
  carrierStrategy: 'best_fast_no_customs' | 'cheapest_tracked' | 'fastest_express' | 'manual';
  preferDdpIossLines: boolean;
  includeRioIossNumber: boolean;
  blindDropshipping: boolean;
  autoSyncTracking: boolean;
  autoSyncOrderStatus: boolean;
  statusMapping: Record<string, string>; // supplier status -> local order status code
  paymentMethodNote: string;
}

export interface SupplierHubConfig {
  // Tab 1: Auth API
  apiEndpoint?: string;
  apiKey?: string;
  apiSecret?: string;
  accountId?: string;
  supplierCurrency?: string;
  sandboxMode?: boolean;
  // Tab 2: Category Matching & Blacklist
  categoryMappings?: Record<string, number>; // supplierCatKey -> shop categoryId
  blacklistedCategories?: string[];
  // Tab 3: SKU Blacklist
  blacklistedSkus?: string[];
  blacklistedKeywords?: string[];
  // Tab 4: Other Matchings
  brandMappings?: Record<string, number>; // supplierBrandLower -> shop brandId
  blacklistedBrands?: string[];
  autoCreateMissingBrands?: boolean;
  defaultBrandId?: number | null;
  warrantyMappings?: Record<string, number>; // supplierWarrantyOrCat -> warrantyId
  defaultWarrantyId?: number | null;
  conditionMappings?: Record<string, number>; // supplierCondition -> conditionId
  defaultConditionId?: number | null;
  carrierMappings?: Record<string, number>; // supplierCarrierName -> shop carrierId
  freeShippingCategoryIds?: number[];
  // Tab 5: Creation Rules
  creationRules?: SupplierCreationRule[];
  // Tab 6: Update Rules
  updateRules?: SupplierUpdateRule[];
  // Tab 7: Order API Rules
  orderRules?: SupplierOrderApiRule;
}

export function createDefaultCreationRule(supplierPrefix = 'SUP'): SupplierCreationRule {
  return {
    id: `rule_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: 'Règle standard Dropshipping (Marge +45% + port inclus)',
    priority: 10,
    isActive: true,
    matchMode: 'all',
    conditions: [
      { id: 'c1', field: 'purchase_price_ht', operator: 'gte', value: '0' },
    ],
    actions: [
      { id: 'a1', actionType: 'include_supplier_shipping', value: 'true' },
      { id: 'a2', actionType: 'margin_percent_gross', value: '45' },
      { id: 'a3', actionType: 'set_rounding', value: '0.90' },
    ],
    skuPrefix: `${supplierPrefix}-`,
    skuSuffix: '',
    mpnSource: 'supplier_sku',
    mpnPrefix: 'MPN-',
    mpnSuffix: '',
    mpnApplyToVariants: true,
    autoGenerateEan13: true,
    ignoreSupplierEan: true,
    binaryStockDefaultQty: 15,
    setZeroWhenOutOfStock: true,
    createAsDraft: true,
    downloadDocsDisabledByDefault: true,
    defaultWarrantyId: null,
    defaultConditionId: null,
    textReplacements: [],
    notes: '',
  };
}

export function createDefaultUpdateRule(): SupplierUpdateRule {
  return {
    id: `upd_${Date.now()}`,
    name: 'Synchronisation quotidienne Stocks, Variantes, Prix & Ports',
    isActive: true,
    frequency: '24h',
    updateStock: true,
    updateVariantsStock: true,
    updatePurchasePrice: true,
    updateShippingRates: true,
    recalculateSalePrice: true,
    disableIfOutOfStock: false,
    setQtyZeroWhenOos: true,
    binaryInStockQty: 15,
    applyCreationPricingRules: true,
    notes: 'Met à jour les quantités (0 si rupture) et recalcule les prix de vente selon les règles actives.',
  };
}

export function createDefaultOrderRules(isChina: boolean): SupplierOrderApiRule {
  return {
    autoSendOnPaidOrder: false,
    sanitizeAsciiForNonEu: isChina,
    carrierStrategy: 'best_fast_no_customs',
    preferDdpIossLines: true,
    includeRioIossNumber: isChina,
    blindDropshipping: true,
    autoSyncTracking: true,
    autoSyncOrderStatus: true,
    statusMapping: {
      pending: 'supplier_dispatched',
      processing: 'in_preparation',
      shipped: 'shipped',
      delivered: 'delivered',
      cancelled: 'cancelled',
    },
    paymentMethodNote: 'Solde prépayé (Wallet fournisseur) recommandé pour le paiement automatique sans validation manuelle.',
  };
}

export function applyTextReplacements(
  text: string,
  langIso: string,
  rules: SupplierTextReplacementRule[] | undefined
): string {
  if (!text || !Array.isArray(rules) || rules.length === 0) return text;
  let out = text;
  for (const r of rules) {
    if (!r.findText) continue;
    if (r.langIso !== 'all' && r.langIso.toLowerCase() !== langIso.toLowerCase()) continue;
    const escaped = r.findText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, r.caseSensitive ? 'g' : 'gi');
    out = out.replace(regex, r.replaceWith || '');
  }
  return out.replace(/\s{2,}/g, ' ').trim();
}

export function buildFormattedSku(rawSku: string, prefix = '', suffix = ''): string {
  const clean = (rawSku || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  return `${(prefix || '').trim()}${clean}${(suffix || '').trim()}`;
}

export function buildFormattedMpn(params: {
  source: SupplierCreationRule['mpnSource'];
  sku: string;
  supplierSku: string;
  ean13: string;
  prefix?: string;
  suffix?: string;
}): string {
  let base = params.supplierSku || params.sku;
  if (params.source === 'sku') base = params.sku;
  else if (params.source === 'ean13') base = params.ean13 || params.sku;
  else if (params.source === 'supplier_sku') base = params.supplierSku || params.sku;
  return `${(params.prefix || '').trim()}${base}${(params.suffix || '').trim()}`;
}

export function applyPriceRounding(priceTtc: number, rounding: string): number {
  const p = Math.max(0.01, Number(priceTtc) || 0);
  if (rounding === '0.90') return Math.floor(p) + 0.9;
  if (rounding === '0.95') return Math.floor(p) + 0.95;
  if (rounding === '0.99') return Math.floor(p) + 0.99;
  if (rounding === 'integer') return Math.ceil(p);
  if (rounding === 'nearest_5') return Math.ceil(p / 5) * 5;
  return Math.round(p * 100) / 100;
}

export interface RuleEvalInput {
  purchasePriceHt: number;
  shippingCostHt: number;
  weightKg: number;
  categoryId: number | null;
  supplierCategory: string;
  brandName: string;
  hasVariants: boolean;
  inStock: boolean;
  warehouseCountry: string;
  title: string;
  sku: string;
  taxRate: number;
}

export interface RuleEvalOutput {
  matchedRuleName: string | null;
  salePriceHt: number;
  salePriceTtc: number;
  marginAmountHt: number;
  marginPercent: number;
  freeShipping: boolean;
  includeShippingInPrice: boolean;
  virtualStockQty: number | null;
  createAsDraft: boolean;
  warrantyId: number | null;
  conditionId: number | null;
}

function evalSingleCondition(c: SupplierRuleCondition, input: RuleEvalInput): boolean {
  const rawVal = c.value ?? '';
  const numVal = Number(rawVal) || 0;
  const cmpNum = (actual: number) => {
    switch (c.operator) {
      case 'eq': return actual === numVal;
      case 'neq': return actual !== numVal;
      case 'gt': return actual > numVal;
      case 'gte': return actual >= numVal;
      case 'lt': return actual < numVal;
      case 'lte': return actual <= numVal;
      default: return true;
    }
  };
  const cmpStr = (actual: string) => {
    const a = (actual || '').toLowerCase();
    const b = rawVal.toLowerCase();
    switch (c.operator) {
      case 'eq': return a === b;
      case 'neq': return a !== b;
      case 'contains': return a.includes(b);
      case 'not_contains': return !a.includes(b);
      default: return true;
    }
  };

  switch (c.field) {
    case 'purchase_price_ht': return cmpNum(input.purchasePriceHt);
    case 'shipping_cost_ht': return cmpNum(input.shippingCostHt);
    case 'weight_kg': return cmpNum(input.weightKg);
    case 'category_id': return cmpNum(input.categoryId || 0);
    case 'supplier_category': return cmpStr(input.supplierCategory);
    case 'brand_name': return cmpStr(input.brandName);
    case 'warehouse_country': return cmpStr(input.warehouseCountry);
    case 'title_contains': return input.title.toLowerCase().includes(rawVal.toLowerCase());
    case 'title_not_contains': return !input.title.toLowerCase().includes(rawVal.toLowerCase());
    case 'sku_contains': return input.sku.toLowerCase().includes(rawVal.toLowerCase());
    case 'has_variants': return c.operator === 'is_false' ? !input.hasVariants : input.hasVariants;
    case 'in_stock': return c.operator === 'is_false' ? !input.inStock : input.inStock;
    default: return true;
  }
}

export function evaluateSupplierCreationRules(
  rules: SupplierCreationRule[] | undefined,
  input: RuleEvalInput,
  freeShippingCategoryIds: number[] = []
): RuleEvalOutput {
  const activeRules = (rules || [])
    .filter((r) => r.isActive)
    .sort((a, b) => (a.priority || 10) - (b.priority || 10));

  let matched: SupplierCreationRule | null = null;
  for (const r of activeRules) {
    const conds = r.conditions || [];
    if (conds.length === 0) {
      matched = r;
      break;
    }
    const ok = r.matchMode === 'any'
      ? conds.some((c) => evalSingleCondition(c, input))
      : conds.every((c) => evalSingleCondition(c, input));
    if (ok) {
      matched = r;
      break;
    }
  }

  let includeShipping = true;
  let freeShipping = Boolean(input.categoryId && freeShippingCategoryIds.includes(input.categoryId));
  let rounding = '0.90';
  let minMarginHt = 0;
  let virtualStockQty: number | null = matched ? (input.inStock ? matched.binaryStockDefaultQty : (matched.setZeroWhenOutOfStock ? 0 : matched.binaryStockDefaultQty)) : null;
  let createAsDraft = matched ? matched.createAsDraft : true;
  let warrantyId = matched?.defaultWarrantyId ?? null;
  let conditionId = matched?.defaultConditionId ?? null;

  let baseCost = input.purchasePriceHt;
  let saleHt = input.purchasePriceHt * 1.45;

  if (matched) {
    // First pass: check shipping flags
    for (const act of matched.actions || []) {
      if (act.actionType === 'include_supplier_shipping') includeShipping = act.value !== 'false';
      if (act.actionType === 'free_shipping_add_cost' && act.value !== 'false') {
        freeShipping = true;
        includeShipping = true;
      }
      if (act.actionType === 'set_rounding') rounding = act.value || '0.90';
      if (act.actionType === 'set_min_margin_ht') minMarginHt = Number(act.value) || 0;
      if (act.actionType === 'set_warranty_id' && Number(act.value) > 0) warrantyId = Number(act.value);
      if (act.actionType === 'set_condition_id' && Number(act.value) > 0) conditionId = Number(act.value);
      if (act.actionType === 'set_virtual_stock_qty' && input.inStock) virtualStockQty = Math.max(0, Number(act.value) || 0);
      if (act.actionType === 'set_draft_mode') createAsDraft = act.value !== 'false';
    }

    baseCost = input.purchasePriceHt + (includeShipping || freeShipping ? input.shippingCostHt : 0);
    saleHt = baseCost;

    // Second pass: cumulative pricing actions
    let appliedPricing = false;
    for (const act of matched.actions || []) {
      const v = Number(act.value) || 0;
      if (act.actionType === 'margin_percent_gross') {
        saleHt = baseCost * (1 + v / 100);
        appliedPricing = true;
      } else if (act.actionType === 'margin_percent_net') {
        const denom = Math.max(0.05, 1 - v / 100);
        saleHt = baseCost / denom;
        appliedPricing = true;
      } else if (act.actionType === 'coefficient') {
        saleHt = baseCost * Math.max(1, v);
        appliedPricing = true;
      } else if (act.actionType === 'fixed_markup_ht') {
        saleHt = (appliedPricing ? saleHt : baseCost) + v;
        appliedPricing = true;
      }
    }
    if (!appliedPricing) {
      saleHt = baseCost * 1.45;
    }
  } else {
    baseCost = input.purchasePriceHt + (freeShipping || includeShipping ? input.shippingCostHt : 0);
    saleHt = baseCost * 1.45;
  }

  if (minMarginHt > 0 && saleHt - baseCost < minMarginHt) {
    saleHt = baseCost + minMarginHt;
  }

  const taxMult = 1 + (Number(input.taxRate) || 20) / 100;
  const rawTtc = saleHt * taxMult;
  const salePriceTtc = applyPriceRounding(rawTtc, rounding);
  const salePriceHt = Math.round((salePriceTtc / taxMult) * 100) / 100;
  const marginAmountHt = Math.round((salePriceHt - baseCost) * 100) / 100;
  const marginPercent = salePriceHt > 0 ? Math.round((marginAmountHt / salePriceHt) * 1000) / 10 : 0;

  return {
    matchedRuleName: matched?.name || null,
    salePriceHt,
    salePriceTtc,
    marginAmountHt,
    marginPercent,
    freeShipping,
    includeShippingInPrice: includeShipping || freeShipping,
    virtualStockQty,
    createAsDraft,
    warrantyId,
    conditionId,
  };
}
