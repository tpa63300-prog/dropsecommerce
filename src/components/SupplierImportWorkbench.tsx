import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  Sparkles,
  Image as ImageIcon,
  Video,
  Download,
  Save,
  CheckCircle2,
  X,
  Plus,
  Trash2,
  Warehouse,
  Type as TypeIcon,
  Eraser,
  Layers,
  Upload,
  BookOpen,
  Truck,
  ExternalLink,
  Globe,
  Loader2,
  Search,
  AlertTriangle,
  ShieldCheck,
  Barcode,
  Tag,
  FileText,
  Lock,
} from 'lucide-react';
import {
  canEditSupplierIdentifier,
  getSupplierIdentifiersPolicyFromAdminUi,
} from '../lib/supplierIdentifiersPolicy.ts';
import { apiFetch } from '../lib/api.ts';
import {
  GOOGLE_META_DESC_MAX,
  GOOGLE_META_TITLE_MAX,
  GOOGLE_PRODUCT_TITLE_MAX,
  PRESTASHOP_PRODUCT_TITLE_MAX,
  SeoCounterBadge,
  getSeoInputClasses,
  stripMetaSpecialChars,
} from './SeoLengthField.tsx';
import type {
  BootstrapData,
  Supplier,
  SupplierImportDraft,
  SupplierWarehouseStock,
  ProductVariant,
  ProductVideo,
  ProductManual,
  ProductSupplierDoc,
  ProductFeatureAssignment,
} from '../types/erp.ts';
import { WAREHOUSE_FLAGS, formatEur } from '../types/erp.ts';
import { SearchableSelect } from './SearchableSelect.tsx';
import { ManualStudioModal } from './ManualStudioModal.tsx';
import { PreImportMarginChecker } from './PreImportMarginChecker.tsx';
import { RichHtmlEditor, SafeRichHtmlDisplay } from './RichHtmlEditor.tsx';
import {
  detectSupplierManualsAndVideos,
  type DetectedSupplierMediaItem,
} from '../lib/supplierMediaDetector.ts';
import { SupplierMediaDetectionModal } from './SupplierMediaDetectionModal.tsx';
import {
  DUPLICATE_SKU_BLOCK_MESSAGE,
  findBatchSkuDuplicates,
  findCatalogEanDuplicate,
  findCatalogSupplierIdentifierDuplicate,
  evaluateSupplierImportBlockRules,
  extractSupplierBlacklistConfig,
  generateValidEan13,
  type SingleApiImportOptions,
} from '../lib/skuDuplicateCheck.ts';
import {
  buildFormattedSku,
  evaluateSupplierCreationRules,
  type SupplierHubConfig,
  type SupplierCreationRule,
} from '../lib/supplierRules.ts';
import {
  resolveProductCategoryClassification,
  validateProductRequiredFields,
} from '../lib/productRequiredFields.ts';

interface MaskBox {
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
}

interface TextOverlay {
  text: string;
  x: number;
  y: number;
  size: number;
  color: string;
}

interface LogoOverlay {
  dataUrl: string;
  x: number;
  y: number;
  width: number;
  opacity: number;
}

interface ImportImageItem {
  id: string;
  url: string;
  selected: boolean;
  metaTitle: string;
  editedUrl?: string;
}

interface Props {
  supplier: Supplier;
  initialDraft?: SupplierImportDraft | null;
  initialSupplierSku?: string;
  initialImportOptions?: SingleApiImportOptions | null;
  data: BootstrapData;
  onClose: () => void;
  onRefresh: () => Promise<void>;
  notify: (msg: string, type?: 'success' | 'error') => void;
}

/**
 * Nettoie un texte fournisseur brut (entités encodées, symboles bizarres, markdown, retours chariot)
 * pour obtenir un HTML propre directement éditable façon PrestaShop.
 */
function cleanSupplierTextToHtml(raw: string): string {
  const input = String(raw || '')
    .replace(/\r\n/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\uFFFD]/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .trim();
  if (!input) return '';
  if (/<(p|h2|h3|h4|ul|ol|li|br|div|strong|em)\b/i.test(input)) {
    return input
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<style[\s\S]*?<\/style>/gi, '')
      .trim();
  }
  const lines = input.split('\n');
  const out: string[] = [];
  let bullets: string[] = [];
  const flushBullets = () => {
    if (bullets.length > 0) {
      out.push(`<ul>${bullets.map((b) => `<li>${b}</li>`).join('')}</ul>`);
      bullets = [];
    }
  };
  for (const rawLine of lines) {
    const line = rawLine
      .trim()
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    if (!line) {
      flushBullets();
      continue;
    }
    const bullet = line.match(/^(?:[-•*▪■▸]\s+)(.+)$/);
    if (bullet) {
      bullets.push(bullet[1].trim());
    } else {
      flushBullets();
      out.push(`<p>${line}</p>`);
    }
  }
  flushBullets();
  return out.join('\n');
}

export function SupplierImportWorkbench({
  supplier,
  initialDraft,
  initialSupplierSku,
  initialImportOptions,
  data,
  onClose,
  onRefresh,
  notify,
}: Props) {
  const p = (initialDraft?.payload || {}) as Record<string, any>;

  const supIdPolicy = useMemo(
    () => getSupplierIdentifiersPolicyFromAdminUi(data.company?.adminUiConfig as Record<string, any> | undefined),
    [data.company?.adminUiConfig]
  );
  const canEditSupSku = canEditSupplierIdentifier(supIdPolicy, 'supplierSku', data.currentEmployee);
  const canEditSupEan = canEditSupplierIdentifier(supIdPolicy, 'supplierEan13', data.currentEmployee);
  const canEditSupMpn = canEditSupplierIdentifier(supIdPolicy, 'supplierMpn', data.currentEmployee);

  const activeSupplierModule = useMemo(() => {
    const mods = (data.modules || []).filter((m) => m.category === 'supplier_connector' && m.isEnabled);
    const supCode = (supplier.moduleCode || supplier.code || '').toLowerCase();
    const supName = (supplier.name || '').toLowerCase();
    return (
      mods.find((m) => m.code.toLowerCase() === supCode) ||
      mods.find((m) => m.code.toLowerCase().includes(supCode.split('_')[0]) || m.name.toLowerCase().includes(supName)) ||
      null
    );
  }, [supplier, data.modules]);

  const supplierHubConfig = useMemo<SupplierHubConfig>(() => {
    return ((activeSupplierModule?.config || {}) as SupplierHubConfig) || {};
  }, [activeSupplierModule]);

  const supplierCreationRules = useMemo<SupplierCreationRule[]>(() => {
    return Array.isArray(supplierHubConfig.creationRules) ? supplierHubConfig.creationRules : [];
  }, [supplierHubConfig]);

  const inactiveShopLanguages = useMemo(
    () => (data.languages || []).filter((l) => !l.isActive),
    [data.languages]
  );

  const [stepTab, setStepTab] = useState<'general' | 'pricing' | 'media' | 'stock' | 'seo'>('general');
  const [rawTitle, setRawTitle] = useState<string>(p.rawTitle || initialDraft?.title || '');
  const [supplierSku, setSupplierSku] = useState<string>(
    initialSupplierSku?.trim() ||
      p.supplierSku ||
      initialDraft?.supplierSku ||
      `${supplier.code.toUpperCase()}-${Math.floor(1000 + Math.random() * 8999)}`
  );
  const [skuApiLoading, setSkuApiLoading] = useState(false);
  const [skuApiNotice, setSkuApiNotice] = useState<string | null>(null);
  const [ean13, setEan13] = useState<string>(p.ean13 || '');
  const [realSupplierSku, setRealSupplierSku] = useState<string>(
    p.realSupplierSku || p.supplierSku || initialSupplierSku?.trim() || initialDraft?.supplierSku || ''
  );
  const [supplierEan13, setSupplierEan13] = useState<string>(p.supplierEan13 || '');
  const [supplierMpn, setSupplierMpn] = useState<string>(p.supplierMpn || '');
  const [rawDescription, setRawDescription] = useState<string>(() => cleanSupplierTextToHtml(p.rawDescription || ''));
  const [shortDescription, setShortDescription] = useState<string>(() => cleanSupplierTextToHtml(p.shortDescription || ''));
  const [featureAssignments, setFeatureAssignments] = useState<ProductFeatureAssignment[]>(
    Array.isArray(p.features) ? p.features : []
  );
  const [categoryId, setCategoryId] = useState<number | null>(
    p.categoryId ?? initialImportOptions?.matchedCategoryId ?? null
  );
  const [subCategoryId, setSubCategoryId] = useState<number | null>(p.subCategoryId ?? null);
  const [defaultCategoryId, setDefaultCategoryId] = useState<number | null>(
    p.defaultCategoryId ?? p.subCategoryId ?? p.categoryId ?? initialImportOptions?.matchedCategoryId ?? null
  );
  const [weightKg, setWeightKg] = useState<number>(Math.max(0, Number(p.weightKg ?? 0.35)));
  const [brandId, setBrandId] = useState<number | null>(
    p.brandId ?? initialImportOptions?.defaultBrandId ?? supplierHubConfig.defaultBrandId ?? null
  );
  const [warrantyId, setWarrantyId] = useState<number | null>(
    p.warrantyId ??
      initialImportOptions?.warrantyId ??
      supplierHubConfig.defaultWarrantyId ??
      (data.productWarranties || []).find((w) => w.isDefault)?.id ??
      null
  );
  const [conditionId, setConditionId] = useState<number | null>(
    p.conditionId ??
      initialImportOptions?.conditionId ??
      supplierHubConfig.defaultConditionId ??
      (data.productConditions || []).find((c) => c.isDefault)?.id ??
      null
  );
  const [tiktokChannel, setTiktokChannel] = useState<'both' | 'shop_only' | 'live_auction_only' | 'disabled'>(
    p.tiktokChannel || 'both'
  );
  const [generateEan13, setGenerateEan13] = useState<boolean>(
    p.generateEan13 ?? initialImportOptions?.generateEan13 ?? true
  );
  const [generateMpn, setGenerateMpn] = useState<boolean>(
    p.generateMpn ?? initialImportOptions?.generateMpn ?? true
  );
  const [autoCreateMissingBrands, setAutoCreateMissingBrands] = useState<boolean>(
    p.autoCreateMissingBrands ??
      initialImportOptions?.autoCreateMissingBrands ??
      supplierHubConfig.autoCreateMissingBrands ??
      true
  );
  const [importDocsOfflineByDefault, setImportDocsOfflineByDefault] = useState<boolean>(
    p.importDocsOfflineByDefault ?? initialImportOptions?.importDocsOfflineByDefault ?? true
  );
  const [selectedImportRuleId, setSelectedImportRuleId] = useState<string>(
    p.selectedImportRuleId ?? initialImportOptions?.importRuleId ?? ''
  );
  const [supplierDocs, setSupplierDocs] = useState<ProductSupplierDoc[]>(
    Array.isArray(p.supplierDocs) ? p.supplierDocs : []
  );
  const [activatingLangIso, setActivatingLangIso] = useState<string | null>(null);

  // Pricing
  const [purchasePriceHt, setPurchasePriceHt] = useState<number>(p.purchasePriceHt ?? 18.5);
  const [supplierShippingCostHt, setSupplierShippingCostHt] = useState<number>(p.supplierShippingCostHt ?? supplier.defaultShippingCostHt);
  const [includeShipping, setIncludeShipping] = useState<boolean>(p.includeShipping ?? true);
  const [marginRuleId, setMarginRuleId] = useState<number | null>(p.marginRuleId ?? (data.marginRules[0]?.id ?? null));
  const [taxRuleId, setTaxRuleId] = useState<number | null>(p.taxRuleId ?? (data.taxRules.find((t) => t.isDefault)?.id ?? data.taxRules[0]?.id ?? null));
  const [salePriceHt, setSalePriceHt] = useState<number>(p.salePriceHt ?? 39.9);
  const [salePriceTtc, setSalePriceTtc] = useState<number>(p.salePriceTtc ?? 47.9);
  const [aiAdvice, setAiAdvice] = useState<string>(p.aiAdvice || '');

  // Transporteurs Live API & sélection boutique (Items G & H)
  const [liveCarriers, setLiveCarriers] = useState<any[]>([]);
  const [liveCarriersRio, setLiveCarriersRio] = useState<string>('');
  const [loadingLiveCarriers, setLoadingLiveCarriers] = useState(false);
  const [selectedShopCarrierIds, setSelectedShopCarrierIds] = useState<number[]>(() => {
    if (Array.isArray(p.selectedCarrierIds) && p.selectedCarrierIds.length > 0) return p.selectedCarrierIds;
    if (initialImportOptions?.carrierId) return [initialImportOptions.carrierId];
    const rule = (data.shippingRules || []).find((r) => r.isActive && r.supplierId === supplier.id);
    return rule ? rule.carrierIds : [];
  });
  const [shippingRuleId, setShippingRuleId] = useState<number | null>(() => {
    if (p.shippingRuleId) return p.shippingRuleId;
    const rule = (data.shippingRules || []).find((r) => r.isActive && r.supplierId === supplier.id);
    return rule ? rule.id : null;
  });

  // Aide IA Descriptions Web & Marketplaces (Item K)
  const [aiDescModalOpen, setAiDescModalOpen] = useState(false);
  const [aiDescLoading, setAiDescLoading] = useState(false);
  const [aiDescResult, setAiDescResult] = useState<{
    suggestedTitle: string;
    shortDescription: string;
    longDescription: string;
    bulletPoints: string[];
    marketInsights: string;
    sources: { title: string; url: string }[];
  } | null>(null);

  // Variants & Stocks
  const [hasVariants, setHasVariants] = useState<boolean>(p.hasVariants ?? false);
  const [variants, setVariants] = useState<ProductVariant[]>(p.variants || []);
  const [stockActivationMode, setStockActivationMode] = useState<'manual' | 'internal_only' | 'virtual_only' | 'internal_or_virtual'>(p.stockActivationMode || 'internal_or_virtual');
  const [internalStock, setInternalStock] = useState<number>(p.internalStock ?? 0);
  const [bufferStock, setBufferStock] = useState<number>(p.bufferStock ?? supplier.defaultBufferStock);
  const [depotLocation, setDepotLocation] = useState<string>(p.depotLocation || '');
  const [warehouses, setWarehouses] = useState<SupplierWarehouseStock[]>(
    p.warehouses || [
      { countryCode: 'CN', label: 'Entrepôt Shenzhen (CN)', stock: 120, leadTimeDays: supplier.defaultLeadTimeDays || 7 },
      { countryCode: 'DE', label: 'Entrepôt Europe (DE)', stock: 25, leadTimeDays: 3 },
      { countryCode: 'FR', label: 'Entrepôt France (FR)', stock: 0, leadTimeDays: 2 },
    ]
  );

  // Media: Photos + Canvas Image Editor + Videos
  const [images, setImages] = useState<ImportImageItem[]>(p.images || []);
  const [newImageUrl, setNewImageUrl] = useState('');
  const [activeEditImgId, setActiveEditImgId] = useState<string>(images[0]?.id || '');

  // Canvas retouch controls
  const [whiteBgMode, setWhiteBgMode] = useState(false);
  const [whiteBgPadding, setWhiteBgPadding] = useState(24);
  const [masks, setMasks] = useState<MaskBox[]>([]);
  const [textOverlay, setTextOverlay] = useState<TextOverlay>({
    text: '',
    x: 40,
    y: 440,
    size: 28,
    color: '#1D4ED8',
  });
  const [logoOverlay, setLogoOverlay] = useState<LogoOverlay>({
    dataUrl: data.company?.storefrontLogoUrl || data.company?.logoUrl || '',
    x: 360,
    y: 24,
    width: 110,
    opacity: 0.9,
  });
  const [enableLogoOverlay, setEnableLogoOverlay] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Videos
  const [videos, setVideos] = useState<ProductVideo[]>(p.videos || []);
  const [videoUrlInput, setVideoUrlInput] = useState('');
  const [videoTitleInput, setVideoTitleInput] = useState('Démonstration produit');
  const [downloadingVideo, setDownloadingVideo] = useState(false);

  // Multilingual SEO
  const [translations, setTranslations] = useState<Record<string, any>>(p.translations || {});
  const [activeLang, setActiveLang] = useState('fr');
  const [aiBusy, setAiBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [manualStudioOpen, setManualStudioOpen] = useState(false);
  const [dismissedMediaUrls, setDismissedMediaUrls] = useState<string[]>([]);
  const [mediaDetectModalOpen, setMediaDetectModalOpen] = useState(false);
  const [stagedDraftManuals, setStagedDraftManuals] = useState<ProductManual[]>([]);
  const [stagedDraftVideoIds, setStagedDraftVideoIds] = useState<number[]>([]);
  const [validatedMediaSummary, setValidatedMediaSummary] = useState<Array<{ kind: 'manual' | 'video'; title: string }>>([]);
  const [draftManual, setDraftManual] = useState<ProductManual | null>(
    () =>
      (data.productManuals || []).find(
        (m) => initialDraft?.id && m.importDraftId === initialDraft.id
      ) || null
  );

  const rootCategories = data.categories.filter((c) => !c.parentId);
  const subCategories = data.categories.filter((c) => c.parentId && (!categoryId || c.parentId === categoryId));

  // Chargement automatique ou manuel d'un SKU produit ou combinaison via l'API fournisseur
  const fetchSupplierSkuFromApi = async (targetSku: string, silentIfEmpty = false) => {
    const cleanSku = targetSku.trim();
    if (!cleanSku) return;
    setSkuApiLoading(true);
    setSkuApiNotice(null);
    try {
      const res = await apiFetch<{ items?: any[] }>(`/api/suppliers/${supplier.id}/bulk-preview`, {
        method: 'POST',
        body: JSON.stringify({
          selectionMode: 'specific_skus',
          specificSkus: [cleanSku],
          limit: 5,
        }),
      });
      const items = res?.items || [];
      if (items.length === 0) {
        if (!silentIfEmpty) {
          setSkuApiNotice(
            `SKU « ${cleanSku} » prêt pour la pré-création (aucune fiche pré-remplie retournée par l’API : vous pouvez compléter les champs ou lancer l’aide IA).`
          );
        }
        return;
      }

      const item = items[0];
      const lowerTarget = cleanSku.toLowerCase();
      const matchedVariant = Array.isArray(item.variants)
        ? item.variants.find(
            (v: any) =>
              String(v.sku || '').toLowerCase() === lowerTarget ||
              String(v.supplierSku || '').toLowerCase() === lowerTarget
          )
        : null;

      const activeRule = supplierCreationRules.find((r) => r.isActive);
      const supPrefix = `${supplier.code.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4) || 'SUP'}-`;
      const rawSupSku = String(item.supplierSku || cleanSku).trim();
      const formattedStoreSku =
        item.sku && String(item.sku).trim()
          ? String(item.sku).trim()
          : buildFormattedSku(rawSupSku, activeRule?.skuPrefix || supPrefix, activeRule?.skuSuffix || '');

      setSupplierSku(formattedStoreSku);
      setRealSupplierSku(rawSupSku);
      setRawTitle(
        matchedVariant
          ? `${item.name} — ${matchedVariant.label || matchedVariant.sku}`
          : item.name || cleanSku
      );
      if (item.shortDescription) setShortDescription(cleanSupplierTextToHtml(item.shortDescription));
      if (item.description) setRawDescription(cleanSupplierTextToHtml(item.description));
      if (item.ean13) setEan13(item.ean13);
      if (item.supplierEan13 || item.ean13) setSupplierEan13(item.supplierEan13 || item.ean13 || '');
      if (item.supplierMpn || item.mpn) setSupplierMpn(item.supplierMpn || item.mpn || '');
      if (item.mappedCategoryId && !categoryId) setCategoryId(Number(item.mappedCategoryId));
      else if (item.matchedCategoryId && !categoryId) setCategoryId(Number(item.matchedCategoryId));
      if (item.mappedBrandId && !brandId) setBrandId(Number(item.mappedBrandId));
      else if (item.matchedBrandId && !brandId) setBrandId(Number(item.matchedBrandId));
      if (item.warrantyId && !warrantyId) setWarrantyId(Number(item.warrantyId));
      if (item.conditionId && !conditionId) setConditionId(Number(item.conditionId));
      if (Array.isArray(item.supplierDocs) && item.supplierDocs.length > 0) {
        setSupplierDocs(
          item.supplierDocs.map((d: any) => ({
            ...d,
            isActive: importDocsOfflineByDefault ? false : Boolean(d.isActive),
          }))
        );
      }

      const buyHt = Number(matchedVariant?.purchasePriceHt ?? item.purchasePriceHt ?? 0);
      const sellTtc = Number(matchedVariant?.salePriceTtc ?? item.salePriceTtc ?? 0);
      if (buyHt > 0) setPurchasePriceHt(buyHt);
      if (sellTtc > 0) {
        setSalePriceTtc(sellTtc);
        setSalePriceHt(Number((sellTtc / 1.2).toFixed(2)));
      }

      if (item.imageUrl) {
        setImages([
          {
            id: `api-img-${Date.now()}`,
            url: item.imageUrl,
            selected: true,
            metaTitle: item.name || cleanSku,
          },
        ]);
      }

      if (Array.isArray(item.variants) && item.variants.length > 0) {
        const listToApply = matchedVariant ? [matchedVariant] : item.variants;
        setHasVariants(true);
        setVariants(
          listToApply.map((v: any, idx: number) => {
            const vRawSupSku = String(v.supplierSku || v.sku || `${rawSupSku}-V${idx + 1}`).trim();
            const vStoreSku =
              v.sku && String(v.sku).trim() && String(v.sku).trim().toUpperCase() !== vRawSupSku.toUpperCase()
                ? String(v.sku).trim()
                : buildFormattedSku(vRawSupSku, activeRule?.skuPrefix || supPrefix, activeRule?.skuSuffix || '');
            return {
              id: `var-${idx + 1}-${Date.now()}`,
              sku: vStoreSku,
              ean13: v.ean13 || '',
              manufacturerCode: v.mpn || v.manufacturerCode || '',
              supplierSku: vRawSupSku,
              supplierEan13: v.supplierEan13 || v.ean13 || '',
              supplierMpn: v.supplierMpn || v.mpn || '',
              label: v.label || `Déclinaison ${idx + 1}`,
              attributes: v.attributes || { Variante: v.label || `Option ${idx + 1}` },
              purchasePriceHt: Number(v.purchasePriceHt ?? buyHt),
              salePriceTtc: Number(v.salePriceTtc ?? sellTtc),
              internalStock: 0,
              virtualStock: Number(v.virtualStock ?? v.stock ?? item.virtualStock ?? 50),
              weightKg: Number(v.weightKg ?? 0.3),
              imageUrl: v.imageUrl || item.imageUrl || '',
              isActive: true,
            };
          })
        );
      }

      if (item.isDuplicate) {
        notify(DUPLICATE_SKU_BLOCK_MESSAGE, 'error');
        setSkuApiNotice(DUPLICATE_SKU_BLOCK_MESSAGE);
      } else {
        const noticeMsg = matchedVariant
          ? `Combinaison fournisseur « ${cleanSku} » chargée automatiquement depuis l’API ${supplier.name}.`
          : `Produit fournisseur « ${cleanSku} » chargé automatiquement depuis l’API ${supplier.name}.`;
        setSkuApiNotice(noticeMsg);
        notify(noticeMsg, 'success');
      }
    } catch (err: any) {
      setSkuApiNotice(
        `SKU « ${cleanSku} » conservé pour la création (${err?.message || 'API non joignable'}).`
      );
    } finally {
      setSkuApiLoading(false);
    }
  };

  useEffect(() => {
    if (initialSupplierSku && initialSupplierSku.trim() && !initialDraft) {
      void fetchSupplierSkuFromApi(initialSupplierSku.trim(), false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialSupplierSku, supplier.id]);

  // Recalculate price when inputs change
  const recalculatePrice = async () => {
    const rule = data.marginRules.find((r) => r.id === marginRuleId);
    const tax = data.taxRules.find((t) => t.id === taxRuleId);
    try {
      const res = await apiFetch('/api/products/preview-price', {
        method: 'POST',
        body: JSON.stringify({
          purchasePriceHt: Number(purchasePriceHt || 0),
          supplierShippingCostHt: Number(supplierShippingCostHt || 0),
          taxRate: tax?.rate ?? 20,
          calcType: rule?.calcType || 'percentage',
          ruleValue: rule?.value ?? 45,
          includeSupplierShipping: includeShipping,
          freeShippingByAddingCost: rule?.freeShippingByAddingCost ?? false,
          roundingRule: rule?.roundingRule || '0.90',
        }),
      });
      setSalePriceHt(res.salePriceHt);
      setSalePriceTtc(res.salePriceTtc);
    } catch {
      // ignore transient preview errors
    }
  };

  useEffect(() => {
    recalculatePrice();
  }, [purchasePriceHt, supplierShippingCostHt, includeShipping, marginRuleId, taxRuleId]);

  const fetchLiveSupplierCarriers = async () => {
    setLoadingLiveCarriers(true);
    try {
      const res = await apiFetch<{
        carriers: any[];
        rioNumberActive?: string;
        warehouseCountry?: string;
      }>(`/api/suppliers/${supplier.id}/live-carriers`, {
        method: 'POST',
        body: JSON.stringify({
          productTitle: rawTitle || supplier.name,
          weightKg: 0.5,
          destinationCountry: 'FR',
          purchasePriceHt: Number(purchasePriceHt || 0),
        }),
      });
      setLiveCarriers(res.carriers || []);
      setLiveCarriersRio(res.rioNumberActive || '');
      if (selectedShopCarrierIds.length === 0 && Array.isArray(res.carriers)) {
        const matchedIds = Array.from(
          new Set(res.carriers.map((c: any) => c.matchedShopCarrierId).filter(Boolean))
        ) as number[];
        if (matchedIds.length > 0) setSelectedShopCarrierIds(matchedIds);
      }
    } catch (e: any) {
      notify(e.message || 'Impossible de charger les transporteurs live du fournisseur.', 'error');
    } finally {
      setLoadingLiveCarriers(false);
    }
  };

  useEffect(() => {
    if (stepTab === 'pricing' && liveCarriers.length === 0 && !loadingLiveCarriers) {
      fetchLiveSupplierCarriers();
    }
  }, [stepTab]);

  const handleResearchAiDescriptions = async () => {
    if (!rawTitle.trim()) {
      notify('Saisissez d’abord un titre de produit avant de lancer la recherche IA.', 'error');
      return;
    }
    setAiDescModalOpen(true);
    setAiDescLoading(true);
    try {
      const catName = data.categories.find((c) => c.id === categoryId)?.name || '';
      const brandName = data.brands.find((b) => b.id === brandId)?.name || '';
      const res = await apiFetch<any>('/api/ai/research-product-descriptions', {
        method: 'POST',
        body: JSON.stringify({
          title: rawTitle.trim(),
          productTitle: rawTitle.trim(),
          sku: supplierSku.trim(),
          supplierName: supplier.name,
          brand: brandName,
          category: catName,
          categoryName: catName,
          ean13: ean13.trim(),
          rawDescription: rawDescription.slice(0, 1500),
          language: 'fr',
        }),
      });
      setAiDescResult({
        ...res,
        shortDescription: cleanSupplierTextToHtml(res?.shortDescription || ''),
        longDescription: cleanSupplierTextToHtml(res?.longDescription || res?.detailedDescription || ''),
      });
    } catch (e: any) {
      notify(e.message || 'Erreur lors de la recherche IA de descriptions.', 'error');
    } finally {
      setAiDescLoading(false);
    }
  };

  // Render Canvas Preview for active photo
  const activeImg = images.find((i) => i.id === activeEditImgId);

  useEffect(() => {
    if (stepTab !== 'media' || !activeImg || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = 500;
    const H = 500;
    canvas.width = W;
    canvas.height = H;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, W, H);

    const drawOverlays = () => {
      // Draw erase/mask rectangles (e.g. hiding supplier logos/watermarks)
      for (const m of masks) {
        ctx.fillStyle = m.color;
        ctx.fillRect(m.x, m.y, m.w, m.h);
      }

      // Draw custom text overlay
      if (textOverlay.text.trim()) {
        ctx.save();
        ctx.font = `bold ${textOverlay.size}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillStyle = textOverlay.color;
        ctx.fillText(textOverlay.text, textOverlay.x, textOverlay.y);
        ctx.restore();
      }

      // Draw custom logo overlay
      if (enableLogoOverlay && logoOverlay.dataUrl) {
        const logo = new Image();
        logo.crossOrigin = 'anonymous';
        logo.onload = () => {
          ctx.save();
          ctx.globalAlpha = logoOverlay.opacity;
          const ratio = logo.height / Math.max(1, logo.width);
          ctx.drawImage(logo, logoOverlay.x, logoOverlay.y, logoOverlay.width, logoOverlay.width * ratio);
          ctx.restore();
        };
        logo.src = logoOverlay.dataUrl;
      }
    };

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const pad = whiteBgMode ? whiteBgPadding : 0;
      const availW = W - pad * 2;
      const availH = H - pad * 2;
      const scale = Math.min(availW / img.width, availH / img.height);
      const dw = img.width * scale;
      const dh = img.height * scale;
      const dx = (W - dw) / 2;
      const dy = (H - dh) / 2;

      if (whiteBgMode) {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, W, H);
      }
      ctx.drawImage(img, dx, dy, dw, dh);
      drawOverlays();
    };
    img.onerror = () => {
      ctx.fillStyle = '#F8FAFC';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#64748B';
      ctx.font = '13px sans-serif';
      ctx.fillText('Aperçu CORS bloqué pour cette URL externe — utilisez une image locale ou uploadée.', 20, 250);
      drawOverlays();
    };
    img.src = activeImg.url;
  }, [stepTab, activeImg?.url, whiteBgMode, whiteBgPadding, masks, textOverlay, enableLogoOverlay, logoOverlay]);

  const applyCanvasEditsToImage = () => {
    if (!canvasRef.current || !activeImg) return;
    try {
      const dataUrl = canvasRef.current.toDataURL('image/jpeg', 0.9);
      setImages((prev) =>
        prev.map((item) => (item.id === activeImg.id ? { ...item, editedUrl: dataUrl } : item))
      );
      notify('Retouches appliquées sur la photo sélectionnée !');
    } catch {
      notify('Impossible d’exporter le canvas (image externe sans CORS). Importez un fichier local.', 'error');
    }
  };

  const handleUploadLocalPhoto = async (e: React.ChangeEvent<HTMLInputElement>, target: 'photo' | 'logo') => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (files.length === 0) return;

    const readAsDataUrl = (file: File) =>
      new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error(`Lecture impossible pour ${file.name}`));
        reader.readAsDataURL(file);
      });

    if (target === 'logo') {
      try {
        const dataUrl = await readAsDataUrl(files[0]);
        setLogoOverlay((prev) => ({ ...prev, dataUrl }));
        setEnableLogoOverlay(true);
      } catch (err: any) {
        notify(err?.message || 'Erreur lecture du logo.', 'error');
      }
      return;
    }

    let uploadedCount = 0;
    for (const file of files) {
      if (!file.type.startsWith('image/')) continue;
      try {
        const dataUrl = await readAsDataUrl(file);
        let finalUrl = dataUrl;
        try {
          const uploaded = await apiFetch<{ ok: boolean; url: string }>('/api/storage/upload-image', {
            method: 'POST',
            body: JSON.stringify({ dataUrl, folder: 'products' }),
          });
          if (uploaded?.url) finalUrl = uploaded.url;
        } catch {
          // Fallback local DataURL si le stockage serveur échoue ponctuellement
        }
        const id = `img-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
        setImages((prev) => [
          ...prev,
          { id, url: finalUrl, selected: true, metaTitle: file.name.replace(/\.[^.]+$/, '') },
        ]);
        setActiveEditImgId(id);
        uploadedCount += 1;
      } catch (err: any) {
        notify(err?.message || `Erreur import photo ${file.name}.`, 'error');
      }
    }
    if (uploadedCount > 0) {
      notify(`${uploadedCount} photo(s) importée(s).`);
    }
  };

  const handleDownloadSupplierVideo = async () => {
    if (!videoUrlInput.trim()) return;
    setDownloadingVideo(true);
    try {
      const res = await apiFetch('/api/media/download-video', {
        method: 'POST',
        body: JSON.stringify({ videoUrl: videoUrlInput.trim(), title: videoTitleInput || 'Vidéo fournisseur' }),
      });
      setVideos((prev) => [
        ...prev,
        {
          title: res.title,
          url: res.url,
          sourceType: 'server_file',
          posterUrl: '',
          position: prev.length + 1,
        },
      ]);
      setVideoUrlInput('');
      notify('Vidéo téléchargée sur notre serveur et associée au produit.');
    } catch (err: any) {
      notify(err.message, 'error');
    } finally {
      setDownloadingVideo(false);
    }
  };

  const handleAiAssist = async () => {
    if (!rawTitle.trim()) {
      notify('Saisissez d’abord le titre brut du produit fournisseur.', 'error');
      return;
    }
    setAiBusy(true);
    try {
      const targetLangs = data.languages.filter((l) => l.isActive).slice(0, 5).map((l) => l.isoCode);
      const res = await apiFetch('/api/ai/import-assist', {
        method: 'POST',
        body: JSON.stringify({
          supplierName: supplier.name,
          rawTitle,
          rawDescription,
          purchasePriceHt: Number(purchasePriceHt || 0),
          shippingCostHt: Number(supplierShippingCostHt || 0),
          includeShipping,
          targetLanguages: targetLangs.length ? targetLangs : ['fr', 'en'],
        }),
      });
      if (res.recommendedCategoryId > 0) setCategoryId(res.recommendedCategoryId);
      if (res.recommendedSubCategoryId > 0) setSubCategoryId(res.recommendedSubCategoryId);
      if (res.recommendedBrandId > 0) setBrandId(res.recommendedBrandId);
      if (res.pricingAdvice) setAiAdvice(res.pricingAdvice);

      if (Array.isArray(res.translations)) {
        const nextTr: Record<string, any> = { ...translations };
        for (const t of res.translations) {
          nextTr[t.isoCode] = {
            name: t.name,
            shortDescription: t.shortDescription,
            description: t.description,
            metaTitle: t.metaTitle,
            metaDescription: t.metaDescription,
            slug: t.slug,
          };
        }
        setTranslations(nextTr);
        if (nextTr.fr) {
          setRawTitle(nextTr.fr.name || rawTitle);
          setShortDescription(nextTr.fr.shortDescription || shortDescription);
          setRawDescription(nextTr.fr.description || rawDescription);
        }
      }
      notify('Assistance IA appliquée (catégories, marque, conseil prix et traductions SEO).');
    } catch (err: any) {
      notify(err.message, 'error');
    } finally {
      setAiBusy(false);
    }
  };

  const totalSupplierVirtualStock = warehouses.reduce((sum, w) => sum + Number(w.stock || 0), 0);

  // Détection en temps réel de doublon SKU (produit principal & combinaisons) contre le catalogue
  const workbenchSkuDuplicate = useMemo(
    () =>
      findBatchSkuDuplicates(
        supplierSku,
        hasVariants ? variants.map((v) => v.sku) : [],
        data.products
      ),
    [supplierSku, hasVariants, variants, data.products]
  );

  const workbenchEanDuplicate = useMemo(
    () => findCatalogEanDuplicate(ean13, data.products),
    [ean13, data.products]
  );
  const workbenchSupSkuDuplicate = useMemo(
    () =>
      realSupplierSku.trim() && realSupplierSku.trim().toUpperCase() !== supplierSku.trim().toUpperCase()
        ? findCatalogSupplierIdentifierDuplicate('supplierSku', realSupplierSku, data.products)
        : null,
    [realSupplierSku, supplierSku, data.products]
  );
  const workbenchSupEanDuplicate = useMemo(
    () => findCatalogSupplierIdentifierDuplicate('supplierEan13', supplierEan13, data.products),
    [supplierEan13, data.products]
  );
  const workbenchSupMpnDuplicate = useMemo(
    () => findCatalogSupplierIdentifierDuplicate('supplierMpn', supplierMpn, data.products),
    [supplierMpn, data.products]
  );
  const workbenchBlacklistBlockers = useMemo(() => {
    const catName =
      data.categories.find((c) => c.id === (subCategoryId || categoryId))?.name ||
      data.categories.find((c) => c.id === categoryId)?.name ||
      '';
    const brandName = data.brands.find((b) => b.id === brandId)?.name || '';
    const blCfg = extractSupplierBlacklistConfig(activeSupplierModule?.config, supplier.name);
    return evaluateSupplierImportBlockRules(
      {
        name: rawTitle,
        description: `${shortDescription} ${rawDescription}`,
        sku: supplierSku,
        supplierSku: realSupplierSku,
        categoryName: catName,
        brandName,
        variantSkus: hasVariants ? variants.map((v) => v.sku) : [],
      },
      blCfg
    );
  }, [
    data.categories,
    data.brands,
    subCategoryId,
    categoryId,
    brandId,
    activeSupplierModule,
    supplier.name,
    rawTitle,
    shortDescription,
    rawDescription,
    supplierSku,
    realSupplierSku,
    hasVariants,
    variants,
  ]);
  const workbenchHasBlockingConflict =
    workbenchSkuDuplicate.hasDuplicate ||
    Boolean(workbenchEanDuplicate) ||
    Boolean(workbenchSupSkuDuplicate) ||
    Boolean(workbenchSupEanDuplicate) ||
    Boolean(workbenchSupMpnDuplicate) ||
    workbenchBlacklistBlockers.length > 0;

  // Détection automatique de notices/modes d'emploi et vidéos de démonstration fournisseur
  const detectedSupplierMedia = useMemo(
    () =>
      detectSupplierManualsAndVideos({
        images,
        supplierDocs,
        videos,
        alreadyHandledUrls: dismissedMediaUrls,
      }),
    [images, supplierDocs, videos, dismissedMediaUrls]
  );

  const handleConfirmDetectedSupplierMedia = async (item: DetectedSupplierMediaItem) => {
    try {
      if (item.kind === 'manual') {
        const createdManual = await apiFetch<ProductManual>('/api/manuals', {
          method: 'POST',
          body: JSON.stringify({
            productId: null,
            importDraftId: initialDraft?.id ?? null,
            title: item.title || `Mode d’emploi — ${rawTitle || supplierSku || supplier.name}`,
            status: 'en_preparation',
            isActive: false,
            sourceImages: item.previewType === 'image' ? [item.url] : [],
            translations: {
              fr: {
                title: item.title || `Mode d’emploi — ${rawTitle || supplierSku || supplier.name}`,
                summary:
                  item.previewType === 'image'
                    ? `Notice fournisseur (${supplier.name}) rangée en brouillon avant publication.`
                    : `Document notice fournisseur (${supplier.name}) : ${item.url}`,
                sections: [{ title: 'Source détectée', content: item.url }],
              },
            },
          }),
        });
        setStagedDraftManuals((prev) => [...prev, createdManual]);
        if (item.source === 'image') {
          setImages((prev) => prev.filter((img) => img.url !== item.url));
        }
        if (item.source === 'doc' && item.originalId) {
          setSupplierDocs((prev) =>
            prev.map((d) => (d.id === item.originalId ? { ...d, isActive: false } : d))
          );
        }
        setDismissedMediaUrls((prev) => [...prev, item.url]);
        setValidatedMediaSummary((prev) => [...prev, { kind: 'manual', title: item.title }]);
        await onRefresh();
        notify('Notice rangée en Mode d’emploi (Brouillon) — elle sera liée au produit et restera invisible côté boutique tant que non activée.');
      } else {
        const createdVid = await apiFetch<{ id: number }>('/api/video-studio/projects', {
          method: 'POST',
          body: JSON.stringify({
            title: item.title || `Vidéo démo — ${rawTitle || supplierSku || supplier.name}`,
            productId: null,
            productSku: supplierSku.trim(),
            platform: 'storefront',
            aspectRatio: '16:9',
            durationSec: 15,
            status: 'draft',
            renderedVideoUrl: item.url,
            thumbnailUrl: images[0]?.editedUrl || images[0]?.url || '',
            scenes: [
              {
                id: 'demo-1',
                order: 1,
                title: item.title || 'Vidéo de démonstration fournisseur',
                caption: `Vidéo démo détectée (${supplier.name}) — brouillon à vérifier`,
                durationSec: 15,
                mediaUrl: images[0]?.editedUrl || images[0]?.url || '',
              },
            ],
          }),
        });
        if (createdVid?.id) {
          setStagedDraftVideoIds((prev) => [...prev, createdVid.id]);
        }
        if (item.source === 'video') {
          setVideos((prev) => prev.filter((v) => v.url !== item.url));
        } else if (item.source === 'image') {
          setImages((prev) => prev.filter((img) => img.url !== item.url));
        }
        setDismissedMediaUrls((prev) => [...prev, item.url]);
        setValidatedMediaSummary((prev) => [...prev, { kind: 'video', title: item.title }]);
        await onRefresh();
        notify('Vidéo de démonstration rangée en Vidéo (Brouillon) — masquée de la boutique jusqu’à validation finale.');
      }
    } catch (err: any) {
      notify(err?.message || 'Erreur lors du classement en brouillon.', 'error');
    }
  };

  const handleActivateWorkbenchLanguage = async (langId: number, isoCode: string, langName: string) => {
    const langObj = (data.languages || []).find((l) => l.id === langId);
    if (!langObj) return;
    setActivatingLangIso(isoCode);
    try {
      await apiFetch(`/api/settings/languages/${langObj.id}`, {
        method: 'PUT',
        body: JSON.stringify({ ...langObj, isActive: true }),
      });
      await onRefresh();
      notify(`Langue « ${langName} » (${isoCode.toUpperCase()}) activée pour votre boutique !`);
    } catch (err: any) {
      notify(err?.message || 'Erreur lors de l’activation de la langue.', 'error');
    } finally {
      setActivatingLangIso(null);
    }
  };

  const applySelectedSupplierImportRule = (ruleId: string) => {
    setSelectedImportRuleId(ruleId);
    const rulesToEval = ruleId
      ? supplierCreationRules.filter((r) => r.id === ruleId).map((r) => ({ ...r, isActive: true }))
      : supplierCreationRules;
    if (rulesToEval.length === 0) return;
    const activeTax = data.taxRules.find((t) => t.id === taxRuleId)?.rate ?? 20;
    const res = evaluateSupplierCreationRules(
      rulesToEval,
      {
        purchasePriceHt: Number(purchasePriceHt) || 0,
        shippingCostHt: Number(supplierShippingCostHt) || 0,
        weightKg: 0.35,
        categoryId,
        supplierCategory: '',
        brandName: data.brands.find((b) => b.id === brandId)?.name || '',
        hasVariants,
        inStock: totalSupplierVirtualStock > 0,
        warehouseCountry: warehouses[0]?.countryCode || 'CN',
        title: rawTitle || supplierSku,
        sku: supplierSku,
        taxRate: activeTax,
      },
      supplierHubConfig.freeShippingCategoryIds || []
    );
    if (res.salePriceHt > 0) setSalePriceHt(res.salePriceHt);
    if (res.salePriceTtc > 0) setSalePriceTtc(res.salePriceTtc);
    setIncludeShipping(res.includeShippingInPrice);
    if (res.warrantyId) setWarrantyId(res.warrantyId);
    if (res.conditionId) setConditionId(res.conditionId);
    if (res.matchedRuleName) {
      notify(`Règle d’import appliquée : ${res.matchedRuleName} (${formatEur(res.salePriceTtc)} TTC).`);
    }
  };

  const handleOneClickWorkbenchMatching = () => {
    const cfg = supplierHubConfig;
    const mappedCatIds = Object.values(cfg.categoryMappings || {}).filter((v): v is number => typeof v === 'number');
    const bestCatId = mappedCatIds[0] ?? rootCategories.find((c) => c.isActive)?.id ?? rootCategories[0]?.id ?? null;
    const bestWarrantyId =
      cfg.defaultWarrantyId ??
      (data.productWarranties || []).find((w) => w.isDefault)?.id ??
      (data.productWarranties || [])[0]?.id ??
      null;
    const bestConditionId =
      cfg.defaultConditionId ??
      (data.productConditions || []).find((c) => c.isDefault)?.id ??
      (data.productConditions || [])[0]?.id ??
      null;
    const mappedCarrierIds = Object.values(cfg.carrierMappings || {}).filter((v): v is number => typeof v === 'number');
    const iossCarrier = (data.carriers || []).find((c) =>
      /ddp|ioss|sans douane|yunexpress|gls|colissimo/i.test(`${c.name} ${c.code || ''}`)
    );
    const bestCarrierId = mappedCarrierIds[0] ?? iossCarrier?.id ?? (data.carriers || [])[0]?.id ?? null;
    const bestRule =
      [...supplierCreationRules]
        .filter((r) => r.isActive)
        .sort((a, b) => (a.priority || 99) - (b.priority || 99))[0] || supplierCreationRules[0];

    if (bestCatId) setCategoryId(bestCatId);
    if (bestWarrantyId) setWarrantyId(bestWarrantyId);
    if (bestConditionId) setConditionId(bestConditionId);
    if (bestCarrierId) setSelectedShopCarrierIds([bestCarrierId]);
    if (bestRule?.id) {
      applySelectedSupplierImportRule(bestRule.id);
    } else {
      notify('Matching en 1 clic appliqué (catégorie, garantie, état et transporteur IOSS).');
    }
  };

  const buildPayload = () => ({
    rawTitle,
    supplierSku,
    realSupplierSku,
    supplierEan13,
    supplierMpn,
    ean13,
    rawDescription,
    shortDescription,
    categoryId,
    subCategoryId,
    defaultCategoryId,
    weightKg,
    brandId,
    warrantyId,
    conditionId,
    generateEan13,
    generateMpn,
    autoCreateMissingBrands,
    importDocsOfflineByDefault,
    selectedImportRuleId,
    supplierDocs,
    selectedCarrierIds: selectedShopCarrierIds,
    purchasePriceHt,
    supplierShippingCostHt,
    includeShipping,
    marginRuleId,
    taxRuleId,
    salePriceHt,
    salePriceTtc,
    aiAdvice,
    hasVariants,
    variants,
    stockActivationMode,
    internalStock,
    bufferStock,
    depotLocation,
    warehouses,
    images,
    videos,
    translations,
    features: featureAssignments,
  });

  const saveAsDraft = async (alsoCreateInactiveProduct: boolean) => {
    if (!rawTitle.trim()) {
      notify('Veuillez renseigner un titre de produit.', 'error');
      return;
    }
    if (workbenchSkuDuplicate.hasDuplicate) {
      notify(DUPLICATE_SKU_BLOCK_MESSAGE, 'error');
      return;
    }
    if (workbenchHasBlockingConflict) {
      notify(
        workbenchBlacklistBlockers[0]?.reason ||
          'Enregistrement bloqué : doublon d’identifiant (EAN-13 / fournisseur) détecté dans le catalogue.',
        'error'
      );
      return;
    }
    setSaving(true);
    try {
      const payload = buildPayload();
      if (initialDraft?.id) {
        await apiFetch(`/api/import-drafts/${initialDraft.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            supplierId: supplier.id,
            title: rawTitle.trim(),
            supplierSku,
            status: 'draft',
            payload,
          }),
        });
      } else {
        await apiFetch('/api/import-drafts', {
          method: 'POST',
          body: JSON.stringify({
            supplierId: supplier.id,
            title: rawTitle.trim(),
            supplierSku,
            status: 'draft',
            payload,
          }),
        });
      }

      if (alsoCreateInactiveProduct) {
        await publishProduct(true);
        return;
      }

      notify('Brouillon d’import enregistré. Vous pourrez le reprendre plus tard.');
      await onRefresh();
      onClose();
    } catch (err: any) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const publishProduct = async (asDraftProduct = false) => {
    if (!rawTitle.trim() || !supplierSku.trim()) {
      notify('Titre et SKU requis pour importer le produit.', 'error');
      return;
    }
    if (workbenchSkuDuplicate.hasDuplicate) {
      notify(DUPLICATE_SKU_BLOCK_MESSAGE, 'error');
      return;
    }
    if (workbenchHasBlockingConflict) {
      notify(
        workbenchBlacklistBlockers[0]?.reason ||
          'Import bloqué : doublon d’identifiant (EAN-13 / fournisseur) détecté dans le catalogue.',
        'error'
      );
      return;
    }
    const selectedImages = images
      .filter((i) => i.selected)
      .map((i, idx) => ({
        url: i.editedUrl || i.url,
        metaTitle: i.metaTitle || rawTitle,
        altText: i.metaTitle || rawTitle,
        legend: i.metaTitle || rawTitle,
        isCover: idx === 0,
        position: idx + 1,
      }));

    const finalMainEan =
      ean13.trim() || (generateEan13 ? generateValidEan13(supplierSku.trim()) : '');

    const catClassification = resolveProductCategoryClassification(
      {
        categoryIds: Array.isArray(p.categoryIds) ? p.categoryIds : undefined,
        defaultCategoryId,
        categoryId,
        subCategoryId,
      },
      data.categories
    );

    const candidateProduct = {
      sku: supplierSku.trim(),
      ean13: finalMainEan,
      supplierSku: realSupplierSku.trim() || supplierSku.trim(),
      supplierEan13: supplierEan13.trim(),
      supplierMpn: supplierMpn.trim(),
      autoGenerateMpn: generateMpn,
      name: translations.fr?.name || rawTitle.trim(),
      shortDescription: translations.fr?.shortDescription || shortDescription,
      description: translations.fr?.description || rawDescription,
      metaTitle: translations.fr?.metaTitle || rawTitle.trim(),
      metaDescription: translations.fr?.metaDescription || shortDescription,
      translations,
      ...catClassification,
      brandId,
      warrantyId,
      conditionId,
      taxRuleId,
      marginRuleId,
      defaultSupplierId: supplier.id,
      purchasePriceHt: Number(purchasePriceHt),
      supplierShippingCostHt: Number(supplierShippingCostHt),
      salePriceHt: Number(salePriceHt),
      salePriceTtc: Number(salePriceTtc),
      internalStock: Number(internalStock),
      virtualStock: totalSupplierVirtualStock,
      bufferStock: Number(bufferStock),
      depotLocation,
      weightKg: Math.max(0, Number(weightKg)),
      shippingRuleId,
      selectedCarrierIds: selectedShopCarrierIds,
      images: selectedImages,
      videos,
      variants: hasVariants ? variants : [],
      features: featureAssignments.filter((fa) => fa.featureId > 0),
      supplierLinks: [
        {
          supplierId: supplier.id,
          supplierSku: realSupplierSku.trim() || supplierSku.trim(),
          supplierProductUrl: supplier.website || '',
          purchasePriceHt: Number(purchasePriceHt),
          shippingCostHt: Number(supplierShippingCostHt),
          virtualStock: totalSupplierVirtualStock,
          bufferStock: Number(bufferStock),
          leadTimeDays: supplier.defaultLeadTimeDays,
          isPrimary: true,
        },
      ],
    };

    const reqCheck = validateProductRequiredFields(
      candidateProduct,
      data.company?.productRequiredFieldsConfig,
      'import'
    );
    if (!reqCheck.valid) {
      notify(reqCheck.message, 'error');
      return;
    }

    setSaving(true);
    try {
      const finalVariants = hasVariants
        ? variants.map((v, idx) => ({
            ...v,
            ean13:
              (v.ean13 || '').trim() ||
              (generateEan13 ? generateValidEan13(`${supplierSku.trim()}-${v.sku || idx}`) : ''),
          }))
        : [];

      const finalSupplierDocs: ProductSupplierDoc[] = supplierDocs.map((d) => ({
        ...d,
        isActive: importDocsOfflineByDefault ? false : Boolean(d.isActive),
      }));

      const costBase = purchasePriceHt + (includeShipping ? supplierShippingCostHt : 0);
      const marginAmount = Number((salePriceHt - costBase).toFixed(2));
      const marginPercent = salePriceHt > 0 ? Number(((marginAmount / salePriceHt) * 100).toFixed(1)) : 0;

      const createdProd = await apiFetch<{ id: number }>('/api/products', {
        method: 'POST',
        body: JSON.stringify({
          ...candidateProduct,
          tiktokChannel,
          supplierDocs: finalSupplierDocs,
          includeShippingInPrice: includeShipping,
          marginAmount,
          marginPercent,
          supplierWarehouseStocks: warehouses,
          stockActivationMode,
          hasVariants,
          isPack: false,
          isDraft: asDraftProduct,
          isActive: !asDraftProduct,
          sourceModule: supplier.moduleCode || 'supplier_workbench',
          externalProductId: supplierSku.trim(),
          variants: finalVariants,
        }),
      });

      // Rattacher les modes d'emploi & vidéos de démo rangés en brouillon au produit nouvellement créé (tout en les laissant en BROUILLON !)
      if (createdProd?.id) {
        const manualsToLink = [
          ...stagedDraftManuals,
          ...(draftManual && !stagedDraftManuals.some((m) => m.id === draftManual.id) ? [draftManual] : []),
        ];
        for (const m of manualsToLink) {
          try {
            await apiFetch(`/api/manuals/${m.id}`, {
              method: 'PUT',
              body: JSON.stringify({
                ...m,
                productId: createdProd.id,
                status: 'en_preparation',
                isActive: false,
              }),
            });
          } catch {
            // Non bloquant
          }
        }
        for (const vId of stagedDraftVideoIds) {
          try {
            await apiFetch(`/api/video-studio/projects/${vId}`, {
              method: 'PUT',
              body: JSON.stringify({
                productId: createdProd.id,
                productSku: supplierSku.trim(),
                status: 'draft',
              }),
            });
          } catch {
            // Non bloquant
          }
        }
      }

      if (initialDraft?.id && !asDraftProduct) {
        await apiFetch(`/api/import-drafts/${initialDraft.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            supplierId: supplier.id,
            title: rawTitle.trim(),
            supplierSku,
            status: 'imported',
            payload: buildPayload(),
          }),
        });
      }

      notify(
        asDraftProduct
          ? 'Produit enregistré en brouillon inactif dans le catalogue.'
          : 'Produit importé définitivement dans le catalogue !'
      );
      await onRefresh();
      onClose();
    } catch (err: any) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-3 overflow-y-auto">
      <div className="bg-white rounded-md border border-slate-200 max-w-6xl w-full max-h-[94vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm font-bold text-slate-900">
                Studio Pré-Import Fournisseur — {supplier.name}
              </h2>
              {p.clipSource === 'web_clipper' && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 rounded">
                  <Globe className="w-3 h-3" />
                  CLIPPER WEB
                </span>
              )}
              {p.importMode === 'single_attribute' && (
                <span className="px-2 py-0.5 text-[10px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200 rounded">
                  Attribut : {p.selectedVariant || 'Ciblé'}
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-500 flex items-center gap-2 flex-wrap">
              <span>Configurez manuellement ou avec l’IA : prix, catégories, retouche photo, vidéo serveur, stocks entrepôts et brouillon.</span>
              {typeof p.supplierProductUrl === 'string' && /^https?:\/\//i.test(p.supplierProductUrl) && (
                <a
                  href={p.supplierProductUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-blue-700 hover:underline font-medium"
                >
                  <span>Fiche fournisseur</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={aiBusy}
              onClick={handleAiAssist}
              className="px-3 py-1.5 text-xs font-medium bg-indigo-600 hover:bg-indigo-700 text-white rounded inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {aiBusy ? 'Analyse IA...' : 'Pré-configurer avec l’IA'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-700 rounded"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Step Navigation */}
        <div className="px-5 border-b border-slate-200 flex items-center gap-1 bg-white overflow-x-auto">
          {[
            { id: 'general', label: '1. Fiche & Matching' },
            { id: 'pricing', label: '2. Règles Prix & Port' },
            { id: 'media', label: '3. Photos (Retouche) & Vidéos' },
            { id: 'stock', label: '4. Stocks Entrepôts, Dépôt & Déclinaisons' },
            { id: 'seo', label: '5. Textes & SEO Multilingue' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setStepTab(t.id as any)}
              className={`px-3.5 py-2.5 text-xs font-medium border-b-2 whitespace-nowrap ${
                stepTab === t.id
                  ? 'border-blue-700 text-blue-700'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {detectedSupplierMedia.length > 0 && (
            <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-300 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div className="text-xs text-amber-950">
                  <div className="font-bold">
                    {detectedSupplierMedia.length} fichier(s) fournisseur détecté(s) comme Mode d’emploi ou Vidéo de démonstration
                  </div>
                  <div className="text-[11px] text-amber-800 mt-0.5">
                    Prévisualisez-les pour les ranger automatiquement dans la section dédiée en <strong>Brouillon</strong> (invisibles côté boutique même si vous publiez le produit).
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMediaDetectModalOpen(true)}
                className="px-3.5 py-1.5 bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold rounded-md cursor-pointer shrink-0"
              >
                Prévisualiser &amp; vérifier ({detectedSupplierMedia.length})
              </button>
            </div>
          )}

          {validatedMediaSummary.length > 0 && (
            <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex flex-wrap items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>
                <strong>{validatedMediaSummary.length} fichier(s) validé(s) et rangé(s) en brouillon :</strong>{' '}
                {validatedMediaSummary
                  .map((v) => `${v.kind === 'manual' ? 'Mode d’emploi' : 'Vidéo'} « ${v.title} »`)
                  .join(' · ')}
              </span>
            </div>
          )}

          {(workbenchSkuDuplicate.hasDuplicate ||
            workbenchEanDuplicate ||
            workbenchSupSkuDuplicate ||
            workbenchSupEanDuplicate ||
            workbenchSupMpnDuplicate ||
            workbenchBlacklistBlockers.length > 0) && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-300 text-red-900 text-xs flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                {workbenchSkuDuplicate.hasDuplicate && (
                  <div>
                    <div className="font-bold">{DUPLICATE_SKU_BLOCK_MESSAGE}</div>
                    <div className="text-[11px] text-red-700 mt-0.5">
                      {workbenchSkuDuplicate.hits.length > 0
                        ? workbenchSkuDuplicate.hits
                            .map((h) =>
                              h.scope === 'variant'
                                ? `SKU combinaison « ${h.sku} » déjà présent sur « ${h.matchedProductName} » (${h.matchedProductSku})`
                                : `SKU produit « ${h.sku} » déjà présent sur « ${h.matchedProductName} »`
                            )
                            .join(' · ')
                        : `Doublon SKU détecté dans les déclinaisons : ${workbenchSkuDuplicate.duplicateInternalSkus.join(', ')}`}
                    </div>
                  </div>
                )}
                {workbenchEanDuplicate && (
                  <div className="text-[11px] font-semibold text-red-800">
                    Doublon EAN-13 détecté : « {workbenchEanDuplicate.value} » déjà utilisé sur « {workbenchEanDuplicate.matchedProductName} » ({workbenchEanDuplicate.matchedProductSku}).
                  </div>
                )}
                {workbenchSupSkuDuplicate && (
                  <div className="text-[11px] font-semibold text-red-800">
                    Doublon SKU Fournisseur détecté : « {workbenchSupSkuDuplicate.value} » déjà utilisé sur « {workbenchSupSkuDuplicate.matchedProductName} » ({workbenchSupSkuDuplicate.matchedProductSku}).
                  </div>
                )}
                {workbenchSupEanDuplicate && (
                  <div className="text-[11px] font-semibold text-red-800">
                    Doublon EAN Fournisseur détecté : « {workbenchSupEanDuplicate.value} » déjà utilisé sur « {workbenchSupEanDuplicate.matchedProductName} » ({workbenchSupEanDuplicate.matchedProductSku}).
                  </div>
                )}
                {workbenchSupMpnDuplicate && (
                  <div className="text-[11px] font-semibold text-red-800">
                    Doublon MPN Fournisseur détecté : « {workbenchSupMpnDuplicate.value} » déjà utilisé sur « {workbenchSupMpnDuplicate.matchedProductName} » ({workbenchSupMpnDuplicate.matchedProductSku}).
                  </div>
                )}
                {workbenchBlacklistBlockers.length > 0 && (
                  <div className="space-y-0.5 pt-0.5">
                    <div className="font-bold text-red-900">
                      Blocage règle liste noire fournisseur ({workbenchBlacklistBlockers.length}) :
                    </div>
                    <ul className="list-disc pl-4 text-[11px] text-red-800">
                      {workbenchBlacklistBlockers.map((b, bi) => (
                        <li key={bi}>{b.reason}</li>
                      ))}
                    </ul>
                  </div>
                )}
                <div className="text-[11px] font-bold text-white bg-red-600 inline-block px-2 py-0.5 rounded mt-1">
                  Import et sauvegarde (même en brouillon) strictement bloqués tant que ces alertes persistent.
                </div>
              </div>
            </div>
          )}

          {stepTab === 'general' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              {skuApiNotice && (
                <div className="md:col-span-2 p-2.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>{skuApiNotice}</span>
                </div>
              )}

              {/* Langues proposées par le fournisseur mais désactivées sur votre boutique */}
              {inactiveShopLanguages.length > 0 && (
                <div className="md:col-span-2 bg-blue-50 border border-blue-200 rounded-lg p-3 space-y-1.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-blue-950">
                    <Globe className="w-4 h-4 text-blue-700 shrink-0" />
                    <span>Langues proposées par le fournisseur mais désactivées sur votre boutique</span>
                  </div>
                  <p className="text-[11px] text-blue-800">
                    Activez les langues souhaitées en 1 clic pour importer et traduire automatiquement vos fiches
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {inactiveShopLanguages.map((lang) => (
                      <button
                        key={lang.id}
                        type="button"
                        disabled={activatingLangIso === lang.isoCode}
                        onClick={() => handleActivateWorkbenchLanguage(lang.id, lang.isoCode, lang.name)}
                        className="px-2.5 py-1 text-[11px] font-semibold bg-white border border-blue-300 text-blue-900 hover:bg-blue-100 rounded-md inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <Plus className="w-3 h-3" />
                        <span>
                          {activatingLangIso === lang.isoCode
                            ? 'Activation…'
                            : `Activer ${lang.name} (${lang.isoCode.toUpperCase()})`}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="md:col-span-2">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                  <label className="block font-medium text-slate-700">Titre brut / Nom produit *</label>
                  <SeoCounterBadge
                    length={(rawTitle || '').length}
                    max={GOOGLE_PRODUCT_TITLE_MAX}
                    label={`max ${GOOGLE_PRODUCT_TITLE_MAX} car. Google (et ${PRESTASHOP_PRODUCT_TITLE_MAX} Prestashop)`}
                  />
                </div>
                <input
                  value={rawTitle}
                  onChange={(e) => setRawTitle(e.target.value)}
                  placeholder="Ex: Montre Connectée Sport AMOLED GPS étanche IP68"
                  className={getSeoInputClasses((rawTitle || '').length, GOOGLE_PRODUCT_TITLE_MAX, 'w-full px-3 py-2 border rounded transition-colors')}
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">SKU Notre boutique *</label>
                <div className="flex gap-1.5">
                  <input
                    value={supplierSku}
                    onChange={(e) => setSupplierSku(e.target.value)}
                    className={`flex-1 px-3 py-2 border rounded font-mono ${
                      workbenchSkuDuplicate.hasDuplicate
                        ? 'border-red-500 ring-1 ring-red-500 bg-red-100 text-red-900'
                        : 'border-slate-300'
                    }`}
                  />
                  <button
                    type="button"
                    disabled={skuApiLoading || !supplierSku.trim()}
                    onClick={() => void fetchSupplierSkuFromApi(supplierSku)}
                    className="px-2.5 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer disabled:opacity-50"
                    title="Rechercher et charger ce SKU produit ou combinaison via l'API fournisseur"
                  >
                    {skuApiLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                    <span>API</span>
                  </button>
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Code EAN-13 Notre boutique (optionnel)</label>
                <input
                  value={ean13}
                  onChange={(e) => setEan13(e.target.value)}
                  placeholder="3760123456789 (généré auto si coché)"
                  className={`w-full px-3 py-2 border rounded font-mono ${
                    workbenchEanDuplicate
                      ? 'border-red-500 ring-1 ring-red-500 bg-red-100 text-red-900'
                      : 'border-slate-300'
                  }`}
                />
                {workbenchEanDuplicate && (
                  <p className="text-[10px] font-semibold text-red-700 mt-0.5">
                    Doublon EAN-13 : déjà sur « {workbenchEanDuplicate.matchedProductName} »
                  </p>
                )}
              </div>
              <div className="md:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-2.5 bg-slate-100 border border-slate-300 rounded-md p-2.5">
                <div className="sm:col-span-3 text-[9px] font-semibold uppercase tracking-wide text-slate-500">
                  Identifiants fournisseur réels (usage interne uniquement — masqués sur la vitrine)
                </div>
                <div>
                  <label className="flex items-center gap-1 text-[9px] text-slate-500 mb-0.5">
                    {!canEditSupSku && <Lock className="w-2.5 h-2.5 text-slate-500" />}
                    <span>SKU Fournisseur{!canEditSupSku ? ' (lecture seule)' : ''}</span>
                  </label>
                  {canEditSupSku ? (
                    <input
                      value={realSupplierSku}
                      onChange={(e) => setRealSupplierSku(e.target.value)}
                      placeholder="Réf. brute fournisseur"
                      className={`w-full px-2 py-1 text-[10px] border rounded font-mono ${
                        workbenchSupSkuDuplicate
                          ? 'border-red-500 bg-red-100 text-red-900'
                          : 'border-slate-300 bg-slate-200/80 text-slate-700'
                      }`}
                    />
                  ) : (
                    <div
                      title="Champ verrouillé en lecture seule selon Paramétrage > Produits & Stocks > Références SKU"
                      className={`w-full px-2 py-1 text-[10px] border rounded font-mono flex items-center justify-between gap-1 select-text cursor-not-allowed ${
                        workbenchSupSkuDuplicate
                          ? 'border-red-400 bg-red-100 text-red-900'
                          : 'border-slate-300 bg-slate-200/90 text-slate-700'
                      }`}
                    >
                      <span className="truncate">{realSupplierSku || '—'}</span>
                      <Lock className="w-2.5 h-2.5 text-slate-400 shrink-0" />
                    </div>
                  )}
                </div>
                <div>
                  <label className="flex items-center gap-1 text-[9px] text-slate-500 mb-0.5">
                    {!canEditSupEan && <Lock className="w-2.5 h-2.5 text-slate-500" />}
                    <span>EAN Fournisseur{!canEditSupEan ? ' (lecture seule)' : ''}</span>
                  </label>
                  {canEditSupEan ? (
                    <input
                      value={supplierEan13}
                      onChange={(e) => setSupplierEan13(e.target.value)}
                      placeholder="Code-barres fournisseur"
                      className={`w-full px-2 py-1 text-[10px] border rounded font-mono ${
                        workbenchSupEanDuplicate
                          ? 'border-red-500 bg-red-100 text-red-900'
                          : 'border-slate-300 bg-slate-200/80 text-slate-700'
                      }`}
                    />
                  ) : (
                    <div
                      title="Champ verrouillé en lecture seule selon Paramétrage > Produits & Stocks > Codes EAN-13"
                      className={`w-full px-2 py-1 text-[10px] border rounded font-mono flex items-center justify-between gap-1 select-text cursor-not-allowed ${
                        workbenchSupEanDuplicate
                          ? 'border-red-400 bg-red-100 text-red-900'
                          : 'border-slate-300 bg-slate-200/90 text-slate-700'
                      }`}
                    >
                      <span className="truncate">{supplierEan13 || '—'}</span>
                      <Lock className="w-2.5 h-2.5 text-slate-400 shrink-0" />
                    </div>
                  )}
                </div>
                <div>
                  <label className="flex items-center gap-1 text-[9px] text-slate-500 mb-0.5">
                    {!canEditSupMpn && <Lock className="w-2.5 h-2.5 text-slate-500" />}
                    <span>MPN Fournisseur{!canEditSupMpn ? ' (lecture seule)' : ''}</span>
                  </label>
                  {canEditSupMpn ? (
                    <input
                      value={supplierMpn}
                      onChange={(e) => setSupplierMpn(e.target.value)}
                      placeholder="MPN fabricant d’origine"
                      className={`w-full px-2 py-1 text-[10px] border rounded font-mono ${
                        workbenchSupMpnDuplicate
                          ? 'border-red-500 bg-red-100 text-red-900'
                          : 'border-slate-300 bg-slate-200/80 text-slate-700'
                      }`}
                    />
                  ) : (
                    <div
                      title="Champ verrouillé en lecture seule selon Paramétrage > Produits & Stocks > MPN"
                      className={`w-full px-2 py-1 text-[10px] border rounded font-mono flex items-center justify-between gap-1 select-text cursor-not-allowed ${
                        workbenchSupMpnDuplicate
                          ? 'border-red-400 bg-red-100 text-red-900'
                          : 'border-slate-300 bg-slate-200/90 text-slate-700'
                      }`}
                    >
                      <span className="truncate">{supplierMpn || '—'}</span>
                      <Lock className="w-2.5 h-2.5 text-slate-400 shrink-0" />
                    </div>
                  )}
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Catégorie principale</label>
                <SearchableSelect
                  value={categoryId}
                  onChange={(v) => {
                    const nextId = v ? Number(v) : null;
                    setCategoryId(nextId);
                    setSubCategoryId(null);
                    setDefaultCategoryId((prevDef) => (prevDef === subCategoryId || !prevDef ? nextId : nextId));
                  }}
                  placeholder="Rechercher une catégorie..."
                  options={rootCategories.map((c) => ({
                    value: c.id,
                    label: c.name,
                    subLabel: c.isActive ? 'Active' : 'Inactive',
                  }))}
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Sous-catégorie</label>
                <SearchableSelect
                  value={subCategoryId}
                  onChange={(v) => {
                    const nextSub = v ? Number(v) : null;
                    setSubCategoryId(nextSub);
                    if (nextSub) setDefaultCategoryId(nextSub);
                  }}
                  placeholder="Rechercher une sous-catégorie..."
                  options={subCategories.map((c) => ({
                    value: c.id,
                    label: c.name,
                    subLabel: data.categories.find((p) => p.id === c.parentId)?.name,
                  }))}
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Catégorie par défaut</label>
                <select
                  value={defaultCategoryId ?? ''}
                  onChange={(e) => setDefaultCategoryId(e.target.value ? Number(e.target.value) : null)}
                  className="w-full px-3 py-2 border border-slate-300 rounded bg-white text-xs"
                >
                  <option value="">-- Automatique --</option>
                  {categoryId && (
                    <option value={categoryId}>
                      {data.categories.find((c) => c.id === categoryId)?.name || `Catégorie #${categoryId}`} (Principale)
                    </option>
                  )}
                  {subCategoryId && subCategoryId !== categoryId && (
                    <option value={subCategoryId}>
                      {data.categories.find((c) => c.id === subCategoryId)?.name || `Sous-catégorie #${subCategoryId}`} (Sous-catégorie)
                    </option>
                  )}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Poids (kg, min 0)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={weightKg}
                  onChange={(e) => setWeightKg(Math.max(0, Number(e.target.value)))}
                  className="w-full px-3 py-2 border border-slate-300 rounded font-mono"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Marque par défaut / Matching Marque</label>
                <select
                  value={brandId ?? ''}
                  onChange={(e) => setBrandId(e.target.value ? Number(e.target.value) : null)}
                  className="w-full px-3 py-2 border border-slate-300 rounded bg-white"
                >
                  <option value="">Aucune (sans marque)</option>
                  {data.brands.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} {b.isActive ? '' : '(Inactive)'}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Structure produit</label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setHasVariants(false)}
                    className={`flex-1 py-2 px-3 rounded border text-xs font-medium ${
                      !hasVariants ? 'bg-blue-50 border-blue-300 text-blue-700' : 'border-slate-300 text-slate-600'
                    }`}
                  >
                    Produit simple
                  </button>
                  <button
                    type="button"
                    onClick={() => setHasVariants(true)}
                    className={`flex-1 py-2 px-3 rounded border text-xs font-medium ${
                      hasVariants ? 'bg-blue-50 border-blue-300 text-blue-700' : 'border-slate-300 text-slate-600'
                    }`}
                  >
                    Avec déclinaisons
                  </button>
                </div>
              </div>

              {/* Matching complet (manuel ou 1 clic) + Options EAN-13 / Marques / RoHS hors ligne */}
              <div className="md:col-span-2 bg-indigo-50/40 border border-indigo-200 rounded-lg p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-bold text-indigo-950 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-indigo-700" />
                    <span>Matching complet (Garantie, État, Transporteur IOSS &amp; Règles d&apos;import)</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleOneClickWorkbenchMatching}
                    className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Matching en 1 clic</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">Garantie</label>
                    <select
                      value={warrantyId ?? ''}
                      onChange={(e) => setWarrantyId(e.target.value ? Number(e.target.value) : null)}
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white"
                    >
                      <option value="">-- Par défaut --</option>
                      {(data.productWarranties || []).map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name} {w.durationMonths ? `(${w.durationMonths} mois)` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">État produit</label>
                    <select
                      value={conditionId ?? ''}
                      onChange={(e) => setConditionId(e.target.value ? Number(e.target.value) : null)}
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white"
                    >
                      <option value="">-- Par défaut --</option>
                      {(data.productConditions || []).map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-rose-700 mb-1">Canal TikTok</label>
                    <select
                      value={tiktokChannel}
                      onChange={(e) => setTiktokChannel(e.target.value as any)}
                      className="w-full px-2.5 py-1.5 text-xs border border-rose-300 rounded bg-rose-50/40 font-semibold"
                    >
                      <option value="both">Boutique + Enchères Live</option>
                      <option value="live_auction_only">Enchères Live uniquement</option>
                      <option value="shop_only">Boutique TikTok uniquement</option>
                      <option value="disabled">Désactivé TikTok</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Transporteurs (Sans douane · IOSS)
                    </label>
                    <select
                      value={selectedShopCarrierIds[0] ?? ''}
                      onChange={(e) =>
                        setSelectedShopCarrierIds(e.target.value ? [Number(e.target.value)] : [])
                      }
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white"
                    >
                      <option value="">-- Auto (Sans douane · IOSS) --</option>
                      {(data.carriers || []).map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Règles d&apos;import ({supplier.name})
                    </label>
                    <select
                      value={selectedImportRuleId}
                      onChange={(e) => applySelectedSupplierImportRule(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs border border-indigo-300 rounded bg-white font-medium"
                    >
                      <option value="">-- Auto (toutes règles actives) --</option>
                      {supplierCreationRules.map((rule) => (
                        <option key={rule.id} value={rule.id}>
                          [P{rule.priority}] {rule.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px]">
                  <label className="inline-flex items-center gap-1.5 font-medium text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={generateEan13}
                      onChange={(e) => setGenerateEan13(e.target.checked)}
                    />
                    <Barcode className="w-3.5 h-3.5 text-slate-500" />
                    <span>Générer EAN-13 (produits &amp; variantes)</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 font-medium text-indigo-800 bg-indigo-50 border border-indigo-200 px-2 py-1 rounded cursor-pointer">
                    <input
                      type="checkbox"
                      checked={generateMpn}
                      onChange={(e) => setGenerateMpn(e.target.checked)}
                    />
                    <Barcode className="w-3.5 h-3.5 text-indigo-600" />
                    <span>Générer le code MPN (produits &amp; variantes)</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 font-medium text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoCreateMissingBrands}
                      onChange={(e) => setAutoCreateMissingBrands(e.target.checked)}
                    />
                    <Tag className="w-3.5 h-3.5 text-slate-500" />
                    <span>Créer marques inconnues automatiquement</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 font-medium text-amber-900 bg-amber-50 border border-amber-200 px-2 py-1 rounded cursor-pointer">
                    <input
                      type="checkbox"
                      checked={importDocsOfflineByDefault}
                      onChange={(e) => setImportDocsOfflineByDefault(e.target.checked)}
                    />
                    <FileText className="w-3.5 h-3.5 text-amber-700" />
                    <span>Certificats RoHS &amp; manuels fournisseur importés hors ligne par défaut</span>
                  </label>
                </div>
              </div>
              <div className="md:col-span-2 flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                <label className="block font-medium text-slate-700">Résumé court &amp; Description produit (Éditeur HTML)</label>
                <button
                  type="button"
                  onClick={handleResearchAiDescriptions}
                  className="px-3 py-1.5 bg-violet-600 hover:bg-violet-700 text-white rounded-md text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Aide IA Descriptions (Web, Amazon FR, Cdiscount, TikTok Shop…)</span>
                </button>
              </div>
              <div className="md:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Résumé court (HTML)</label>
                <RichHtmlEditor
                  value={shortDescription}
                  onChange={setShortDescription}
                  minHeightPx={95}
                  placeholder="Résumé court accrocheur en 2 à 3 phrases..."
                />
              </div>
              <div className="md:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Description complète produit (Éditeur HTML)</label>
                <RichHtmlEditor
                  value={rawDescription}
                  onChange={setRawDescription}
                  minHeightPx={190}
                  placeholder="Rédigez ou collez la fiche produit structurée (titres, paragraphes, listes à puces) ou utilisez l’Aide IA Descriptions..."
                />
              </div>

              {/* Caractéristiques produit (Fiche technique PrestaShop) */}
              <div className="md:col-span-2 pt-3 border-t border-slate-200 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-slate-800 flex items-center gap-1.5">
                      <Layers className="w-3.5 h-3.5 text-indigo-700" />
                      <span>Caractéristiques produit (Fiche technique PrestaShop)</span>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      Associez dès l’import des caractéristiques (Matière, Puissance, Dimensions, Norme CE…) qui s’afficheront dans la fiche produit.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const firstFeat = (data.productFeatures || [])[0];
                      if (!firstFeat) {
                        notify('Créez d’abord vos caractéristiques dans Combinaisons & Caractéristiques.', 'error');
                        return;
                      }
                      setFeatureAssignments((prev) => [
                        ...prev,
                        {
                          featureId: firstFeat.id,
                          featureValueId: firstFeat.values?.[0]?.id ?? null,
                          customValue: '',
                        },
                      ]);
                    }}
                    className="px-2.5 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 rounded text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Ajouter une caractéristique</span>
                  </button>
                </div>

                {featureAssignments.length > 0 && (
                  <div className="space-y-2">
                    {featureAssignments.map((fa, idx) => {
                      const feat = (data.productFeatures || []).find((f) => f.id === fa.featureId);
                      return (
                        <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center bg-slate-50 border border-slate-200 rounded p-2">
                          <select
                            value={fa.featureId}
                            onChange={(e) => {
                              const nextFid = Number(e.target.value);
                              const nextFeat = (data.productFeatures || []).find((f) => f.id === nextFid);
                              setFeatureAssignments((prev) =>
                                prev.map((row, i) =>
                                  i === idx
                                    ? { ...row, featureId: nextFid, featureValueId: nextFeat?.values?.[0]?.id ?? null }
                                    : row
                                )
                              );
                            }}
                            className="sm:col-span-4 px-2 py-1.5 border border-slate-300 rounded bg-white text-xs"
                          >
                            {(data.productFeatures || []).map((f) => (
                              <option key={f.id} value={f.id}>{f.name}</option>
                            ))}
                          </select>
                          <select
                            value={fa.featureValueId ?? ''}
                            onChange={(e) =>
                              setFeatureAssignments((prev) =>
                                prev.map((row, i) =>
                                  i === idx ? { ...row, featureValueId: e.target.value ? Number(e.target.value) : null } : row
                                )
                              )
                            }
                            className="sm:col-span-4 px-2 py-1.5 border border-slate-300 rounded bg-white text-xs"
                          >
                            <option value="">— Valeur prédéfinie —</option>
                            {(feat?.values || []).map((v) => (
                              <option key={v.id} value={v.id}>{v.value}</option>
                            ))}
                          </select>
                          <input
                            type="text"
                            value={fa.customValue || ''}
                            onChange={(e) =>
                              setFeatureAssignments((prev) =>
                                prev.map((row, i) => (i === idx ? { ...row, customValue: e.target.value } : row))
                              )
                            }
                            placeholder="ou valeur personnalisée"
                            className="sm:col-span-3 px-2 py-1.5 border border-slate-300 rounded bg-white text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => setFeatureAssignments((prev) => prev.filter((_, i) => i !== idx))}
                            className="sm:col-span-1 p-1.5 text-slate-400 hover:text-red-600 rounded justify-self-end cursor-pointer"
                            title="Retirer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {stepTab === 'pricing' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Prix d’achat fournisseur HT (€)</label>
                <input
                  type="number"
                  step="0.01"
                  value={purchasePriceHt}
                  onChange={(e) => setPurchasePriceHt(Number(e.target.value || 0))}
                  className="w-full px-3 py-2 border border-slate-300 rounded font-mono"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Frais de port fournisseur HT (€)</label>
                <input
                  type="number"
                  step="0.01"
                  value={supplierShippingCostHt}
                  onChange={(e) => setSupplierShippingCostHt(Number(e.target.value || 0))}
                  className="w-full px-3 py-2 border border-slate-300 rounded font-mono"
                />
              </div>

              {Array.isArray(p.supplierCarriers) && p.supplierCarriers.length > 0 && (
                <div className="md:col-span-2 bg-blue-50/60 border border-blue-200 rounded-md p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-blue-950 inline-flex items-center gap-1.5">
                      <Truck className="w-3.5 h-3.5 text-blue-700" />
                      Transporteurs & tarifs fournisseur détectés (cliquez pour appliquer au calcul de marge)
                    </span>
                    <span className="text-[10px] text-blue-800">{p.supplierCarriers.length} option(s)</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {p.supplierCarriers.map((car: any, idx: number) => {
                      const cost = Number(car.costHt ?? 0);
                      const isSelected = Math.abs(Number(supplierShippingCostHt) - cost) < 0.005;
                      return (
                        <button
                          key={`${car.code || car.name}-${idx}`}
                          type="button"
                          onClick={() => setSupplierShippingCostHt(cost)}
                          className={`p-2 rounded border text-left cursor-pointer transition-colors ${
                            isSelected
                              ? 'border-blue-600 bg-white ring-1 ring-blue-600'
                              : 'border-slate-200 bg-white/80 hover:bg-white'
                          }`}
                        >
                          <div className="font-semibold text-slate-900 truncate" title={car.label || car.name || car.code}>
                            {car.label || car.name || car.code}
                          </div>
                          <div className="flex items-center justify-between text-[11px] mt-0.5">
                            <span className="font-mono font-bold text-blue-700">{formatEur(cost)} HT</span>
                            <span className="text-slate-500">
                              {car.minDays && car.maxDays ? `${car.minDays}-${car.maxDays} j` : car.delayDays || ''}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
              <div>
                <label className="block font-medium text-slate-700 mb-1">Règle de marge appliquée</label>
                <select
                  value={marginRuleId ?? ''}
                  onChange={(e) => setMarginRuleId(e.target.value ? Number(e.target.value) : null)}
                  className="w-full px-3 py-2 border border-slate-300 rounded"
                >
                  <option value="">— Calcul manuel —</option>
                  {data.marginRules.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} ({r.calcType === 'percentage' ? `+${r.value}%` : r.calcType === 'coefficient' ? `x${r.value}` : `+${r.value}€`})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Règle de TVA</label>
                <select
                  value={taxRuleId ?? ''}
                  onChange={(e) => setTaxRuleId(e.target.value ? Number(e.target.value) : null)}
                  className="w-full px-3 py-2 border border-slate-300 rounded"
                >
                  {data.taxRules.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.rate}%)
                    </option>
                  ))}
                </select>
              </div>
              <div className="md:col-span-2 flex items-center gap-2 p-3 bg-slate-50 border border-slate-200 rounded">
                <input
                  id="inc-ship-import"
                  type="checkbox"
                  checked={includeShipping}
                  onChange={(e) => setIncludeShipping(e.target.checked)}
                />
                <label htmlFor="inc-ship-import" className="text-slate-700 font-medium">
                  Inclure les frais de port fournisseur dans la base de calcul de marge (sinon calcul sur achat HT seul)
                </label>
              </div>
              <div className="p-4 bg-blue-50 border border-blue-200 rounded">
                <p className="text-[11px] uppercase font-semibold text-blue-700">Prix de vente HT calculé</p>
                <input
                  type="number"
                  step="0.01"
                  value={salePriceHt}
                  onChange={(e) => setSalePriceHt(Number(e.target.value || 0))}
                  className="mt-1 w-full px-2.5 py-1.5 bg-white border border-blue-200 rounded font-mono text-base font-bold text-slate-900"
                />
              </div>
              <div className="p-4 bg-emerald-50 border border-emerald-200 rounded">
                <p className="text-[11px] uppercase font-semibold text-emerald-700">Prix de vente TTC final</p>
                <input
                  type="number"
                  step="0.01"
                  value={salePriceTtc}
                  onChange={(e) => setSalePriceTtc(Number(e.target.value || 0))}
                  className="mt-1 w-full px-2.5 py-1.5 bg-white border border-emerald-200 rounded font-mono text-base font-bold text-emerald-900"
                />
              </div>
              {aiAdvice && (
                <div className="md:col-span-2 p-3.5 bg-indigo-50 border border-indigo-200 rounded text-indigo-900">
                  <span className="font-semibold">Conseil IA : </span>
                  {aiAdvice}
                </div>
              )}

              {/* Contrôle marges prévues Site direct + Marketplaces (Item D) */}
              <div className="md:col-span-2 pt-2">
                <PreImportMarginChecker
                  purchasePriceHt={purchasePriceHt}
                  supplierShippingCostHt={supplierShippingCostHt}
                  includeShippingInCost={includeShipping}
                  taxRate={data.taxRules.find((t) => t.id === taxRuleId)?.rate ?? 20}
                  salePriceTtc={salePriceTtc}
                  modules={data.modules}
                  onApplyRecommendedPriceTtc={(newTtc) => {
                    const rate = data.taxRules.find((t) => t.id === taxRuleId)?.rate ?? 20;
                    setSalePriceTtc(newTtc);
                    setSalePriceHt(Number((newTtc / (1 + rate / 100)).toFixed(2)));
                  }}
                />
              </div>

              {/* Transporteurs fournisseur Live API + Sélection transporteurs boutique (Item G) */}
              <div className="md:col-span-2 bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                      <Truck className="w-4 h-4 text-blue-700" />
                      <span>Transporteurs & tarifs fournisseur en direct (API) + Choix transporteurs boutique</span>
                    </h4>
                    <p className="text-[11px] text-slate-500">
                      Cliquez sur un tarif fournisseur pour l’utiliser dans le calcul de marge, et cochez les transporteurs de votre boutique à proposer pour ce produit.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {liveCarriersRio && (
                      <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 border border-emerald-200 rounded text-[10px] font-mono font-semibold">
                        RIO/IOSS actif : {liveCarriersRio}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={fetchLiveSupplierCarriers}
                      disabled={loadingLiveCarriers}
                      className="px-2.5 py-1 bg-white hover:bg-slate-100 border border-slate-300 rounded text-[11px] font-semibold text-slate-700 cursor-pointer"
                    >
                      {loadingLiveCarriers ? 'Interrogation API...' : 'Actualiser tarifs API'}
                    </button>
                  </div>
                </div>

                {liveCarriers.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {liveCarriers.map((lc: any) => {
                      const cost = Number(lc.priceHt || 0);
                      const isSel = Math.abs(Number(supplierShippingCostHt) - cost) < 0.01;
                      return (
                        <button
                          key={lc.id}
                          type="button"
                          onClick={() => setSupplierShippingCostHt(cost)}
                          className={`p-2.5 rounded-md border text-left transition cursor-pointer ${
                            isSel ? 'bg-blue-50 border-blue-500 ring-1 ring-blue-500' : 'bg-white border-slate-200 hover:border-blue-300'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-slate-900 truncate">{lc.carrierName}</span>
                            <span className="font-mono font-bold text-blue-700">{formatEur(cost)} HT</span>
                          </div>
                          <div className="text-[10px] text-slate-500 mt-0.5">
                            {lc.serviceName} · {lc.estimatedDaysMin}-{lc.estimatedDaysMax} j ({lc.warehouseCountry})
                          </div>
                          {lc.matchedShopCarrierName && (
                            <div className="text-[10px] text-emerald-700 font-medium mt-1">
                              Match boutique : {lc.matchedShopCarrierName}
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="pt-2 border-t border-slate-200 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-slate-800">
                      Transporteurs de votre boutique à activer pour ce produit ({selectedShopCarrierIds.length} sélectionné(s)) :
                    </span>
                    {(data.shippingRules || []).length > 0 && (
                      <select
                        value={shippingRuleId ?? ''}
                        onChange={(e) => {
                          const rid = e.target.value ? Number(e.target.value) : null;
                          setShippingRuleId(rid);
                          const rule = (data.shippingRules || []).find((r) => r.id === rid);
                          if (rule) setSelectedShopCarrierIds([...rule.carrierIds]);
                        }}
                        className="px-2 py-1 border border-slate-300 rounded bg-white text-[11px]"
                      >
                        <option value="">Règle de transport (optionnel)</option>
                        {(data.shippingRules || []).map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.name}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {data.carriers.filter((c) => c.isActive).map((c) => {
                      const checked = selectedShopCarrierIds.includes(c.id);
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() =>
                            setSelectedShopCarrierIds((prev) =>
                              prev.includes(c.id) ? prev.filter((id) => id !== c.id) : [...prev, c.id]
                            )
                          }
                          className={`px-2.5 py-1 rounded-md border text-[11px] font-medium cursor-pointer ${
                            checked
                              ? 'bg-blue-700 text-white border-blue-700'
                              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                          }`}
                        >
                          {checked ? '✓ ' : '+ '}
                          {c.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}

          {stepTab === 'media' && (
            <div className="space-y-6 text-xs">
              {/* Photo selector + Studio */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="font-semibold text-slate-900 flex items-center gap-1.5">
                      <ImageIcon className="w-4 h-4 text-blue-700" />
                      Photos à importer ({images.filter((i) => i.selected).length}/{images.length})
                    </h3>
                    <label className="px-2 py-1 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer inline-flex items-center gap-1 font-medium text-slate-700">
                      <Upload className="w-3 h-3" />
                      Fichier
                      <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => handleUploadLocalPhoto(e, 'photo')} />
                    </label>
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      value={newImageUrl}
                      onChange={(e) => setNewImageUrl(e.target.value)}
                      placeholder="Ajouter une URL photo fournisseur..."
                      className="flex-1 px-2.5 py-1.5 border border-slate-300 rounded"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!newImageUrl.trim()) return;
                        const id = `img-${Date.now()}`;
                        setImages((prev) => [...prev, { id, url: newImageUrl.trim(), selected: true, metaTitle: rawTitle || 'Photo' }]);
                        setActiveEditImgId(id);
                        setNewImageUrl('');
                      }}
                      className="px-2.5 py-1.5 bg-blue-700 text-white rounded"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="space-y-2 max-h-96 overflow-y-auto">
                    {images.map((img) => (
                      <div
                        key={img.id}
                        onClick={() => setActiveEditImgId(img.id)}
                        className={`p-2 rounded border flex items-center gap-2.5 cursor-pointer ${
                          activeEditImgId === img.id ? 'border-blue-600 bg-blue-50/40' : 'border-slate-200 bg-white'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={img.selected}
                          onChange={(e) => {
                            e.stopPropagation();
                            setImages((prev) =>
                              prev.map((i) => (i.id === img.id ? { ...i, selected: e.target.checked } : i))
                            );
                          }}
                        />
                        <img
                          src={img.editedUrl || img.url}
                          alt={img.metaTitle}
                          className="w-12 h-12 rounded object-cover border border-slate-200 bg-white shrink-0"
                        />
                        <div className="flex-1 min-w-0">
                          <input
                            value={img.metaTitle}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) =>
                              setImages((prev) =>
                                prev.map((i) => (i.id === img.id ? { ...i, metaTitle: e.target.value } : i))
                              )
                            }
                            placeholder="Meta title photo..."
                            className="w-full px-1.5 py-1 border border-slate-200 rounded text-[11px]"
                          />
                          {img.editedUrl && (
                            <span className="text-[10px] text-emerald-700 font-semibold">Retouchée</span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setImages((prev) => prev.filter((i) => i.id !== img.id));
                          }}
                          className="p-1 text-slate-400 hover:text-red-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Live Canvas Photo Editor */}
                <div className="lg:col-span-8 border border-slate-200 rounded-md p-4 bg-slate-50/50 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-semibold text-slate-900">
                      Studio Retouche Photo à l’import (Fond blanc, Masque logo/texte, Texte & Logo sur zone exacte)
                    </h3>
                    <button
                      type="button"
                      onClick={applyCanvasEditsToImage}
                      className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded font-medium inline-flex items-center gap-1.5"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Appliquer les retouches sur cette photo
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="bg-white border border-slate-200 rounded p-2 flex items-center justify-center">
                      <canvas ref={canvasRef} className="w-full max-w-[320px] h-auto border border-slate-100 rounded" />
                    </div>

                    <div className="space-y-3">
                      {/* Fond blanc */}
                      <div className="p-2.5 bg-white border border-slate-200 rounded space-y-2">
                        <label className="flex items-center gap-2 font-semibold text-slate-800">
                          <input
                            type="checkbox"
                            checked={whiteBgMode}
                            onChange={(e) => setWhiteBgMode(e.target.checked)}
                          />
                          <Layers className="w-3.5 h-3.5 text-blue-700" />
                          Mettre sur fond blanc propre (marge {whiteBgPadding}px)
                        </label>
                        {whiteBgMode && (
                          <input
                            type="range"
                            min={0}
                            max={80}
                            value={whiteBgPadding}
                            onChange={(e) => setWhiteBgPadding(Number(e.target.value))}
                            className="w-full"
                          />
                        )}
                      </div>

                      {/* Masquer texte / logo existant */}
                      <div className="p-2.5 bg-white border border-slate-200 rounded space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-800 flex items-center gap-1.5">
                            <Eraser className="w-3.5 h-3.5 text-amber-600" />
                            Masquer un logo / texte fournisseur ({masks.length})
                          </span>
                          <button
                            type="button"
                            onClick={() => setMasks((prev) => [...prev, { x: 20, y: 20, w: 140, h: 45, color: '#FFFFFF' }])}
                            className="px-2 py-0.5 bg-slate-100 hover:bg-slate-200 rounded text-[11px] font-medium"
                          >
                            + Zone masque
                          </button>
                        </div>
                        {masks.map((m, idx) => (
                          <div key={idx} className="grid grid-cols-5 gap-1 items-center text-[11px]">
                            <input type="number" value={m.x} onChange={(e) => setMasks((p) => p.map((x, i) => i === idx ? { ...x, x: Number(e.target.value) } : x))} placeholder="X" className="px-1 py-1 border rounded font-mono" title="Position X" />
                            <input type="number" value={m.y} onChange={(e) => setMasks((p) => p.map((x, i) => i === idx ? { ...x, y: Number(e.target.value) } : x))} placeholder="Y" className="px-1 py-1 border rounded font-mono" title="Position Y" />
                            <input type="number" value={m.w} onChange={(e) => setMasks((p) => p.map((x, i) => i === idx ? { ...x, w: Number(e.target.value) } : x))} placeholder="Larg" className="px-1 py-1 border rounded font-mono" title="Largeur" />
                            <input type="number" value={m.h} onChange={(e) => setMasks((p) => p.map((x, i) => i === idx ? { ...x, h: Number(e.target.value) } : x))} placeholder="Haut" className="px-1 py-1 border rounded font-mono" title="Hauteur" />
                            <div className="flex items-center gap-1">
                              <input type="color" value={m.color} onChange={(e) => setMasks((p) => p.map((x, i) => i === idx ? { ...x, color: e.target.value } : x))} className="w-5 h-5" />
                              <button type="button" onClick={() => setMasks((p) => p.filter((_, i) => i !== idx))} className="text-red-500">
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>

                      {/* Ajouter un texte */}
                      <div className="p-2.5 bg-white border border-slate-200 rounded space-y-2">
                        <span className="font-semibold text-slate-800 flex items-center gap-1.5">
                          <TypeIcon className="w-3.5 h-3.5 text-blue-700" />
                          Ajouter un texte sur zone exacte
                        </span>
                        <input
                          value={textOverlay.text}
                          onChange={(e) => setTextOverlay({ ...textOverlay, text: e.target.value })}
                          placeholder="Ex: Garantie 2 ans - Expédié de France"
                          className="w-full px-2 py-1 border border-slate-300 rounded"
                        />
                        <div className="grid grid-cols-4 gap-1.5 items-center">
                          <input type="number" value={textOverlay.x} onChange={(e) => setTextOverlay({ ...textOverlay, x: Number(e.target.value) })} className="px-1.5 py-1 border rounded font-mono" title="X (0-500)" />
                          <input type="number" value={textOverlay.y} onChange={(e) => setTextOverlay({ ...textOverlay, y: Number(e.target.value) })} className="px-1.5 py-1 border rounded font-mono" title="Y (0-500)" />
                          <input type="number" value={textOverlay.size} onChange={(e) => setTextOverlay({ ...textOverlay, size: Number(e.target.value) })} className="px-1.5 py-1 border rounded font-mono" title="Taille px" />
                          <input type="color" value={textOverlay.color} onChange={(e) => setTextOverlay({ ...textOverlay, color: e.target.value })} className="w-full h-7 rounded" />
                        </div>
                      </div>

                      {/* Ajouter un logo / image */}
                      <div className="p-2.5 bg-white border border-slate-200 rounded space-y-2">
                        <div className="flex items-center justify-between">
                          <label className="flex items-center gap-2 font-semibold text-slate-800">
                            <input
                              type="checkbox"
                              checked={enableLogoOverlay}
                              onChange={(e) => setEnableLogoOverlay(e.target.checked)}
                            />
                            Incruster notre logo / badge
                          </label>
                          <label className="px-2 py-0.5 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer text-[11px]">
                            Importer logo
                            <input type="file" accept="image/*" className="hidden" onChange={(e) => handleUploadLocalPhoto(e, 'logo')} />
                          </label>
                        </div>
                        {enableLogoOverlay && (
                          <div className="grid grid-cols-4 gap-1.5">
                            <input type="number" value={logoOverlay.x} onChange={(e) => setLogoOverlay({ ...logoOverlay, x: Number(e.target.value) })} className="px-1.5 py-1 border rounded font-mono" title="X" />
                            <input type="number" value={logoOverlay.y} onChange={(e) => setLogoOverlay({ ...logoOverlay, y: Number(e.target.value) })} className="px-1.5 py-1 border rounded font-mono" title="Y" />
                            <input type="number" value={logoOverlay.width} onChange={(e) => setLogoOverlay({ ...logoOverlay, width: Number(e.target.value) })} className="px-1.5 py-1 border rounded font-mono" title="Largeur px" />
                            <input type="number" step="0.1" min="0.1" max="1" value={logoOverlay.opacity} onChange={(e) => setLogoOverlay({ ...logoOverlay, opacity: Number(e.target.value) })} className="px-1.5 py-1 border rounded font-mono" title="Opacité" />
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Vidéo fournisseur téléchargée sur notre serveur */}
              <div className="border border-slate-200 rounded-md p-4 space-y-3">
                <h3 className="font-semibold text-slate-900 flex items-center gap-1.5">
                  <Video className="w-4 h-4 text-blue-700" />
                  Vidéos du produit (téléchargement sur notre serveur ou lien direct)
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-12 gap-2">
                  <input
                    value={videoTitleInput}
                    onChange={(e) => setVideoTitleInput(e.target.value)}
                    placeholder="Titre de la vidéo"
                    className="md:col-span-3 px-2.5 py-2 border border-slate-300 rounded"
                  />
                  <input
                    value={videoUrlInput}
                    onChange={(e) => setVideoUrlInput(e.target.value)}
                    placeholder="URL directe MP4/WebM du fournisseur ou lien YouTube..."
                    className="md:col-span-5 px-2.5 py-2 border border-slate-300 rounded"
                  />
                  <button
                    type="button"
                    disabled={downloadingVideo || !videoUrlInput.trim()}
                    onClick={handleDownloadSupplierVideo}
                    className="md:col-span-2 px-3 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded font-medium inline-flex items-center justify-center gap-1 disabled:opacity-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {downloadingVideo ? 'Téléch...' : 'Héberger'}
                  </button>
                  <button
                    type="button"
                    disabled={!videoUrlInput.trim()}
                    onClick={() => {
                      const isYt = /youtube\.com|youtu\.be/i.test(videoUrlInput);
                      setVideos((prev) => [
                        ...prev,
                        {
                          title: videoTitleInput || 'Vidéo produit',
                          url: videoUrlInput.trim(),
                          sourceType: isYt ? 'youtube' : 'url',
                          posterUrl: '',
                          position: prev.length + 1,
                        },
                      ]);
                      setVideoUrlInput('');
                    }}
                    className="md:col-span-2 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded font-medium"
                  >
                    + Lien direct
                  </button>
                </div>
                {videos.length > 0 && (
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded">
                    {videos.map((v, idx) => (
                      <div key={idx} className="px-3 py-2 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-medium text-slate-900">{v.title}</p>
                          <p className="text-[11px] font-mono text-slate-500 truncate">
                            [{v.sourceType === 'server_file' ? 'Hébergé sur notre serveur' : v.sourceType}] {v.url}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setVideos((prev) => prev.filter((_, i) => i !== idx))}
                          className="text-slate-400 hover:text-red-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {stepTab === 'stock' && (
            <div className="space-y-5 text-xs">
              {/* Multi-warehouse supplier stocks with country flags */}
              <div className="border border-slate-200 rounded-md p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold text-slate-900 flex items-center gap-1.5">
                    <Warehouse className="w-4 h-4 text-blue-700" />
                    Stocks entrepôts fournisseur (avec pays & drapeaux) — Total virtuel : {totalSupplierVirtualStock} u.
                  </h3>
                  <button
                    type="button"
                    onClick={() =>
                      setWarehouses((prev) => [
                        ...prev,
                        { countryCode: 'ES', label: 'Entrepôt Espagne (ES)', stock: 10, leadTimeDays: 3 },
                      ])
                    }
                    className="px-2.5 py-1 bg-blue-50 text-blue-700 hover:bg-blue-100 rounded font-medium inline-flex items-center gap-1"
                  >
                    <Plus className="w-3 h-3" />
                    Ajouter un entrepôt
                  </button>
                </div>
                <div className="space-y-2">
                  {warehouses.map((w, idx) => (
                    <div key={idx} className="grid grid-cols-12 gap-2 items-center bg-slate-50 p-2 rounded border border-slate-200">
                      <select
                        value={w.countryCode}
                        onChange={(e) =>
                          setWarehouses((prev) => prev.map((x, i) => (i === idx ? { ...x, countryCode: e.target.value } : x)))
                        }
                        className="col-span-3 px-2 py-1.5 bg-white border border-slate-300 rounded"
                      >
                        {Object.entries(WAREHOUSE_FLAGS).map(([code, flag]) => (
                          <option key={code} value={code}>
                            {flag} {code}
                          </option>
                        ))}
                      </select>
                      <input
                        value={w.label}
                        onChange={(e) =>
                          setWarehouses((prev) => prev.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x)))
                        }
                        placeholder="Nom entrepôt"
                        className="col-span-4 px-2 py-1.5 bg-white border border-slate-300 rounded"
                      />
                      <input
                        type="number"
                        min={0}
                        value={w.stock}
                        onChange={(e) =>
                          setWarehouses((prev) => prev.map((x, i) => (i === idx ? { ...x, stock: Number(e.target.value || 0) } : x)))
                        }
                        className="col-span-2 px-2 py-1.5 bg-white border border-slate-300 rounded font-mono"
                        title="Stock disponible"
                      />
                      <input
                        type="number"
                        min={0}
                        value={w.leadTimeDays}
                        onChange={(e) =>
                          setWarehouses((prev) => prev.map((x, i) => (i === idx ? { ...x, leadTimeDays: Number(e.target.value || 0) } : x)))
                        }
                        className="col-span-2 px-2 py-1.5 bg-white border border-slate-300 rounded font-mono"
                        title="Délai (jours)"
                      />
                      <button
                        type="button"
                        onClick={() => setWarehouses((prev) => prev.filter((_, i) => i !== idx))}
                        className="col-span-1 text-slate-400 hover:text-red-600 flex justify-center"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Depot stock & shelf location + auto-activation rule */}
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3 p-4 border border-slate-200 rounded-md">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Stock réel notre dépôt</label>
                  <input
                    type="number"
                    min={0}
                    value={internalStock}
                    onChange={(e) => setInternalStock(Number(e.target.value || 0))}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Emplacement dépôt (Rayon / Étagère)</label>
                  <input
                    value={depotLocation}
                    onChange={(e) => setDepotLocation(e.target.value)}
                    placeholder="Ex: Allée A - Étagère 3 - Bac 12"
                    className="w-full px-2.5 py-2 border border-slate-300 rounded"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Stock tampon fournisseur</label>
                  <input
                    type="number"
                    min={0}
                    value={bufferStock}
                    onChange={(e) => setBufferStock(Number(e.target.value || 0))}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Activation automatique selon stock</label>
                  <select
                    value={stockActivationMode}
                    onChange={(e) => setStockActivationMode(e.target.value as any)}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded"
                  >
                    <option value="manual">Manuel (contrôle libre)</option>
                    <option value="internal_only">Selon stock réel dépôt uniquement</option>
                    <option value="virtual_only">Selon stock virtuel fournisseur</option>
                    <option value="internal_or_virtual">Selon stock réel OU fournisseur</option>
                  </select>
                </div>
              </div>

              {/* Variants if enabled */}
              {hasVariants && (
                <div className="border border-slate-200 rounded-md p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="font-semibold text-slate-900">Déclinaisons à importer ({variants.length})</h3>
                    <button
                      type="button"
                      onClick={() =>
                        setVariants((prev) => [
                          ...prev,
                          {
                            sku: `${supplierSku}-V${prev.length + 1}`,
                            ean13: '',
                            label: `Variante ${prev.length + 1}`,
                            attributes: { Couleur: 'Noir' },
                            purchasePriceHt,
                            supplierShippingCostHt,
                            salePriceHt,
                            salePriceTtc,
                            internalStock: 0,
                            virtualStock: 20,
                            bufferStock,
                            stockActivationMode,
                            weightKg: 0.3,
                            isDefault: prev.length === 0,
                            isActive: true,
                          },
                        ])
                      }
                      className="px-2.5 py-1 bg-blue-700 text-white rounded font-medium inline-flex items-center gap-1"
                    >
                      <Plus className="w-3 h-3" />
                      Ajouter une déclinaison
                    </button>
                  </div>
                  {(data.attributeGroups || []).filter((g) => g.isActive && (g.values || []).length > 0).length > 0 && (
                    <div className="flex flex-wrap gap-1 p-2 bg-blue-50/70 border border-blue-200 rounded text-[11px]">
                      <span className="font-semibold text-blue-900 mr-1">Attributs :</span>
                      {(data.attributeGroups || [])
                        .filter((g) => g.isActive)
                        .flatMap((g) =>
                          (g.values || [])
                            .filter((v) => v.isActive)
                            .slice(0, 6)
                            .map((val) => (
                              <button
                                key={val.id}
                                type="button"
                                onClick={() =>
                                  setVariants((prev) => [
                                    ...prev,
                                    {
                                      sku: `IMP-${val.name.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 5) || prev.length + 1}`,
                                      ean13: '',
                                      label: `${g.name} : ${val.name}`,
                                      attributes: { [g.name]: val.name },
                                      purchasePriceHt,
                                      supplierShippingCostHt,
                                      salePriceHt,
                                      salePriceTtc,
                                      internalStock: 0,
                                      virtualStock: 20,
                                      bufferStock,
                                      stockActivationMode,
                                      weightKg: 0.3,
                                      isDefault: prev.length === 0,
                                      isActive: true,
                                    },
                                  ])
                                }
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-white border border-blue-200 rounded hover:border-blue-500"
                              >
                                {val.colorHex && <span className="w-2 h-2 rounded-full" style={{ backgroundColor: val.colorHex }} />}
                                {val.name}
                              </button>
                            ))
                        )}
                    </div>
                  )}
                  {variants.map((v, idx) => (
                    <div key={idx} className="p-2 bg-slate-50 border border-slate-200 rounded space-y-1.5">
                      <div className="grid grid-cols-12 gap-2 items-center">
                        <input value={v.label} onChange={(e) => setVariants((p) => p.map((x, i) => i === idx ? { ...x, label: e.target.value } : x))} placeholder="Libellé" className="col-span-3 px-2 py-1.5 bg-white border border-slate-300 rounded" />
                        <input value={v.sku} onChange={(e) => setVariants((p) => p.map((x, i) => i === idx ? { ...x, sku: e.target.value } : x))} placeholder="SKU boutique" className="col-span-2 px-2 py-1.5 bg-white border border-slate-300 rounded font-mono font-bold" />
                        <input type="number" step="0.01" value={v.salePriceTtc} onChange={(e) => setVariants((p) => p.map((x, i) => i === idx ? { ...x, salePriceTtc: Number(e.target.value), salePriceHt: Number((Number(e.target.value) / 1.2).toFixed(2)) } : x))} className="col-span-2 px-2 py-1.5 bg-white border border-slate-300 rounded font-mono" title="Prix TTC" />
                        <input type="number" value={v.virtualStock} onChange={(e) => setVariants((p) => p.map((x, i) => i === idx ? { ...x, virtualStock: Number(e.target.value) } : x))} className="col-span-2 px-2 py-1.5 bg-white border border-slate-300 rounded font-mono" title="Stock fournisseur" />
                        <select value={v.stockActivationMode} onChange={(e) => setVariants((p) => p.map((x, i) => i === idx ? { ...x, stockActivationMode: e.target.value as any } : x))} className="col-span-2 px-1.5 py-1.5 bg-white border border-slate-300 rounded text-[11px]">
                          <option value="manual">Manuel</option>
                          <option value="internal_only">Stock réel</option>
                          <option value="virtual_only">Stock fourn.</option>
                          <option value="internal_or_virtual">Réel ou fourn.</option>
                        </select>
                        <button type="button" onClick={() => setVariants((p) => p.filter((_, i) => i !== idx))} className="col-span-1 text-red-500 flex justify-center">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="grid grid-cols-12 gap-2 items-center">
                        <span className="col-span-3 text-[9px] text-slate-500 text-right pr-1">Fourn. (interne) :</span>
                        {canEditSupSku ? (
                          <input value={v.supplierSku || ''} onChange={(e) => setVariants((p) => p.map((x, i) => i === idx ? { ...x, supplierSku: e.target.value } : x))} placeholder="SKU Fourn." className="col-span-3 px-2 py-0.5 bg-slate-200/80 border border-slate-300 text-slate-700 rounded font-mono text-[10px]" />
                        ) : (
                          <div title="SKU fournisseur verrouillé en lecture seule" className="col-span-3 px-2 py-0.5 bg-slate-200/90 border border-slate-300 text-slate-700 rounded font-mono text-[10px] flex items-center justify-between gap-1 cursor-not-allowed">
                            <span className="truncate">{v.supplierSku || '—'}</span>
                            <Lock className="w-2.5 h-2.5 text-slate-400 shrink-0" />
                          </div>
                        )}
                        {canEditSupEan ? (
                          <input value={v.supplierEan13 || ''} onChange={(e) => setVariants((p) => p.map((x, i) => i === idx ? { ...x, supplierEan13: e.target.value } : x))} placeholder="EAN Fourn." className="col-span-3 px-2 py-0.5 bg-slate-200/80 border border-slate-300 text-slate-700 rounded font-mono text-[10px]" />
                        ) : (
                          <div title="EAN fournisseur verrouillé en lecture seule" className="col-span-3 px-2 py-0.5 bg-slate-200/90 border border-slate-300 text-slate-700 rounded font-mono text-[10px] flex items-center justify-between gap-1 cursor-not-allowed">
                            <span className="truncate">{v.supplierEan13 || '—'}</span>
                            <Lock className="w-2.5 h-2.5 text-slate-400 shrink-0" />
                          </div>
                        )}
                        {canEditSupMpn ? (
                          <input value={v.supplierMpn || ''} onChange={(e) => setVariants((p) => p.map((x, i) => i === idx ? { ...x, supplierMpn: e.target.value } : x))} placeholder="MPN Fourn." className="col-span-3 px-2 py-0.5 bg-slate-200/80 border border-slate-300 text-slate-700 rounded font-mono text-[10px]" />
                        ) : (
                          <div title="MPN fournisseur verrouillé en lecture seule" className="col-span-3 px-2 py-0.5 bg-slate-200/90 border border-slate-300 text-slate-700 rounded font-mono text-[10px] flex items-center justify-between gap-1 cursor-not-allowed">
                            <span className="truncate">{v.supplierMpn || '—'}</span>
                            <Lock className="w-2.5 h-2.5 text-slate-400 shrink-0" />
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {stepTab === 'seo' && (
            <div className="space-y-4 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                {data.languages.filter((l) => l.isActive).map((lang) => (
                  <button
                    key={lang.isoCode}
                    type="button"
                    onClick={() => setActiveLang(lang.isoCode)}
                    className={`px-3 py-1.5 rounded border font-medium ${
                      activeLang === lang.isoCode
                        ? 'bg-blue-700 text-white border-blue-700'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {lang.isoCode.toUpperCase()} — {lang.name}
                  </button>
                ))}
              </div>
              {(() => {
                const tr = translations[activeLang] || {
                  name: activeLang === 'fr' ? rawTitle : '',
                  shortDescription: activeLang === 'fr' ? shortDescription : '',
                  description: activeLang === 'fr' ? rawDescription : '',
                  metaTitle: '',
                  metaDescription: '',
                  slug: '',
                };
                const setTr = (patch: Record<string, string>) =>
                  setTranslations((prev) => ({ ...prev, [activeLang]: { ...tr, ...patch } }));
                return (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 p-4 border border-slate-200 rounded-md">
                    <div className="md:col-span-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                        <label className="block font-medium text-slate-700">Nom produit ({activeLang.toUpperCase()})</label>
                        <SeoCounterBadge
                          length={(tr.name || '').length}
                          max={GOOGLE_PRODUCT_TITLE_MAX}
                          label={`max ${GOOGLE_PRODUCT_TITLE_MAX} car. Google (et ${PRESTASHOP_PRODUCT_TITLE_MAX} Prestashop)`}
                        />
                      </div>
                      <input
                        value={tr.name}
                        onChange={(e) => setTr({ name: e.target.value })}
                        className={getSeoInputClasses((tr.name || '').length, GOOGLE_PRODUCT_TITLE_MAX, 'w-full px-3 py-2 border rounded transition-colors')}
                      />
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                        <label className="block font-medium text-slate-700">Balise Meta Title</label>
                        <SeoCounterBadge
                          length={(tr.metaTitle || '').length}
                          max={GOOGLE_META_TITLE_MAX}
                          label={`max ${GOOGLE_META_TITLE_MAX} car. Google`}
                        />
                      </div>
                      <input
                        value={tr.metaTitle}
                        onChange={(e) => setTr({ metaTitle: e.target.value })}
                        className={getSeoInputClasses((tr.metaTitle || '').length, GOOGLE_META_TITLE_MAX, 'w-full px-3 py-2 border rounded transition-colors')}
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">Slug URL</label>
                      <input value={tr.slug} onChange={(e) => setTr({ slug: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded font-mono" />
                    </div>
                    <div className="md:col-span-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                        <label className="block font-medium text-slate-700">Meta Description</label>
                        <SeoCounterBadge
                          length={stripMetaSpecialChars(tr.metaDescription || '').trim().length}
                          max={GOOGLE_META_DESC_MAX}
                          label={`max ${GOOGLE_META_DESC_MAX} car. Google`}
                        />
                      </div>
                      <input
                        value={stripMetaSpecialChars(tr.metaDescription || '')}
                        onChange={(e) => setTr({ metaDescription: stripMetaSpecialChars(e.target.value) })}
                        className={getSeoInputClasses(stripMetaSpecialChars(tr.metaDescription || '').trim().length, GOOGLE_META_DESC_MAX, 'w-full px-3 py-2 border rounded transition-colors')}
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className="block font-medium text-slate-700 mb-1">Résumé</label>
                      <RichHtmlEditor
                        value={tr.shortDescription}
                        onChange={(html) => setTr({ shortDescription: html })}
                        minHeightPx={110}
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className="block font-medium text-slate-700 mb-1">Description complète</label>
                      <RichHtmlEditor
                        value={tr.description}
                        onChange={(html) => setTr({ description: html })}
                        minHeightPx={180}
                      />
                    </div>
                  </div>
                );
              })()}
            </div>
          )}
        </div>

        {/* Footer actions */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs text-slate-500">
            Prix TTC prêt : <span className="font-mono font-bold text-slate-900">{formatEur(salePriceTtc)}</span> · Stock fournisseur :{' '}
            <span className="font-mono font-semibold text-slate-900">{totalSupplierVirtualStock} u.</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={saving || workbenchHasBlockingConflict}
              onClick={() => saveAsDraft(false)}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              Enregistrer en brouillon (à reprendre)
            </button>
            <button
              type="button"
              disabled={saving || workbenchHasBlockingConflict}
              onClick={() => saveAsDraft(true)}
              className="px-3.5 py-2 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded disabled:opacity-50"
            >
              Importer et mettre inactif (dans catalogue)
            </button>
            <button
              type="button"
              disabled={saving || workbenchHasBlockingConflict}
              onClick={() => publishProduct(false)}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              {workbenchSkuDuplicate.hasDuplicate
                ? DUPLICATE_SKU_BLOCK_MESSAGE
                : workbenchHasBlockingConflict
                  ? 'Import bloqué (doublon / liste noire)'
                  : saving
                    ? 'Import en cours...'
                    : 'Importer définitivement'}
            </button>
          </div>
        </div>
      </div>

      {/* Modale Aide IA Descriptions (Web, Amazon FR, Cdiscount, TikTok Shop…) */}
      {aiDescModalOpen && (
        <div className="fixed inset-0 z-[60] bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg max-w-3xl w-full max-h-[88vh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-5 py-3.5 bg-violet-50 border-b border-violet-200 flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-violet-950 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-violet-700" />
                  <span>Aide IA Descriptions — Recherche Web, Amazon FR, Cdiscount, TikTok Shop</span>
                </h3>
                <p className="text-[11px] text-violet-800/80">
                  L’IA analyse les fiches concurrentes en ligne et rédige une fiche 100% originale prête à insérer.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAiDescModalOpen(false)}
                className="p-1.5 text-slate-500 hover:text-slate-800 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
              {aiDescLoading ? (
                <div className="py-12 text-center space-y-2 text-slate-600">
                  <Sparkles className="w-7 h-7 text-violet-600 mx-auto animate-pulse" />
                  <div className="font-semibold">Recherche en direct sur le web & marketplaces françaises...</div>
                  <div className="text-[11px] text-slate-400">Analyse des arguments clés, bénéfices clients et fiches similaires</div>
                </div>
              ) : aiDescResult ? (
                <>
                  {aiDescResult.marketInsights && (
                    <div className="p-3 rounded-md bg-blue-50 border border-blue-200 text-blue-950">
                      <span className="font-bold">Analyse marché (Amazon / Cdiscount / TikTok) : </span>
                      <span>{aiDescResult.marketInsights}</span>
                    </div>
                  )}

                  {aiDescResult.suggestedTitle && (
                    <div className="p-3 rounded-md border border-slate-200 bg-slate-50 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-800">Titre optimisé proposé</span>
                        <button
                          type="button"
                          onClick={() => {
                            setRawTitle(aiDescResult.suggestedTitle);
                            notify('Titre optimisé inséré.');
                          }}
                          className="px-2.5 py-1 bg-white hover:bg-violet-50 border border-violet-300 text-violet-800 font-semibold rounded cursor-pointer"
                        >
                          Insérer le titre
                        </button>
                      </div>
                      <p className="text-slate-900 font-medium">{aiDescResult.suggestedTitle}</p>
                    </div>
                  )}

                  <div className="p-3 rounded-md border border-slate-200 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-800">Résumé court accrocheur (HTML propre)</span>
                      <button
                        type="button"
                        onClick={() => {
                          setShortDescription(cleanSupplierTextToHtml(aiDescResult.shortDescription));
                          notify('Résumé court inséré dans l’éditeur HTML.');
                        }}
                        className="px-2.5 py-1 bg-white hover:bg-violet-50 border border-violet-300 text-violet-800 font-semibold rounded cursor-pointer"
                      >
                        Insérer le résumé
                      </button>
                    </div>
                    <SafeRichHtmlDisplay
                      html={aiDescResult.shortDescription}
                      className="text-slate-700 leading-relaxed prose prose-sm max-w-none"
                    />
                  </div>

                  {aiDescResult.bulletPoints?.length > 0 && (
                    <div className="p-3 rounded-md border border-slate-200 bg-emerald-50/40 space-y-1.5">
                      <span className="font-bold text-slate-800">Points forts commerciaux détectés</span>
                      <ul className="list-disc pl-5 space-y-1 text-slate-700">
                        {aiDescResult.bulletPoints.map((bp, i) => (
                          <li key={i}>{bp}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div className="p-3 rounded-md border border-slate-200 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-800">Description complète originale (HTML structuré)</span>
                      <button
                        type="button"
                        onClick={() => {
                          setRawDescription(cleanSupplierTextToHtml(aiDescResult.longDescription));
                          notify('Description complète insérée dans l’éditeur HTML.');
                        }}
                        className="px-2.5 py-1 bg-white hover:bg-violet-50 border border-violet-300 text-violet-800 font-semibold rounded cursor-pointer"
                      >
                        Insérer la description complète
                      </button>
                    </div>
                    <SafeRichHtmlDisplay
                      html={aiDescResult.longDescription}
                      className="text-slate-700 leading-relaxed prose prose-sm max-w-none"
                    />
                  </div>

                  {aiDescResult.sources?.length > 0 && (
                    <div className="pt-2 border-t border-slate-200 space-y-1.5">
                      <div className="font-bold text-slate-700">Sources consultées sur le web :</div>
                      <div className="flex flex-wrap gap-2">
                        {aiDescResult.sources.map((src, idx) =>
                          /^https?:\/\//i.test(src.url) ? (
                            <a
                              key={idx}
                              href={src.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-100 hover:bg-blue-50 text-blue-700 border border-slate-200 text-[11px]"
                            >
                              <ExternalLink className="w-3 h-3" />
                              <span className="truncate max-w-[220px]">{src.title || src.url}</span>
                            </a>
                          ) : null
                        )}
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div className="py-8 text-center text-slate-500">Aucun résultat disponible.</div>
              )}
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleResearchAiDescriptions}
                disabled={aiDescLoading}
                className="px-3 py-1.5 bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-semibold rounded cursor-pointer"
              >
                Relancer l’analyse
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setAiDescModalOpen(false)}
                  className="px-3 py-1.5 border border-slate-300 bg-white text-slate-700 text-xs font-medium rounded cursor-pointer"
                >
                  Fermer
                </button>
                {aiDescResult && (
                  <button
                    type="button"
                    onClick={() => {
                      if (aiDescResult.suggestedTitle) setRawTitle(aiDescResult.suggestedTitle);
                      if (aiDescResult.shortDescription) setShortDescription(cleanSupplierTextToHtml(aiDescResult.shortDescription));
                      if (aiDescResult.longDescription) setRawDescription(cleanSupplierTextToHtml(aiDescResult.longDescription));
                      setAiDescModalOpen(false);
                      notify('Titre, résumé court et description complète HTML insérés dans votre fiche !');
                    }}
                    className="px-4 py-1.5 bg-violet-700 hover:bg-violet-800 text-white text-xs font-semibold rounded cursor-pointer"
                  >
                    Tout insérer dans la fiche
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      <ManualStudioModal
        open={manualStudioOpen}
        onClose={() => setManualStudioOpen(false)}
        existingManual={draftManual}
        importDraftId={initialDraft?.id ?? null}
        productName={rawTitle || supplierSku || 'Produit fournisseur'}
        productDescription={rawDescription}
        languages={data.languages}
        orderStatuses={data.orderStatuses}
        company={data.company}
        onSaved={(m) => {
          setDraftManual(m);
          onRefresh();
        }}
        onToast={(msg, type) => notify(msg, type === 'error' ? 'error' : 'success')}
      />

      <SupplierMediaDetectionModal
        open={mediaDetectModalOpen}
        productName={rawTitle || supplierSku || supplier.name}
        items={detectedSupplierMedia}
        onClose={() => setMediaDetectModalOpen(false)}
        onConfirmItem={handleConfirmDetectedSupplierMedia}
        onIgnoreItem={(item) => setDismissedMediaUrls((prev) => [...prev, item.url])}
      />
    </div>
  );
}
