export type ProductRequiredFieldKey =
  | 'name'
  | 'shortDescription'
  | 'description'
  | 'metaTitle'
  | 'metaDescription'
  | 'slug'
  | 'sku'
  | 'ean13'
  | 'manufacturerCode'
  | 'weightKg'
  | 'dimensionsCm'
  | 'warrantyId'
  | 'conditionId'
  | 'categoryId'
  | 'subCategoryId'
  | 'defaultCategoryId'
  | 'brandId'
  | 'purchasePriceHt'
  | 'salePrice'
  | 'taxRuleId'
  | 'marginRuleId'
  | 'supplierShippingCostHt'
  | 'selectedCarrierIds'
  | 'shippingRuleId'
  | 'supplierOrInternalStock'
  | 'defaultSupplierId'
  | 'internalStockPositive'
  | 'depotLocation'
  | 'virtualStockPositive'
  | 'images'
  | 'videos'
  | 'variants'
  | 'features'
  | 'standards';

export interface ProductRequiredFieldsConfig {
  enforceOnCreate: boolean;
  enforceOnImport: boolean;
  enforceOnUpdate: boolean;
  allowZeroPurchasePrice: boolean;
  allowZeroSalePrice: boolean;
  fields: Record<ProductRequiredFieldKey, boolean>;
}

export interface ProductRequiredFieldMeta {
  key: ProductRequiredFieldKey;
  label: string;
  description: string;
  group:
    | 'Essentiel & SEO'
    | 'Identifiants & Références'
    | 'Poids, Dimensions & État'
    | 'Catégories & Marque'
    | 'Prix, Taxes & Marges'
    | 'Transport & Livraison'
    | 'Fournisseurs & Stocks'
    | 'Médias & Caractéristiques';
  editorTabHint: string;
  recommendedDefault: boolean;
}

export const PRODUCT_REQUIRED_FIELD_CATALOG: ProductRequiredFieldMeta[] = [
  // Essentiel & SEO
  {
    key: 'name',
    label: 'Nom du produit',
    description: 'Titre principal du produit (non vide).',
    group: 'Essentiel & SEO',
    editorTabHint: 'Essentiel',
    recommendedDefault: true,
  },
  {
    key: 'shortDescription',
    label: 'Récapitulatif court',
    description: 'Résumé commercial affiché en haut de la fiche produit.',
    group: 'Essentiel & SEO',
    editorTabHint: 'Essentiel',
    recommendedDefault: true,
  },
  {
    key: 'description',
    label: 'Description complète',
    description: 'Texte détaillé de présentation du produit.',
    group: 'Essentiel & SEO',
    editorTabHint: 'Essentiel',
    recommendedDefault: false,
  },
  {
    key: 'metaTitle',
    label: 'Balise Meta Title (SEO)',
    description: 'Titre SEO affiché dans les moteurs de recherche.',
    group: 'Essentiel & SEO',
    editorTabHint: 'Essentiel',
    recommendedDefault: false,
  },
  {
    key: 'metaDescription',
    label: 'Balise Meta Description (SEO)',
    description: 'Description SEO pour les résultats Google.',
    group: 'Essentiel & SEO',
    editorTabHint: 'Essentiel',
    recommendedDefault: false,
  },
  {
    key: 'slug',
    label: 'URL simplifiée (Slug)',
    description: 'Identifiant URL personnalisé du produit.',
    group: 'Essentiel & SEO',
    editorTabHint: 'Essentiel',
    recommendedDefault: false,
  },

  // Identifiants & Références
  {
    key: 'sku',
    label: 'Référence SKU',
    description: 'Référence interne unique du produit.',
    group: 'Identifiants & Références',
    editorTabHint: 'Essentiel',
    recommendedDefault: true,
  },
  {
    key: 'ean13',
    label: 'Code-barres EAN-13',
    description: 'Code-barres EAN-13 renseigné ou généré.',
    group: 'Identifiants & Références',
    editorTabHint: 'Essentiel',
    recommendedDefault: true,
  },
  {
    key: 'manufacturerCode',
    label: 'Code Fabricant (MPN)',
    description: 'Référence constructeur MPN.',
    group: 'Identifiants & Références',
    editorTabHint: 'Essentiel',
    recommendedDefault: false,
  },

  // Poids, Dimensions & État
  {
    key: 'weightKg',
    label: 'Poids (kg) — minimum 0 accepté',
    description: 'Valeur numérique renseignée (>= 0 kg).',
    group: 'Poids, Dimensions & État',
    editorTabHint: 'Essentiel',
    recommendedDefault: true,
  },
  {
    key: 'dimensionsCm',
    label: 'Dimensions L × l × H (cm)',
    description: 'Longueur, largeur et hauteur > 0 cm.',
    group: 'Poids, Dimensions & État',
    editorTabHint: 'Essentiel',
    recommendedDefault: false,
  },
  {
    key: 'warrantyId',
    label: 'Garantie produit',
    description: 'Sélection explicite d’une garantie.',
    group: 'Poids, Dimensions & État',
    editorTabHint: 'Essentiel',
    recommendedDefault: false,
  },
  {
    key: 'conditionId',
    label: 'État du produit',
    description: 'Sélection explicite de l’état (Neuf, Reconditionné, etc.).',
    group: 'Poids, Dimensions & État',
    editorTabHint: 'Essentiel',
    recommendedDefault: false,
  },

  // Catégories & Marque
  {
    key: 'categoryId',
    label: 'Catégorie principale',
    description: 'Au moins une catégorie principale sélectionnée.',
    group: 'Catégories & Marque',
    editorTabHint: 'Essentiel',
    recommendedDefault: true,
  },
  {
    key: 'subCategoryId',
    label: 'Sous-catégorie',
    description: 'Au moins une sous-catégorie sélectionnée.',
    group: 'Catégories & Marque',
    editorTabHint: 'Essentiel',
    recommendedDefault: true,
  },
  {
    key: 'defaultCategoryId',
    label: 'Catégorie par défaut définie',
    description: 'Une catégorie ou sous-catégorie par défaut doit être désignée.',
    group: 'Catégories & Marque',
    editorTabHint: 'Essentiel',
    recommendedDefault: true,
  },
  {
    key: 'brandId',
    label: 'Marque',
    description: 'Sélection d’une marque associée au produit.',
    group: 'Catégories & Marque',
    editorTabHint: 'Essentiel',
    recommendedDefault: false,
  },

  // Prix, Taxes & Marges
  {
    key: 'purchasePriceHt',
    label: 'Prix d’achat HT',
    description: 'Prix d’achat fournisseur HT défini (> 0 €, sauf si 0 € autorisé).',
    group: 'Prix, Taxes & Marges',
    editorTabHint: 'Prix, TVA & Marge',
    recommendedDefault: true,
  },
  {
    key: 'salePrice',
    label: 'Prix de vente (HT / TTC)',
    description: 'Prix de vente public défini (> 0 €, sauf si 0 € autorisé).',
    group: 'Prix, Taxes & Marges',
    editorTabHint: 'Prix, TVA & Marge',
    recommendedDefault: true,
  },
  {
    key: 'taxRuleId',
    label: 'Sélection d’une taxe (TVA)',
    description: 'Règle de TVA attribuée au produit.',
    group: 'Prix, Taxes & Marges',
    editorTabHint: 'Prix, TVA & Marge',
    recommendedDefault: true,
  },
  {
    key: 'marginRuleId',
    label: 'Règle de marge automatique',
    description: 'Associer une règle de calcul de marge.',
    group: 'Prix, Taxes & Marges',
    editorTabHint: 'Prix, TVA & Marge',
    recommendedDefault: false,
  },
  {
    key: 'supplierShippingCostHt',
    label: 'Frais de port fournisseur HT',
    description: 'Montant de port fournisseur renseigné (>= 0 €).',
    group: 'Prix, Taxes & Marges',
    editorTabHint: 'Prix, TVA & Marge',
    recommendedDefault: false,
  },

  // Transport & Livraison
  {
    key: 'selectedCarrierIds',
    label: 'Sélection d’un ou plusieurs transporteurs',
    description: 'Au moins un transporteur coché dans l’onglet Transport.',
    group: 'Transport & Livraison',
    editorTabHint: 'Transport',
    recommendedDefault: true,
  },
  {
    key: 'shippingRuleId',
    label: 'Règle de transport',
    description: 'Sélection d’une règle de transport associée.',
    group: 'Transport & Livraison',
    editorTabHint: 'Transport',
    recommendedDefault: false,
  },

  // Fournisseurs & Stocks
  {
    key: 'supplierOrInternalStock',
    label: 'Fournisseur défini OU Stock réel dépôt',
    description: 'Au moins un fournisseur attribué OU un stock réel en dépôt (> 0).',
    group: 'Fournisseurs & Stocks',
    editorTabHint: 'Stocks & Fournisseurs',
    recommendedDefault: true,
  },
  {
    key: 'defaultSupplierId',
    label: 'Fournisseur principal (strict)',
    description: 'Exige obligatoirement un fournisseur même si du stock dépôt existe.',
    group: 'Fournisseurs & Stocks',
    editorTabHint: 'Stocks & Fournisseurs',
    recommendedDefault: false,
  },
  {
    key: 'internalStockPositive',
    label: 'Stock réel dépôt > 0 (strict)',
    description: 'Exige au moins 1 unité en stock réel dépôt.',
    group: 'Fournisseurs & Stocks',
    editorTabHint: 'Stocks & Fournisseurs',
    recommendedDefault: false,
  },
  {
    key: 'depotLocation',
    label: 'Emplacement dépôt',
    description: 'Allée / étagère de stockage en entrepôt.',
    group: 'Fournisseurs & Stocks',
    editorTabHint: 'Stocks & Fournisseurs',
    recommendedDefault: false,
  },
  {
    key: 'virtualStockPositive',
    label: 'Stock virtuel fournisseur > 0',
    description: 'Exige un stock virtuel fournisseur positif.',
    group: 'Fournisseurs & Stocks',
    editorTabHint: 'Stocks & Fournisseurs',
    recommendedDefault: false,
  },

  // Médias & Caractéristiques
  {
    key: 'images',
    label: 'Au moins 1 photo produit',
    description: 'Visuel principal obligatoire avant création.',
    group: 'Médias & Caractéristiques',
    editorTabHint: 'Photos etc...',
    recommendedDefault: false,
  },
  {
    key: 'videos',
    label: 'Au moins 1 vidéo produit',
    description: 'Vidéo associée obligatoire avant création.',
    group: 'Médias & Caractéristiques',
    editorTabHint: 'Photos etc...',
    recommendedDefault: false,
  },
  {
    key: 'variants',
    label: 'Au moins 1 déclinaison',
    description: 'Produit avec au moins une combinaison / variante.',
    group: 'Médias & Caractéristiques',
    editorTabHint: 'Déclinaisons',
    recommendedDefault: false,
  },
  {
    key: 'features',
    label: 'Au moins 1 caractéristique',
    description: 'Fiche technique comportant au moins une caractéristique.',
    group: 'Médias & Caractéristiques',
    editorTabHint: 'Déclinaisons / Caractéristiques',
    recommendedDefault: false,
  },
  {
    key: 'standards',
    label: 'Au moins 1 norme FR / UE',
    description: 'Conformité réglementaire renseignée.',
    group: 'Médias & Caractéristiques',
    editorTabHint: 'Essentiel',
    recommendedDefault: false,
  },
];

export function buildDefaultProductRequiredFieldsConfig(): ProductRequiredFieldsConfig {
  const fields = {} as Record<ProductRequiredFieldKey, boolean>;
  for (const meta of PRODUCT_REQUIRED_FIELD_CATALOG) {
    fields[meta.key] = meta.recommendedDefault;
  }
  return {
    enforceOnCreate: true,
    enforceOnImport: true,
    enforceOnUpdate: false,
    allowZeroPurchasePrice: false,
    allowZeroSalePrice: false,
    fields,
  };
}

export const DEFAULT_PRODUCT_REQUIRED_FIELDS_CONFIG: ProductRequiredFieldsConfig =
  buildDefaultProductRequiredFieldsConfig();

export function normalizeProductRequiredFieldsConfig(
  raw?: Partial<ProductRequiredFieldsConfig> | null
): ProductRequiredFieldsConfig {
  const defaults = buildDefaultProductRequiredFieldsConfig();
  if (!raw || typeof raw !== 'object') return defaults;
  const mergedFields: Record<ProductRequiredFieldKey, boolean> = { ...defaults.fields };
  if (raw.fields && typeof raw.fields === 'object') {
    for (const meta of PRODUCT_REQUIRED_FIELD_CATALOG) {
      if (typeof (raw.fields as Record<string, any>)[meta.key] === 'boolean') {
        mergedFields[meta.key] = Boolean((raw.fields as Record<string, any>)[meta.key]);
      }
    }
  }
  return {
    enforceOnCreate: typeof raw.enforceOnCreate === 'boolean' ? raw.enforceOnCreate : defaults.enforceOnCreate,
    enforceOnImport: typeof raw.enforceOnImport === 'boolean' ? raw.enforceOnImport : defaults.enforceOnImport,
    enforceOnUpdate: typeof raw.enforceOnUpdate === 'boolean' ? raw.enforceOnUpdate : defaults.enforceOnUpdate,
    allowZeroPurchasePrice:
      typeof raw.allowZeroPurchasePrice === 'boolean'
        ? raw.allowZeroPurchasePrice
        : defaults.allowZeroPurchasePrice,
    allowZeroSalePrice:
      typeof raw.allowZeroSalePrice === 'boolean' ? raw.allowZeroSalePrice : defaults.allowZeroSalePrice,
    fields: mergedFields,
  };
}

function stripHtmlForCheck(html?: string | null): string {
  if (!html) return '';
  return String(html)
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface ProductValidationCandidate {
  name?: string | null;
  shortDescription?: string | null;
  description?: string | null;
  metaTitle?: string | null;
  metaDescription?: string | null;
  slug?: string | null;
  sku?: string | null;
  ean13?: string | null;
  manufacturerCode?: string | null;
  weightKg?: number | string | null;
  lengthCm?: number | string | null;
  widthCm?: number | string | null;
  heightCm?: number | string | null;
  warrantyId?: number | null;
  conditionId?: number | null;
  categoryId?: number | null;
  subCategoryId?: number | null;
  categoryIds?: number[] | null;
  defaultCategoryId?: number | null;
  brandId?: number | null;
  purchasePriceHt?: number | string | null;
  salePriceHt?: number | string | null;
  salePriceTtc?: number | string | null;
  taxRuleId?: number | null;
  marginRuleId?: number | null;
  supplierShippingCostHt?: number | string | null;
  selectedCarrierIds?: number[] | null;
  shippingRuleId?: number | null;
  defaultSupplierId?: number | null;
  supplierLinks?: Array<any> | null;
  internalStock?: number | string | null;
  depotLocation?: string | null;
  virtualStock?: number | string | null;
  images?: Array<any> | null;
  videos?: Array<any> | null;
  variants?: Array<any> | null;
  features?: Array<any> | null;
  standardIds?: number[] | null;
}

export interface ProductValidationMissingItem {
  key: ProductRequiredFieldKey;
  label: string;
  editorTabHint: string;
}

export interface ProductValidationResult {
  valid: boolean;
  missing: ProductValidationMissingItem[];
  message: string;
}

export function validateProductRequiredFields(
  candidate: ProductValidationCandidate,
  rawConfig?: Partial<ProductRequiredFieldsConfig> | null,
  mode: 'create' | 'import' | 'update' = 'create'
): ProductValidationResult {
  const cfg = normalizeProductRequiredFieldsConfig(rawConfig);
  const shouldEnforce =
    (mode === 'create' && cfg.enforceOnCreate) ||
    (mode === 'import' && cfg.enforceOnImport) ||
    (mode === 'update' && cfg.enforceOnUpdate);

  if (!shouldEnforce) {
    return { valid: true, missing: [], message: '' };
  }

  const missing: ProductValidationMissingItem[] = [];
  const metaByKey = new Map(PRODUCT_REQUIRED_FIELD_CATALOG.map((m) => [m.key, m]));
  const pushMissing = (key: ProductRequiredFieldKey) => {
    const m = metaByKey.get(key);
    if (m) missing.push({ key, label: m.label, editorTabHint: m.editorTabHint });
  };

  const f = cfg.fields;

  if (f.name && !String(candidate.name || '').trim()) pushMissing('name');
  if (f.shortDescription && !stripHtmlForCheck(candidate.shortDescription)) pushMissing('shortDescription');
  if (f.description && !stripHtmlForCheck(candidate.description)) pushMissing('description');
  if (f.metaTitle && !String(candidate.metaTitle || '').trim()) pushMissing('metaTitle');
  if (f.metaDescription && !String(candidate.metaDescription || '').trim()) pushMissing('metaDescription');
  if (f.slug && !String(candidate.slug || '').trim()) pushMissing('slug');

  if (f.sku && !String(candidate.sku || '').trim()) pushMissing('sku');
  if (f.ean13 && !String(candidate.ean13 || '').trim()) pushMissing('ean13');
  if (f.manufacturerCode && !String(candidate.manufacturerCode || '').trim()) pushMissing('manufacturerCode');

  if (f.weightKg) {
    const rawW = candidate.weightKg;
    const numW = typeof rawW === 'string' && rawW.trim() === '' ? NaN : Number(rawW);
    if (rawW == null || !Number.isFinite(numW) || numW < 0) {
      pushMissing('weightKg');
    }
  }
  if (f.dimensionsCm) {
    const l = Number(candidate.lengthCm || 0);
    const w = Number(candidate.widthCm || 0);
    const h = Number(candidate.heightCm || 0);
    if (!(l > 0 && w > 0 && h > 0)) pushMissing('dimensionsCm');
  }
  if (f.warrantyId && !(Number(candidate.warrantyId) > 0)) pushMissing('warrantyId');
  if (f.conditionId && !(Number(candidate.conditionId) > 0)) pushMissing('conditionId');

  const catIds = Array.isArray(candidate.categoryIds) ? candidate.categoryIds.filter((id) => Number(id) > 0) : [];
  if (f.categoryId && !(Number(candidate.categoryId) > 0) && catIds.length === 0) {
    pushMissing('categoryId');
  }
  if (f.subCategoryId && !(Number(candidate.subCategoryId) > 0)) {
    pushMissing('subCategoryId');
  }
  if (f.defaultCategoryId) {
    const defCat = Number(candidate.defaultCategoryId || 0);
    const hasExplicitDefault = defCat > 0;
    if (!hasExplicitDefault) {
      pushMissing('defaultCategoryId');
    }
  }
  if (f.brandId && !(Number(candidate.brandId) > 0)) pushMissing('brandId');

  if (f.purchasePriceHt) {
    const rawP = candidate.purchasePriceHt;
    const numP = typeof rawP === 'string' && rawP.trim() === '' ? NaN : Number(rawP);
    if (rawP == null || !Number.isFinite(numP) || (cfg.allowZeroPurchasePrice ? numP < 0 : numP <= 0)) {
      pushMissing('purchasePriceHt');
    }
  }
  if (f.salePrice) {
    const ht = Number(candidate.salePriceHt ?? 0);
    const ttc = Number(candidate.salePriceTtc ?? 0);
    const hasValidSale = cfg.allowZeroSalePrice
      ? Number.isFinite(ht) && Number.isFinite(ttc) && (ht >= 0 || ttc >= 0) && (candidate.salePriceHt != null || candidate.salePriceTtc != null)
      : ht > 0 || ttc > 0;
    if (!hasValidSale) pushMissing('salePrice');
  }
  if (f.taxRuleId && !(Number(candidate.taxRuleId) > 0)) pushMissing('taxRuleId');
  if (f.marginRuleId && !(Number(candidate.marginRuleId) > 0)) pushMissing('marginRuleId');
  if (f.supplierShippingCostHt) {
    const rawShip = candidate.supplierShippingCostHt;
    const numShip = typeof rawShip === 'string' && rawShip.trim() === '' ? NaN : Number(rawShip);
    if (rawShip == null || !Number.isFinite(numShip) || numShip < 0) {
      pushMissing('supplierShippingCostHt');
    }
  }

  if (f.selectedCarrierIds) {
    const carriersCount = Array.isArray(candidate.selectedCarrierIds)
      ? candidate.selectedCarrierIds.filter((id) => Number(id) > 0).length
      : 0;
    if (carriersCount === 0) pushMissing('selectedCarrierIds');
  }
  if (f.shippingRuleId && !(Number(candidate.shippingRuleId) > 0)) pushMissing('shippingRuleId');

  const hasSupplier =
    Number(candidate.defaultSupplierId || 0) > 0 ||
    (Array.isArray(candidate.supplierLinks) && candidate.supplierLinks.length > 0);
  const internalStockVal = Number(candidate.internalStock || 0);

  if (f.supplierOrInternalStock && !hasSupplier && !(internalStockVal > 0)) {
    pushMissing('supplierOrInternalStock');
  }
  if (f.defaultSupplierId && !hasSupplier) {
    pushMissing('defaultSupplierId');
  }
  if (f.internalStockPositive && !(internalStockVal > 0)) {
    pushMissing('internalStockPositive');
  }
  if (f.depotLocation && !String(candidate.depotLocation || '').trim()) {
    pushMissing('depotLocation');
  }
  if (f.virtualStockPositive && !(Number(candidate.virtualStock || 0) > 0)) {
    pushMissing('virtualStockPositive');
  }

  if (f.images && !(Array.isArray(candidate.images) && candidate.images.some((i) => String(i?.url || '').trim()))) {
    pushMissing('images');
  }
  if (f.videos && !(Array.isArray(candidate.videos) && candidate.videos.some((v) => String(v?.url || '').trim()))) {
    pushMissing('videos');
  }
  if (f.variants && !(Array.isArray(candidate.variants) && candidate.variants.length > 0)) {
    pushMissing('variants');
  }
  if (f.features && !(Array.isArray(candidate.features) && candidate.features.length > 0)) {
    pushMissing('features');
  }
  if (f.standards && !(Array.isArray(candidate.standardIds) && candidate.standardIds.length > 0)) {
    pushMissing('standards');
  }

  if (missing.length === 0) {
    return { valid: true, missing: [], message: '' };
  }

  const list = missing.map((m) => `${m.label} (${m.editorTabHint})`).join(', ');
  return {
    valid: false,
    missing,
    message: `Création bloquée : champ(s) obligatoire(s) manquant(s) — ${list}.`,
  };
}

export interface CategoryBasicRef {
  id: number;
  parentId: number | null;
}

/**
 * Synchronise de façon cohérente la liste multi-catégories (`categoryIds`),
 * la catégorie par défaut (`defaultCategoryId`) et les champs de compatibilité (`categoryId`, `subCategoryId`).
 */
export function resolveProductCategoryClassification(
  input: {
    categoryIds?: number[] | null;
    defaultCategoryId?: number | null;
    categoryId?: number | null;
    subCategoryId?: number | null;
  },
  allCategories: CategoryBasicRef[]
): {
  categoryIds: number[];
  defaultCategoryId: number | null;
  categoryId: number | null;
  subCategoryId: number | null;
} {
  const catMap = new Map<number, CategoryBasicRef>();
  for (const c of allCategories) catMap.set(c.id, c);

  const set = new Set<number>();
  for (const rawId of input.categoryIds || []) {
    const id = Number(rawId);
    if (catMap.has(id)) set.add(id);
  }
  if (input.categoryId && catMap.has(Number(input.categoryId))) {
    set.add(Number(input.categoryId));
  }
  if (input.subCategoryId && catMap.has(Number(input.subCategoryId))) {
    set.add(Number(input.subCategoryId));
  }
  if (input.defaultCategoryId && catMap.has(Number(input.defaultCategoryId))) {
    set.add(Number(input.defaultCategoryId));
  }

  // S'assurer que toute sous-catégorie sélectionnée inclut son parent
  for (const id of Array.from(set)) {
    const cat = catMap.get(id);
    if (cat?.parentId && catMap.has(cat.parentId)) {
      set.add(cat.parentId);
    }
  }

  const categoryIds = Array.from(set);
  let defaultCategoryId: number | null =
    input.defaultCategoryId && set.has(Number(input.defaultCategoryId))
      ? Number(input.defaultCategoryId)
      : null;

  if (!defaultCategoryId && input.subCategoryId && set.has(Number(input.subCategoryId))) {
    defaultCategoryId = Number(input.subCategoryId);
  } else if (!defaultCategoryId && input.categoryId && set.has(Number(input.categoryId))) {
    defaultCategoryId = Number(input.categoryId);
  } else if (!defaultCategoryId && categoryIds.length > 0) {
    const firstChild = categoryIds.find((id) => catMap.get(id)?.parentId != null);
    defaultCategoryId = firstChild ?? categoryIds[0] ?? null;
  }

  let resolvedCategoryId: number | null = null;
  let resolvedSubCategoryId: number | null = null;

  if (defaultCategoryId) {
    const defCat = catMap.get(defaultCategoryId);
    if (defCat?.parentId) {
      resolvedCategoryId = defCat.parentId;
      resolvedSubCategoryId = defCat.id;
    } else if (defCat) {
      resolvedCategoryId = defCat.id;
      const matchingChild =
        (input.subCategoryId &&
          set.has(Number(input.subCategoryId)) &&
          catMap.get(Number(input.subCategoryId))?.parentId === defCat.id &&
          Number(input.subCategoryId)) ||
        categoryIds.find((id) => catMap.get(id)?.parentId === defCat.id) ||
        categoryIds.find((id) => catMap.get(id)?.parentId != null) ||
        null;
      resolvedSubCategoryId = matchingChild || null;
    }
  } else if (categoryIds.length > 0) {
    const firstRoot = categoryIds.find((id) => catMap.get(id)?.parentId == null) || null;
    const firstChild = categoryIds.find((id) => catMap.get(id)?.parentId != null) || null;
    resolvedCategoryId = firstRoot ?? (firstChild ? catMap.get(firstChild)?.parentId ?? null : null);
    resolvedSubCategoryId = firstChild;
  }

  return {
    categoryIds,
    defaultCategoryId,
    categoryId: resolvedCategoryId,
    subCategoryId: resolvedSubCategoryId,
  };
}
