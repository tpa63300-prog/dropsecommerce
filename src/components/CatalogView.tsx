import React, { useState, useEffect, useMemo, useDeferredValue, useRef } from 'react';
import { AdminPaginationBar } from './AdminPaginationBar.tsx';
import { AdminStickyActionBar } from './AdminStickyActionBar.tsx';
import { AttachedSubTabsHost } from './AttachedSubTabsHost.tsx';
import { CustomTabContentPanel } from './CustomTabContentPanel.tsx';
import { buildUnifiedMenuTabs, getTabButtonPresentation } from '../lib/adminMenus.ts';
import { getAttachedTabModules } from '../lib/modulePlacement.ts';
import {
  BootstrapData,
  Product,
  ProductImage,
  ProductVideo,
  ProductPackItem,
  ProductVariant,
  ProductSupplierLink,
  ProductFeatureAssignment,
  SupplierWarehouseStock,
  MarketplaceStockEntry,
  Supplier,
  SupplierImportDraft,
  Category,
  Brand,
  MarginRule,
  ProductManual,
  WAREHOUSE_FLAGS,
  formatEur,
} from '../types/erp.ts';
import { apiFetch } from '../lib/api.ts';
import { getActiveDropshipSuppliers } from '../lib/activeSuppliers.ts';
import {
  getMarketplaceVisualMeta,
  getAllSelectableMarketplaces,
  sumMarketplaceStock,
} from '../lib/marketplaceMeta.ts';
import { RichHtmlEditor } from './RichHtmlEditor.tsx';
import {
  Plus,
  Search,
  Sparkles,
  Trash2,
  Edit3,
  Image as ImageIcon,
  Video,
  Download,
  Save,
  X,
  Calculator,
  Truck,
  Check,
  Package,
  Layers,
  CheckCircle2,
  Ban,
  Upload,
  BookOpen,
  ShieldCheck,
  Tag,
  Clock,
  Store,
  FileEdit,
  ArrowRight,
  Globe,
  ExternalLink,
  Barcode,
  Film,
  Play,
  SlidersHorizontal,
  FileText,
  AlertTriangle,
  FolderTree,
  Eye,
  RotateCcw,
  Lock,
} from 'lucide-react';
import {
  canEditSupplierIdentifier,
  getSupplierIdentifiersPolicyFromAdminUi,
} from '../lib/supplierIdentifiersPolicy.ts';
import type { DeleteRequest } from './ConfirmDeleteModal.tsx';
import { SearchableSelect } from './SearchableSelect.tsx';
import { ListColumnsConfigModal } from './ListColumnsConfigModal.tsx';
import { SortableTh, useTableSort } from './SortableTableHeader.tsx';
import { BulkSupplierImportModal } from './BulkSupplierImportModal.tsx';
import { resolveListColumns, type AdminListKey } from '../lib/listColumns.ts';
import { CentralDraftsView } from './CentralDraftsView.tsx';
import { formatDualEurUsd } from '../lib/currency.ts';
import type { ProductSupplierDoc } from '../types/erp.ts';
import { ManualStudioModal } from './ManualStudioModal.tsx';
import { SupplierImportWorkbench } from './SupplierImportWorkbench.tsx';
import { SupplierWebClipperPanel } from './SupplierWebClipperPanel.tsx';
import { ExternalScraperPanel } from './ExternalScraperPanel.tsx';
import { CombinationsManagerView } from './CombinationsManagerView.tsx';
import { ProductTransportTab } from './ProductTransportTab.tsx';
import { downloadProductManualPdf } from '../lib/pdfGenerator.ts';
import { VideoPreviewModal, type PreviewableVideo } from './VideoPreviewModal.tsx';
import {
  detectSupplierManualsAndVideos,
  type DetectedSupplierMediaItem,
} from '../lib/supplierMediaDetector.ts';
import { SupplierMediaDetectionModal } from './SupplierMediaDetectionModal.tsx';
import {
  DUPLICATE_SKU_BLOCK_MESSAGE,
  findCatalogSkuDuplicate,
  findBatchSkuDuplicates,
  findCatalogEanDuplicate,
  findCatalogMpnDuplicate,
  findCatalogSupplierIdentifierDuplicate,
  evaluateSupplierImportBlockRules,
  extractSupplierBlacklistConfig,
  type SingleApiImportOptions,
} from '../lib/skuDuplicateCheck.ts';
import type { SupplierHubConfig, SupplierCreationRule } from '../lib/supplierRules.ts';
import {
  HighlightText,
  matchesSearchTokens,
  getMatchedSnippet,
} from './HighlightText.tsx';
import { ProductIdentifiersStack } from './ProductIdentifiersStack.tsx';
import {
  normalizeProductRequiredFieldsConfig,
  resolveProductCategoryClassification,
  validateProductRequiredFields,
  type ProductRequiredFieldKey,
} from '../lib/productRequiredFields.ts';

interface CatalogViewProps {
  data: BootstrapData;
  forcedTab?: CatalogTab;
  externalTabId?: string | null;
  initialEditProductId?: number | null;
  onClearInitialEditProduct?: () => void;
  initialWorkbench?: { supplier: Supplier; draft: SupplierImportDraft | null } | null;
  onClearInitialWorkbench?: () => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  requestDelete: (req: DeleteRequest) => void;
  canWrite: boolean;
  canDelete: boolean;
  onOpenVideoStudio?: (projectId?: number, productId?: number) => void;
  onOpenExternalScraping?: () => void;
}

export type CatalogTab =
  | 'products'
  | 'all_drafts'
  | 'categories'
  | 'combinations'
  | 'supplier_drafts'
  | 'manual_drafts'
  | 'margin_rules'
  | 'delivery_badges'
  | 'manuals';

function ProductThumb({ url, alt }: { url?: string; alt: string }) {
  const [failed, setFailed] = useState(false);
  if (!url || failed) {
    return (
      <div className="w-11 h-11 rounded bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 shrink-0">
        <Package className="w-5 h-5" />
      </div>
    );
  }
  return (
    <img
      src={url}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="w-11 h-11 rounded object-cover border border-slate-200 shrink-0 bg-slate-50"
    />
  );
}

export const CatalogView: React.FC<CatalogViewProps> = ({
  data,
  forcedTab,
  externalTabId,
  initialEditProductId,
  onClearInitialEditProduct,
  initialWorkbench,
  onClearInitialWorkbench,
  onRefresh,
  onToast,
  requestDelete,
  canWrite,
  canDelete,
  onOpenVideoStudio,
  onOpenExternalScraping,
}) => {
  const [internalTab, setInternalTab] = useState<CatalogTab>(forcedTab || 'products');
  const [inlineExtraTabId, setInlineExtraTabId] = useState<string | null>(null);
  const activeTab: CatalogTab = forcedTab || internalTab;
  const setActiveTab = (t: CatalogTab) => {
    setInlineExtraTabId(null);
    setInternalTab(t);
  };

  useEffect(() => {
    if (forcedTab || !externalTabId) return;
    if (
      externalTabId === 'products' ||
      externalTabId === 'all_drafts' ||
      externalTabId === 'categories' ||
      externalTabId === 'combinations'
    ) {
      setInlineExtraTabId(null);
      setInternalTab(externalTabId);
    } else {
      setInlineExtraTabId(externalTabId);
    }
  }, [forcedTab, externalTabId]);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<
    | 'all'
    | 'active'
    | 'inactive'
    | 'marketplace_stock'
    | 'online_offline_manuals'
    | 'has_active_videos'
    | 'has_active_manuals'
    | 'unlinked_active_videos'
    | 'unlinked_active_manuals'
  >('all');
  const [supplierFilter, setSupplierFilter] = useState<string>('all');
  const [completenessFilter, setCompletenessFilter] = useState<
    | 'all'
    | 'ready'
    | 'missing_photo'
    | 'missing_ean'
    | 'missing_price'
    | 'missing_category'
    | 'missing_supplier'
    | 'missing_mpn'
  >('all');
  const [dateFilter, setDateFilter] = useState<'all' | 'today' | '7d' | '30d'>('all');
  const [previewVideoModal, setPreviewVideoModal] = useState<PreviewableVideo | null>(null);
  const [columnsModalListKey, setColumnsModalListKey] = useState<AdminListKey | null>(null);
  const [bulkImportOpen, setBulkImportOpen] = useState(false);
  const [draftSupplierFilter, setDraftSupplierFilter] = useState<string>('all');
  const [draftSearch, setDraftSearch] = useState('');
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [isCreatingProduct, setIsCreatingProduct] = useState(false);
  const [createInitialPack, setCreateInitialPack] = useState(false);
  const [incomingByProduct, setIncomingByProduct] = useState<
    Record<
      string,
      {
        productId: number;
        totalIncomingQty: number;
        byVariantId: Record<string, number>;
        orders: Array<{
          restockOrderId: number;
          orderNumber: string;
          supplierName: string;
          status: string;
          statusLabel: string;
          orderedAt: string | null;
          expectedDeliveryAt: string | null;
          variantId: number | null;
          variantLabel: string;
          quantityIncoming: number;
        }>;
      }
    >
  >({});

  useEffect(() => {
    let active = true;
    apiFetch<{ byProduct: typeof incomingByProduct }>('/api/supplier-restock/incoming-summary')
      .then((res) => {
        if (active && res?.byProduct) setIncomingByProduct(res.byProduct);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [data.products.length]);

  // Éditeur de masse avancé (Point 8 — actions SQL groupées sur sélection multi-produits)
  const [selectedProductIds, setSelectedProductIds] = useState<number[]>([]);
  const [bulkActionType, setBulkActionType] = useState<
    | 'activate'
    | 'deactivate'
    | 'set_category'
    | 'set_brand'
    | 'set_supplier'
    | 'set_feature'
    | 'adjust_price_pct'
    | 'adjust_price_eur'
    | 'apply_margin_pct'
    | 'set_buffer_stock'
    | 'enqueue_ai_seo'
  >('adjust_price_pct');
  const [bulkActionValue, setBulkActionValue] = useState<string>('5');
  const [bulkFeatureId, setBulkFeatureId] = useState<string>('');
  const [bulkFeatureValueId, setBulkFeatureValueId] = useState<string>('');
  const [bulkFeatureCustomValue, setBulkFeatureCustomValue] = useState<string>('');
  const [bulkBusy, setBulkBusy] = useState(false);

  const toggleSelectProduct = (id: number) => {
    setSelectedProductIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleApplyBulkAction = async () => {
    if (selectedProductIds.length === 0) return;
    if (bulkActionType === 'set_feature' && !bulkFeatureId) {
      onToast('Veuillez choisir une caractéristique à appliquer.', 'error');
      return;
    }
    setBulkBusy(true);
    try {
      const payload: Record<string, any> = {
        productIds: selectedProductIds,
        action: bulkActionType,
      };
      if (bulkActionType === 'set_category' || bulkActionType === 'set_brand' || bulkActionType === 'set_supplier') {
        payload.value = Number(bulkActionValue);
      } else if (bulkActionType === 'set_feature') {
        payload.featureId = Number(bulkFeatureId);
        payload.featureValueId = bulkFeatureValueId ? Number(bulkFeatureValueId) : null;
        payload.customValue = bulkFeatureCustomValue.trim() || null;
      } else if (
        bulkActionType === 'adjust_price_pct' ||
        bulkActionType === 'adjust_price_eur' ||
        bulkActionType === 'apply_margin_pct' ||
        bulkActionType === 'set_buffer_stock'
      ) {
        payload.value = Number(bulkActionValue);
      }
      const res = await apiFetch<any>('/api/v2/catalog/bulk-action', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      onToast(res.message || `Action de masse appliquée sur ${selectedProductIds.length} produit(s).`);
      setSelectedProductIds([]);
      await onRefresh();
    } catch (err: any) {
      onToast(err?.message || 'Erreur lors de la modification en masse.', 'error');
    } finally {
      setBulkBusy(false);
    }
  };

  // Assistant modal « Créer nouveau produit » (Livrable G + Import en masse + Clipper Web + Scraping site externe)
  const [createWizardOpen, setCreateWizardOpen] = useState(false);
  const [wizardPackMode, setWizardPackMode] = useState<'standard' | 'pack'>('standard');
  const [wizardCreationMode, setWizardCreationMode] = useState<
    'manual' | 'supplier_api' | 'supplier_api_bulk' | 'supplier_clipper' | 'external_scrape'
  >('manual');
  const [wizardSupplierSearch, setWizardSupplierSearch] = useState('');
  const [wizardSupplierSku, setWizardSupplierSku] = useState('');

  // Seuls les fournisseurs dropshipping dont le module API est ACTIVÉ (API ON) doivent être listés
  const activeDropshipSuppliers = useMemo(
    () => getActiveDropshipSuppliers(data.suppliers, data.modules),
    [data.suppliers, data.modules]
  );

  const [wizardSupplierId, setWizardSupplierId] = useState<number | null>(() => {
    return activeDropshipSuppliers[0]?.id ?? null;
  });

  // Options & Matching avancés pour la création d'un seul produit via API fournisseur
  const [wizardGenerateEan13, setWizardGenerateEan13] = useState(true);
  const [wizardGenerateMpn, setWizardGenerateMpn] = useState(true);
  const [wizardAutoCreateBrands, setWizardAutoCreateBrands] = useState(true);
  const [wizardDefaultBrandId, setWizardDefaultBrandId] = useState<number | null>(null);
  const [wizardImportDocsOffline, setWizardImportDocsOffline] = useState(true);
  const [wizardMatchedCategoryId, setWizardMatchedCategoryId] = useState<number | null>(null);
  const [wizardWarrantyId, setWizardWarrantyId] = useState<number | null>(null);
  const [wizardConditionId, setWizardConditionId] = useState<number | null>(null);
  const [wizardCarrierId, setWizardCarrierId] = useState<number | null>(null);
  const [wizardImportRuleId, setWizardImportRuleId] = useState<string>('');
  const [wizardActivatingLangIso, setWizardActivatingLangIso] = useState<string | null>(null);

  useEffect(() => {
    if (
      wizardSupplierId === null ||
      !activeDropshipSuppliers.some((s) => s.id === wizardSupplierId)
    ) {
      setWizardSupplierId(activeDropshipSuppliers[0]?.id ?? null);
    }
  }, [activeDropshipSuppliers, wizardSupplierId]);

  const activeWizardSupplier = useMemo(
    () => activeDropshipSuppliers.find((s) => s.id === wizardSupplierId) || null,
    [activeDropshipSuppliers, wizardSupplierId]
  );

  const activeWizardSupplierModule = useMemo(() => {
    if (!activeWizardSupplier) return null;
    const mods = (data.modules || []).filter((m) => m.category === 'supplier_connector' && m.isEnabled);
    const supCode = (activeWizardSupplier.moduleCode || activeWizardSupplier.code || '').toLowerCase();
    const supName = (activeWizardSupplier.name || '').toLowerCase();
    return (
      mods.find((m) => m.code.toLowerCase() === supCode) ||
      mods.find((m) => m.code.toLowerCase().includes(supCode.split('_')[0]) || m.name.toLowerCase().includes(supName)) ||
      null
    );
  }, [activeWizardSupplier, data.modules]);

  const activeWizardHubConfig = useMemo<SupplierHubConfig>(() => {
    return ((activeWizardSupplierModule?.config || {}) as SupplierHubConfig) || {};
  }, [activeWizardSupplierModule]);

  const wizardSupplierCreationRules = useMemo<SupplierCreationRule[]>(() => {
    return Array.isArray(activeWizardHubConfig.creationRules) ? activeWizardHubConfig.creationRules : [];
  }, [activeWizardHubConfig]);

  // Langues proposées par les fournisseurs mais désactivées sur la boutique
  const wizardInactiveShopLanguages = useMemo(() => {
    return (data.languages || []).filter((l) => !l.isActive);
  }, [data.languages]);

  // Détection en temps réel de doublon SKU (produit ou combinaison) dans le catalogue
  const wizardSkuDuplicateHit = useMemo(
    () => findCatalogSkuDuplicate(wizardSupplierSku, data.products),
    [wizardSupplierSku, data.products]
  );

  // Synchroniser les valeurs par défaut du fournisseur sélectionné (sans écraser si l'utilisateur change à la main ensuite)
  useEffect(() => {
    if (!activeWizardSupplier) return;
    const cfg = activeWizardHubConfig;
    if (typeof cfg.autoCreateMissingBrands === 'boolean') {
      setWizardAutoCreateBrands(cfg.autoCreateMissingBrands);
    }
    setWizardDefaultBrandId(cfg.defaultBrandId ?? null);
    setWizardWarrantyId(
      cfg.defaultWarrantyId ??
        (data.productWarranties || []).find((w) => w.isDefault)?.id ??
        (data.productWarranties || [])[0]?.id ??
        null
    );
    setWizardConditionId(
      cfg.defaultConditionId ??
        (data.productConditions || []).find((c) => c.isDefault)?.id ??
        (data.productConditions || [])[0]?.id ??
        null
    );
    const mappedCarrierIds = Object.values(cfg.carrierMappings || {}).filter((v): v is number => typeof v === 'number');
    const iossCarrier = (data.carriers || []).find((c) =>
      /ddp|ioss|sans douane|yunexpress|colissimo|gls/i.test(`${c.name} ${c.code || ''}`)
    );
    setWizardCarrierId(mappedCarrierIds[0] ?? iossCarrier?.id ?? (data.carriers || [])[0]?.id ?? null);
    const activeRule = (cfg.creationRules || []).find((r) => r.isActive);
    setWizardImportRuleId(activeRule?.id || '');
  }, [activeWizardSupplier?.id, activeWizardHubConfig, data.productWarranties, data.productConditions, data.carriers]);

  const handleActivateWizardLanguage = async (langId: number, isoCode: string, langName: string) => {
    if (!canWrite) return;
    const langObj = (data.languages || []).find((l) => l.id === langId);
    if (!langObj) return;
    setWizardActivatingLangIso(isoCode);
    try {
      await apiFetch(`/api/settings/languages/${langObj.id}`, {
        method: 'PUT',
        body: JSON.stringify({ ...langObj, isActive: true }),
      });
      await onRefresh();
      onToast(`Langue « ${langName} » (${isoCode.toUpperCase()}) activée pour l’import et la traduction automatique !`);
    } catch (err: any) {
      onToast(err?.message || 'Erreur lors de l’activation de la langue.', 'error');
    } finally {
      setWizardActivatingLangIso(null);
    }
  };

  const handleOneClickWizardMatching = () => {
    const cfg = activeWizardHubConfig;
    const mappedCatIds = Object.values(cfg.categoryMappings || {}).filter((v): v is number => typeof v === 'number');
    const bestCatId = mappedCatIds[0] ?? (data.categories || []).find((c) => c.isActive && !c.parentId)?.id ?? (data.categories || [])[0]?.id ?? null;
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
    const bestCarrierId =
      mappedCarrierIds[0] ??
      (data.carriers || []).find((c) => /ddp|ioss|sans douane|yunexpress|gls|colissimo/i.test(`${c.name} ${c.code || ''}`))?.id ??
      (data.carriers || [])[0]?.id ??
      null;
    const bestRule =
      [...wizardSupplierCreationRules]
        .filter((r) => r.isActive)
        .sort((a, b) => (a.priority || 99) - (b.priority || 99))[0] || wizardSupplierCreationRules[0];

    setWizardMatchedCategoryId(bestCatId);
    setWizardWarrantyId(bestWarrantyId);
    setWizardConditionId(bestConditionId);
    setWizardCarrierId(bestCarrierId);
    setWizardImportRuleId(bestRule?.id || '');
    onToast('Matching automatique appliqué en 1 clic (catégorie, garantie, état, transporteur IOSS et règle d’import) !');
  };

  const buildWizardImportOptions = (): SingleApiImportOptions => ({
    generateEan13: wizardGenerateEan13,
    generateMpn: wizardGenerateMpn,
    autoCreateMissingBrands: wizardAutoCreateBrands,
    defaultBrandId: wizardDefaultBrandId,
    importDocsOfflineByDefault: wizardImportDocsOffline,
    matchedCategoryId: wizardMatchedCategoryId,
    warrantyId: wizardWarrantyId,
    conditionId: wizardConditionId,
    carrierId: wizardCarrierId,
    importRuleId: wizardImportRuleId || null,
  });

  const [supplierWorkbench, setSupplierWorkbench] = useState<{
    supplier: Supplier;
    draft: SupplierImportDraft | null;
    initialSupplierSku?: string;
    initialImportOptions?: SingleApiImportOptions;
  } | null>(null);

  useEffect(() => {
    if (!initialWorkbench) return;
    setSupplierWorkbench(initialWorkbench);
    onClearInitialWorkbench?.();
  }, [initialWorkbench, onClearInitialWorkbench]);

  useEffect(() => {
    if (!initialEditProductId) return;
    const found = data.products.find((p) => p.id === initialEditProductId);
    if (found) {
      setInternalTab('products');
      setIsCreatingProduct(false);
      setEditingProduct(found);
      if (onClearInitialEditProduct) onClearInitialEditProduct();
    }
  }, [initialEditProductId, data.products, onClearInitialEditProduct]);

  // Modals for Categories, Brands, Margin Rules
  const [catModal, setCatModal] = useState<Partial<Category> | null>(null);
  const [brandModal, setBrandModal] = useState<Partial<Brand> | null>(null);
  const [ruleModal, setRuleModal] = useState<Partial<MarginRule> | null>(null);

  // Delivery badges edits
  const [savingBadgeId, setSavingBadgeId] = useState<number | null>(null);
  const [badgeDrafts, setBadgeDrafts] = useState<
    Record<number, { label: string; subLabel: string; color: string; minDays: number; maxDays: number; logoUrl: string; showLogo: boolean; isActive: boolean }>
  >({});

  // Manual Studio modal from Catalog tab
  const [manualStudio, setManualStudio] = useState<{
    open: boolean;
    existing: ProductManual | null;
    productId: number | null;
    productName: string;
    productDescription?: string;
    allowProductSelect?: boolean;
  }>({ open: false, existing: null, productId: null, productName: '', allowProductSelect: false });

  const activeLanguages = useMemo(() => data.languages.filter((l) => l.isActive), [data.languages]);
  const publishedProducts = useMemo(() => data.products.filter((p) => !p.isDraft), [data.products]);
  const supplierDraftProducts = useMemo(
    () =>
      data.products.filter(
        (p) => p.isDraft && (p.defaultSupplierId !== null || (p.supplierLinks && p.supplierLinks.length > 0))
      ),
    [data.products]
  );
  const manualDraftProducts = useMemo(
    () =>
      data.products.filter(
        (p) => p.isDraft && p.defaultSupplierId === null && !(p.supplierLinks && p.supplierLinks.length > 0)
      ),
    [data.products]
  );
  const supplierDrafts = useMemo(
    () => (data.importDrafts || []).filter((d) => d.status === 'draft'),
    [data.importDrafts]
  );
  const allDraftsCount = useMemo(() => {
    const importDraftsCount = (data.importDrafts || []).filter((d) => d.status === 'draft').length;
    const productDraftsCount = data.products.filter((p) => p.isDraft).length;
    const extScrapeDraftsCount = (data.externalScrapeDrafts || []).filter((d) => d.status === 'draft').length;
    const aiVideoDraftsCount = (data.aiVideoProjects || []).filter((v) => v.status === 'draft').length;
    const manualDraftsCount = (data.productManuals || []).filter(
      (m) => m.status === 'en_preparation' || !m.isActive
    ).length;
    return (
      importDraftsCount +
      productDraftsCount +
      extScrapeDraftsCount +
      aiVideoDraftsCount +
      manualDraftsCount
    );
  }, [
    data.importDrafts,
    data.products,
    data.externalScrapeDrafts,
    data.aiVideoProjects,
    data.productManuals,
  ]);

  // Indexation O(1) pour gérer plusieurs milliers de produits sans latence de rendu
  const categoryMap = useMemo(() => new Map(data.categories.map((c) => [c.id, c])), [data.categories]);
  const brandMap = useMemo(() => new Map(data.brands.map((b) => [b.id, b])), [data.brands]);
  const supplierMap = useMemo(() => new Map(data.suppliers.map((s) => [s.id, s])), [data.suppliers]);
  const warrantyMap = useMemo(
    () => new Map((data.productWarranties || []).map((w) => [w.id, w])),
    [data.productWarranties]
  );
  const conditionMap = useMemo(
    () => new Map((data.productConditions || []).map((c) => [c.id, c])),
    [data.productConditions]
  );
  const deliveryBadgeByState = useMemo(
    () => new Map(data.deliveryBadges.map((b) => [b.stockState, b])),
    [data.deliveryBadges]
  );

  const manualsIndex = useMemo(() => {
    const allCount = new Map<number, number>();
    const offlineCount = new Map<number, number>();
    const activeFinalized = new Map<number, ProductManual[]>();
    for (const m of data.productManuals || []) {
      if (!m.productId) continue;
      allCount.set(m.productId, (allCount.get(m.productId) || 0) + 1);
      if (!m.isActive) {
        offlineCount.set(m.productId, (offlineCount.get(m.productId) || 0) + 1);
      } else if (m.status === 'finalise') {
        const list = activeFinalized.get(m.productId) || [];
        list.push(m);
        activeFinalized.set(m.productId, list);
      }
    }
    return { allCount, offlineCount, activeFinalized };
  }, [data.productManuals]);

  const finalizedAiVideosByProduct = useMemo(() => {
    const map = new Map<number, NonNullable<BootstrapData['aiVideoProjects']>>();
    for (const v of data.aiVideoProjects || []) {
      if (v.productId && v.status === 'finalized') {
        const list = map.get(v.productId) || [];
        list.push(v);
        map.set(v.productId, list);
      }
    }
    return map;
  }, [data.aiVideoProjects]);

  const deferredSearch = useDeferredValue(search);
  const [productPage, setProductPage] = useState(1);
  const [productPageSize, setProductPageSize] = useState(50);

  useEffect(() => {
    setProductPage(1);
  }, [deferredSearch, categoryFilter, statusFilter, supplierFilter, completenessFilter, dateFilter]);

  // Liste Catalogue principal : AUCUN brouillon (les brouillons sont strictement dans Outils Admin)
  const filteredProducts = useMemo(() => {
    const q = deferredSearch.trim();
    return publishedProducts.filter((p) => {
      let matchesSearch = true;
      if (q) {
        const cat = p.categoryId ? categoryMap.get(p.categoryId) : undefined;
        const subCat = p.subCategoryId ? categoryMap.get(p.subCategoryId) : undefined;
        const defaultCat = p.defaultCategoryId ? categoryMap.get(p.defaultCategoryId) : undefined;
        const brand = p.brandId ? brandMap.get(p.brandId) : undefined;
        const supplier = p.defaultSupplierId ? supplierMap.get(p.defaultSupplierId) : undefined;
        const extraCatNames = (p.categoryIds || [])
          .map((cid) => categoryMap.get(cid)?.name || '')
          .filter(Boolean)
          .join(' ');
        const linkedSupText = (p.supplierLinks || [])
          .map((sl) => `${supplierMap.get(sl.supplierId)?.name || ''} ${sl.supplierSku || ''}`)
          .join(' ');
        const variantText = (p.variants || [])
          .map(
            (v) =>
              `${v.label || ''} ${v.sku || ''} ${v.ean13 || ''} ${v.manufacturerCode || ''} ${v.supplierSku || ''} ${v.supplierEan13 || ''} ${v.supplierMpn || ''}`
          )
          .join(' ');
        const descPlain = `${p.shortDescription || ''} ${p.description || ''}`.replace(/<[^>]+>/g, ' ');
        const hay = [
          p.name,
          p.sku,
          p.ean13,
          p.manufacturerCode || '',
          p.supplierSku || '',
          p.supplierEan13 || '',
          p.supplierMpn || '',
          cat?.name || '',
          subCat?.name || '',
          defaultCat?.name || '',
          extraCatNames,
          brand?.name || '',
          supplier?.name || '',
          p.depotLocation || '',
          linkedSupText,
          variantText,
          descPlain,
        ].join(' ');
        matchesSearch = matchesSearchTokens(hay, q);
      }
      if (!matchesSearch) return false;

      const matchesCat =
        categoryFilter === 'all' ||
        String(p.categoryId) === categoryFilter ||
        String(p.subCategoryId) === categoryFilter ||
        (p.categoryIds || []).some((cid) => String(cid) === categoryFilter);
      if (!matchesCat) return false;

      const matchesSupplier =
        supplierFilter === 'all' ||
        String(p.defaultSupplierId ?? '') === supplierFilter ||
        (p.supplierLinks || []).some((sl) => String(sl.supplierId) === supplierFilter);
      if (!matchesSupplier) return false;

      if (completenessFilter !== 'all') {
        const hasPhoto = (p.images || []).length > 0;
        const hasEan = Boolean((p.ean13 || '').trim() || (p.supplierEan13 || '').trim());
        const hasPrice = Number(p.salePriceTtc || 0) > 0;
        const hasCat = Boolean(p.categoryId || p.defaultCategoryId || (p.categoryIds || []).length > 0);
        const hasSup = Boolean(p.defaultSupplierId || (p.supplierLinks || []).length > 0);
        const hasMpn = Boolean((p.manufacturerCode || '').trim() || (p.supplierMpn || '').trim());
        if (completenessFilter === 'ready' && (!hasPhoto || !hasEan || !hasPrice || !hasCat)) return false;
        if (completenessFilter === 'missing_photo' && hasPhoto) return false;
        if (completenessFilter === 'missing_ean' && hasEan) return false;
        if (completenessFilter === 'missing_price' && hasPrice) return false;
        if (completenessFilter === 'missing_category' && hasCat) return false;
        if (completenessFilter === 'missing_supplier' && hasSup) return false;
        if (completenessFilter === 'missing_mpn' && hasMpn) return false;
      }

      if (dateFilter !== 'all') {
        const tsRaw = p.updatedAt || p.createdAt;
        const ts = tsRaw ? new Date(tsRaw).getTime() : 0;
        if (!ts || Number.isNaN(ts)) return false;
        const nowMs = Date.now();
        const maxAgeMs =
          dateFilter === 'today'
            ? 24 * 60 * 60 * 1000
            : dateFilter === '7d'
              ? 7 * 24 * 60 * 60 * 1000
              : 30 * 24 * 60 * 60 * 1000;
        if (nowMs - ts > maxAgeMs) return false;
      }

      if (statusFilter === 'all') return true;
      if (statusFilter === 'active') return p.isActive;
      if (statusFilter === 'inactive') return !p.isActive;
      if (statusFilter === 'marketplace_stock') {
        return (
          sumMarketplaceStock(p.marketplaceStocks) > 0 ||
          p.variants.some((v) => sumMarketplaceStock(v.marketplaceStocks) > 0)
        );
      }
      if (statusFilter === 'online_offline_manuals') {
        const hasOfflineDocs =
          (p.supplierDocs || []).some((d) => !d.isActive) ||
          (manualsIndex.offlineCount.get(p.id) || 0) > 0;
        return p.isActive && !p.isDraft && hasOfflineDocs;
      }
      if (statusFilter === 'has_active_videos') {
        return (p.videos && p.videos.length > 0) || (finalizedAiVideosByProduct.get(p.id)?.length || 0) > 0;
      }
      if (statusFilter === 'has_active_manuals') {
        return (manualsIndex.activeFinalized.get(p.id)?.length || 0) > 0;
      }
      return true;
    });
  }, [
    publishedProducts,
    deferredSearch,
    categoryFilter,
    statusFilter,
    supplierFilter,
    completenessFilter,
    dateFilter,
    categoryMap,
    brandMap,
    supplierMap,
    manualsIndex,
    finalizedAiVideosByProduct,
  ]);

  const {
    sort: productSort,
    toggleSort: toggleProductSort,
    sortedItems: sortedFilteredProducts,
  } = useTableSort(
    filteredProducts,
    useMemo(
      () => ({
        product: (p: Product) => p.name,
        category_brand: (p: Product) => (p.categoryId ? categoryMap.get(p.categoryId)?.name || '' : ''),
        pricing: (p: Product) => p.salePriceTtc,
        stocks: (p: Product) => Math.max(0, p.internalStock) + Math.max(0, p.virtualStock - p.bufferStock),
        marketplace_stock: (p: Product) => sumMarketplaceStock(p.marketplaceStocks),
        supplier: (p: Product) => (p.defaultSupplierId ? supplierMap.get(p.defaultSupplierId)?.name || '' : ''),
        warranty_condition: (p: Product) => (p.warrantyId ? warrantyMap.get(p.warrantyId)?.name || '' : ''),
        status: (p: Product) => (p.isActive ? 1 : 0),
        sku: (p: Product) => p.sku,
        ean13: (p: Product) => p.ean13 || '',
        margin: (p: Product) => p.salePriceHt - p.purchasePriceHt,
      }),
      [categoryMap, supplierMap, warrantyMap]
    )
  );

  const paginatedProducts = useMemo(() => {
    const start = (productPage - 1) * productPageSize;
    return sortedFilteredProducts.slice(start, start + productPageSize);
  }, [sortedFilteredProducts, productPage, productPageSize]);

  const activeProductCols = useMemo(
    () =>
      resolveListColumns('products', data.company?.adminUiConfig?.listColumnsConfig).filter((c) => c.visible),
    [data.company?.adminUiConfig?.listColumnsConfig]
  );

  const getProductBadge = (p: Product) => {
    const netVirtual = Math.max(0, p.virtualStock - p.bufferStock);
    let state = 'out_of_stock';
    if (p.internalStock > p.lowStockThreshold) state = 'in_stock_internal';
    else if (p.internalStock > 0) state = 'low_stock';
    else if (netVirtual > 0) state = 'supplier_virtual';
    return deliveryBadgeByState.get(state);
  };

  const toggleProductActive = async (p: Product) => {
    try {
      await apiFetch(`/api/products/${p.id}/toggle`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !p.isActive }),
      });
      onToast(`Produit ${p.sku} ${!p.isActive ? 'activé' : 'désactivé'}.`);
      await onRefresh();
    } catch (err: any) {
      onToast(err.message, 'error');
    }
  };

  const saveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catModal?.name?.trim()) return;
    try {
      const existingTrans = (catModal.translations || {}) as Record<string, any>;
      const frSeo = existingTrans.fr || {};
      const payload = {
        name: catModal.name,
        slug: (catModal.slug || '').trim() || undefined,
        description: catModal.description || '',
        parentId: catModal.parentId ?? null,
        isActive: catModal.isActive !== false,
        translations: {
          ...existingTrans,
          fr: {
            ...frSeo,
            name: catModal.name,
            description: catModal.description || '',
            slug: (catModal.slug || frSeo.slug || '').trim(),
            metaTitle: (frSeo.metaTitle || '').trim(),
            metaDescription: (frSeo.metaDescription || '').trim(),
            metaKeywords: (frSeo.metaKeywords || '').trim(),
            seoH1: (frSeo.seoH1 || '').trim(),
            canonicalUrl: (frSeo.canonicalUrl || '').trim(),
            robotsIndex: frSeo.robotsIndex !== false,
          },
        },
      };
      if (catModal.id) {
        await apiFetch(`/api/categories/${catModal.id}`, { method: 'PUT', body: JSON.stringify(payload) });
        onToast('Catégorie et réglages SEO mis à jour.');
      } else {
        await apiFetch('/api/categories', { method: 'POST', body: JSON.stringify(payload) });
        onToast('Catégorie créée avec ses réglages SEO.');
      }
      setCatModal(null);
      await onRefresh();
    } catch (err: any) {
      onToast(err.message, 'error');
    }
  };

  const toggleCategoryActive = async (cat: Category) => {
    try {
      await apiFetch(`/api/categories/${cat.id}`, {
        method: 'PUT',
        body: JSON.stringify({ ...cat, isActive: !cat.isActive }),
      });
      onToast(`Catégorie ${cat.name} ${!cat.isActive ? 'activée' : 'désactivée'}.`);
      await onRefresh();
    } catch (err: any) {
      onToast(err.message, 'error');
    }
  };

  const saveBrand = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!brandModal?.name?.trim()) return;
    try {
      const payload = {
        name: brandModal.name,
        website: brandModal.website || '',
        description: brandModal.description || '',
        logoUrl: brandModal.logoUrl || '',
        isActive: brandModal.isActive !== false,
      };
      if (brandModal.id) {
        await apiFetch(`/api/brands/${brandModal.id}`, { method: 'PUT', body: JSON.stringify(payload) });
        onToast('Marque mise à jour.');
      } else {
        await apiFetch('/api/brands', { method: 'POST', body: JSON.stringify(payload) });
        onToast('Marque créée.');
      }
      setBrandModal(null);
      await onRefresh();
    } catch (err: any) {
      onToast(err.message, 'error');
    }
  };

  const toggleBrandActive = async (b: Brand) => {
    try {
      await apiFetch(`/api/brands/${b.id}`, {
        method: 'PUT',
        body: JSON.stringify({ ...b, isActive: !b.isActive }),
      });
      onToast(`Marque ${b.name} ${!b.isActive ? 'activée' : 'désactivée'}.`);
      await onRefresh();
    } catch (err: any) {
      onToast(err.message, 'error');
    }
  };

  const saveMarginRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ruleModal?.name?.trim()) return;
    try {
      const payload = {
        name: ruleModal.name,
        priority: Number(ruleModal.priority ?? 10),
        calcType: ruleModal.calcType || 'percentage',
        value: Number(ruleModal.value ?? 40),
        minPurchaseHt: Number(ruleModal.minPurchaseHt ?? 0),
        maxPurchaseHt: Number(ruleModal.maxPurchaseHt ?? 9999),
        categoryId: ruleModal.categoryId ?? null,
        supplierId: ruleModal.supplierId ?? null,
        includeSupplierShipping: ruleModal.includeSupplierShipping !== false,
        freeShippingByAddingCost: Boolean(ruleModal.freeShippingByAddingCost),
        roundingRule: ruleModal.roundingRule || '0.90',
        isActive: ruleModal.isActive !== false,
      };
      if (ruleModal.id) {
        await apiFetch(`/api/margin-rules/${ruleModal.id}`, { method: 'PUT', body: JSON.stringify(payload) });
        onToast('Règle de marge mise à jour.');
      } else {
        await apiFetch('/api/margin-rules', { method: 'POST', body: JSON.stringify(payload) });
        onToast('Règle de marge créée.');
      }
      setRuleModal(null);
      await onRefresh();
    } catch (err: any) {
      onToast(err.message, 'error');
    }
  };

  const toggleRuleActive = async (r: MarginRule) => {
    try {
      await apiFetch(`/api/margin-rules/${r.id}`, {
        method: 'PUT',
        body: JSON.stringify({ ...r, isActive: !r.isActive }),
      });
      onToast(`Règle « ${r.name} » ${!r.isActive ? 'activée' : 'désactivée'}.`);
      await onRefresh();
    } catch (err: any) {
      onToast(err.message, 'error');
    }
  };

  const handleSaveBadge = async (badgeId: number) => {
    const orig = data.deliveryBadges.find((b) => b.id === badgeId);
    if (!orig) return;
    const draft = badgeDrafts[badgeId] || {
      label: orig.label,
      subLabel: orig.subLabel,
      color: orig.color,
      minDays: orig.minDays,
      maxDays: orig.maxDays,
      logoUrl: orig.logoUrl,
      showLogo: orig.showLogo,
      isActive: orig.isActive,
    };
    setSavingBadgeId(badgeId);
    try {
      await apiFetch(`/api/settings/delivery-badges/${badgeId}`, {
        method: 'PUT',
        body: JSON.stringify({ ...draft, iconName: orig.iconName }),
      });
      onToast('Règle de délai de livraison mise à jour.');
      await onRefresh();
    } catch (err: any) {
      onToast(err.message, 'error');
    } finally {
      setSavingBadgeId(null);
    }
  };

  const handleBadgeLogoFile = (badgeId: number, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const orig = data.deliveryBadges.find((b) => b.id === badgeId);
    if (!orig) return;
    const reader = new FileReader();
    reader.onload = () => {
      const current = badgeDrafts[badgeId] || {
        label: orig.label,
        subLabel: orig.subLabel,
        color: orig.color,
        minDays: orig.minDays,
        maxDays: orig.maxDays,
        logoUrl: orig.logoUrl,
        showLogo: orig.showLogo,
        isActive: orig.isActive,
      };
      setBadgeDrafts((prev) => ({
        ...prev,
        [badgeId]: { ...current, logoUrl: String(reader.result || ''), showLogo: true },
      }));
    };
    reader.readAsDataURL(file);
  };

  if (supplierWorkbench) {
    return (
      <SupplierImportWorkbench
        supplier={supplierWorkbench.supplier}
        initialDraft={supplierWorkbench.draft}
        initialSupplierSku={supplierWorkbench.initialSupplierSku}
        initialImportOptions={supplierWorkbench.initialImportOptions}
        data={data}
        onClose={() => setSupplierWorkbench(null)}
        onRefresh={onRefresh}
        notify={onToast}
      />
    );
  }

  if (editingProduct || isCreatingProduct) {
    return (
      <ProductEditor
        product={editingProduct}
        initialIsPack={!editingProduct ? createInitialPack : undefined}
        data={data}
        activeLanguages={activeLanguages}
        canWrite={canWrite}
        canDelete={canDelete}
        requestDelete={requestDelete}
        onOpenVideoStudio={onOpenVideoStudio}
        onClose={() => {
          setEditingProduct(null);
          setIsCreatingProduct(false);
          setCreateInitialPack(false);
        }}
        onSaved={async (savedProd, keepOpen) => {
          await onRefresh();
          if (keepOpen && savedProd) {
            setEditingProduct(savedProd);
            setIsCreatingProduct(false);
            setCreateInitialPack(false);
          } else {
            setEditingProduct(null);
            setIsCreatingProduct(false);
            setCreateInitialPack(false);
          }
        }}
        onRefresh={onRefresh}
        onToast={onToast}
      />
    );
  }

  // Hierarchical categories list
  const rootCats = data.categories.filter((c) => !c.parentId);
  const orderedCategories: { cat: Category; isChild: boolean; parentName?: string }[] = [];
  for (const rc of rootCats) {
    orderedCategories.push({ cat: rc, isChild: false });
    const children = data.categories.filter((c) => c.parentId === rc.id);
    for (const ch of children) {
      orderedCategories.push({ cat: ch, isChild: true, parentName: rc.name });
    }
  }
  const orphans = data.categories.filter((c) => c.parentId && !rootCats.some((r) => r.id === c.parentId));
  for (const orp of orphans) orderedCategories.push({ cat: orp, isChild: true });

  const uiCfg = data.company?.adminUiConfig;
  const hideHorizontalTabs = uiCfg?.navigationMode === 'sidebar_submenus';
  const unifiedCatalogTabs = !forcedTab
    ? buildUnifiedMenuTabs(
        'catalog',
        [
          { id: 'products' as CatalogTab, label: `Produits (${publishedProducts.length})` },
          { id: 'all_drafts' as CatalogTab, label: `Tous les brouillons (${allDraftsCount})` },
          { id: 'categories' as CatalogTab, label: `Catégorie & Sous-cat. (${data.categories.length})` },
          { id: 'combinations' as CatalogTab, label: 'Déclinaisons & Caractéristiques' },
        ],
        uiCfg,
        getAttachedTabModules(data.modules || [], 'catalog', uiCfg)
      )
    : [];
  const activeExtraCatalogTab =
    !forcedTab && inlineExtraTabId
      ? unifiedCatalogTabs.find((x) => x.kind !== 'native' && x.id === inlineExtraTabId) || null
      : null;

  return (
    <div className="space-y-5">
      {/* Onglets Catalogue unifiés sur UNE SEULE LIGNE + Bouton de création TOUJOURS EN HAUT */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-3">
        {!forcedTab ? (
          !hideHorizontalTabs ? (
            <div className="flex items-center gap-1.5 bg-slate-100/90 border border-slate-200 p-1.5 rounded-lg overflow-x-auto">
              {unifiedCatalogTabs.map((item) => {
                const isAct =
                  item.kind === 'native'
                    ? !activeExtraCatalogTab && activeTab === item.id
                    : activeExtraCatalogTab?.id === item.id;
                const pres = getTabButtonPresentation(isAct, {
                  bgColor: item.bgColor,
                  textColor: item.textColor,
                });
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      if (item.kind === 'native') {
                        setActiveTab(item.id);
                      } else {
                        setInlineExtraTabId(item.id);
                      }
                    }}
                    className={pres.className}
                    style={pres.style}
                  >
                    {isAct && <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0" />}
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="text-sm font-bold text-slate-800">
              {activeExtraCatalogTab
                ? activeExtraCatalogTab.label
                : activeTab === 'all_drafts'
                  ? `Tous les brouillons (${allDraftsCount})`
                  : activeTab === 'categories'
                    ? `Catégorie & Sous-cat. (${data.categories.length})`
                    : activeTab === 'combinations'
                      ? 'Déclinaisons & Caractéristiques'
                      : `Produits (${publishedProducts.length})`}
            </div>
          )
        ) : (
          <div className="text-sm font-bold text-slate-800">
            {forcedTab === 'manuals' && `Création de Notices & Manuels PDF (${(data.productManuals || []).length})`}
            {forcedTab === 'margin_rules' && `Règles de prix & marges automatiques (${data.marginRules.length})`}
            {forcedTab === 'delivery_badges' && 'Délais & Logos stock (vitrine & fiches produits)'}
            {forcedTab === 'products' && `Produits (${publishedProducts.length})`}
            {forcedTab === 'all_drafts' && `Tous les brouillons (${allDraftsCount})`}
            {forcedTab === 'supplier_drafts' && `Brouillons fournisseurs dropshipping (${supplierDrafts.length + supplierDraftProducts.length})`}
            {forcedTab === 'manual_drafts' && `Produits brouillons créés manuellement (${manualDraftProducts.length})`}
            {forcedTab === 'categories' && `Catégorie & Sous-cat. (${data.categories.length})`}
            {forcedTab === 'combinations' && `Déclinaisons & Caractéristiques (${(data.attributeGroups || []).length} attributs · ${(data.productFeatures || []).length} caractéristiques)`}
          </div>
        )}

        {/* Boutons création en haut selon l'onglet actif */}
        {!activeExtraCatalogTab && (
        <div className="flex flex-wrap items-center gap-2">
          {(activeTab === 'products' || activeTab === 'all_drafts' || activeTab === 'supplier_drafts' || activeTab === 'manual_drafts') && (
            <button
              type="button"
              disabled={!canWrite}
              onClick={() => {
                setWizardPackMode('standard');
                setWizardCreationMode(
                  activeTab === 'supplier_drafts' ? 'supplier_clipper' : 'manual'
                );
                setWizardSupplierSearch('');
                setWizardSupplierSku('');
                if (!wizardSupplierId || !activeDropshipSuppliers.some((s) => s.id === wizardSupplierId)) {
                  setWizardSupplierId(activeDropshipSuppliers[0]?.id ?? null);
                }
                setCreateWizardOpen(true);
              }}
              className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-md flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              <Plus className="w-4 h-4" />
              <span>Créer produit</span>
            </button>
          )}
          {(activeTab === 'products' || activeTab === 'all_drafts') && onOpenVideoStudio && (
            <button
              type="button"
              disabled={!canWrite}
              onClick={() => onOpenVideoStudio()}
              className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-md flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              <Film className="w-4 h-4" />
              <span>Créer Vidéo</span>
            </button>
          )}
          {(activeTab === 'products' || activeTab === 'all_drafts') && (
            <button
              type="button"
              disabled={!canWrite}
              onClick={() =>
                setManualStudio({
                  open: true,
                  existing: null,
                  productId: null,
                  productName: '',
                  productDescription: '',
                  allowProductSelect: true,
                })
              }
              className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-md flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              <BookOpen className="w-4 h-4" />
              <span>Créer mode d’emploi</span>
            </button>
          )}
          {activeTab === 'categories' && (
            <button
              type="button"
              disabled={!canWrite}
              onClick={() => setCatModal({ name: '', description: '', parentId: null, isActive: true })}
              className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-md flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              <Plus className="w-4 h-4" />
              <span>Nouvelle catégorie / sous-catégorie</span>
            </button>
          )}
          {activeTab === 'margin_rules' && (
            <button
              type="button"
              disabled={!canWrite}
              onClick={() =>
                setRuleModal({
                  name: '',
                  priority: 10,
                  calcType: 'percentage',
                  value: 45,
                  minPurchaseHt: 0,
                  maxPurchaseHt: 9999,
                  categoryId: null,
                  supplierId: null,
                  includeSupplierShipping: true,
                  freeShippingByAddingCost: false,
                  roundingRule: '0.90',
                  isActive: true,
                })
              }
              className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-md flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              <Plus className="w-4 h-4" />
              <span>Nouvelle règle de marge</span>
            </button>
          )}
        </div>
        )}
      </div>

      {activeExtraCatalogTab ? (
        <CustomTabContentPanel
          menuId="catalog"
          customTab={activeExtraCatalogTab.kind === 'custom' ? activeExtraCatalogTab.customTab : null}
          pinnedModule={
            activeExtraCatalogTab.kind === 'pinned_module'
              ? { module: activeExtraCatalogTab.module, label: activeExtraCatalogTab.label }
              : null
          }
          data={data}
          onRefresh={onRefresh}
          onToast={onToast}
          canWrite={canWrite}
        />
      ) : (
      <AttachedSubTabsHost
        menuId="catalog"
        parentTabKey={forcedTab ? '' : activeTab}
        data={data}
        onRefresh={onRefresh}
        onToast={onToast}
        canWrite={canWrite}
      >
      {/* TAB 1: PRODUITS */}
      {activeTab === 'products' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Rechercher par nom, SKU, EAN-13..."
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white text-slate-700"
            >
              <option value="all">Toutes les catégories</option>
              {orderedCategories.map(({ cat, isChild }) => (
                <option key={cat.id} value={cat.id}>
                  {isChild ? `↳ ${cat.name}` : cat.name}
                </option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white text-slate-700"
            >
              <option value="all">Tous les statuts</option>
              <option value="active">Actifs uniquement</option>
              <option value="inactive">Inactifs</option>
              <option value="has_active_videos">Produits avec vidéos (actifs)</option>
              <option value="has_active_manuals">Produits avec modes d’emploi (actifs)</option>
              <option value="unlinked_active_videos">Vidéos actives non associées</option>
              <option value="unlinked_active_manuals">Modes d’emploi actifs non associés</option>
              <option value="marketplace_stock">Avec stock chez Marketplaces</option>
              <option value="online_offline_manuals">Produits en ligne avec manuels / RoHS hors ligne</option>
            </select>
            <select
              value={supplierFilter}
              onChange={(e) => setSupplierFilter(e.target.value)}
              className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white text-slate-700"
              title="Filtrer uniquement par fournisseur dropshipping dont le module est actif"
            >
              <option value="all">Par Fournisseur (tous)</option>
              {activeDropshipSuppliers.map((sup) => (
                <option key={sup.id} value={String(sup.id)}>
                  {sup.name}
                </option>
              ))}
            </select>
            <select
              value={completenessFilter}
              onChange={(e) => setCompletenessFilter(e.target.value as any)}
              className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white text-slate-700"
              title="Filtrer par complétude / éléments manquants"
            >
              <option value="all">Complétude (tous)</option>
              <option value="ready">Complets (prêts à vendre)</option>
              <option value="missing_photo">Sans photo</option>
              <option value="missing_ean">Sans EAN-13</option>
              <option value="missing_price">Sans prix (0 €)</option>
              <option value="missing_category">Sans catégorie</option>
              <option value="missing_supplier">Sans fournisseur</option>
              <option value="missing_mpn">Sans MPN</option>
            </select>
            <select
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value as any)}
              className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white text-slate-700"
              title="Filtrer par date de création / modification"
            >
              <option value="all">Toutes périodes</option>
              <option value="today">Aujourd’hui (24h)</option>
              <option value="7d">7 derniers jours</option>
              <option value="30d">30 derniers jours</option>
            </select>
            {(search.trim() !== '' ||
              categoryFilter !== 'all' ||
              statusFilter !== 'all' ||
              supplierFilter !== 'all' ||
              completenessFilter !== 'all' ||
              dateFilter !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setCategoryFilter('all');
                  setStatusFilter('all');
                  setSupplierFilter('all');
                  setCompletenessFilter('all');
                  setDateFilter('all');
                }}
                className="px-2.5 py-2 border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold rounded-md inline-flex items-center gap-1 cursor-pointer"
                title="Réinitialiser tous les filtres"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Réinitialiser</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setColumnsModalListKey('products')}
              className="px-3 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Colonnes &amp; Liens</span>
            </button>
          </div>

          {statusFilter === 'unlinked_active_videos' ? (() => {
            const q = search.trim().toLowerCase();
            const unlinkedVideos = (data.aiVideoProjects || []).filter(
              (v) =>
                v.status === 'finalized' &&
                !v.productId &&
                (!q || v.title.toLowerCase().includes(q) || (v.hookText || '').toLowerCase().includes(q))
            );
            return (
              <div className="divide-y divide-slate-300">
                <div className="px-4 py-2.5 bg-violet-50/70 border-b border-violet-200 flex items-center justify-between text-xs">
                  <span className="font-semibold text-violet-900 flex items-center gap-1.5">
                    <Film className="w-4 h-4 text-violet-700" />
                    Vidéos actives non associées à un produit ({unlinkedVideos.length})
                  </span>
                  <span className="text-[11px] text-violet-700">
                    Créées sans produit — vous pouvez les visualiser, associer à un produit ou mettre en brouillon
                  </span>
                </div>
                {unlinkedVideos.length === 0 ? (
                  <div className="py-10 text-center text-sm text-slate-500">
                    Aucune vidéo active non associée à un produit.
                  </div>
                ) : (
                  unlinkedVideos.map((v) => {
                    const thumb = v.thumbnailUrl || v.scenes?.[0]?.mediaUrl || '';
                    return (
                      <div key={v.id} className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50">
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          {thumb ? (
                            <img
                              src={thumb}
                              alt={v.title}
                              referrerPolicy="no-referrer"
                              className="w-14 h-10 rounded object-cover border border-slate-200 shrink-0"
                            />
                          ) : (
                            <div className="w-14 h-10 rounded bg-slate-100 border border-slate-200 flex items-center justify-center text-violet-500 shrink-0">
                              <Film className="w-5 h-5" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-sm text-slate-900">{v.title}</span>
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                Actif
                              </span>
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-amber-50 text-amber-800 border border-amber-200">
                                Sans produit associé
                              </span>
                            </div>
                            <div className="text-xs text-slate-500 mt-0.5">
                              {v.platform.toUpperCase()} · {v.aspectRatio} · {v.durationSec}s · {v.scenes?.length || 0} scène(s)
                            </div>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewVideoModal({
                                title: v.title,
                                url: v.renderedVideoUrl || `ai_studio_project:${v.id}`,
                                sourceType: 'ai_studio',
                                posterUrl: thumb,
                                hookText: v.hookText,
                                ctaText: v.ctaText,
                                priceLabel: v.priceLabel,
                                brandColor: v.brandColor,
                                scenes: v.scenes,
                              })
                            }
                            className="px-2.5 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Play className="w-3 h-3" />
                            <span>Visualiser</span>
                          </button>
                          {onOpenVideoStudio && (
                            <button
                              type="button"
                              disabled={!canWrite}
                              onClick={() => onOpenVideoStudio(v.id)}
                              className="px-2.5 py-1 bg-violet-50 hover:bg-violet-100 text-violet-700 border border-violet-200 rounded text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                            >
                              <Edit3 className="w-3 h-3" />
                              <span>Associer / Éditer</span>
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={!canWrite}
                            onClick={async () => {
                              try {
                                await apiFetch(`/api/video-studio/projects/${v.id}`, {
                                  method: 'PUT',
                                  body: JSON.stringify({ status: 'draft' }),
                                });
                                await onRefresh();
                                onToast('Vidéo passée en brouillon (visible dans Tous les brouillons).');
                              } catch (err: any) {
                                onToast(err?.message || 'Erreur lors de la mise en brouillon.', 'error');
                              }
                            }}
                            className="px-2.5 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded text-xs font-semibold cursor-pointer disabled:opacity-40"
                          >
                            Mettre en brouillon
                          </button>
                          <button
                            type="button"
                            disabled={!canDelete}
                            onClick={() =>
                              requestDelete({
                                title: 'Supprimer cette vidéo ?',
                                itemName: v.title,
                                canDelete,
                                roleName: data.currentEmployee?.roleName,
                                onConfirm: async () => {
                                  await apiFetch(`/api/video-studio/projects/${v.id}`, { method: 'DELETE' });
                                  await onRefresh();
                                  onToast('Vidéo supprimée.');
                                },
                              })
                            }
                            className="px-2.5 py-1 bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 rounded text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Supprimer</span>
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            );
          })() : statusFilter === 'unlinked_active_manuals' ? (() => {
            const q = search.trim().toLowerCase();
            const unlinkedManuals = (data.productManuals || []).filter(
              (m) =>
                m.status === 'finalise' &&
                m.isActive &&
                !m.productId &&
                (!q || m.title.toLowerCase().includes(q))
            );
            return (
              <div className="divide-y divide-slate-300">
                <div className="px-4 py-2.5 bg-indigo-50/70 border-b border-indigo-200 flex items-center justify-between text-xs">
                  <span className="font-semibold text-indigo-900 flex items-center gap-1.5">
                    <BookOpen className="w-4 h-4 text-indigo-700" />
                    Modes d’emploi actifs non associés à un produit ({unlinkedManuals.length})
                  </span>
                  <span className="text-[11px] text-indigo-700">
                    Créés sans produit — consultables, associables à un produit ou transférables en brouillon
                  </span>
                </div>
                {unlinkedManuals.length === 0 ? (
                  <div className="py-10 text-center text-sm text-slate-500">
                    Aucun mode d’emploi actif non associé à un produit.
                  </div>
                ) : (
                  unlinkedManuals.map((m) => {
                    const langsList = Object.keys(m.translations || {});
                    return (
                      <div key={m.id} className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50">
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <div className="w-11 h-11 rounded bg-indigo-50 border border-indigo-200 flex items-center justify-center text-indigo-600 shrink-0">
                            <BookOpen className="w-5 h-5" />
                          </div>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-sm text-slate-900">{m.title}</span>
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                Actif
                              </span>
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-amber-50 text-amber-800 border border-amber-200">
                                Sans produit associé
                              </span>
                            </div>
                            <div className="text-xs text-slate-500 mt-0.5">
                              Langues : {langsList.length ? langsList.map((l) => l.toUpperCase()).join(', ') : 'FR'}
                            </div>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              downloadProductManualPdf({
                                manual: m,
                                langIso: langsList[0] || 'fr',
                                companyName: data.company?.tradeName || data.company?.companyName,
                              })
                            }
                            className="px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Download className="w-3 h-3" />
                            <span>Consulter PDF</span>
                          </button>
                          <button
                            type="button"
                            disabled={!canWrite}
                            onClick={() =>
                              setManualStudio({
                                open: true,
                                existing: m,
                                productId: null,
                                productName: m.title,
                                productDescription: '',
                                allowProductSelect: true,
                              })
                            }
                            className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                          >
                            <Edit3 className="w-3 h-3" />
                            <span>Associer / Éditer</span>
                          </button>
                          <button
                            type="button"
                            disabled={!canWrite}
                            onClick={async () => {
                              try {
                                await apiFetch(`/api/manuals/${m.id}`, {
                                  method: 'PUT',
                                  body: JSON.stringify({ ...m, status: 'en_preparation', isActive: false }),
                                });
                                await onRefresh();
                                onToast('Mode d’emploi passé en brouillon (visible dans Tous les brouillons).');
                              } catch (err: any) {
                                onToast(err?.message || 'Erreur lors de la mise en brouillon.', 'error');
                              }
                            }}
                            className="px-2.5 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded text-xs font-semibold cursor-pointer disabled:opacity-40"
                          >
                            Mettre en brouillon
                          </button>
                          <button
                            type="button"
                            disabled={!canDelete}
                            onClick={() =>
                              requestDelete({
                                title: 'Supprimer ce mode d’emploi ?',
                                itemName: m.title,
                                canDelete,
                                roleName: data.currentEmployee?.roleName,
                                onConfirm: async () => {
                                  await apiFetch(`/api/manuals/${m.id}`, { method: 'DELETE' });
                                  await onRefresh();
                                  onToast('Mode d’emploi supprimé.');
                                },
                              })
                            }
                            className="px-2.5 py-1 bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 rounded text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Supprimer</span>
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            );
          })() : (
          <>
          {/* Barre d'édition de masse avancée (Point 8) */}
          {selectedProductIds.length > 0 && canWrite && (
            <div className="px-4 py-3 bg-blue-50 border-b border-blue-200 flex flex-wrap items-center justify-between gap-2.5 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2.5 py-1 rounded-md bg-blue-700 text-white font-bold">
                  {selectedProductIds.length} sélectionné(s)
                </span>
                {selectedProductIds.length < filteredProducts.length && (
                  <button
                    type="button"
                    onClick={() => setSelectedProductIds(filteredProducts.map((fp) => fp.id))}
                    className="text-blue-800 underline font-semibold cursor-pointer"
                  >
                    Tout sélectionner ({filteredProducts.length} filtrés)
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedProductIds([])}
                  className="text-slate-600 hover:text-slate-900 underline cursor-pointer"
                >
                  Effacer sélection
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={bulkActionType}
                  onChange={(e) => {
                    const next = e.target.value as any;
                    setBulkActionType(next);
                    if (next === 'set_category') setBulkActionValue(String(data.categories[0]?.id || ''));
                    else if (next === 'set_brand') setBulkActionValue(String(data.brands[0]?.id || ''));
                    else if (next === 'set_supplier') setBulkActionValue(String(data.suppliers[0]?.id || ''));
                    else if (next === 'set_feature') {
                      const firstF = (data.productFeatures || [])[0];
                      setBulkFeatureId(firstF ? String(firstF.id) : '');
                      setBulkFeatureValueId(firstF?.values?.[0] ? String(firstF.values[0].id) : '');
                      setBulkFeatureCustomValue('');
                    } else if (next === 'apply_margin_pct') setBulkActionValue('35');
                    else if (next === 'set_buffer_stock') setBulkActionValue('2');
                    else setBulkActionValue('5');
                  }}
                  className="px-2.5 py-1.5 border border-blue-300 rounded bg-white font-semibold text-slate-800"
                >
                  <option value="adjust_price_pct">Ajuster prix TTC (±%)</option>
                  <option value="adjust_price_eur">Ajuster prix TTC (±€)</option>
                  <option value="apply_margin_pct">Recalculer marge sur achat (%)</option>
                  <option value="activate">Activer en boutique</option>
                  <option value="deactivate">Désactiver (hors-ligne)</option>
                  <option value="set_category">Changer catégorie</option>
                  <option value="set_brand">Changer marque</option>
                  <option value="set_supplier">Changer fournisseur par défaut</option>
                  <option value="set_feature">Ajouter une caractéristique</option>
                  <option value="set_buffer_stock">Définir stock tampon</option>
                  <option value="enqueue_ai_seo">Mettre en file SEO IA (CRON)</option>
                </select>

                {bulkActionType === 'set_category' && (
                  <select
                    value={bulkActionValue}
                    onChange={(e) => setBulkActionValue(e.target.value)}
                    className="px-2.5 py-1.5 border border-blue-300 rounded bg-white"
                  >
                    {data.categories.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                )}
                {bulkActionType === 'set_brand' && (
                  <select
                    value={bulkActionValue}
                    onChange={(e) => setBulkActionValue(e.target.value)}
                    className="px-2.5 py-1.5 border border-blue-300 rounded bg-white"
                  >
                    {data.brands.map((b) => (
                      <option key={b.id} value={b.id}>{b.name}</option>
                    ))}
                  </select>
                )}
                {bulkActionType === 'set_supplier' && (
                  <select
                    value={bulkActionValue}
                    onChange={(e) => setBulkActionValue(e.target.value)}
                    className="px-2.5 py-1.5 border border-blue-300 rounded bg-white"
                  >
                    {data.suppliers.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                )}
                {bulkActionType === 'set_feature' && (
                  <>
                    <select
                      value={bulkFeatureId}
                      onChange={(e) => {
                        const fid = e.target.value;
                        setBulkFeatureId(fid);
                        const feat = (data.productFeatures || []).find((f) => String(f.id) === fid);
                        setBulkFeatureValueId(feat?.values?.[0] ? String(feat.values[0].id) : '');
                      }}
                      className="px-2.5 py-1.5 border border-blue-300 rounded bg-white"
                    >
                      <option value="">— Caractéristique —</option>
                      {(data.productFeatures || []).map((f) => (
                        <option key={f.id} value={f.id}>{f.name}</option>
                      ))}
                    </select>
                    {(() => {
                      const feat = (data.productFeatures || []).find((f) => String(f.id) === bulkFeatureId);
                      return (
                        <>
                          {feat && (feat.values || []).length > 0 && (
                            <select
                              value={bulkFeatureValueId}
                              onChange={(e) => setBulkFeatureValueId(e.target.value)}
                              className="px-2.5 py-1.5 border border-blue-300 rounded bg-white"
                            >
                              <option value="">— Valeur prédéfinie —</option>
                              {feat.values.map((v) => (
                                <option key={v.id} value={v.id}>{v.value}</option>
                              ))}
                            </select>
                          )}
                          <input
                            type="text"
                            value={bulkFeatureCustomValue}
                            onChange={(e) => setBulkFeatureCustomValue(e.target.value)}
                            placeholder="ou valeur personnalisée"
                            className="w-40 px-2.5 py-1.5 border border-blue-300 rounded bg-white"
                          />
                        </>
                      );
                    })()}
                  </>
                )}
                {(bulkActionType === 'adjust_price_pct' ||
                  bulkActionType === 'adjust_price_eur' ||
                  bulkActionType === 'apply_margin_pct' ||
                  bulkActionType === 'set_buffer_stock') && (
                  <input
                    type="number"
                    step="0.5"
                    value={bulkActionValue}
                    onChange={(e) => setBulkActionValue(e.target.value)}
                    placeholder="Valeur"
                    className="w-24 px-2.5 py-1.5 border border-blue-300 rounded bg-white font-mono"
                  />
                )}

                <button
                  type="button"
                  disabled={bulkBusy}
                  onClick={handleApplyBulkAction}
                  className="px-3.5 py-1.5 bg-blue-700 hover:bg-blue-800 text-white font-semibold rounded-md cursor-pointer disabled:opacity-50"
                >
                  {bulkBusy ? 'Application…' : 'Appliquer en masse'}
                </button>
              </div>
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                  <th className="py-2.5 pl-4 pr-2 w-8">
                    <input
                      type="checkbox"
                      aria-label="Sélectionner la page"
                      checked={
                        paginatedProducts.length > 0 &&
                        paginatedProducts.every((pp) => selectedProductIds.includes(pp.id))
                      }
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedProductIds((prev) =>
                            Array.from(new Set([...prev, ...paginatedProducts.map((pp) => pp.id)]))
                          );
                        } else {
                          const pageIds = new Set(paginatedProducts.map((pp) => pp.id));
                          setSelectedProductIds((prev) => prev.filter((id) => !pageIds.has(id)));
                        }
                      }}
                      className="cursor-pointer"
                    />
                  </th>
                  {activeProductCols.map((col) => (
                    <SortableTh
                      key={col.id}
                      label={col.customLabel || col.def.label}
                      sortKey={(col.id in { product: 1, category_brand: 1, pricing: 1, stocks: 1, marketplace_stock: 1, supplier: 1, warranty_condition: 1, status: 1, sku: 1, ean13: 1, margin: 1 } ? col.id : 'product') as any}
                      sort={productSort}
                      onSort={toggleProductSort}
                      align={col.id === 'pricing' ? 'right' : col.id === 'status' ? 'center' : 'left'}
                      className="py-2.5 px-4"
                    />
                  ))}
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-300 text-sm">
                {paginatedProducts.length === 0 ? (
                  <tr>
                    <td colSpan={activeProductCols.length + 2} className="py-10 text-center text-sm text-slate-500">
                      Aucun produit ne correspond à votre recherche.
                    </td>
                  </tr>
                ) : (
                  paginatedProducts.map((p) => {
                    const cover = p.images.find((i) => i.isCover) || p.images[0];
                    const cat = p.categoryId ? categoryMap.get(p.categoryId) : undefined;
                    const subCat = p.subCategoryId ? categoryMap.get(p.subCategoryId) : undefined;
                    const brand = p.brandId ? brandMap.get(p.brandId) : undefined;
                    const supplier = p.defaultSupplierId ? supplierMap.get(p.defaultSupplierId) : undefined;
                    const warranty = p.warrantyId ? warrantyMap.get(p.warrantyId) : undefined;
                    const condition = p.conditionId ? conditionMap.get(p.conditionId) : undefined;
                    const offlineDocsCount =
                      (p.supplierDocs || []).filter((d) => !d.isActive).length +
                      (manualsIndex.offlineCount.get(p.id) || 0);
                    const activeManualsForProd = manualsIndex.activeFinalized.get(p.id) || [];
                    const finalizedAiVidsForProd = finalizedAiVideosByProduct.get(p.id) || [];
                    const firstPreviewVideo: PreviewableVideo | null = (() => {
                      const direct = (p.videos || [])[0];
                      if (direct) {
                        const linkedAi = direct.url.startsWith('ai_studio_project:')
                          ? finalizedAiVidsForProd.find((a) => a.id === Number(direct.url.replace('ai_studio_project:', '')))
                          : finalizedAiVidsForProd.find((a) => direct.sourceType === 'ai_studio' && (a.renderedVideoUrl === direct.url || a.title === direct.title));
                        return {
                          title: direct.title,
                          url: direct.url,
                          sourceType: direct.sourceType,
                          posterUrl: direct.posterUrl || linkedAi?.thumbnailUrl || linkedAi?.scenes?.[0]?.mediaUrl,
                          hookText: linkedAi?.hookText,
                          ctaText: linkedAi?.ctaText,
                          priceLabel: linkedAi?.priceLabel,
                          brandColor: linkedAi?.brandColor,
                          scenes: linkedAi?.scenes,
                        };
                      }
                      const ai = finalizedAiVidsForProd[0];
                      if (ai) {
                        return {
                          title: ai.title,
                          url: ai.renderedVideoUrl || `ai_studio_project:${ai.id}`,
                          sourceType: 'ai_studio',
                          posterUrl: ai.thumbnailUrl || ai.scenes?.[0]?.mediaUrl,
                          hookText: ai.hookText,
                          ctaText: ai.ctaText,
                          priceLabel: ai.priceLabel,
                          brandColor: ai.brandColor,
                          scenes: ai.scenes,
                        };
                      }
                      return null;
                    })();
                    const activeVideosCount =
                      (p.videos || []).length +
                      finalizedAiVidsForProd.filter(
                        (av) =>
                          !(p.videos || []).some(
                            (dv) =>
                              dv.url === `ai_studio_project:${av.id}` ||
                              (av.renderedVideoUrl && dv.url === av.renderedVideoUrl)
                          )
                      ).length;
                    const totalDocsCount =
                      (p.supplierDocs || []).length +
                      (manualsIndex.allCount.get(p.id) || 0);
                    const badge = getProductBadge(p);
                    const vendableVirtual = Math.max(0, p.virtualStock - p.bufferStock);

                    return (
                      <tr key={p.id} className={`border-b border-slate-300 hover:bg-blue-50/35 transition-colors ${selectedProductIds.includes(p.id) ? 'bg-blue-50/50' : 'odd:bg-white even:bg-slate-50/40'}`}>
                        <td className="py-3 pl-4 pr-2 w-8">
                          <input
                            type="checkbox"
                            aria-label={`Sélectionner ${p.name}`}
                            checked={selectedProductIds.includes(p.id)}
                            onChange={() => toggleSelectProduct(p.id)}
                            className="cursor-pointer"
                          />
                        </td>
                        {activeProductCols.map((col) => {
                          const det = col.detailLevel === 'detailed';
                          const act = col.clickAction;
                          switch (col.id) {
                            case 'product':
                              return (
                                <td key={col.id} className="py-3 px-4">
                                  <div className="flex items-center gap-3">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (act === 'open_product_modal') setEditingProduct(p);
                                        else if (act === 'copy_value') {
                                          navigator.clipboard?.writeText(p.sku);
                                          onToast(`SKU copié : ${p.sku}`);
                                        }
                                      }}
                                      className="shrink-0 cursor-pointer"
                                    >
                                      <ProductThumb url={cover?.url} alt={cover?.metaTitle || p.name} />
                                    </button>
                                    <div className="min-w-0">
                                      <div className="font-medium text-slate-900 truncate max-w-[260px] flex items-center gap-1.5">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            if (act === 'open_product_modal') setEditingProduct(p);
                                            else if (act === 'copy_value') {
                                              navigator.clipboard?.writeText(p.sku);
                                              onToast(`SKU copié : ${p.sku}`);
                                            }
                                          }}
                                          className={`truncate text-left ${act !== 'none' ? 'hover:text-blue-700 hover:underline cursor-pointer' : 'cursor-default'}`}
                                        >
                                          <HighlightText text={p.name} query={deferredSearch} />
                                        </button>
                                        {p.isPack && (
                                          <span className="px-1.5 py-0.5 text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 rounded shrink-0">
                                            PACK
                                          </span>
                                        )}
                                      </div>
                                      <ProductIdentifiersStack
                                        sku={p.sku}
                                        supplierSku={p.supplierSku || p.supplierLinks?.[0]?.supplierSku || ''}
                                        ean13={p.ean13}
                                        supplierEan13={p.supplierEan13}
                                        mpn={p.manufacturerCode}
                                        supplierMpn={p.supplierMpn}
                                        query={deferredSearch}
                                        variantsCount={det ? p.variants.length : undefined}
                                      />
                                      {deferredSearch.trim() && (() => {
                                        const extraHits: Array<{ label: string; value: string; isSupplier?: boolean }> = [];
                                        const qToks = deferredSearch
                                          .trim()
                                          .toLowerCase()
                                          .split(/\s+/)
                                          .filter(Boolean);
                                        const hitsValue = (val?: string | null) => {
                                          const low = (val || '').trim().toLowerCase();
                                          return Boolean(low && qToks.some((t) => low.includes(t)));
                                        };
                                        for (const l of (p.supplierLinks || []).slice(1)) {
                                          if (hitsValue(l.supplierSku)) {
                                            extraHits.push({ label: 'SKU Fourn.', value: l.supplierSku, isSupplier: true });
                                          }
                                        }
                                        for (const v of p.variants || []) {
                                          if (hitsValue(v.sku)) extraHits.push({ label: `Décl. SKU (${v.label})`, value: v.sku });
                                          if (hitsValue(v.ean13)) extraHits.push({ label: `Décl. EAN (${v.label})`, value: v.ean13 });
                                          if (hitsValue(v.manufacturerCode)) extraHits.push({ label: `Décl. MPN (${v.label})`, value: v.manufacturerCode || '' });
                                          if (hitsValue(v.supplierSku)) extraHits.push({ label: `Décl. SKU Fourn. (${v.label})`, value: v.supplierSku!, isSupplier: true });
                                          if (hitsValue(v.supplierEan13)) extraHits.push({ label: `Décl. EAN Fourn. (${v.label})`, value: v.supplierEan13!, isSupplier: true });
                                          if (hitsValue(v.supplierMpn)) extraHits.push({ label: `Décl. MPN Fourn. (${v.label})`, value: v.supplierMpn!, isSupplier: true });
                                        }
                                        const descSnippet = getMatchedSnippet(p.shortDescription || p.description, deferredSearch);
                                        if (extraHits.length === 0 && !descSnippet) return null;
                                        return (
                                          <div className="flex flex-col gap-0.5 mt-1">
                                            {extraHits.length > 0 && (
                                              <div className="flex flex-wrap gap-1">
                                                {extraHits.slice(0, 4).map((m, mi) => (
                                                  <span
                                                    key={mi}
                                                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border font-mono ${
                                                      m.isSupplier
                                                        ? 'bg-slate-200/90 border-slate-300 text-slate-700 text-[9.5px]'
                                                        : 'bg-yellow-50 border-yellow-300 text-slate-900 text-[10px]'
                                                    }`}
                                                  >
                                                    <span className="font-sans font-semibold text-slate-600">{m.label} :</span>
                                                    <HighlightText text={m.value} query={deferredSearch} />
                                                  </span>
                                                ))}
                                              </div>
                                            )}
                                            {descSnippet && (
                                              <div className="text-[10px] text-slate-600 line-clamp-1">
                                                <HighlightText text={descSnippet} query={deferredSearch} />
                                              </div>
                                            )}
                                          </div>
                                        );
                                      })()}
                                      {(activeVideosCount > 0 || activeManualsForProd.length > 0) && (
                                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                                          {activeVideosCount > 0 && firstPreviewVideo && (
                                            <button
                                              type="button"
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                setPreviewVideoModal(firstPreviewVideo);
                                              }}
                                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-violet-50 hover:bg-violet-100 text-violet-700 border border-violet-200 text-[10px] font-semibold cursor-pointer"
                                              title="Visualiser la vidéo produit active"
                                            >
                                              <Play className="w-2.5 h-2.5" />
                                              <span>Vidéo active ({activeVideosCount})</span>
                                            </button>
                                          )}
                                          {activeManualsForProd.length > 0 && (
                                            <button
                                              type="button"
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                downloadProductManualPdf({
                                                  manual: activeManualsForProd[0],
                                                  langIso: 'fr',
                                                  companyName: data.company?.tradeName || data.company?.companyName,
                                                });
                                              }}
                                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-[10px] font-semibold cursor-pointer"
                                              title="Télécharger le mode d’emploi PDF actif"
                                            >
                                              <BookOpen className="w-2.5 h-2.5" />
                                              <span>Mode d’emploi PDF ({activeManualsForProd.length})</span>
                                            </button>
                                          )}
                                        </div>
                                      )}
                                      {det && offlineDocsCount > 0 && (
                                        <div className="text-[10px] text-amber-700 font-medium mt-0.5">
                                          {offlineDocsCount} notice / RoHS hors ligne
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                </td>
                              );

                            case 'category_brand': {
                              const defaultCat = p.defaultCategoryId ? categoryMap.get(p.defaultCategoryId) : undefined;
                              const assignedCatIds =
                                (p.categoryIds || []).length > 0
                                  ? p.categoryIds!
                                  : [p.categoryId, p.subCategoryId].filter((id): id is number => id != null);
                              const extraCount = Math.max(
                                0,
                                assignedCatIds.filter((id) => id !== p.categoryId && id !== p.subCategoryId).length
                              );
                              return (
                                <td
                                  key={col.id}
                                  className="py-3 px-4 text-xs"
                                  onClick={() => {
                                    if (act === 'filter_by_value' && (p.defaultCategoryId || p.categoryId)) {
                                      setCategoryFilter(String(p.defaultCategoryId || p.categoryId));
                                    } else if (act === 'open_product_modal') {
                                      setEditingProduct(p);
                                    }
                                  }}
                                >
                                  <div className={`font-medium text-slate-800 ${act !== 'none' ? 'cursor-pointer hover:text-blue-700' : ''}`}>
                                    {cat?.name ? <HighlightText text={cat.name} query={deferredSearch} /> : 'Sans catégorie'}
                                    {det && subCat && (
                                      <>
                                        {' › '}
                                        <HighlightText text={subCat.name} query={deferredSearch} />
                                      </>
                                    )}
                                    {extraCount > 0 && (
                                      <span className="ml-1.5 inline-flex items-center px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-bold">
                                        +{extraCount}
                                      </span>
                                    )}
                                  </div>
                                  {det && defaultCat && (
                                    <div className="text-[10px] text-emerald-700 font-semibold">
                                      Par défaut : <HighlightText text={defaultCat.name} query={deferredSearch} />
                                    </div>
                                  )}
                                  {det && brand && (
                                    <div className="text-[11px] text-slate-500">
                                      Marque : <HighlightText text={brand.name} query={deferredSearch} />
                                    </div>
                                  )}
                                </td>
                              );
                            }

                            case 'supplier':
                              return (
                                <td
                                  key={col.id}
                                  className="py-3 px-4 text-xs"
                                  onClick={() => act === 'open_product_modal' && setEditingProduct(p)}
                                >
                                  <div className="font-medium text-slate-800">
                                    {supplier?.name ? <HighlightText text={supplier.name} query={deferredSearch} /> : 'Stock interne'}
                                  </div>
                                  {det && (
                                    <div className="text-[11px] text-slate-500">
                                      {p.depotLocation ? (
                                        <>
                                          Rayon : <HighlightText text={p.depotLocation} query={deferredSearch} />
                                        </>
                                      ) : (
                                        <HighlightText text={badge?.label || 'Standard'} query={deferredSearch} />
                                      )}
                                    </div>
                                  )}
                                </td>
                              );

                            case 'pricing':
                              return (
                                <td
                                  key={col.id}
                                  className="py-3 px-4 text-right font-mono text-xs tabular-nums whitespace-nowrap"
                                  onClick={() => act === 'open_product_modal' && setEditingProduct(p)}
                                >
                                  <div className="text-sm font-semibold text-slate-900">
                                    {formatEur(p.salePriceTtc)}
                                  </div>
                                  {det && (
                                    <>
                                      <div className="text-[10px] text-slate-400">
                                        {formatDualEurUsd(p.salePriceTtc, data.currencies)} · Achat {formatEur(p.purchasePriceHt)}
                                      </div>
                                      <div className="text-[11px] font-semibold text-emerald-700">
                                        Marge {p.marginPercent.toFixed(1)}% (+{formatEur(p.marginAmount)})
                                      </div>
                                    </>
                                  )}
                                </td>
                              );

                            case 'stock':
                              return (
                                <td
                                  key={col.id}
                                  className="py-3 px-4 font-mono text-xs tabular-nums"
                                  onClick={() => act === 'open_product_modal' && setEditingProduct(p)}
                                >
                                  <div className="text-slate-800 whitespace-nowrap">
                                    Int: <strong>{p.internalStock}</strong> · Virt: <strong>{vendableVirtual}</strong>
                                  </div>
                                  {(() => {
                                    const inc = incomingByProduct[String(p.id)];
                                    const qty = inc?.totalIncomingQty || 0;
                                    const firstOrd = inc?.orders?.[0];
                                    return (
                                      <div
                                        className={`text-[10.5px] font-sans whitespace-nowrap mt-0.5 ${
                                          qty > 0 ? 'text-sky-800 font-semibold' : 'text-slate-400'
                                        }`}
                                        title={
                                          qty > 0 && inc?.orders
                                            ? inc.orders
                                                .map(
                                                  (o) =>
                                                    `${o.orderNumber} (${o.supplierName}) : ${o.quantityIncoming} u.${
                                                      o.variantLabel ? ` [${o.variantLabel}]` : ''
                                                    } — ${o.statusLabel}`
                                                )
                                                .join('\n')
                                            : 'Aucun arrivage fournisseur en cours'
                                        }
                                      >
                                        Arrivage :{' '}
                                        <span className="font-mono">
                                          {qty > 0 ? `${qty} u.` : '00 u.'}
                                        </span>
                                        {qty > 0 && firstOrd && (
                                          <span className="text-[10px] font-normal text-sky-700 ml-1">
                                            ({firstOrd.supplierName})
                                          </span>
                                        )}
                                      </div>
                                    );
                                  })()}
                                  {det && (
                                    <div className="text-[11px] text-slate-500 font-sans whitespace-nowrap">
                                      {p.depotLocation ? (
                                        <>
                                          Dépôt: <HighlightText text={p.depotLocation} query={deferredSearch} />
                                        </>
                                      ) : (
                                        `Tampon: ${p.bufferStock}`
                                      )}
                                      {p.supplierWarehouseStocks && p.supplierWarehouseStocks.length > 0 && (
                                        <span className="ml-1.5">
                                          {p.supplierWarehouseStocks
                                            .filter((w) => w.stock > 0)
                                            .map((w) => `${WAREHOUSE_FLAGS[w.countryCode] || w.countryCode}${w.stock}`)
                                            .join(' ')}
                                        </span>
                                      )}
                                    </div>
                                  )}
                                </td>
                              );

                            case 'condition_warranty':
                              return (
                                <td
                                  key={col.id}
                                  className="py-3 px-4 text-xs"
                                  onClick={() => act === 'open_product_modal' && setEditingProduct(p)}
                                >
                                  <div className="font-medium text-slate-800">
                                    <HighlightText text={condition?.name || 'Neuf'} query={deferredSearch} />
                                  </div>
                                  {det && (
                                    <div className="text-[11px] text-slate-500">
                                      <HighlightText text={warranty?.name || 'Garantie par défaut'} query={deferredSearch} />
                                    </div>
                                  )}
                                </td>
                              );

                            case 'docs_manuals':
                              return (
                                <td
                                  key={col.id}
                                  className="py-3 px-4 text-xs"
                                  onClick={() => act === 'open_product_modal' && setEditingProduct(p)}
                                >
                                  {totalDocsCount === 0 ? (
                                    <span className="text-slate-400">Aucun</span>
                                  ) : (
                                    <div className="space-y-0.5">
                                      <span
                                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                          offlineDocsCount > 0
                                            ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                            : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                        }`}
                                      >
                                        <FileText className="w-3 h-3" />
                                        {offlineDocsCount > 0 ? `${offlineDocsCount} hors ligne` : `${totalDocsCount} actif(s)`}
                                      </span>
                                    </div>
                                  )}
                                </td>
                              );

                            case 'status':
                              return (
                                <td key={col.id} className="py-3 px-4 text-center">
                                  <button
                                    type="button"
                                    disabled={!canWrite}
                                    onClick={() => toggleProductActive(p)}
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium border cursor-pointer disabled:opacity-50 ${
                                      p.isActive
                                        ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                        : 'bg-slate-100 border-slate-200 text-slate-500'
                                    }`}
                                  >
                                    {p.isActive ? <CheckCircle2 className="w-3 h-3" /> : <Ban className="w-3 h-3" />}
                                    {p.isActive ? 'Actif' : 'Inactif'}
                                  </button>
                                </td>
                              );

                            default:
                              return <td key={col.id} className="py-3 px-4 text-xs">—</td>;
                          }
                        })}
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={!canWrite}
                              onClick={() => setEditingProduct(p)}
                              className="p-1.5 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded cursor-pointer disabled:opacity-40"
                              title="Éditer la fiche produit"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                requestDelete({
                                  title: 'Supprimer le produit',
                                  itemName: `${p.name} (${p.sku})`,
                                  canDelete,
                                  roleName: data.currentEmployee?.roleName,
                                  onConfirm: async () => {
                                    await apiFetch(`/api/products/${p.id}`, { method: 'DELETE' });
                                    onToast('Produit supprimé du catalogue.');
                                    await onRefresh();
                                  },
                                })
                              }
                              className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded cursor-pointer"
                              title="Supprimer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                            <a
                              href={`/?view=store&previewProduct=${p.id}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="p-1.5 text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 rounded inline-flex items-center justify-center"
                              title="Prévisualiser la page du produit côté boutique (nouvel onglet)"
                              aria-label={`Prévisualiser ${p.name} sur la boutique`}
                            >
                              <Eye className="w-4 h-4" />
                            </a>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          <AdminPaginationBar
            totalItems={sortedFilteredProducts.length}
            page={productPage}
            pageSize={productPageSize}
            onPageChange={setProductPage}
            onPageSizeChange={setProductPageSize}
            pageSizeOptions={[50, 100, 250, 500, 1000]}
            itemLabel="produits"
          />
          </>
          )}
        </div>
      )}

      {/* TAB: TOUS LES BROUILLONS */}
      {activeTab === 'all_drafts' && (
        <CentralDraftsView
          data={data}
          initialWorkbench={null}
          onRefresh={onRefresh}
          onToast={onToast}
          requestDelete={requestDelete}
          canWrite={canWrite}
          canDelete={canDelete}
          onEditProduct={(pid) => {
            const prod = data.products.find((p) => p.id === pid);
            if (prod) {
              setIsCreatingProduct(false);
              setEditingProduct(prod);
            }
          }}
          onOpenVideoProject={(vid) => onOpenVideoStudio?.(vid)}
        />
      )}

      {/* TAB 2: CATEGORIES & SOUS-CATEGORIES */}
      {activeTab === 'categories' && (
        <CategoriesSortableTable
          data={data}
          items={orderedCategories}
          products={data.products}
          canWrite={canWrite}
          canDelete={canDelete}
          roleName={data.currentEmployee?.roleName}
          onToast={onToast}
          onOpenColumnsModal={() => setColumnsModalListKey('categories')}
          onFilterProductsByCategory={(catId) => {
            setCategoryFilter(String(catId));
            setSearch('');
            setStatusFilter('all');
            setSupplierFilter('all');
            setActiveTab('products');
          }}
          onBatchSetActive={async (catIds, active) => {
            try {
              for (const cid of catIds) {
                const target = data.categories.find((c) => c.id === cid);
                if (!target || target.isActive === active) continue;
                await apiFetch(`/api/categories/${cid}`, {
                  method: 'PUT',
                  body: JSON.stringify({ ...target, isActive: active }),
                });
              }
              await onRefresh();
              onToast(`${catIds.length} catégorie(s) ${active ? 'activée(s)' : 'masquée(s)'}.`);
            } catch (err: any) {
              onToast(err?.message || 'Erreur mise à jour groupée.', 'error');
            }
          }}
          onToggleActive={toggleCategoryActive}
          onEdit={(cat) => setCatModal(cat)}
          onDelete={(cat) =>
            requestDelete({
              title: 'Supprimer la catégorie',
              itemName: cat.name,
              canDelete,
              roleName: data.currentEmployee?.roleName,
              onConfirm: async () => {
                await apiFetch(`/api/categories/${cat.id}`, { method: 'DELETE' });
                await onRefresh();
                onToast('Catégorie supprimée.');
              },
            })
          }
        />
      )}

      {/* TAB 4: REGLES DE MARGE */}
      {activeTab === 'margin_rules' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Règle</th>
                  <th className="py-2.5 px-4">Formule</th>
                  <th className="py-2.5 px-4">Tranche achat HT</th>
                  <th className="py-2.5 px-4">Port & Arrondi</th>
                  <th className="py-2.5 px-4 text-center">État</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {data.marginRules.map((r) => {
                  const sup = data.suppliers.find((s) => s.id === r.supplierId);
                  const cat = data.categories.find((c) => c.id === r.categoryId);
                  return (
                    <tr key={r.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{r.name}</div>
                        <div className="text-xs text-slate-500">
                          Priorité {r.priority}
                          {sup ? ` · Fournisseur: ${sup.name}` : ''}
                          {cat ? ` · Catégorie: ${cat.name}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs font-semibold text-blue-700">
                        {r.calcType === 'percentage' && `+${r.value} %`}
                        {r.calcType === 'fixed' && `+${formatEur(r.value)}`}
                        {r.calcType === 'coefficient' && `×${r.value}`}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-600 tabular-nums">
                        {r.minPurchaseHt} € – {r.maxPurchaseHt} €
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">
                        <div>{r.freeShippingByAddingCost ? 'Port intégré (livraison offerte)' : r.includeSupplierShipping ? 'Base achat + port' : 'Base achat seul'}</div>
                        <div className="text-slate-400">Arrondi : {r.roundingRule === 'none' ? 'Exact' : r.roundingRule}</div>
                      </td>
                      <td className="py-3 px-4 text-center">
                        <button
                          type="button"
                          disabled={!canWrite}
                          onClick={() => toggleRuleActive(r)}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium border cursor-pointer disabled:opacity-50 ${
                            r.isActive
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                              : 'bg-slate-100 border-slate-200 text-slate-500'
                          }`}
                        >
                          {r.isActive ? <CheckCircle2 className="w-3 h-3" /> : <Ban className="w-3 h-3" />}
                          {r.isActive ? 'Active' : 'Inactive'}
                        </button>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={!canWrite}
                            onClick={() => setRuleModal(r)}
                            className="p-1.5 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded cursor-pointer disabled:opacity-40"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              requestDelete({
                                title: 'Supprimer la règle de marge',
                                itemName: r.name,
                                canDelete,
                                roleName: data.currentEmployee?.roleName,
                                onConfirm: async () => {
                                  await apiFetch(`/api/margin-rules/${r.id}`, { method: 'DELETE' });
                                  onToast('Règle supprimée.');
                                  await onRefresh();
                                },
                              })
                            }
                            className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 5: DELAIS & LOGOS DE LIVRAISON */}
      {activeTab === 'delivery_badges' && (
        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Textes & Logos optionnels des délais de livraison selon le stock</h3>
            <p className="text-xs text-slate-500">
              Activez ou désactivez l’affichage d’un logo personnalisé (upload ou URL) pour chaque état de stock.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {data.deliveryBadges.map((badge) => {
              const draft = badgeDrafts[badge.id] || {
                label: badge.label,
                subLabel: badge.subLabel,
                color: badge.color,
                minDays: badge.minDays,
                maxDays: badge.maxDays,
                logoUrl: badge.logoUrl,
                showLogo: badge.showLogo,
                isActive: badge.isActive,
              };
              const updateDraft = (patch: Partial<typeof draft>) =>
                setBadgeDrafts((prev) => ({ ...prev, [badge.id]: { ...draft, ...patch } }));

              const stateNames: Record<string, string> = {
                in_stock_internal: 'Stock interne disponible',
                low_stock: 'Stock interne faible',
                supplier_virtual: 'Stock virtuel fournisseur (Dropshipping)',
                out_of_stock: 'Rupture / Réapprovisionnement',
              };

              return (
                <div key={badge.id} className="border border-slate-200 rounded-lg p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-700">{stateNames[badge.stockState] || badge.stockState}</span>
                    <div className="flex items-center gap-2 text-xs font-semibold" style={{ color: draft.color }}>
                      {draft.showLogo && draft.logoUrl ? (
                        <img src={draft.logoUrl} alt="" className="w-5 h-5 object-contain rounded" />
                      ) : (
                        <Truck className="w-4 h-4" />
                      )}
                      <span>{draft.minDays}–{draft.maxDays} j</span>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-500 mb-1">Texte principal affiché</label>
                    <input
                      type="text"
                      value={draft.label}
                      onChange={(e) => updateDraft({ label: e.target.value })}
                      className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-500 mb-1">Sous-texte / précision logistique</label>
                    <input
                      type="text"
                      value={draft.subLabel}
                      onChange={(e) => updateDraft({ subLabel: e.target.value })}
                      className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-md"
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-xs text-slate-500 mb-1">Couleur</label>
                      <input
                        type="color"
                        value={draft.color}
                        onChange={(e) => updateDraft({ color: e.target.value })}
                        className="w-full h-9 p-1 border border-slate-300 rounded-md cursor-pointer"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-500 mb-1">Min (jours)</label>
                      <input
                        type="number"
                        value={draft.minDays}
                        onChange={(e) => updateDraft({ minDays: Number(e.target.value) })}
                        className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-md font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-500 mb-1">Max (jours)</label>
                      <input
                        type="number"
                        value={draft.maxDays}
                        onChange={(e) => updateDraft({ maxDays: Number(e.target.value) })}
                        className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-md font-mono"
                      />
                    </div>
                  </div>

                  {/* Logo optionnel + toggle */}
                  <div className="p-2.5 bg-slate-50 border border-slate-200 rounded space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={draft.showLogo}
                          onChange={(e) => updateDraft({ showLogo: e.target.checked })}
                        />
                        <span>Afficher un logo personnalisé</span>
                      </label>
                      <label className="px-2 py-1 bg-white border border-slate-300 hover:bg-slate-100 rounded text-[11px] font-medium cursor-pointer inline-flex items-center gap-1">
                        <Upload className="w-3 h-3" />
                        Importer logo
                        <input type="file" accept="image/*" className="hidden" onChange={(e) => handleBadgeLogoFile(badge.id, e)} />
                      </label>
                    </div>
                    <input
                      type="text"
                      value={draft.logoUrl}
                      onChange={(e) => updateDraft({ logoUrl: e.target.value })}
                      placeholder="URL ou image importée..."
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                    />
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={draft.isActive}
                        onChange={(e) => updateDraft({ isActive: e.target.checked })}
                      />
                      <span>Actif</span>
                    </label>
                    <button
                      type="button"
                      disabled={savingBadgeId === badge.id || !canWrite}
                      onClick={() => handleSaveBadge(badge.id)}
                      className="px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium rounded-md flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{savingBadgeId === badge.id ? 'Enregistrement...' : 'Enregistrer'}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Modal Catégorie / Sous-catégorie avec SEO PrestaShop complet */}
      {catModal && (() => {
        const frSeo: any = (catModal.translations as any)?.fr || {};
        const updateFrSeo = (patch: Record<string, any>) => {
          setCatModal({
            ...catModal,
            translations: {
              ...(catModal.translations || {}),
              fr: { ...frSeo, ...patch },
            } as any,
          });
        };
        const previewSlug = (catModal.slug || catModal.name || 'categorie')
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '');
        const previewTitle = frSeo.metaTitle || `${catModal.name || 'Nom de la catégorie'} — ${data.company?.tradeName || 'Boutique'}`;
        const previewDesc = frSeo.metaDescription || catModal.description || 'Découvrez notre sélection de produits livrés rapidement avec garantie.';
        const shopHost = (data.company?.website || 'https://votre-boutique.fr').replace(/\/$/, '');
        return (
          <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
            <form onSubmit={saveCategory} className="bg-white rounded-lg border border-slate-200 max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-xl">
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between shrink-0">
                <h3 className="text-sm font-bold text-slate-900">
                  {catModal.id ? `Modifier : ${catModal.name}` : 'Créer une catégorie ou sous-catégorie'}
                </h3>
                <button type="button" onClick={() => setCatModal(null)} className="text-slate-400 hover:text-slate-600 cursor-pointer"><X className="w-4 h-4" /></button>
              </div>
              <div className="p-5 space-y-4 text-xs overflow-y-auto">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Nom de la catégorie *</label>
                    <input
                      required
                      value={catModal.name || ''}
                      onChange={(e) => setCatModal({ ...catModal, name: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Catégorie parente (vide = racine)</label>
                    <select
                      value={catModal.parentId ?? ''}
                      onChange={(e) => setCatModal({ ...catModal, parentId: e.target.value ? Number(e.target.value) : null })}
                      className="w-full px-3 py-2 border border-slate-300 rounded bg-white"
                    >
                      <option value="">— Catégorie principale (racine) —</option>
                      {rootCats
                        .filter((rc) => rc.id !== catModal.id)
                        .map((rc) => (
                          <option key={rc.id} value={rc.id}>{rc.name}</option>
                        ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block font-medium text-slate-700 mb-1">Description éditoriale de la catégorie</label>
                  <textarea
                    rows={3}
                    value={catModal.description || ''}
                    onChange={(e) => setCatModal({ ...catModal, description: e.target.value })}
                    placeholder="Texte affiché sur la page catégorie pour vos clients et Google..."
                    className="w-full px-3 py-2 border border-slate-300 rounded"
                  />
                </div>

                {/* Bloc SEO PrestaShop */}
                <div className="border border-blue-200 bg-blue-50/40 rounded-lg p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-blue-900 flex items-center gap-1.5">
                      <Globe className="w-4 h-4 text-blue-700" />
                      Référencement naturel — SEO (façon PrestaShop)
                    </span>
                    <label className="flex items-center gap-1.5 text-[11px] font-medium text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={frSeo.robotsIndex !== false}
                        onChange={(e) => updateFrSeo({ robotsIndex: e.target.checked })}
                      />
                      <span>Autoriser l&apos;indexation Google (index, follow)</span>
                    </label>
                  </div>

                  {/* Aperçu SERP Google en direct */}
                  <div className="bg-white border border-slate-200 rounded-md p-3 space-y-1">
                    <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Aperçu résultat Google (SERP)</div>
                    <div className="text-[11px] text-emerald-700 truncate">{shopHost}/categorie/{previewSlug}</div>
                    <div className="text-sm font-semibold text-blue-800 truncate">{previewTitle}</div>
                    <div className="text-xs text-slate-600 line-clamp-2">{previewDesc}</div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="font-medium text-slate-700">Balise Meta Title</label>
                        <span className={`text-[10px] font-mono ${(frSeo.metaTitle || '').length > 65 ? 'text-amber-600 font-bold' : 'text-slate-400'}`}>
                          {(frSeo.metaTitle || '').length}/70 car.
                        </span>
                      </div>
                      <input
                        value={frSeo.metaTitle || ''}
                        onChange={(e) => updateFrSeo({ metaTitle: e.target.value })}
                        placeholder="Ex. Écouteurs Bluetooth & Audio sans fil | Ma Boutique"
                        className="w-full px-3 py-2 border border-slate-300 rounded bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">URL simplifiée (Slug)</label>
                      <input
                        value={catModal.slug || ''}
                        onChange={(e) => setCatModal({ ...catModal, slug: e.target.value })}
                        placeholder={previewSlug}
                        className="w-full px-3 py-2 border border-slate-300 rounded bg-white font-mono text-[11px]"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-medium text-slate-700">Meta Description</label>
                      <span className={`text-[10px] font-mono ${(frSeo.metaDescription || '').length > 160 ? 'text-amber-600 font-bold' : 'text-slate-400'}`}>
                        {(frSeo.metaDescription || '').length}/160 car.
                      </span>
                    </div>
                    <textarea
                      rows={2}
                      value={frSeo.metaDescription || ''}
                      onChange={(e) => updateFrSeo({ metaDescription: e.target.value })}
                      placeholder="Résumé attractif affiché sur Google pour inciter au clic..."
                      className="w-full px-3 py-2 border border-slate-300 rounded bg-white"
                    />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">Titre H1 SEO personnalisé</label>
                      <input
                        value={frSeo.seoH1 || ''}
                        onChange={(e) => updateFrSeo({ seoH1: e.target.value })}
                        placeholder="Laisser vide pour utiliser le nom de catégorie"
                        className="w-full px-3 py-2 border border-slate-300 rounded bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">Mots-clés SEO (séparés par des virgules)</label>
                      <input
                        value={frSeo.metaKeywords || ''}
                        onChange={(e) => updateFrSeo({ metaKeywords: e.target.value })}
                        placeholder="audio, bluetooth, écouteurs, haute fidélité"
                        className="w-full px-3 py-2 border border-slate-300 rounded bg-white"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block font-medium text-slate-700 mb-1">URL canonique (optionnel)</label>
                    <input
                      value={frSeo.canonicalUrl || ''}
                      onChange={(e) => updateFrSeo({ canonicalUrl: e.target.value })}
                      placeholder={`${shopHost}/categorie/${previewSlug}`}
                      className="w-full px-3 py-2 border border-slate-300 rounded bg-white font-mono text-[11px]"
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2 font-medium text-slate-700 cursor-pointer">
                  <input type="checkbox" checked={catModal.isActive !== false} onChange={(e) => setCatModal({ ...catModal, isActive: e.target.checked })} />
                  <span>Catégorie active et visible sur la boutique</span>
                </label>
              </div>
              <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2 shrink-0">
                <button type="button" onClick={() => setCatModal(null)} className="px-3.5 py-2 text-xs font-medium bg-white border border-slate-300 rounded cursor-pointer">Annuler</button>
                <button type="submit" className="px-4 py-2 text-xs font-semibold bg-blue-700 hover:bg-blue-800 text-white rounded cursor-pointer">Enregistrer</button>
              </div>
            </form>
          </div>
        );
      })()}

      {/* Modal Marque */}
      {brandModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={saveBrand} className="bg-white rounded-lg border border-slate-200 max-w-md w-full overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                {brandModal.id ? `Modifier : ${brandModal.name}` : 'Nouvelle marque'}
              </h3>
              <button type="button" onClick={() => setBrandModal(null)} className="text-slate-400 hover:text-slate-600"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Nom de la marque *</label>
                <input required value={brandModal.name || ''} onChange={(e) => setBrandModal({ ...brandModal, name: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded" />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Site Web</label>
                <input value={brandModal.website || ''} onChange={(e) => setBrandModal({ ...brandModal, website: e.target.value })} placeholder="https://..." className="w-full px-3 py-2 border border-slate-300 rounded" />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Description</label>
                <textarea rows={2} value={brandModal.description || ''} onChange={(e) => setBrandModal({ ...brandModal, description: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded" />
              </div>
              <label className="flex items-center gap-2 font-medium text-slate-700 cursor-pointer">
                <input type="checkbox" checked={brandModal.isActive !== false} onChange={(e) => setBrandModal({ ...brandModal, isActive: e.target.checked })} />
                <span>Marque active</span>
              </label>
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button type="button" onClick={() => setBrandModal(null)} className="px-3.5 py-2 text-xs font-medium bg-white border border-slate-300 rounded">Annuler</button>
              <button type="submit" className="px-4 py-2 text-xs font-semibold bg-blue-700 text-white rounded">Enregistrer</button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Règle de Marge */}
      {ruleModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={saveMarginRule} className="bg-white rounded-lg border border-slate-200 max-w-lg w-full overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                {ruleModal.id ? `Modifier la règle : ${ruleModal.name}` : 'Créer une règle de marge'}
              </h3>
              <button type="button" onClick={() => setRuleModal(null)} className="text-slate-400 hover:text-slate-600"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Nom de la règle *</label>
                <input required value={ruleModal.name || ''} onChange={(e) => setRuleModal({ ...ruleModal, name: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded" />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-slate-600 mb-1">Type</label>
                  <select value={ruleModal.calcType || 'percentage'} onChange={(e) => setRuleModal({ ...ruleModal, calcType: e.target.value as any })} className="w-full px-2 py-2 border border-slate-300 rounded bg-white">
                    <option value="percentage">Pourcentage (%)</option>
                    <option value="fixed">Marge fixe (€)</option>
                    <option value="coefficient">Coefficient (×)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Valeur</label>
                  <input type="number" step="0.01" value={ruleModal.value ?? 45} onChange={(e) => setRuleModal({ ...ruleModal, value: Number(e.target.value) })} className="w-full px-2 py-2 border border-slate-300 rounded font-mono" />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Priorité</label>
                  <input type="number" value={ruleModal.priority ?? 10} onChange={(e) => setRuleModal({ ...ruleModal, priority: Number(e.target.value) })} className="w-full px-2 py-2 border border-slate-300 rounded font-mono" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-600 mb-1">Fournisseur ciblé</label>
                  <select value={ruleModal.supplierId ?? ''} onChange={(e) => setRuleModal({ ...ruleModal, supplierId: e.target.value ? Number(e.target.value) : null })} className="w-full px-2 py-2 border border-slate-300 rounded bg-white">
                    <option value="">Tous</option>
                    {data.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Arrondi TTC</label>
                  <select value={ruleModal.roundingRule || '0.90'} onChange={(e) => setRuleModal({ ...ruleModal, roundingRule: e.target.value as any })} className="w-full px-2 py-2 border border-slate-300 rounded bg-white">
                    <option value="0.90">.90</option>
                    <option value="0.99">.99</option>
                    <option value="integer">Entier supérieur</option>
                    <option value="none">Sans arrondi</option>
                  </select>
                </div>
              </div>
              <label className="flex items-center gap-2 text-slate-700 cursor-pointer">
                <input type="checkbox" checked={ruleModal.includeSupplierShipping !== false} onChange={(e) => setRuleModal({ ...ruleModal, includeSupplierShipping: e.target.checked })} />
                <span>Inclure frais de port fournisseur dans la base de calcul</span>
              </label>
              <label className="flex items-center gap-2 text-slate-700 cursor-pointer">
                <input type="checkbox" checked={Boolean(ruleModal.freeShippingByAddingCost)} onChange={(e) => setRuleModal({ ...ruleModal, freeShippingByAddingCost: e.target.checked })} />
                <span>Livraison gratuite en intégrant le port au prix produit</span>
              </label>
              <label className="flex items-center gap-2 text-slate-700 cursor-pointer">
                <input type="checkbox" checked={ruleModal.isActive !== false} onChange={(e) => setRuleModal({ ...ruleModal, isActive: e.target.checked })} />
                <span>Règle active</span>
              </label>
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button type="button" onClick={() => setRuleModal(null)} className="px-3.5 py-2 text-xs font-medium bg-white border border-slate-300 rounded">Annuler</button>
              <button type="submit" className="px-4 py-2 text-xs font-semibold bg-blue-700 text-white rounded">Enregistrer</button>
            </div>
          </form>
        </div>
      )}

      {/* TAB 6: NOTICES & MODES D'EMPLOI PDF (IA + EN PRÉPARATION / FINALISÉ) */}
      {activeTab === 'manuals' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Notices & Modes d’emploi PDF multilingues ({(data.productManuals || []).length})
              </h3>
              <p className="text-xs text-slate-500">
                Reprenez vos notices en préparation à tout moment, traduisez un document fournisseur par IA, ou finalisez-les pour le téléchargement client.
              </p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Notice / Mode d’emploi</th>
                  <th className="py-2.5 px-4">Produit lié</th>
                  <th className="py-2.5 px-4">Statut</th>
                  <th className="py-2.5 px-4">Expiration client</th>
                  <th className="py-2.5 px-4">Langues PDF</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data.productManuals || []).length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-xs text-slate-500">
                      Aucune notice enregistrée. Créez-en une avec l’assistant IA ou depuis une fiche produit / un pré-import fournisseur.
                    </td>
                  </tr>
                ) : (
                  (data.productManuals || []).map((m) => {
                    const linkedProd = data.products.find((p) => p.id === m.productId);
                    const langKeys = Object.keys(m.translations || {});
                    return (
                      <tr key={m.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">{m.title}</div>
                          <div className="text-[11px] text-slate-500">
                            {m.schematized ? 'Mode schématisé par étapes' : 'Mode narratif'} · {(m.sourceImages || []).length} image(s) source
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-700">
                          {linkedProd ? `${linkedProd.name} (${linkedProd.sku})` : m.importDraftId ? `Pré-import #${m.importDraftId}` : '—'}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold border ${
                              m.status === 'finalise'
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                : 'bg-amber-50 border-amber-200 text-amber-800'
                            }`}
                          >
                            {m.status === 'finalise' ? <CheckCircle2 className="w-3 h-3" /> : <Clock className="w-3 h-3" />}
                            {m.status === 'finalise' ? 'Finalisé (prêt client)' : 'En préparation'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600">
                          {m.expirationDate
                            ? `Jusqu’au ${new Date(m.expirationDate).toLocaleDateString('fr-FR')}`
                            : m.expirationDays
                            ? `${m.expirationDays} jour(s)`
                            : 'Illimité'}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex flex-wrap gap-1">
                            {(langKeys.length > 0 ? langKeys : ['fr']).map((code) => (
                              <span key={code} className="px-1.5 py-0.5 text-[10px] font-mono uppercase bg-slate-100 border border-slate-200 rounded">
                                {code}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                downloadProductManualPdf({
                                  manual: m,
                                  langIso: 'fr',
                                  companyName: data.company?.tradeName || data.company?.companyName,
                                })
                              }
                              className="p-1.5 text-slate-600 hover:text-indigo-700 hover:bg-indigo-50 rounded cursor-pointer"
                              title="Télécharger PDF (FR)"
                            >
                              <Download className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              disabled={!canWrite}
                              onClick={() =>
                                setManualStudio({
                                  open: true,
                                  existing: m,
                                  productId: m.productId ?? null,
                                  productName: linkedProd?.name || m.title,
                                  productDescription: linkedProd?.description || '',
                                })
                              }
                              className="px-2.5 py-1 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded cursor-pointer disabled:opacity-40"
                            >
                              {m.status === 'en_preparation' ? 'Poursuivre' : 'Modifier'}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                requestDelete({
                                  title: 'Supprimer cette notice PDF',
                                  itemName: m.title,
                                  canDelete,
                                  roleName: data.currentEmployee?.roleName,
                                  onConfirm: async () => {
                                    await apiFetch(`/api/manuals/${m.id}`, { method: 'DELETE' });
                                    onToast('Notice supprimée.');
                                    await onRefresh();
                                  },
                                })
                              }
                              className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded cursor-pointer"
                              title="Supprimer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {manualStudio.open && (
        <ManualStudioModal
          open={manualStudio.open}
          onClose={() => setManualStudio((s) => ({ ...s, open: false }))}
          existingManual={manualStudio.existing}
          productId={manualStudio.productId}
          productName={manualStudio.productName}
          productDescription={manualStudio.productDescription}
          products={data.products}
          allowProductSelect={Boolean(manualStudio.allowProductSelect)}
          languages={data.languages}
          orderStatuses={data.orderStatuses}
          company={data.company}
          onSaved={async () => {
            setManualStudio((s) => ({ ...s, open: false }));
            await onRefresh();
          }}
          onToast={(msg, type) => onToast(msg, type === 'error' ? 'error' : 'success')}
        />
      )}
      <VideoPreviewModal video={previewVideoModal} onClose={() => setPreviewVideoModal(null)} />

      {/* TAB BROUILLONS FOURNISSEURS (affiché dans Outils Admin → Brouillons Fournisseurs) */}
      {activeTab === 'supplier_drafts' && (() => {
        const dq = draftSearch.trim();
        const filteredSupImportDrafts = supplierDrafts.filter((dr) => {
          const matchSup = draftSupplierFilter === 'all' || String(dr.supplierId) === draftSupplierFilter;
          if (!matchSup) return false;
          if (!dq) return true;
          const pl = (dr.payload || {}) as Record<string, any>;
          const sup = supplierMap.get(dr.supplierId);
          const hay = [
            dr.title || '',
            dr.supplierSku || '',
            pl.sku || '',
            pl.realSupplierSku || '',
            pl.ean13 || '',
            pl.supplierEan13 || '',
            pl.mpn || '',
            pl.manufacturerCode || '',
            pl.supplierMpn || '',
            sup?.name || '',
          ].join(' ');
          return matchesSearchTokens(hay, dq);
        });
        const filteredSupProdDrafts = supplierDraftProducts.filter((p) => {
          const linkedSupIds = [
            ...(p.defaultSupplierId ? [p.defaultSupplierId] : []),
            ...(p.supplierLinks || []).map((l) => l.supplierId),
          ];
          const matchSup =
            draftSupplierFilter === 'all' || linkedSupIds.some((sid) => String(sid) === draftSupplierFilter);
          if (!matchSup) return false;
          if (!dq) return true;
          const supNames = linkedSupIds.map((sid) => supplierMap.get(sid)?.name || '').join(' ');
          const linkSkus = (p.supplierLinks || []).map((l) => l.supplierSku || '').join(' ');
          const varHay = (p.variants || [])
            .map((v) => `${v.sku || ''} ${v.ean13 || ''} ${v.manufacturerCode || ''} ${v.supplierSku || ''} ${v.supplierEan13 || ''} ${v.supplierMpn || ''}`)
            .join(' ');
          const hay = [
            p.name,
            p.sku,
            p.ean13,
            p.manufacturerCode || '',
            p.supplierSku || '',
            p.supplierEan13 || '',
            p.supplierMpn || '',
            supNames,
            linkSkus,
            varHay,
          ].join(' ');
          return matchesSearchTokens(hay, dq);
        });

        // Fournisseurs ayant au moins un brouillon (triés en tête)
        const countBySupplier = new Map<number, number>();
        for (const dr of supplierDrafts) {
          countBySupplier.set(dr.supplierId, (countBySupplier.get(dr.supplierId) || 0) + 1);
        }
        for (const p of supplierDraftProducts) {
          const sid = p.defaultSupplierId || p.supplierLinks?.[0]?.supplierId;
          if (sid) countBySupplier.set(sid, (countBySupplier.get(sid) || 0) + 1);
        }

        return (
          <div className="space-y-5">
            {/* Barre de filtre par fournisseur + recherche */}
            <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={draftSearch}
                  onChange={(e) => setDraftSearch(e.target.value)}
                  placeholder="Rechercher un brouillon par nom, SKU, EAN, MPN (boutique ou fournisseur)..."
                  className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-md"
                />
              </div>
              <select
                value={draftSupplierFilter}
                onChange={(e) => setDraftSupplierFilter(e.target.value)}
                className="px-3 py-2 text-xs border border-slate-300 rounded-md bg-white text-slate-800 font-medium min-w-[240px]"
              >
                <option value="all">
                  Tous les fournisseurs ({supplierDrafts.length + supplierDraftProducts.length} brouillons)
                </option>
                {data.suppliers.map((sup) => {
                  const cnt = countBySupplier.get(sup.id) || 0;
                  return (
                    <option key={sup.id} value={String(sup.id)}>
                      {sup.name} ({cnt})
                    </option>
                  );
                })}
              </select>
              <button
                type="button"
                disabled={!canWrite}
                onClick={() => {
                  setWizardPackMode('standard');
                  setWizardCreationMode('supplier_clipper');
                  setWizardSupplierSearch('');
                  setCreateWizardOpen(true);
                }}
                className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Globe className="w-3.5 h-3.5" />
                <span>Clipper Web fournisseur</span>
              </button>
              <button
                type="button"
                disabled={!canWrite}
                onClick={() => {
                  setWizardPackMode('standard');
                  setWizardCreationMode('supplier_api');
                  setWizardSupplierSearch('');
                  setCreateWizardOpen(true);
                }}
                className="px-3 py-2 bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Pré-création API</span>
              </button>
            </div>

            {/* Section 1 : Pré-imports Studio Pré-Import en brouillon */}
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 bg-amber-50/50">
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <FileEdit className="w-4 h-4 text-amber-700" />
                  <span>Pré-imports Studio Fournisseurs en brouillon ({filteredSupImportDrafts.length})</span>
                </h3>
                <p className="text-xs text-slate-500">
                  Une fois finalisés et activés dans le Studio Pré-Import, ces produits basculent automatiquement dans le menu <strong>Catalogue</strong>.
                </p>
              </div>
              {filteredSupImportDrafts.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  Aucun pré-import fournisseur en brouillon pour ce filtre.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {filteredSupImportDrafts.map((dr) => {
                    const sup = data.suppliers.find((s) => s.id === dr.supplierId);
                    const pl = (dr.payload || {}) as Record<string, any>;
                    const isClipped = pl.clipSource === 'web_clipper';
                    const firstImg = Array.isArray(pl.images) && pl.images[0]?.url ? pl.images[0].url : undefined;
                    return (
                      <div key={dr.id} className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50">
                        <div className="flex items-center gap-3 min-w-0">
                          <ProductThumb url={firstImg} alt={dr.title || 'Brouillon'} />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-semibold text-sm text-slate-900">
                                <HighlightText text={dr.title || 'Brouillon sans titre'} query={draftSearch} />
                              </span>
                              <span className="px-1.5 py-0.5 text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200 rounded">
                                BROUILLON STUDIO
                              </span>
                              {isClipped && (
                                <span className="px-1.5 py-0.5 text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 rounded">
                                  CLIPPER WEB
                                </span>
                              )}
                              {pl.importMode === 'single_attribute' && (
                                <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200 rounded">
                                  Attribut : {pl.selectedVariant || 'Ciblé'}
                                </span>
                              )}
                            </div>
                            <ProductIdentifiersStack
                              sku={pl.sku ? String(pl.sku) : ''}
                              supplierSku={String(pl.realSupplierSku || dr.supplierSku || '')}
                              ean13={pl.ean13 ? String(pl.ean13) : ''}
                              supplierEan13={pl.supplierEan13 ? String(pl.supplierEan13) : ''}
                              mpn={String(pl.mpn || pl.manufacturerCode || '')}
                              supplierMpn={pl.supplierMpn ? String(pl.supplierMpn) : ''}
                              query={draftSearch}
                            />
                            <p className="text-xs text-slate-500 mt-0.5">
                              Fournisseur : <strong><HighlightText text={sup?.name || `#${dr.supplierId}`} query={draftSearch} /></strong>
                              {pl.salePriceTtc ? ` · Vente est. : ${formatEur(Number(pl.salePriceTtc))}` : ''}
                              {dr.updatedAt ? ` · Modifié le ${new Date(dr.updatedAt).toLocaleDateString('fr-FR')}` : ''}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          {sup && (
                            <button
                              type="button"
                              disabled={!canWrite}
                              onClick={() => setSupplierWorkbench({ supplier: sup, draft: dr })}
                              className="px-3 py-1.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>Continuer l’édition</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              requestDelete({
                                title: 'Supprimer le brouillon de pré-import',
                                itemName: dr.title || `Brouillon #${dr.id}`,
                                canDelete,
                                roleName: data.currentEmployee?.roleName,
                                onConfirm: async () => {
                                  await apiFetch(`/api/supplier-import-drafts/${dr.id}`, { method: 'DELETE' });
                                  onToast('Brouillon supprimé.');
                                  await onRefresh();
                                },
                              })
                            }
                            className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded cursor-pointer"
                            title="Supprimer ce brouillon"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Section 2 : Fiches produits brouillons liées à un fournisseur */}
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50">
                <h3 className="text-sm font-bold text-slate-900">
                  Fiches produits fournisseurs en brouillon ({filteredSupProdDrafts.length})
                </h3>
                <p className="text-xs text-slate-500">
                  Validez et activez une fiche pour la transférer automatiquement dans le menu <strong>Catalogue</strong>.
                </p>
              </div>
              {filteredSupProdDrafts.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  Aucune fiche produit fournisseur en brouillon pour ce filtre.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {filteredSupProdDrafts.map((p) => {
                    const supId = p.defaultSupplierId || p.supplierLinks?.[0]?.supplierId || null;
                    const sup = supId ? data.suppliers.find((s) => s.id === supId) : null;
                    const cover = p.images.find((i) => i.isCover)?.url || p.images[0]?.url;
                    return (
                      <div key={p.id} className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50">
                        <div className="flex items-center gap-3 min-w-0">
                          <ProductThumb url={cover} alt={p.name} />
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-semibold text-sm text-slate-900">
                                <HighlightText text={p.name} query={draftSearch} />
                              </span>
                              {sup && (
                                <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-blue-50 text-blue-700 border border-blue-200 rounded">
                                  <HighlightText text={sup.name} query={draftSearch} />
                                </span>
                              )}
                            </div>
                            <ProductIdentifiersStack
                              sku={p.sku}
                              supplierSku={p.supplierSku || p.supplierLinks?.[0]?.supplierSku || ''}
                              ean13={p.ean13}
                              supplierEan13={p.supplierEan13}
                              mpn={p.manufacturerCode}
                              supplierMpn={p.supplierMpn}
                              query={draftSearch}
                              variantsCount={p.variants?.length}
                            />
                            <p className="text-xs text-slate-500 mt-0.5">
                              Prix TTC : <strong>{formatEur(p.salePriceTtc)}</strong> · Marge : {p.marginPercent.toFixed(1)} %
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={!canWrite}
                            onClick={async () => {
                              try {
                                await apiFetch(`/api/products/${p.id}/toggle`, {
                                  method: 'PATCH',
                                  body: JSON.stringify({ isActive: true, isDraft: false }),
                                });
                                onToast(`Produit « ${p.name} » validé, activé et publié dans le Catalogue.`);
                                await onRefresh();
                              } catch (err: any) {
                                onToast(err.message, 'error');
                              }
                            }}
                            className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Valider & Publier au Catalogue</span>
                          </button>
                          <button
                            type="button"
                            disabled={!canWrite}
                            onClick={() => setEditingProduct(p)}
                            className="px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 text-xs font-medium rounded inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>Continuer l’édition</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              requestDelete({
                                title: 'Supprimer le produit brouillon',
                                itemName: `${p.name} (${p.sku})`,
                                canDelete,
                                roleName: data.currentEmployee?.roleName,
                                onConfirm: async () => {
                                  await apiFetch(`/api/products/${p.id}`, { method: 'DELETE' });
                                  onToast('Produit brouillon supprimé.');
                                  await onRefresh();
                                },
                              })
                            }
                            className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded cursor-pointer"
                            title="Supprimer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* TAB PRODUITS BROUILLONS CRÉÉS MANUELLEMENT (affiché dans Outils Admin) */}
      {activeTab === 'manual_drafts' && (() => {
        const dq = draftSearch.trim();
        const filteredManual = manualDraftProducts.filter((p) => {
          if (!dq) return true;
          const varHay = (p.variants || [])
            .map((v) => `${v.sku || ''} ${v.ean13 || ''} ${v.manufacturerCode || ''} ${v.supplierSku || ''} ${v.supplierEan13 || ''} ${v.supplierMpn || ''}`)
            .join(' ');
          return matchesSearchTokens(
            `${p.name} ${p.sku} ${p.ean13} ${p.manufacturerCode || ''} ${p.supplierSku || ''} ${p.supplierEan13 || ''} ${p.supplierMpn || ''} ${varHay}`,
            dq
          );
        });
        return (
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Produits brouillons créés manuellement ({filteredManual.length})
                </h3>
                <p className="text-xs text-slate-500">
                  Produits créés sans fournisseur dropshipping et enregistrés en brouillon. Validez & activez-les pour les afficher dans le menu <strong>Catalogue</strong>.
                </p>
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={draftSearch}
                  onChange={(e) => setDraftSearch(e.target.value)}
                  placeholder="Rechercher par nom, SKU, EAN, MPN..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                />
              </div>
            </div>
            {filteredManual.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                Aucun produit brouillon créé manuellement.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {filteredManual.map((p) => {
                  const cover = p.images.find((i) => i.isCover)?.url || p.images[0]?.url;
                  return (
                    <div key={p.id} className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50">
                      <div className="flex items-center gap-3 min-w-0">
                        <ProductThumb url={cover} alt={p.name} />
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-semibold text-sm text-slate-900">
                              <HighlightText text={p.name} query={draftSearch} />
                            </span>
                            {p.isPack && (
                              <span className="px-1.5 py-0.5 text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 rounded">
                                PACK
                              </span>
                            )}
                            <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-slate-100 text-slate-700 border border-slate-200 rounded">
                              MANUEL
                            </span>
                          </div>
                          <ProductIdentifiersStack
                            sku={p.sku}
                            supplierSku={p.supplierSku}
                            ean13={p.ean13}
                            supplierEan13={p.supplierEan13}
                            mpn={p.manufacturerCode}
                            supplierMpn={p.supplierMpn}
                            query={draftSearch}
                            variantsCount={p.variants?.length}
                          />
                          <p className="text-xs text-slate-500 mt-0.5">
                            Prix TTC : <strong>{formatEur(p.salePriceTtc)}</strong> · Marge : {p.marginPercent.toFixed(1)} % · Stock interne : {p.internalStock}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={!canWrite}
                          onClick={async () => {
                            try {
                              await apiFetch(`/api/products/${p.id}/toggle`, {
                                method: 'PATCH',
                                body: JSON.stringify({ isActive: true, isDraft: false }),
                              });
                              onToast(`Produit « ${p.name} » validé, activé et publié dans le Catalogue.`);
                              await onRefresh();
                            } catch (err: any) {
                              onToast(err.message, 'error');
                            }
                          }}
                          className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Valider & Publier au Catalogue</span>
                        </button>
                        <button
                          type="button"
                          disabled={!canWrite}
                          onClick={() => setEditingProduct(p)}
                          className="px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 text-xs font-medium rounded inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>Continuer l’édition</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            requestDelete({
                              title: 'Supprimer le produit brouillon',
                              itemName: `${p.name} (${p.sku})`,
                              canDelete,
                              roleName: data.currentEmployee?.roleName,
                              onConfirm: async () => {
                                await apiFetch(`/api/products/${p.id}`, { method: 'DELETE' });
                                onToast('Produit brouillon supprimé.');
                                await onRefresh();
                              },
                            })
                          }
                          className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded cursor-pointer"
                          title="Supprimer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}



      {/* TAB COMBINAISONS & CARACTERISTIQUES (déplacé dans le menu Catalogue) */}
      {activeTab === 'combinations' && (
        <CombinationsManagerView
          data={data}
          onRefresh={onRefresh}
          onToast={onToast}
          requestDelete={requestDelete}
          canWrite={canWrite}
          canDelete={canDelete}
          onEditProduct={(pid) => {
            const prod = data.products.find((p) => p.id === pid);
            if (prod) {
              setIsCreatingProduct(false);
              setEditingProduct(prod);
            }
          }}
          onFilterProducts={(term) => {
            setSearch(term);
            setCategoryFilter('all');
            setStatusFilter('all');
            setSupplierFilter('all');
            setActiveTab('products');
          }}
        />
      )}

      {/* MODALE ASSISTANT « CRÉER NOUVEAU PRODUIT » (Livrable G) */}
      {createWizardOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-xl border border-slate-200 max-w-2xl w-full overflow-hidden my-auto shadow-xl">
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Package className="w-4 h-4 text-blue-700" />
                  <span>Créer nouveau produit</span>
                </h3>
                <p className="text-xs text-slate-500">
                  Choisissez la structure (avec ou sans Pack) et le mode de création (manuel ou assisté par API fournisseur dropshipping).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreateWizardOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-5 text-xs">
              {/* Étape 1 : Avec Pack ou Sans Pack */}
              <div className="space-y-2">
                <p className="text-xs font-bold text-slate-800 uppercase tracking-wide">1. Type de fiche produit</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setWizardPackMode('standard')}
                    className={`p-3.5 rounded-lg border-2 text-left transition-all cursor-pointer ${
                      wizardPackMode === 'standard'
                        ? 'border-blue-600 bg-blue-50/50'
                        : 'border-slate-200 hover:border-slate-300 bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-bold text-slate-900 text-sm flex items-center gap-1.5">
                        <Package className="w-4 h-4 text-blue-700" />
                        Sans Pack (Standard)
                      </span>
                      {wizardPackMode === 'standard' && <CheckCircle2 className="w-4 h-4 text-blue-600" />}
                    </div>
                    <p className="text-[11px] text-slate-600">
                      Produit simple ou avec déclinaisons / combinaisons (couleurs, tailles, modèles...).
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setWizardPackMode('pack')}
                    className={`p-3.5 rounded-lg border-2 text-left transition-all cursor-pointer ${
                      wizardPackMode === 'pack'
                        ? 'border-indigo-600 bg-indigo-50/50'
                        : 'border-slate-200 hover:border-slate-300 bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-bold text-slate-900 text-sm flex items-center gap-1.5">
                        <Layers className="w-4 h-4 text-indigo-700" />
                        Avec Pack (Multipack)
                      </span>
                      {wizardPackMode === 'pack' && <CheckCircle2 className="w-4 h-4 text-indigo-600" />}
                    </div>
                    <p className="text-[11px] text-slate-600">
                      Lot combinant plusieurs produits existants du catalogue avec calcul automatique du coût et du poids.
                    </p>
                  </button>
                </div>
              </div>

              {/* Étape 2 : Mode manuel vs API fournisseur vs Site fournisseur (Clipper Web) */}
              <div className="space-y-2">
                <p className="text-xs font-bold text-slate-800 uppercase tracking-wide">2. Mode de création</p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setWizardCreationMode('manual')}
                    className={`p-3 rounded-lg border-2 text-left transition-all cursor-pointer ${
                      wizardCreationMode === 'manual'
                        ? 'border-blue-600 bg-blue-50/50'
                        : 'border-slate-200 hover:border-slate-300 bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-bold text-slate-900 text-xs flex items-center gap-1.5">
                        <Edit3 className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                        Créer un produit en Mode Manuel (moi même)
                      </span>
                      {wizardCreationMode === 'manual' && <CheckCircle2 className="w-3.5 h-3.5 text-blue-600 shrink-0" />}
                    </div>
                    <p className="text-[11px] text-slate-600">
                      Création complète (brouillons rangés dans <strong>Tous les brouillons</strong>).
                    </p>
                    <p className="text-[10px] text-amber-800 bg-amber-50 border border-amber-200 rounded px-2 py-1 mt-1.5 leading-snug">
                      Attention : pas de suivi automatique de stock, de prix ni de mises à jour (comme avec un fournisseur de dropshipping).
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setWizardCreationMode('supplier_api')}
                    className={`p-3 rounded-lg border-2 text-left transition-all cursor-pointer ${
                      wizardCreationMode === 'supplier_api'
                        ? 'border-amber-600 bg-amber-50/50'
                        : 'border-slate-200 hover:border-slate-300 bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-bold text-slate-900 text-xs flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                        Créer un produit via API Fournisseur
                      </span>
                      {wizardCreationMode === 'supplier_api' && <CheckCircle2 className="w-3.5 h-3.5 text-amber-600 shrink-0" />}
                    </div>
                    <p className="text-[11px] text-slate-600">
                      Ouvre le Studio Pré-Import en mode <strong>brouillon</strong> à partir d’un SKU produit ou combinaison.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setWizardCreationMode('supplier_clipper')}
                    className={`p-3 rounded-lg border-2 text-left transition-all cursor-pointer ${
                      wizardCreationMode === 'supplier_clipper'
                        ? 'border-emerald-600 bg-emerald-50/50'
                        : 'border-slate-200 hover:border-slate-300 bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-bold text-slate-900 text-xs flex items-center gap-1.5">
                        <Globe className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                        Créer un produit en naviguant sur le site (via API Fournisseur)
                      </span>
                      {wizardCreationMode === 'supplier_clipper' && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />}
                    </div>
                    <p className="text-[11px] text-slate-600">
                      Visiter le site, <strong>Clipper Web</strong> / bouton flottant → brouillon.
                    </p>
                  </button>
                </div>

                {/* Part I : Nouveau mode « API fournisseur en masse » directement sous « API fournisseur » */}
                <button
                  type="button"
                  onClick={() => setWizardCreationMode('supplier_api_bulk')}
                  className={`w-full p-3.5 rounded-lg border-2 text-left transition-all cursor-pointer ${
                    wizardCreationMode === 'supplier_api_bulk'
                      ? 'border-indigo-600 bg-indigo-50/70'
                      : 'border-slate-200 hover:border-indigo-300 bg-white'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                    <span className="font-bold text-slate-900 text-xs flex items-center gap-1.5">
                      <Layers className="w-3.5 h-3.5 text-indigo-700 shrink-0" />
                      <span>API fournisseur en masse</span>
                      <span className="px-1.5 py-0.5 bg-indigo-100 text-indigo-800 rounded text-[10px] font-semibold">
                        Sunsky Online &amp; fournisseurs dropshipping actifs
                      </span>
                    </span>
                    {wizardCreationMode === 'supplier_api_bulk' && (
                      <CheckCircle2 className="w-4 h-4 text-indigo-600 shrink-0" />
                    )}
                  </div>
                  <p className="text-[11px] text-slate-600">
                    Pré-importez plusieurs produits en une fois par catégories, nouveautés, top ventes, URL catégorie ou liste exacte de SKU — avec anti-doublon, blacklists, matching catégories/marques/garanties, EAN-13 et SEO IA en 1 clic.
                  </p>
                </button>

                {/* Nouvelle méthode juste en dessous de « Site fournisseur » : Scraping site externe */}
                <button
                  type="button"
                  onClick={() => setWizardCreationMode('external_scrape')}
                  className={`w-full p-3.5 rounded-lg border-2 text-left transition-all cursor-pointer ${
                    wizardCreationMode === 'external_scrape'
                      ? 'border-cyan-600 bg-cyan-50/60'
                      : 'border-slate-200 hover:border-cyan-300 bg-white'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                    <span className="font-bold text-slate-900 text-xs flex items-center gap-1.5">
                      <ExternalLink className="w-3.5 h-3.5 text-cyan-700 shrink-0" />
                      <span>Scraping site externe</span>
                      <span className="px-1.5 py-0.5 bg-cyan-100 text-cyan-800 rounded text-[10px] font-semibold">
                        Aller sur le site externe d&apos;un produit &amp; Scraper
                      </span>
                    </span>
                    {wizardCreationMode === 'external_scrape' && (
                      <CheckCircle2 className="w-4 h-4 text-cyan-600 shrink-0" />
                    )}
                  </div>
                  <p className="text-[11px] text-slate-600">
                    Indiquez le lien d&apos;une fiche produit sur n&apos;importe quel site externe (même hors liste dropshipping) :
                    récupération automatique des photos, combinaisons, prix, TVA, nom, résumé et description → pré-import en{' '}
                    <strong>brouillon dans Tous les brouillons</strong> + suivi automatique des prix &amp; stocks.
                  </p>
                </button>
              </div>

              {/* Sélection fournisseur dropshipping (API) — UNIQUEMENT les modules activés (API ON) */}
              {wizardCreationMode === 'supplier_api' && (
                <div className="p-4 rounded-lg border border-amber-200 bg-amber-50/40 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-amber-950">Choisir un fournisseur de dropshipping</span>
                    <span className="text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                      {activeDropshipSuppliers.length} fournisseur(s) actif(s) (API ON)
                    </span>
                  </div>

                  {activeDropshipSuppliers.length === 0 ? (
                    <div className="p-3 rounded-md bg-white border border-amber-300 text-xs text-amber-900">
                      Aucun module fournisseur de dropshipping n&apos;est actuellement activé (API OFF). Activez d&apos;abord au moins un connecteur fournisseur (ex. Sunsky Online) dans le menu <strong>Modules</strong>.
                    </div>
                  ) : (
                    <>
                      {activeDropshipSuppliers.length > 3 && (
                        <div className="relative">
                          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={wizardSupplierSearch}
                            onChange={(e) => setWizardSupplierSearch(e.target.value)}
                            placeholder="Filtrer parmi vos fournisseurs actifs..."
                            className="w-full pl-8 pr-3 py-2 text-xs border border-amber-300 rounded-md bg-white"
                          />
                        </div>
                      )}
                      {(() => {
                        const q = wizardSupplierSearch.trim().toLowerCase();
                        const matchingSuppliers = activeDropshipSuppliers.filter(
                          (s) =>
                            !q ||
                            s.name.toLowerCase().includes(q) ||
                            s.code.toLowerCase().includes(q) ||
                            (s.notes || '').toLowerCase().includes(q)
                        );
                        return (
                          <select
                            value={wizardSupplierId ?? ''}
                            onChange={(e) => setWizardSupplierId(e.target.value ? Number(e.target.value) : null)}
                            className="w-full px-3 py-2 text-xs border border-amber-300 rounded-md bg-white font-medium"
                          >
                            <option value="">
                              -- Sélectionner un fournisseur actif ({matchingSuppliers.length} disponible(s)) --
                            </option>
                            {matchingSuppliers.map((sup) => (
                              <option key={sup.id} value={sup.id}>
                                {sup.name} ({sup.code}) · API active ✓
                              </option>
                            ))}
                          </select>
                        );
                      })()}

                      {/* Champ SKU produit ou combinaison fournisseur juste sous le menu déroulant */}
                      <div className="space-y-1 pt-1">
                        <label className="block text-xs font-bold text-amber-950">
                          SKU du produit ou de la combinaison fournisseur
                        </label>
                        <input
                          type="text"
                          value={wizardSupplierSku}
                          onChange={(e) => setWizardSupplierSku(e.target.value)}
                          placeholder="Ex : S-SW-4409 ou SKU exact d’une déclinaison (ex : S-SW-4409-BLK)"
                          className={`w-full px-3 py-2 text-xs border rounded-md bg-white font-mono ${
                            wizardSkuDuplicateHit
                              ? 'border-red-500 ring-1 ring-red-500 text-red-900'
                              : 'border-amber-300'
                          }`}
                        />
                        {wizardSkuDuplicateHit ? (
                          <div className="p-2.5 rounded-md bg-red-50 border border-red-300 text-red-900 text-xs font-semibold flex items-start gap-2">
                            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                            <div>
                              <div>{DUPLICATE_SKU_BLOCK_MESSAGE}</div>
                              <div className="text-[11px] font-normal text-red-700 mt-0.5">
                                {wizardSkuDuplicateHit.scope === 'variant'
                                  ? `SKU de combinaison « ${wizardSkuDuplicateHit.matchedVariantSku} » déjà présent sur le produit « ${wizardSkuDuplicateHit.matchedProductName} » (${wizardSkuDuplicateHit.matchedProductSku}).`
                                  : `SKU produit déjà présent sur « ${wizardSkuDuplicateHit.matchedProductName} » (${wizardSkuDuplicateHit.matchedProductSku}).`}
                              </div>
                            </div>
                          </div>
                        ) : (
                          <p className="text-[11px] text-amber-900/80">
                            Saisissez la référence SKU exacte du produit ou d’une combinaison chez ce fournisseur : elle sera automatiquement reprise et chargée via l’API dans la fenêtre de pré-création suivante.
                          </p>
                        )}
                      </div>
                    </>
                  )}

                  <p className="text-[11px] text-amber-900/90 leading-relaxed">
                    <strong>Mode pré-création brouillon :</strong> tous vos brouillons fournisseurs sont automatiquement rangés dans <strong>Tous les brouillons</strong> (avec filtre par fournisseur) jusqu’à leur publication finale au Catalogue.
                  </p>
                </div>
              )}

              {/* Panneau Aller sur le site du fournisseur / Clipper Web — UNIQUEMENT fournisseurs avec API active */}
              {wizardCreationMode === 'supplier_clipper' && (
                <SupplierWebClipperPanel
                  suppliers={activeDropshipSuppliers}
                  selectedSupplierId={wizardSupplierId}
                  onSelectSupplierId={setWizardSupplierId}
                  onToast={onToast}
                  onDraftCreated={async (sup, draft, warning) => {
                    setCreateWizardOpen(false);
                    onToast(
                      warning
                        ? `Brouillon créé (${warning}). Ouverture du Studio Pré-Import…`
                        : `Produit extrait de ${sup.name} et enregistré dans Tous les brouillons.`
                    );
                    await onRefresh();
                    setSupplierWorkbench({
                      supplier: sup,
                      draft,
                      initialImportOptions: buildWizardImportOptions(),
                    });
                  }}
                />
              )}

              {/* Bloc complet Langues 1-clic, Options d'import, RoHS/Manuels hors ligne & Matching (manuel ou 1 clic) pour la création API d'un seul produit */}
              {(wizardCreationMode === 'supplier_api' || wizardCreationMode === 'supplier_clipper') &&
                activeDropshipSuppliers.length > 0 && (
                  <div className="space-y-3 pt-1">
                    {/* Langues proposées par le fournisseur mais désactivées sur votre boutique */}
                    <div className="bg-blue-50 border border-blue-200 rounded-lg p-3.5 space-y-2">
                      <div className="flex items-center gap-2 text-xs font-bold text-blue-950">
                        <Globe className="w-4 h-4 text-blue-700 shrink-0" />
                        <span>
                          Langues proposées par le fournisseur mais désactivées sur votre boutique
                        </span>
                      </div>
                      <p className="text-[11px] text-blue-800">
                        Activez les langues souhaitées en 1 clic pour importer et traduire automatiquement vos fiches
                      </p>
                      {wizardInactiveShopLanguages.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {wizardInactiveShopLanguages.map((lang) => (
                            <button
                              key={lang.id}
                              type="button"
                              disabled={!canWrite || wizardActivatingLangIso === lang.isoCode}
                              onClick={() => handleActivateWizardLanguage(lang.id, lang.isoCode, lang.name)}
                              className="px-2.5 py-1 text-[11px] font-semibold bg-white border border-blue-300 text-blue-900 hover:bg-blue-100 rounded-md inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            >
                              <Plus className="w-3 h-3" />
                              <span>
                                {wizardActivatingLangIso === lang.isoCode
                                  ? 'Activation…'
                                  : `Activer ${lang.name} (${lang.isoCode.toUpperCase()})`}
                              </span>
                            </button>
                          ))}
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-md">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                          <span>Toutes les langues configurées sur votre boutique sont déjà actives.</span>
                        </div>
                      )}
                    </div>

                    {/* Options EAN-13, Marques & Certificats RoHS / Manuels hors ligne */}
                    <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-2.5">
                      <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                        <SlidersHorizontal className="w-3.5 h-3.5 text-slate-600" />
                        <span>Options d&apos;import &amp; conformité produit</span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                        <label className="inline-flex items-center gap-2 font-medium text-slate-700 cursor-pointer bg-white border border-slate-200 rounded-md px-2.5 py-2">
                          <input
                            type="checkbox"
                            checked={wizardGenerateEan13}
                            onChange={(e) => setWizardGenerateEan13(e.target.checked)}
                          />
                          <Barcode className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                          <span>Générer EAN-13 (produits &amp; variantes)</span>
                        </label>
                        <label className="inline-flex items-center gap-2 font-medium text-indigo-800 cursor-pointer bg-indigo-50 border border-indigo-200 rounded-md px-2.5 py-2">
                          <input
                            type="checkbox"
                            checked={wizardGenerateMpn}
                            onChange={(e) => setWizardGenerateMpn(e.target.checked)}
                          />
                          <Barcode className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                          <span>Générer le code MPN (produits &amp; variantes)</span>
                        </label>
                        <label className="inline-flex items-center gap-2 font-medium text-slate-700 cursor-pointer bg-white border border-slate-200 rounded-md px-2.5 py-2">
                          <input
                            type="checkbox"
                            checked={wizardAutoCreateBrands}
                            onChange={(e) => setWizardAutoCreateBrands(e.target.checked)}
                          />
                          <Tag className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                          <span>Créer marques inconnues automatiquement</span>
                        </label>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-center">
                        <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-md px-2.5 py-1.5">
                          <span className="text-[11px] font-semibold text-slate-600 whitespace-nowrap">
                            Marque par défaut :
                          </span>
                          <select
                            value={wizardDefaultBrandId ?? ''}
                            onChange={(e) =>
                              setWizardDefaultBrandId(e.target.value ? Number(e.target.value) : null)
                            }
                            className="flex-1 text-xs border-0 bg-transparent focus:outline-none font-medium text-slate-800"
                          >
                            <option value="">Aucune (sans marque)</option>
                            {(data.brands || []).map((b) => (
                              <option key={b.id} value={b.id}>
                                {b.name}
                              </option>
                            ))}
                          </select>
                        </div>

                        <label className="inline-flex items-center gap-2 text-[11px] font-medium text-amber-950 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={wizardImportDocsOffline}
                            onChange={(e) => setWizardImportDocsOffline(e.target.checked)}
                          />
                          <FileText className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                          <span>Certificats RoHS &amp; manuels fournisseur sont importés hors ligne par défaut</span>
                        </label>
                      </div>
                    </div>

                    {/* Matching possible (manuel ou en 1 clic) */}
                    <div className="bg-white border border-indigo-200 rounded-lg p-3.5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="text-xs font-bold text-indigo-950 flex items-center gap-1.5">
                            <ShieldCheck className="w-4 h-4 text-indigo-700" />
                            <span>Matching (manuel ou en 1 clic)</span>
                          </div>
                          <p className="text-[11px] text-slate-500">
                            Associez la catégorie, la garantie, l&apos;état, le transporteur sans douane (IOSS) et la règle d&apos;import de ce fournisseur.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={handleOneClickWizardMatching}
                          className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>Matching en 1 clic</span>
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                            Catégorie boutique
                          </label>
                          <select
                            value={wizardMatchedCategoryId ?? ''}
                            onChange={(e) =>
                              setWizardMatchedCategoryId(e.target.value ? Number(e.target.value) : null)
                            }
                            className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                          >
                            <option value="">-- Automatique (selon matching fournisseur) --</option>
                            {(data.categories || []).map((c) => {
                              const parent = c.parentId
                                ? (data.categories || []).find((p) => p.id === c.parentId)
                                : null;
                              return (
                                <option key={c.id} value={c.id}>
                                  {parent ? `${parent.name} › ${c.name}` : c.name}
                                </option>
                              );
                            })}
                          </select>
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                            Garantie
                          </label>
                          <select
                            value={wizardWarrantyId ?? ''}
                            onChange={(e) =>
                              setWizardWarrantyId(e.target.value ? Number(e.target.value) : null)
                            }
                            className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                          >
                            <option value="">-- Aucune / Par défaut --</option>
                            {(data.productWarranties || []).map((w) => (
                              <option key={w.id} value={w.id}>
                                {w.name} {w.durationMonths ? `(${w.durationMonths} mois)` : ''}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                            État produit
                          </label>
                          <select
                            value={wizardConditionId ?? ''}
                            onChange={(e) =>
                              setWizardConditionId(e.target.value ? Number(e.target.value) : null)
                            }
                            className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                          >
                            <option value="">-- Par défaut --</option>
                            {(data.productConditions || []).map((cond) => (
                              <option key={cond.id} value={cond.id}>
                                {cond.name}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                            Transporteurs (Sans douane · IOSS)
                          </label>
                          <select
                            value={wizardCarrierId ?? ''}
                            onChange={(e) =>
                              setWizardCarrierId(e.target.value ? Number(e.target.value) : null)
                            }
                            className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                          >
                            <option value="">-- Automatique (meilleur Sans douane · IOSS) --</option>
                            {(data.carriers || []).map((car) => (
                              <option key={car.id} value={car.id}>
                                {car.name}
                                {/ddp|ioss|sans douane|yunexpress/i.test(`${car.name} ${car.code || ''}`)
                                  ? ' · Sans douane / IOSS ✓'
                                  : ''}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="sm:col-span-2">
                          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                            Règles d&apos;import ({activeWizardSupplier?.name || 'fournisseur'})
                          </label>
                          <select
                            value={wizardImportRuleId}
                            onChange={(e) => setWizardImportRuleId(e.target.value)}
                            className="w-full px-2.5 py-1.5 text-xs border border-indigo-300 rounded-md bg-indigo-50/40 font-medium text-slate-900"
                          >
                            <option value="">
                              -- Automatique : appliquer toutes les règles actives par priorité ({wizardSupplierCreationRules.filter((r) => r.isActive).length} active(s)) --
                            </option>
                            {wizardSupplierCreationRules.map((rule) => (
                              <option key={rule.id} value={rule.id}>
                                [Priorité {rule.priority}] {rule.name} {rule.isActive ? '(Active)' : '(Inactive)'}
                              </option>
                            ))}
                          </select>
                          {wizardSupplierCreationRules.length === 0 && (
                            <p className="text-[10px] text-slate-500 mt-1">
                              Aucune règle personnalisée créée pour ce fournisseur pour l&apos;instant — vous pouvez en créer dans <strong>Fournisseurs dropship → Règles création produits</strong>.
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

              {/* Panneau Scraping site externe */}
              {wizardCreationMode === 'external_scrape' && (
                <ExternalScraperPanel
                  categories={data.categories}
                  sites={data.externalScrapeSites || []}
                  onToast={onToast}
                  onDraftCreated={async (draft, site, warning) => {
                    onToast(
                      warning
                        ? `Brouillon créé (${site.domain}) : ${warning}`
                        : `Produit « ${draft.name} » scrapé depuis ${site.domain} et enregistré dans Tous les brouillons.`
                    );
                    await onRefresh();
                  }}
                  onOpenExternalScrapingTab={
                    onOpenExternalScraping
                      ? () => {
                          setCreateWizardOpen(false);
                          onOpenExternalScraping();
                        }
                      : undefined
                  }
                />
              )}
            </div>

            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setCreateWizardOpen(false)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md cursor-pointer"
              >
                Fermer
              </button>
              {wizardCreationMode !== 'supplier_clipper' && wizardCreationMode !== 'external_scrape' && (
                <button
                  type="button"
                  disabled={wizardCreationMode === 'supplier_api' && Boolean(wizardSkuDuplicateHit)}
                  onClick={() => {
                    if (wizardCreationMode === 'manual') {
                      setCreateInitialPack(wizardPackMode === 'pack');
                      setCreateWizardOpen(false);
                      setIsCreatingProduct(true);
                    } else if (wizardCreationMode === 'supplier_api_bulk') {
                      setCreateWizardOpen(false);
                      setBulkImportOpen(true);
                    } else {
                      if (wizardSkuDuplicateHit) {
                        onToast(DUPLICATE_SKU_BLOCK_MESSAGE, 'error');
                        return;
                      }
                      const sup = activeDropshipSuppliers.find((s) => s.id === wizardSupplierId);
                      if (!sup) {
                        onToast('Veuillez sélectionner un fournisseur de dropshipping actif (API ON).', 'error');
                        return;
                      }
                      setCreateWizardOpen(false);
                      setSupplierWorkbench({
                        supplier: sup,
                        draft: null,
                        initialSupplierSku: wizardSupplierSku.trim() || undefined,
                        initialImportOptions: buildWizardImportOptions(),
                      });
                    }
                  }}
                  className="px-4 py-2 bg-blue-700 hover:bg-blue-800 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <span>
                    {wizardCreationMode === 'manual'
                      ? wizardPackMode === 'pack'
                        ? 'Créer un produit Multipack'
                        : 'Créer le produit manuellement'
                      : wizardCreationMode === 'supplier_api_bulk'
                        ? 'Ouvrir l’import API fournisseur en masse'
                        : wizardSkuDuplicateHit
                          ? DUPLICATE_SKU_BLOCK_MESSAGE
                          : wizardSupplierSku.trim()
                            ? `Charger le SKU ${wizardSupplierSku.trim()} (Mode brouillon)`
                            : 'Ouvrir la pré-création (Mode brouillon)'}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <ListColumnsConfigModal
        isOpen={columnsModalListKey !== null}
        onClose={() => setColumnsModalListKey(null)}
        initialListKey={columnsModalListKey || 'products'}
        data={data}
        onRefresh={onRefresh}
        onToast={onToast}
      />

      <BulkSupplierImportModal
        isOpen={bulkImportOpen}
        onClose={() => setBulkImportOpen(false)}
        data={data}
        onRefresh={onRefresh}
        onToast={onToast}
        canWrite={canWrite}
      />
      </AttachedSubTabsHost>
      )}
    </div>
  );
};

// ============================================================================
// PRODUCT EDITOR (Multilingue, Recherche Cat/Sous-cat/Marque, Photos+Vidéos, Pack, Déclinaisons, Stocks Entrepôts)
// ============================================================================
interface ProductEditorProps {
  product: Product | null;
  initialIsPack?: boolean;
  data: BootstrapData;
  activeLanguages: BootstrapData['languages'];
  canWrite: boolean;
  canDelete: boolean;
  requestDelete: (req: DeleteRequest) => void;
  onOpenVideoStudio?: (projectId?: number, productId?: number) => void;
  onClose: () => void;
  onSaved: (savedProduct?: Product, keepOpen?: boolean) => Promise<void>;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}

function stripMetaSpecialChars(raw: string): string {
  if (!raw) return '';
  return String(raw)
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, ' et ')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;|&gt;/gi, ' ')
    .replace(/&#\d+;/g, ' ')
    .replace(/&[a-z]+;/gi, ' ')
    .replace(/[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}\u{2300}-\u{23FF}\u{FE00}-\u{FE0F}\u{200D}]/gu, '')
    .replace(/[•·▪▸►▶✓✔★☆◆◇■□●○※†‡§¶~^|`<>[\]{}\\]/g, ' ')
    .replace(/\s{2,}/g, ' ');
}

const ProductEditor: React.FC<ProductEditorProps> = ({
  product,
  initialIsPack,
  data,
  activeLanguages,
  canWrite,
  canDelete,
  requestDelete,
  onOpenVideoStudio,
  onClose,
  onSaved,
  onRefresh,
  onToast,
}) => {
  const [editorTab, setEditorTab] = useState<'general' | 'media' | 'pricing' | 'transport' | 'variants' | 'pack' | 'suppliers'>('general');
  const [selectedLang, setSelectedLang] = useState<string>('fr');
  const [saving, setSaving] = useState(false);
  const [savingStay, setSavingStay] = useState(false);
  const [generatingEan, setGeneratingEan] = useState(false);
  const [generatingMpn, setGeneratingMpn] = useState(false);
  const [uploadingPhotos, setUploadingPhotos] = useState(false);
  const [replacingPhotoIdx, setReplacingPhotoIdx] = useState<number | null>(null);
  const addPhotoFileInputRef = useRef<HTMLInputElement | null>(null);
  const [persistedProductId, setPersistedProductId] = useState<number | null>(product?.id ?? null);
  const [aiLoading, setAiLoading] = useState(false);
  const [manualModalOpen, setManualModalOpen] = useState(false);
  const [selectedManual, setSelectedManual] = useState<ProductManual | null>(null);
  const [editorPreviewVideo, setEditorPreviewVideo] = useState<PreviewableVideo | null>(null);
  const [editingManualVideoIdx, setEditingManualVideoIdx] = useState<number | null>(null);
  const [editingManualVideoDraft, setEditingManualVideoDraft] = useState<{ title: string; url: string }>({ title: '', url: '' });
  const [dismissedMediaUrls, setDismissedMediaUrls] = useState<string[]>([]);
  const [mediaDetectModalOpen, setMediaDetectModalOpen] = useState(false);
  const [editorIncoming, setEditorIncoming] = useState<{
    totalIncomingQty: number;
    byVariantId: Record<string, number>;
    orders: Array<{
      restockOrderId: number;
      orderNumber: string;
      supplierName: string;
      status: string;
      statusLabel: string;
      orderedAt: string | null;
      expectedDeliveryAt: string | null;
      variantId: number | null;
      variantLabel: string;
      quantityIncoming: number;
    }>;
  } | null>(null);

  useEffect(() => {
    if (!persistedProductId) {
      setEditorIncoming(null);
      return;
    }
    let active = true;
    apiFetch<{ byProduct: Record<string, any> }>('/api/supplier-restock/incoming-summary')
      .then((res) => {
        if (!active) return;
        setEditorIncoming(res?.byProduct?.[String(persistedProductId)] || null);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [persistedProductId]);

  const [quickPromo, setQuickPromo] = useState({
    name: '',
    code: '',
    discountType: 'percentage' as 'percentage' | 'fixed',
    discountValue: 15,
    endsAt: '',
    badgeText: 'Promo limitée',
    saving: false,
  });

  const [catTreeSearch, setCatTreeSearch] = useState('');
  const [showCatTree, setShowCatTree] = useState(true);

  const initialCatClass = useMemo(
    () =>
      resolveProductCategoryClassification(
        {
          categoryIds: product?.categoryIds,
          defaultCategoryId: product?.defaultCategoryId,
          categoryId: product?.categoryId ?? null,
          subCategoryId: product?.subCategoryId ?? null,
        },
        data.categories
      ),
    [product, data.categories]
  );

  const [form, setForm] = useState(() => ({
    sku: product?.sku || `SKU-${Math.floor(10000 + Math.random() * 89999)}`,
    ean13: product?.ean13 || '',
    manufacturerCode: product?.manufacturerCode || '',
    supplierSku: product?.supplierSku || '',
    supplierEan13: product?.supplierEan13 || '',
    supplierMpn: product?.supplierMpn || '',
    name: product?.name || '',
    slug: product?.slug || '',
    shortDescription: product?.shortDescription || '',
    description: product?.description || '',
    metaTitle: product?.metaTitle || '',
    metaDescription: stripMetaSpecialChars(product?.metaDescription || '').trim(),
    translations: product?.translations || {},
    categoryId: initialCatClass.categoryId as number | null,
    subCategoryId: initialCatClass.subCategoryId as number | null,
    categoryIds: initialCatClass.categoryIds as number[],
    defaultCategoryId: initialCatClass.defaultCategoryId as number | null,
    brandId: (product?.brandId ?? null) as number | null,
    taxRuleId: (product?.taxRuleId ?? data.taxRules.find((t) => t.isDefault)?.id ?? data.taxRules[0]?.id ?? null) as number | null,
    marginRuleId: (product?.marginRuleId ?? data.marginRules[0]?.id ?? null) as number | null,
    defaultSupplierId: (product?.defaultSupplierId ?? data.suppliers[0]?.id ?? null) as number | null,
    purchasePriceHt: product?.purchasePriceHt ?? 25,
    supplierShippingCostHt: product?.supplierShippingCostHt ?? 4.5,
    includeShippingInPrice: product?.includeShippingInPrice ?? true,
    salePriceHt: product?.salePriceHt ?? 49.92,
    salePriceTtc: product?.salePriceTtc ?? 59.9,
    marginAmount: product?.marginAmount ?? 20.42,
    marginPercent: product?.marginPercent ?? 40.9,
    internalStock: product?.internalStock ?? 0,
    virtualStock: product?.virtualStock ?? 50,
    bufferStock: product?.bufferStock ?? 5,
    lowStockThreshold: product?.lowStockThreshold ?? 5,
    depotLocation: product?.depotLocation || '',
    stockActivationMode: (product?.stockActivationMode || 'manual') as 'manual' | 'internal_only' | 'virtual_only' | 'internal_or_virtual',
    weightKg: product?.weightKg ?? 0.35,
    lengthCm: product?.lengthCm ?? 15,
    widthCm: product?.widthCm ?? 10,
    heightCm: product?.heightCm ?? 6,
    shippingRuleId: (product?.shippingRuleId ?? null) as number | null,
    selectedCarrierIds: (product?.selectedCarrierIds || []) as number[],
    freeShipping: product?.freeShipping ?? false,
    additionalShippingCostHt: product?.additionalShippingCostHt ?? 0,
    carrierPriceOverrides: (Array.isArray(product?.carrierPriceOverrides) ? product.carrierPriceOverrides : []) as import('../types/erp.ts').ProductCarrierOverride[],
    isPack: product?.isPack ?? Boolean(initialIsPack),
    isDraft: product?.isDraft ?? false,
    isFeatured: product?.isFeatured ?? false,
    isNew: product?.isNew ?? false,
    isSelected: product?.isSelected ?? false,
    standardIds: (product?.standardIds || []) as number[],
    customComplianceNote: product?.customComplianceNote || '',
    warrantyId: (product?.warrantyId ?? null) as number | null,
    conditionId: (product?.conditionId ?? null) as number | null,
    supplierDocs: (Array.isArray(product?.supplierDocs) ? product.supplierDocs : []) as ProductSupplierDoc[],
    isActive: product?.isActive ?? true,
  }));

  const [images, setImages] = useState<ProductImage[]>(product?.images || []);
  const [videos, setVideos] = useState<ProductVideo[]>(product?.videos || []);
  const [videoTitleInput, setVideoTitleInput] = useState('Vidéo démonstration');
  const [videoUrlInput, setVideoUrlInput] = useState('');
  const [downloadingVideo, setDownloadingVideo] = useState(false);

  const [packItems, setPackItems] = useState<ProductPackItem[]>(product?.packItems || []);
  const [packProductPick, setPackProductPick] = useState<number | null>(null);

  const [variants, setVariants] = useState<ProductVariant[]>(product?.variants || []);
  const [productFeaturesAssign, setProductFeaturesAssign] = useState<ProductFeatureAssignment[]>(
    (product?.features || []).map((f, idx) => ({
      featureId: f.featureId,
      featureValueId: f.featureValueId ?? null,
      customValue: f.customValue || '',
      sortOrder: f.sortOrder ?? idx + 1,
    }))
  );
  const [supplierLinks, setSupplierLinks] = useState<ProductSupplierLink[]>(product?.supplierLinks || []);
  const [warehouses, setWarehouses] = useState<SupplierWarehouseStock[]>(product?.supplierWarehouseStocks || []);
  const [marketplaceStocks, setMarketplaceStocks] = useState<MarketplaceStockEntry[]>(product?.marketplaceStocks || []);
  const [tiktokChannel, setTiktokChannel] = useState<'both' | 'shop_only' | 'live_auction_only' | 'disabled'>(
    product?.tiktokChannel || 'both'
  );
  const [tiktokStartPrice, setTiktokStartPrice] = useState<string>(
    product?.tiktokAuctionMeta?.startPriceTtc ? String(product.tiktokAuctionMeta.startPriceTtc) : ''
  );
  const [tiktokReservePrice, setTiktokReservePrice] = useState<string>(
    product?.tiktokAuctionMeta?.reservePriceTtc ? String(product.tiktokAuctionMeta.reservePriceTtc) : ''
  );
  const [tiktokBidStep, setTiktokBidStep] = useState<string>(
    product?.tiktokAuctionMeta?.bidStepEur ? String(product.tiktokAuctionMeta.bidStepEur) : ''
  );
  const [tiktokRefLinksText, setTiktokRefLinksText] = useState<string>(
    (product?.tiktokAuctionMeta?.referenceLinks || [])
      .map((l) => `${l.label} | ${l.url}`)
      .join('\n')
  );
  const [editingVariantMkpIdx, setEditingVariantMkpIdx] = useState<number | null>(null);

  const rootCats = data.categories.filter((c) => !c.parentId);
  const childCats = data.categories.filter((c) => c.parentId && (!form.categoryId || c.parentId === form.categoryId));

  const currentLangContent =
    selectedLang === 'fr'
      ? {
          name: form.name,
          shortDescription: form.shortDescription,
          description: form.description,
          metaTitle: form.metaTitle,
          metaDescription: form.metaDescription,
          slug: form.slug,
        }
      : form.translations[selectedLang] || {
          name: '',
          shortDescription: '',
          description: '',
          metaTitle: '',
          metaDescription: '',
          slug: '',
        };

  const updateLangField = (field: string, value: string) => {
    if (selectedLang === 'fr') {
      setForm((prev) => ({
        ...prev,
        [field]: value,
        translations: {
          ...prev.translations,
          fr: {
            ...(prev.translations.fr || {
              name: prev.name,
              shortDescription: prev.shortDescription,
              description: prev.description,
              metaTitle: prev.metaTitle,
              metaDescription: prev.metaDescription,
              slug: prev.slug,
            }),
            [field]: value,
          },
        },
      }));
    } else {
      setForm((prev) => ({
        ...prev,
        translations: {
          ...prev.translations,
          [selectedLang]: {
            ...(prev.translations[selectedLang] || {
              name: '',
              shortDescription: '',
              description: '',
              metaTitle: '',
              metaDescription: '',
              slug: '',
            }),
            [field]: value,
          },
        },
      }));
    }
  };

  const applyMarginRulePreview = async (ruleId?: number | null) => {
    const rule = data.marginRules.find((r) => r.id === (ruleId ?? form.marginRuleId));
    const tax = data.taxRules.find((t) => t.id === form.taxRuleId);
    if (!rule) return;
    try {
      const res = await apiFetch('/api/products/preview-price', {
        method: 'POST',
        body: JSON.stringify({
          purchasePriceHt: form.purchasePriceHt,
          supplierShippingCostHt: form.supplierShippingCostHt,
          taxRate: tax?.rate ?? 20,
          calcType: rule.calcType,
          ruleValue: rule.value,
          includeSupplierShipping: rule.includeSupplierShipping,
          freeShippingByAddingCost: rule.freeShippingByAddingCost || form.includeShippingInPrice,
          roundingRule: rule.roundingRule,
        }),
      });
      setForm((prev) => ({
        ...prev,
        salePriceHt: res.salePriceHt,
        salePriceTtc: res.salePriceTtc,
        marginAmount: res.marginAmount,
        marginPercent: res.marginPercent,
      }));
      onToast('Prix et marge recalculés automatiquement.');
    } catch (e: any) {
      onToast(e.message, 'error');
    }
  };

  const handleAiOptimizeSeo = async () => {
    if (!form.name.trim()) {
      onToast('Renseignez d’abord le nom du produit en français.', 'error');
      return;
    }
    setAiLoading(true);
    try {
      const targetLangs = activeLanguages.map((l) => l.isoCode);
      const catName = data.categories.find((c) => c.id === form.categoryId)?.name;
      const brandName = data.brands.find((b) => b.id === form.brandId)?.name;
      const res = await apiFetch<{ translations: any[] }>('/api/ai/product-seo', {
        method: 'POST',
        body: JSON.stringify({
          productName: form.name,
          rawDescription: form.description || form.shortDescription,
          sku: form.sku,
          categoryName: catName,
          brandName,
          targetLanguages: targetLangs,
        }),
      });

      const nextTranslations = { ...form.translations };
      let frPatch: any = {};
      let suggestedImgMeta = '';

      for (const item of res.translations || []) {
        nextTranslations[item.isoCode] = {
          name: item.name,
          shortDescription: item.shortDescription,
          description: item.description,
          metaTitle: item.metaTitle,
          metaDescription: item.metaDescription,
          slug: item.slug,
        };
        if (item.isoCode === 'fr') {
          frPatch = {
            name: item.name,
            shortDescription: item.shortDescription,
            description: item.description,
            metaTitle: item.metaTitle,
            metaDescription: item.metaDescription,
            slug: item.slug,
          };
          suggestedImgMeta = item.imageMetaTitle || '';
        }
      }

      setForm((prev) => ({ ...prev, ...frPatch, translations: nextTranslations }));
      if (suggestedImgMeta && images.length > 0) {
        setImages((prev) =>
          prev.map((img, i) => (i === 0 ? { ...img, metaTitle: suggestedImgMeta, altText: suggestedImgMeta } : img))
        );
      }
      onToast(`SEO et traductions générés par IA pour ${res.translations.length} langue(s).`);
    } catch (e: any) {
      onToast(e.message, 'error');
    } finally {
      setAiLoading(false);
    }
  };

  const handleDownloadVideo = async () => {
    if (!videoUrlInput.trim()) return;
    setDownloadingVideo(true);
    try {
      const res = await apiFetch('/api/media/download-video', {
        method: 'POST',
        body: JSON.stringify({ videoUrl: videoUrlInput.trim(), title: videoTitleInput || 'Vidéo produit' }),
      });
      setVideos((prev) => [
        ...prev,
        { title: res.title, url: res.url, sourceType: 'server_file', posterUrl: '', position: prev.length + 1 },
      ]);
      setVideoUrlInput('');
      onToast('Vidéo téléchargée sur notre serveur.');
    } catch (err: any) {
      onToast(err.message, 'error');
    } finally {
      setDownloadingVideo(false);
    }
  };

  const handleGenerateEan13 = async () => {
    setGeneratingEan(true);
    try {
      const res = await apiFetch<{ codes: string[]; origin: string }>('/api/ean/generate', {
        method: 'POST',
        body: JSON.stringify({
          count: 1,
          supplierId: form.defaultSupplierId,
          saveToRegistry: true,
        }),
      });
      const code = res.codes?.[0];
      if (code) {
        setForm((prev) => ({ ...prev, ean13: code }));
        onToast(`Code EAN-13 unique généré (${code} · ${res.origin}).`);
      }
    } catch (e: any) {
      onToast(e.message || 'Erreur génération EAN-13.', 'error');
    } finally {
      setGeneratingEan(false);
    }
  };

  const handleGenerateMpn = async () => {
    setGeneratingMpn(true);
    try {
      const res = await apiFetch<{ mpn: string }>('/api/mpn/generate', {
        method: 'POST',
        body: JSON.stringify({
          brandId: form.brandId,
          categoryId: form.categoryId,
          supplierId: form.defaultSupplierId,
          sku: form.sku,
          reserve: true,
        }),
      });
      if (res.mpn) {
        setForm((prev) => ({ ...prev, manufacturerCode: res.mpn }));
        onToast(`Code Fabricant (MPN) généré : ${res.mpn}`);
      }
    } catch (e: any) {
      onToast(e.message || 'Erreur génération MPN.', 'error');
    } finally {
      setGeneratingMpn(false);
    }
  };

  const uploadSingleImageFile = async (file: File): Promise<string> => {
    if (!file.type.startsWith('image/')) {
      throw new Error(`« ${file.name} » n’est pas une image valide.`);
    }
    if (file.size > 8 * 1024 * 1024) {
      throw new Error(`« ${file.name} » dépasse la limite de 8 Mo.`);
    }
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error(`Lecture impossible pour « ${file.name} ».`));
      reader.readAsDataURL(file);
    });
    const uploaded = await apiFetch<{ ok: boolean; url: string }>('/api/storage/upload-image', {
      method: 'POST',
      body: JSON.stringify({ dataUrl, folder: 'products' }),
    });
    if (!uploaded?.url) {
      throw new Error(`Échec de l’enregistrement serveur pour « ${file.name} ».`);
    }
    return uploaded.url;
  };

  const handleUploadProductPhotos = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (fileList.length === 0) return;
    setUploadingPhotos(true);
    try {
      const added: ProductImage[] = [];
      for (const file of fileList) {
        const url = await uploadSingleImageFile(file);
        const cleanLabel = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
        added.push({
          url,
          metaTitle: form.name || cleanLabel,
          altText: form.name || cleanLabel,
          legend: '',
          isCover: false,
          position: 0,
        });
      }
      setImages((prev) => {
        const hasCover = prev.some((i) => i.isCover);
        const merged = [
          ...prev,
          ...added.map((item, idx) => ({
            ...item,
            isCover: !hasCover && idx === 0,
            position: prev.length + idx + 1,
          })),
        ];
        return merged;
      });
      onToast(`${added.length} photo(s) téléchargée(s) et ajoutée(s) à la fiche.`);
    } catch (err: any) {
      onToast(err?.message || 'Erreur lors du téléchargement de la photo.', 'error');
    } finally {
      setUploadingPhotos(false);
    }
  };

  const handleReplacePhotoFile = async (idx: number, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setReplacingPhotoIdx(idx);
    try {
      const url = await uploadSingleImageFile(file);
      setImages((prev) => prev.map((x, i) => (i === idx ? { ...x, url } : x)));
      onToast('Photo remplacée avec succès.');
    } catch (err: any) {
      onToast(err?.message || 'Erreur lors du remplacement de la photo.', 'error');
    } finally {
      setReplacingPhotoIdx(null);
    }
  };

  const supIdPolicy = useMemo(
    () => getSupplierIdentifiersPolicyFromAdminUi(data.company?.adminUiConfig as Record<string, any> | undefined),
    [data.company?.adminUiConfig]
  );
  const isExistingProduct = Boolean(persistedProductId);
  const canEditSupSku = !isExistingProduct || canEditSupplierIdentifier(supIdPolicy, 'supplierSku', data.currentEmployee);
  const canEditSupEan = !isExistingProduct || canEditSupplierIdentifier(supIdPolicy, 'supplierEan13', data.currentEmployee);
  const canEditSupMpn = !isExistingProduct || canEditSupplierIdentifier(supIdPolicy, 'supplierMpn', data.currentEmployee);

  const editorSkuDuplicate = useMemo(
    () =>
      findBatchSkuDuplicates(
        form.sku,
        variants.map((v) => v.sku),
        data.products,
        persistedProductId
      ),
    [form.sku, variants, data.products, persistedProductId]
  );

  const editorEanDuplicate = useMemo(
    () => findCatalogEanDuplicate(form.ean13, data.products, persistedProductId),
    [form.ean13, data.products, persistedProductId]
  );
  const editorMpnDuplicate = useMemo(
    () => findCatalogMpnDuplicate(form.manufacturerCode, data.products, persistedProductId),
    [form.manufacturerCode, data.products, persistedProductId]
  );
  const editorSupSkuDuplicate = useMemo(
    () => findCatalogSupplierIdentifierDuplicate('supplierSku', form.supplierSku, data.products, persistedProductId),
    [form.supplierSku, data.products, persistedProductId]
  );
  const editorSupEanDuplicate = useMemo(
    () => findCatalogSupplierIdentifierDuplicate('supplierEan13', form.supplierEan13, data.products, persistedProductId),
    [form.supplierEan13, data.products, persistedProductId]
  );
  const editorSupMpnDuplicate = useMemo(
    () => findCatalogSupplierIdentifierDuplicate('supplierMpn', form.supplierMpn, data.products, persistedProductId),
    [form.supplierMpn, data.products, persistedProductId]
  );
  const variantDuplicates = useMemo(() => {
    const skuCount = new Map<string, number>();
    const eanCount = new Map<string, number>();
    const mpnCount = new Map<string, number>();
    const mainSkuNorm = (form.sku || '').trim().toUpperCase();
    const mainEanNorm = (form.ean13 || '').trim().toUpperCase();
    const mainMpnNorm = (form.manufacturerCode || '').trim().toUpperCase();
    if (mainSkuNorm) skuCount.set(mainSkuNorm, 1);
    if (mainEanNorm) eanCount.set(mainEanNorm, 1);
    if (mainMpnNorm) mpnCount.set(mainMpnNorm, 1);
    for (const v of variants) {
      const s = (v.sku || '').trim().toUpperCase();
      const e = (v.ean13 || '').trim().toUpperCase();
      const m = (v.manufacturerCode || '').trim().toUpperCase();
      if (s) skuCount.set(s, (skuCount.get(s) || 0) + 1);
      if (e) eanCount.set(e, (eanCount.get(e) || 0) + 1);
      if (m) mpnCount.set(m, (mpnCount.get(m) || 0) + 1);
    }
    return variants.map((v) => {
      const s = (v.sku || '').trim().toUpperCase();
      const e = (v.ean13 || '').trim().toUpperCase();
      const m = (v.manufacturerCode || '').trim().toUpperCase();
      const skuDup =
        Boolean(s && (skuCount.get(s) || 0) > 1) ||
        editorSkuDuplicate.hits.some((h) => h.sku.trim().toUpperCase() === s);
      const eanDup =
        Boolean(e && (eanCount.get(e) || 0) > 1) ||
        Boolean(e && findCatalogEanDuplicate(v.ean13, data.products, persistedProductId));
      const mpnDup =
        Boolean(m && (mpnCount.get(m) || 0) > 1) ||
        Boolean(m && findCatalogMpnDuplicate(v.manufacturerCode || '', data.products, persistedProductId));
      const supSkuDup = Boolean(
        v.supplierSku?.trim() &&
          findCatalogSupplierIdentifierDuplicate('supplierSku', v.supplierSku, data.products, persistedProductId)
      );
      const supEanDup = Boolean(
        v.supplierEan13?.trim() &&
          findCatalogSupplierIdentifierDuplicate('supplierEan13', v.supplierEan13, data.products, persistedProductId)
      );
      const supMpnDup = Boolean(
        v.supplierMpn?.trim() &&
          findCatalogSupplierIdentifierDuplicate('supplierMpn', v.supplierMpn, data.products, persistedProductId)
      );
      return { skuDup, eanDup, mpnDup, supSkuDup, supEanDup, supMpnDup };
    });
  }, [variants, form.sku, form.ean13, form.manufacturerCode, editorSkuDuplicate.hits, data.products, persistedProductId]);
  const editorHasAnyVariantDuplicate = useMemo(
    () => variantDuplicates.some((vd) => vd.skuDup || vd.eanDup || vd.mpnDup || vd.supSkuDup || vd.supEanDup || vd.supMpnDup),
    [variantDuplicates]
  );
  const editorSupplierBlockers = useMemo(() => {
    const sup = data.suppliers.find((s) => s.id === form.defaultSupplierId);
    if (!sup?.moduleCode) return [];
    const mod = (data.modules || []).find((m) => m.code === sup.moduleCode && m.isEnabled);
    if (!mod) return [];
    const cfg = extractSupplierBlacklistConfig(mod.config as any, sup.name);
    const catName = data.categories.find((c) => c.id === form.categoryId)?.name || '';
    const brandName = data.brands.find((b) => b.id === form.brandId)?.name || '';
    return evaluateSupplierImportBlockRules(
      {
        name: form.name,
        description: `${form.shortDescription} ${form.description}`,
        sku: form.sku,
        supplierSku: form.supplierSku,
        categoryName: catName,
        brandName,
        variantSkus: variants.map((v) => v.sku),
      },
      cfg
    );
  }, [data.suppliers, data.modules, data.categories, data.brands, form, variants]);

  const editorHasBlockingConflict =
    editorSkuDuplicate.hasDuplicate ||
    Boolean(editorEanDuplicate) ||
    Boolean(editorMpnDuplicate) ||
    Boolean(editorSupSkuDuplicate) ||
    Boolean(editorSupEanDuplicate) ||
    Boolean(editorSupMpnDuplicate) ||
    editorHasAnyVariantDuplicate ||
    editorSupplierBlockers.length > 0;

  const requiredFieldsCfg = useMemo(
    () => normalizeProductRequiredFieldsConfig(data.company?.productRequiredFieldsConfig),
    [data.company?.productRequiredFieldsConfig]
  );

  const isFieldRequired = (key: ProductRequiredFieldKey) => Boolean(requiredFieldsCfg.fields[key]);

  const mapHintToTab = (hint: string): typeof editorTab => {
    if (hint === 'Photos etc...') return 'media';
    if (hint === 'Prix, TVA & Marge') return 'pricing';
    if (hint === 'Transport') return 'transport';
    if (hint.startsWith('Déclinaisons')) return 'variants';
    if (hint === 'Stocks & Fournisseurs') return 'suppliers';
    return 'general';
  };

  const liveRequiredValidation = useMemo(
    () =>
      validateProductRequiredFields(
        {
          ...form,
          images,
          videos,
          variants,
          supplierLinks,
          features: productFeaturesAssign,
        },
        requiredFieldsCfg,
        persistedProductId ? 'update' : 'create'
      ),
    [form, images, videos, variants, supplierLinks, productFeaturesAssign, requiredFieldsCfg, persistedProductId]
  );

  const handleSave = async (keepOpen = false) => {
    if (!form.name.trim() || !form.sku.trim()) {
      onToast('Le nom du produit et le SKU sont obligatoires.', 'error');
      return;
    }
    if (editorSkuDuplicate.hasDuplicate) {
      onToast(DUPLICATE_SKU_BLOCK_MESSAGE, 'error');
      return;
    }
    if (editorEanDuplicate) {
      onToast(`Enregistrement bloqué : doublon EAN-13 boutique « ${form.ean13} » (${editorEanDuplicate.matchedProductName}).`, 'error');
      return;
    }
    if (editorSupSkuDuplicate || editorSupEanDuplicate || editorSupMpnDuplicate) {
      onToast('Enregistrement bloqué : doublon d’identifiant fournisseur déjà présent dans le catalogue.', 'error');
      return;
    }
    if (editorSupplierBlockers.length > 0) {
      onToast(`Enregistrement bloqué par règle fournisseur : ${editorSupplierBlockers[0].reason}`, 'error');
      return;
    }
    const reqCheck = validateProductRequiredFields(
      {
        ...form,
        images,
        videos,
        variants,
        supplierLinks,
        features: productFeaturesAssign,
      },
      requiredFieldsCfg,
      persistedProductId ? 'update' : 'create'
    );
    if (!reqCheck.valid) {
      onToast(reqCheck.message, 'error');
      return;
    }
    if (keepOpen) setSavingStay(true);
    else setSaving(true);
    try {
      const sanitizedMeta = stripMetaSpecialChars(form.metaDescription).trim();
      const catClassification = resolveProductCategoryClassification(
        {
          categoryIds: form.categoryIds,
          defaultCategoryId: form.defaultCategoryId,
          categoryId: form.categoryId,
          subCategoryId: form.subCategoryId,
        },
        data.categories
      );
      const payload = {
        ...form,
        ...catClassification,
        metaDescription: sanitizedMeta,
        hasVariants: variants.length > 0,
        supplierWarehouseStocks: warehouses,
        marketplaceStocks,
        tiktokChannel,
        tiktokAuctionMeta: {
          startPriceTtc: tiktokStartPrice.trim() ? Number(tiktokStartPrice) : null,
          reservePriceTtc: tiktokReservePrice.trim() ? Number(tiktokReservePrice) : null,
          bidStepEur: tiktokBidStep.trim() ? Number(tiktokBidStep) : null,
          referenceLinks: tiktokRefLinksText
            .split('\n')
            .map((line) => line.trim())
            .filter(Boolean)
            .map((line) => {
              const parts = line.split('|');
              if (parts.length >= 2) {
                return { label: parts[0].trim() || 'Lien marché', url: parts.slice(1).join('|').trim() };
              }
              return { label: 'Référence marché', url: line };
            })
            .filter((l) => /^https?:\/\//i.test(l.url)),
        },
        images: images.filter((img) => Boolean((img.url || '').trim())),
        videos,
        packItems: form.isPack ? packItems : [],
        variants,
        supplierLinks,
        features: productFeaturesAssign.filter(
          (f) => f.featureId > 0 && (f.featureValueId != null || (f.customValue || '').trim().length > 0)
        ),
      };
      let savedRecord: Product | undefined;
      if (persistedProductId) {
        savedRecord = await apiFetch<Product>(`/api/products/${persistedProductId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        onToast(keepOpen ? 'Fiche produit enregistrée (édition maintenue).' : 'Fiche produit mise à jour.');
      } else {
        savedRecord = await apiFetch<Product>('/api/products', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        if (savedRecord?.id) {
          setPersistedProductId(savedRecord.id);
          setForm((prev) => ({
            ...prev,
            ean13: savedRecord?.ean13 && !prev.ean13 ? savedRecord.ean13 : prev.ean13,
            manufacturerCode:
              savedRecord?.manufacturerCode && !prev.manufacturerCode
                ? savedRecord.manufacturerCode
                : prev.manufacturerCode,
          }));
        }
        onToast(
          keepOpen
            ? 'Produit créé et enregistré (vous pouvez continuer l’édition).'
            : 'Nouveau produit créé dans le catalogue.'
        );
      }
      await onSaved(savedRecord, keepOpen);
    } catch (e: any) {
      onToast(e.message, 'error');
    } finally {
      setSaving(false);
      setSavingStay(false);
    }
  };

  // Pack summary calculation
  const packSummary = packItems.reduce(
    (acc, item) => {
      const comp = data.products.find((p) => p.id === item.componentProductId);
      if (!comp) return acc;
      acc.costHt += comp.purchasePriceHt * item.quantity;
      acc.saleTtc += comp.salePriceTtc * item.quantity;
      acc.weightKg += comp.weightKg * item.quantity;
      return acc;
    },
    { costHt: 0, saleTtc: 0, weightKg: 0 }
  );

  const allProductManuals = useMemo(
    () =>
      persistedProductId
        ? (data.productManuals || [])
            .filter((m) => m.productId === persistedProductId)
            .sort((a, b) => Number(b.status === 'finalise' && b.isActive) - Number(a.status === 'finalise' && a.isActive))
        : [],
    [data.productManuals, persistedProductId]
  );

  const allStudioVideosForProduct = useMemo(
    () =>
      persistedProductId
        ? (data.aiVideoProjects || []).filter((v) => v.productId === persistedProductId)
        : [],
    [data.aiVideoProjects, persistedProductId]
  );

  // Fusionne les vidéos locales actives + TOUTES les vidéos Studio (actives ET brouillons) de ce produit
  const mergedDisplayVideos = useMemo(() => {
    const items: Array<{
      key: string;
      localIndex: number | null;
      aiProjectId: number | null;
      title: string;
      url: string;
      sourceType: string;
      posterUrl: string;
      isStudio: boolean;
      isDraft: boolean;
      preview: PreviewableVideo;
    }> = videos.map((v, idx) => {
      const matchedAi =
        v.url.startsWith('ai_studio_project:')
          ? allStudioVideosForProduct.find((a) => a.id === Number(v.url.replace('ai_studio_project:', '')))
          : allStudioVideosForProduct.find(
              (a) => v.sourceType === 'ai_studio' && (a.renderedVideoUrl === v.url || a.title === v.title)
            );
      return {
        key: `local-${idx}-${v.url}`,
        localIndex: idx,
        aiProjectId: matchedAi?.id ?? null,
        title: v.title,
        url: v.url,
        sourceType: v.sourceType,
        posterUrl: v.posterUrl || matchedAi?.thumbnailUrl || matchedAi?.scenes?.[0]?.mediaUrl || '',
        isStudio: Boolean(matchedAi) || v.sourceType === 'ai_studio',
        isDraft: matchedAi ? matchedAi.status !== 'finalized' : false,
        preview: {
          title: v.title,
          url: v.url,
          sourceType: v.sourceType,
          posterUrl: v.posterUrl || matchedAi?.thumbnailUrl || matchedAi?.scenes?.[0]?.mediaUrl || '',
          hookText: matchedAi?.hookText,
          ctaText: matchedAi?.ctaText,
          priceLabel: matchedAi?.priceLabel,
          brandColor: matchedAi?.brandColor,
          scenes: matchedAi?.scenes,
        },
      };
    });

    for (const av of allStudioVideosForProduct) {
      const alreadyListed = items.some(
        (it) =>
          it.aiProjectId === av.id ||
          it.url === `ai_studio_project:${av.id}` ||
          (av.renderedVideoUrl && it.url === av.renderedVideoUrl)
      );
      if (!alreadyListed) {
        const vidUrl = av.renderedVideoUrl || `ai_studio_project:${av.id}`;
        const poster = av.thumbnailUrl || av.scenes?.[0]?.mediaUrl || '';
        items.push({
          key: `studio-${av.id}`,
          localIndex: null,
          aiProjectId: av.id,
          title: av.title,
          url: vidUrl,
          sourceType: 'ai_studio',
          posterUrl: poster,
          isStudio: true,
          isDraft: av.status !== 'finalized',
          preview: {
            title: av.title,
            url: vidUrl,
            sourceType: 'ai_studio',
            posterUrl: poster,
            hookText: av.hookText,
            ctaText: av.ctaText,
            priceLabel: av.priceLabel,
            brandColor: av.brandColor,
            scenes: av.scenes,
          },
        });
      }
    }
    return items.sort((a, b) => Number(a.isDraft) - Number(b.isDraft));
  }, [videos, allStudioVideosForProduct]);

  // Détection automatique de notices/modes d'emploi ou vidéos de démonstration dans les médias de la fiche
  const detectedProductMedia = useMemo(
    () =>
      detectSupplierManualsAndVideos({
        images,
        supplierDocs: form.supplierDocs,
        videos: videos.filter((v) => v.sourceType !== 'ai_studio'),
        alreadyHandledUrls: dismissedMediaUrls,
      }),
    [images, form.supplierDocs, videos, dismissedMediaUrls]
  );

  const handleConfirmDetectedProductMedia = async (item: DetectedSupplierMediaItem) => {
    try {
      if (item.kind === 'manual') {
        await apiFetch('/api/manuals', {
          method: 'POST',
          body: JSON.stringify({
            productId: persistedProductId,
            title: item.title || `Mode d’emploi — ${form.name || form.sku}`,
            status: 'en_preparation',
            isActive: false,
            sourceImages: item.previewType === 'image' ? [item.url] : [],
            translations: {
              fr: {
                title: item.title || `Mode d’emploi — ${form.name || form.sku}`,
                summary:
                  item.previewType === 'image'
                    ? 'Notice fournisseur détectée depuis les images produit (en brouillon, invisible côté boutique).'
                    : `Document notice fournisseur détecté : ${item.url}`,
                sections: [{ title: 'Source détectée', content: item.url }],
              },
            },
          }),
        });
        if (item.source === 'image') {
          setImages((prev) => prev.filter((img) => img.url !== item.url));
        }
        if (item.source === 'doc' && item.originalId) {
          setForm((prev) => ({
            ...prev,
            supplierDocs: prev.supplierDocs.map((d) =>
              d.id === item.originalId ? { ...d, isActive: false } : d
            ),
          }));
        }
        setDismissedMediaUrls((prev) => [...prev, item.url]);
        await onRefresh();
        onToast('Notice rangée en Mode d’emploi (Brouillon) — invisible côté boutique tant que non activée.');
      } else {
        await apiFetch('/api/video-studio/projects', {
          method: 'POST',
          body: JSON.stringify({
            title: item.title || `Vidéo démo — ${form.name || form.sku}`,
            productId: persistedProductId,
            productSku: form.sku,
            platform: 'storefront',
            aspectRatio: '16:9',
            durationSec: 15,
            status: 'draft',
            renderedVideoUrl: item.url,
            thumbnailUrl: images[0]?.url || '',
            scenes: [
              {
                id: 'demo-1',
                order: 1,
                title: item.title || 'Démonstration produit',
                caption: 'Vidéo de démonstration détectée — brouillon à vérifier',
                durationSec: 15,
                mediaUrl: images[0]?.url || '',
              },
            ],
          }),
        });
        if (item.source === 'video') {
          setVideos((prev) => prev.filter((v) => v.url !== item.url));
        } else if (item.source === 'image') {
          setImages((prev) => prev.filter((img) => img.url !== item.url));
        }
        setDismissedMediaUrls((prev) => [...prev, item.url]);
        await onRefresh();
        onToast('Vidéo de démonstration rangée en Vidéo (Brouillon) — invisible côté boutique tant que non activée.');
      }
    } catch (err: any) {
      onToast(err?.message || 'Erreur lors du classement en brouillon.', 'error');
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      {/* Header fiche produit (boutons d'action unifiés dans le bandeau fixe en bas de page) */}
      <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4 bg-slate-50/70">
        <div className="flex items-center gap-3.5 min-w-0">
          {(() => {
            const coverUrl = (images.find((i) => i.isCover)?.url || images[0]?.url || '').trim();
            if (!coverUrl) return null;
            return (
              <div className="w-14 h-14 rounded-lg overflow-hidden border border-slate-200 bg-white shadow-xs shrink-0">
                <img
                  src={coverUrl}
                  alt={form.name || product?.name || 'Photo produit'}
                  className="w-full h-full object-cover"
                />
              </div>
            );
          })()}
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-slate-900 truncate">
              {product ? `Édition : ${product.name}` : 'Nouvelle fiche produit / Multipack'}
            </h2>
            <p className="text-xs text-slate-500 font-mono truncate">
              SKU {form.sku} {form.ean13 ? `· EAN-13 ${form.ean13}` : ''} {form.manufacturerCode ? `· MPN ${form.manufacturerCode}` : ''}
            </p>
          </div>
        </div>
      </div>

      {editorSkuDuplicate.hasDuplicate && (
        <div className="mx-6 mt-4 p-3 rounded-lg bg-red-50 border border-red-300 text-red-900 text-xs flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          <div>
            <div className="font-bold">{DUPLICATE_SKU_BLOCK_MESSAGE}</div>
            <div className="text-[11px] text-red-700 mt-0.5">
              {editorSkuDuplicate.hits.length > 0
                ? editorSkuDuplicate.hits
                    .map((h) =>
                      h.scope === 'variant'
                        ? `SKU combinaison « ${h.sku} » déjà utilisé par « ${h.matchedProductName} » (${h.matchedProductSku})`
                        : `SKU produit « ${h.sku} » déjà utilisé par « ${h.matchedProductName} »`
                    )
                    .join(' · ')
                : `SKU en double détecté dans vos déclinaisons : ${editorSkuDuplicate.duplicateInternalSkus.join(', ')}`}
            </div>
          </div>
        </div>
      )}

      {!liveRequiredValidation.valid && (
        <div className="mx-6 mt-4 p-3 rounded-lg bg-amber-50 border border-amber-300 text-amber-950 text-xs flex flex-col gap-1.5">
          <div className="font-bold flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              Champs obligatoires manquants avant {persistedProductId ? 'mise à jour' : 'création'} ({liveRequiredValidation.missing.length}) :
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {liveRequiredValidation.missing.map((mf) => (
              <button
                key={mf.key}
                type="button"
                onClick={() => setEditorTab(mapHintToTab(mf.editorTabHint))}
                className="px-2 py-0.5 rounded bg-white hover:bg-amber-100 border border-amber-300 text-[11px] font-semibold text-amber-900 cursor-pointer"
                title={`Aller dans l’onglet pour renseigner : ${mf.label}`}
              >
                {mf.label} →
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Onglets fiche produit — contrastés et mis en évidence */}
      <div className="px-6 py-3 border-b border-slate-200 bg-slate-100/80 flex items-center gap-2 overflow-x-auto">
        {([
          [
            'general',
            'Essentiel',
            'bg-blue-700 text-white border-blue-800 shadow-sm ring-2 ring-blue-300',
            'bg-blue-50 text-blue-900 border-blue-200 hover:bg-blue-100',
          ],
          [
            'media',
            'Photos etc...',
            'bg-violet-700 text-white border-violet-800 shadow-sm ring-2 ring-violet-300',
            'bg-violet-50 text-violet-900 border-violet-200 hover:bg-violet-100',
          ],
          [
            'pricing',
            'Prix, TVA & Marge',
            'bg-emerald-700 text-white border-emerald-800 shadow-sm ring-2 ring-emerald-300',
            'bg-emerald-50 text-emerald-900 border-emerald-200 hover:bg-emerald-100',
          ],
          [
            'transport',
            `Transport (${form.selectedCarrierIds.length > 0 ? form.selectedCarrierIds.length : 'Tous'})`,
            'bg-sky-700 text-white border-sky-800 shadow-sm ring-2 ring-sky-300',
            'bg-sky-50 text-sky-900 border-sky-200 hover:bg-sky-100',
          ],
          [
            'variants',
            `Déclinaisons (${variants.length})`,
            'bg-amber-600 text-white border-amber-700 shadow-sm ring-2 ring-amber-300',
            'bg-amber-50 text-amber-900 border-amber-200 hover:bg-amber-100',
          ],
          [
            'pack',
            `Multipack (${packItems.length})`,
            'bg-indigo-700 text-white border-indigo-800 shadow-sm ring-2 ring-indigo-300',
            'bg-indigo-50 text-indigo-900 border-indigo-200 hover:bg-indigo-100',
          ],
          [
            'suppliers',
            `Stocks, Marketplaces (${sumMarketplaceStock(marketplaceStocks)}) & Fournisseurs`,
            'bg-slate-900 text-white border-slate-950 shadow-sm ring-2 ring-slate-400',
            'bg-white text-slate-800 border-slate-300 hover:bg-slate-200/70',
          ],
        ] as [typeof editorTab, string, string, string][]).map(([key, label, activeCls, idleCls]) => (
          <button
            key={key}
            type="button"
            onClick={() => setEditorTab(key)}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold border transition-all whitespace-nowrap shrink-0 cursor-pointer ${
              editorTab === key ? activeCls : idleCls
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="p-6">
        {/* ONGLET 1: GENERAL & MULTILANG + SEARCHABLE SELECTS */}
        {editorTab === 'general' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                <span className="text-xs font-semibold text-slate-700">Langue de rédaction et balises SEO</span>
                <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-md">
                  {activeLanguages.map((lang) => (
                    <button
                      key={lang.isoCode}
                      type="button"
                      onClick={() => setSelectedLang(lang.isoCode)}
                      className={`px-2.5 py-1 text-xs font-medium rounded cursor-pointer uppercase ${
                        selectedLang === lang.isoCode
                          ? 'bg-white text-blue-700 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {lang.isoCode}
                    </button>
                  ))}
                </div>
              </div>

              {(() => {
                const titleLen = (currentLangContent.name || '').length;
                const recommendedGoogleMax = 70;
                const recommendedPrestaMax = 128;
                const isOverLimit = titleLen > recommendedGoogleMax;
                return (
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                      <label className="block text-xs font-medium text-slate-700">
                        Nom du produit ({selectedLang.toUpperCase()})
                        {isFieldRequired('name') && <span className="text-red-600 font-bold ml-0.5">*</span>}
                      </label>
                      <span
                        className={`text-[11px] font-semibold font-mono px-2 py-0.5 rounded border ${
                          isOverLimit
                            ? 'bg-red-100 text-red-800 border-red-300'
                            : 'bg-slate-50 text-slate-600 border-slate-200'
                        }`}
                      >
                        {titleLen} / max {recommendedGoogleMax} car. Google (et {recommendedPrestaMax} Prestashop)
                        {isOverLimit ? ' · Dépassé' : ''}
                      </span>
                    </div>
                    <input
                      type="text"
                      value={currentLangContent.name}
                      onChange={(e) => updateLangField('name', e.target.value)}
                      className={`w-full px-3 py-2 text-sm border rounded-md transition-colors ${
                        isOverLimit
                          ? 'bg-red-100 border-red-500 text-red-950 font-medium focus:border-red-600 focus:ring-red-500'
                          : 'bg-white border-slate-300'
                      }`}
                    />
                    {isOverLimit && (
                      <p className="mt-1 text-[11px] font-semibold text-red-700">
                        Attention : le titre dépasse max {recommendedGoogleMax} car. Google (et {recommendedPrestaMax} Prestashop) (+{titleLen - recommendedGoogleMax} car.). La saisie reste autorisée.
                      </p>
                    )}
                  </div>
                );
              })()}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Récapitulatif court ({selectedLang.toUpperCase()})
                  {isFieldRequired('shortDescription') && <span className="text-red-600 font-bold ml-0.5">*</span>}
                </label>
                <RichHtmlEditor
                  value={currentLangContent.shortDescription}
                  onChange={(html) => updateLangField('shortDescription', html)}
                  disabled={!canWrite}
                  minHeightPx={140}
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Description complète ({selectedLang.toUpperCase()})
                  {isFieldRequired('description') && <span className="text-red-600 font-bold ml-0.5">*</span>}
                </label>
                <RichHtmlEditor
                  value={currentLangContent.description}
                  onChange={(html) => updateLangField('description', html)}
                  disabled={!canWrite}
                  minHeightPx={220}
                />
              </div>

              <div className="pt-3 border-t border-slate-200 space-y-3">
                <h4 className="text-xs font-semibold text-slate-800">Référencement naturel SEO — {selectedLang.toUpperCase()}</h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {(() => {
                    const metaTitleLen = (currentLangContent.metaTitle || '').length;
                    const metaTitleOver = metaTitleLen > 60;
                    return (
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <label className="block text-xs text-slate-600">Balise Meta Title</label>
                          <span
                            className={`text-[11px] font-mono font-semibold px-1.5 py-0.5 rounded border ${
                              metaTitleOver
                                ? 'bg-red-100 text-red-800 border-red-300'
                                : 'bg-slate-50 text-slate-600 border-slate-200'
                            }`}
                          >
                            {metaTitleLen} / max 60 car. Google{metaTitleOver ? ' · Dépassé' : ''}
                          </span>
                        </div>
                        <input
                          type="text"
                          value={currentLangContent.metaTitle}
                          onChange={(e) => updateLangField('metaTitle', e.target.value)}
                          className={`w-full px-3 py-1.5 text-sm border rounded-md transition-colors ${
                            metaTitleOver
                              ? 'bg-red-100 border-red-500 text-red-950 font-medium focus:border-red-600 focus:ring-red-500'
                              : 'bg-white border-slate-300'
                          }`}
                        />
                        {metaTitleOver && (
                          <p className="mt-1 text-[11px] font-semibold text-red-700">
                            Dépassement de la limite conseillée par Google (+{metaTitleLen - 60} car.).
                          </p>
                        )}
                      </div>
                    );
                  })()}
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">URL simplifiée (Slug)</label>
                    <input
                      type="text"
                      value={currentLangContent.slug}
                      onChange={(e) => updateLangField('slug', e.target.value)}
                      className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-md font-mono"
                    />
                  </div>
                </div>
                {(() => {
                  const cleanedMeta = stripMetaSpecialChars(currentLangContent.metaDescription || '');
                  const metaLen = cleanedMeta.trim().length;
                  const metaOver = metaLen > 155;
                  return (
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <label className="block text-xs text-slate-600">Balise Meta Description</label>
                        <span
                          className={`text-[11px] font-mono font-semibold px-1.5 py-0.5 rounded border ${
                            metaOver
                              ? 'bg-red-100 text-red-800 border-red-300'
                              : 'bg-slate-50 text-slate-600 border-slate-200'
                          }`}
                        >
                          {metaLen} / max 155 car. Google{metaOver ? ' · Dépassé' : ''}
                        </span>
                      </div>
                      <textarea
                        rows={2}
                        value={cleanedMeta}
                        onChange={(e) => updateLangField('metaDescription', stripMetaSpecialChars(e.target.value))}
                        className={`w-full px-3 py-1.5 text-sm border rounded-md transition-colors ${
                          metaOver
                            ? 'bg-red-100 border-red-500 text-red-950 font-medium focus:border-red-600 focus:ring-red-500'
                            : 'bg-white border-slate-300'
                        }`}
                      />
                      {metaOver && (
                        <p className="mt-1 text-[11px] font-semibold text-red-700">
                          Dépassement de la limite conseillée par Google (+{metaLen - 155} car.).
                        </p>
                      )}
                    </div>
                  );
                })()}
              </div>
            </div>

            {/* Colonne droite identifiants, classement searchable, activation stock */}
            <div className="space-y-4 border-l border-slate-200 pl-0 lg:pl-6">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Référence SKU (Notre boutique){isFieldRequired('sku') && <span className="text-red-600 font-bold ml-0.5">*</span>}
                </label>
                <input
                  type="text"
                  value={form.sku}
                  onChange={(e) => setForm({ ...form, sku: e.target.value })}
                  className={`w-full px-3 py-2 text-sm font-bold border rounded-md font-mono ${
                    editorSkuDuplicate.hasDuplicate
                      ? 'border-red-500 ring-1 ring-red-500 bg-red-50 text-red-900'
                      : 'border-slate-300 bg-white text-slate-900'
                  }`}
                />
                {editorSkuDuplicate.hasDuplicate && (
                  <p className="mt-1 text-[11px] font-semibold text-red-700">
                    {DUPLICATE_SKU_BLOCK_MESSAGE}
                  </p>
                )}
                <div className="mt-1.5 pl-2 border-l-2 border-slate-300">
                  <label className="flex items-center gap-1 text-[9px] font-medium text-slate-500 mb-0.5">
                    {!canEditSupSku && <Lock className="w-2.5 h-2.5 text-slate-500" />}
                    <span>
                      SKU Fournisseur (réel — {canEditSupSku ? 'usage interne employé uniquement' : 'lecture seule'})
                    </span>
                  </label>
                  {canEditSupSku ? (
                    <input
                      type="text"
                      value={form.supplierSku}
                      onChange={(e) => setForm({ ...form, supplierSku: e.target.value })}
                      placeholder="Référence SKU d’origine chez le fournisseur"
                      className={`w-full px-2 py-1 text-[10px] border rounded font-mono ${
                        editorSupSkuDuplicate
                          ? 'border-red-500 ring-1 ring-red-500 bg-red-100 text-red-900'
                          : 'border-slate-300 bg-slate-200/80 text-slate-700'
                      }`}
                    />
                  ) : (
                    <div
                      title="Champ verrouillé en lecture seule selon Paramétrage > Produits & Stocks > Références SKU"
                      className={`w-full px-2 py-1 text-[10px] border rounded font-mono flex items-center justify-between gap-1.5 select-text cursor-not-allowed ${
                        editorSupSkuDuplicate
                          ? 'border-red-400 bg-red-100 text-red-900'
                          : 'border-slate-300 bg-slate-200/90 text-slate-700'
                      }`}
                    >
                      <span className="truncate">{form.supplierSku || '—'}</span>
                      <Lock className="w-2.5 h-2.5 text-slate-400 shrink-0" />
                    </div>
                  )}
                  {editorSupSkuDuplicate && (
                    <p className="mt-0.5 text-[10px] font-semibold text-red-700">
                      Doublon SKU fournisseur : déjà présent sur « {editorSupSkuDuplicate.matchedProductName} » ({editorSupSkuDuplicate.matchedProductSku}).
                    </p>
                  )}
                </div>
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-medium text-slate-700">
                    Code-barres EAN-13 (Notre boutique){isFieldRequired('ean13') && <span className="text-red-600 font-bold ml-0.5">*</span>}
                  </label>
                  <button
                    type="button"
                    onClick={handleGenerateEan13}
                    disabled={generatingEan || !canWrite}
                    className="text-[11px] font-semibold text-blue-700 hover:text-blue-900 flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    title="Générer un code EAN-13 GS1 unique anti-concurrence"
                  >
                    <Barcode className="w-3 h-3" />
                    <span>{generatingEan ? 'Génération...' : 'Générer EAN-13'}</span>
                  </button>
                </div>
                <input
                  type="text"
                  value={form.ean13}
                  onChange={(e) => setForm({ ...form, ean13: e.target.value })}
                  placeholder="3760284910000"
                  className={`w-full px-3 py-2 text-sm font-bold border rounded-md font-mono ${
                    editorEanDuplicate
                      ? 'border-red-500 ring-1 ring-red-500 bg-red-50 text-red-900'
                      : 'border-slate-300 bg-white text-slate-900'
                  }`}
                />
                {editorEanDuplicate && (
                  <p className="mt-1 text-[11px] font-semibold text-red-700">
                    Doublon EAN-13 : déjà présent sur « {editorEanDuplicate.matchedProductName} » ({editorEanDuplicate.matchedProductSku}).
                  </p>
                )}
                <div className="mt-1.5 pl-2 border-l-2 border-slate-300">
                  <label className="flex items-center gap-1 text-[9px] font-medium text-slate-500 mb-0.5">
                    {!canEditSupEan && <Lock className="w-2.5 h-2.5 text-slate-500" />}
                    <span>
                      EAN Fournisseur (réel — {canEditSupEan ? 'jamais affiché sur la vitrine' : 'lecture seule'})
                    </span>
                  </label>
                  {canEditSupEan ? (
                    <input
                      type="text"
                      value={form.supplierEan13}
                      onChange={(e) => setForm({ ...form, supplierEan13: e.target.value })}
                      placeholder="EAN d’origine du fournisseur"
                      className={`w-full px-2 py-1 text-[10px] border rounded font-mono ${
                        editorSupEanDuplicate
                          ? 'border-red-500 ring-1 ring-red-500 bg-red-100 text-red-900'
                          : 'border-slate-300 bg-slate-200/80 text-slate-700'
                      }`}
                    />
                  ) : (
                    <div
                      title="Champ verrouillé en lecture seule selon Paramétrage > Produits & Stocks > Codes EAN-13"
                      className={`w-full px-2 py-1 text-[10px] border rounded font-mono flex items-center justify-between gap-1.5 select-text cursor-not-allowed ${
                        editorSupEanDuplicate
                          ? 'border-red-400 bg-red-100 text-red-900'
                          : 'border-slate-300 bg-slate-200/90 text-slate-700'
                      }`}
                    >
                      <span className="truncate">{form.supplierEan13 || '—'}</span>
                      <Lock className="w-2.5 h-2.5 text-slate-400 shrink-0" />
                    </div>
                  )}
                  {editorSupEanDuplicate && (
                    <p className="mt-0.5 text-[10px] font-semibold text-red-700">
                      Doublon EAN fournisseur : déjà présent sur « {editorSupEanDuplicate.matchedProductName} » ({editorSupEanDuplicate.matchedProductSku}).
                    </p>
                  )}
                </div>
              </div>
              {(() => {
                const mpnMod = data.modules.find((m) => m.code === 'manufacturer_code_mpn');
                const mpnEnabled = mpnMod ? mpnMod.isEnabled && (mpnMod.config?.showInProductForm !== false) : true;
                if (!mpnEnabled) return null;
                const upperNorm = mpnMod?.config?.uppercaseNormalize !== false;
                return (
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-medium text-slate-700">Code Fabricant / MPN (Notre boutique)</label>
                      <button
                        type="button"
                        onClick={handleGenerateMpn}
                        disabled={generatingMpn || !canWrite}
                        className="text-[11px] font-semibold text-indigo-700 hover:text-indigo-900 flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        title="Générer un Code Fabricant (MPN) selon vos règles Paramétrage > Produits & Stocks > MPN"
                      >
                        <Tag className="w-3 h-3" />
                        <span>{generatingMpn ? 'Génération...' : 'Générer MPN'}</span>
                      </button>
                    </div>
                    <input
                      type="text"
                      value={form.manufacturerCode}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          manufacturerCode: upperNorm ? e.target.value.toUpperCase() : e.target.value,
                        })
                      }
                      placeholder="ex: MPN-CHR-44-TI (référence constructeur)"
                      className={`w-full px-3 py-2 text-sm font-bold border rounded-md font-mono ${
                        editorMpnDuplicate
                          ? 'border-red-500 ring-1 ring-red-500 bg-red-50 text-red-900'
                          : 'border-slate-300 bg-white text-slate-900'
                      }`}
                    />
                    {editorMpnDuplicate && (
                      <p className="mt-1 text-[11px] font-semibold text-red-700">
                        Doublon MPN : déjà présent sur « {editorMpnDuplicate.matchedProductName} » ({editorMpnDuplicate.matchedProductSku}).
                      </p>
                    )}
                    <div className="mt-1.5 pl-2 border-l-2 border-slate-300">
                      <label className="flex items-center gap-1 text-[9px] font-medium text-slate-500 mb-0.5">
                        {!canEditSupMpn && <Lock className="w-2.5 h-2.5 text-slate-500" />}
                        <span>
                          MPN Fournisseur (réel — {canEditSupMpn ? 'usage interne uniquement' : 'lecture seule'})
                        </span>
                      </label>
                      {canEditSupMpn ? (
                        <input
                          type="text"
                          value={form.supplierMpn}
                          onChange={(e) => setForm({ ...form, supplierMpn: e.target.value })}
                          placeholder="MPN d’origine du fournisseur"
                          className={`w-full px-2 py-1 text-[10px] border rounded font-mono ${
                            editorSupMpnDuplicate
                              ? 'border-red-500 ring-1 ring-red-500 bg-red-100 text-red-900'
                              : 'border-slate-300 bg-slate-200/80 text-slate-700'
                          }`}
                        />
                      ) : (
                        <div
                          title="Champ verrouillé en lecture seule selon Paramétrage > Produits & Stocks > MPN"
                          className={`w-full px-2 py-1 text-[10px] border rounded font-mono flex items-center justify-between gap-1.5 select-text cursor-not-allowed ${
                            editorSupMpnDuplicate
                              ? 'border-red-400 bg-red-100 text-red-900'
                              : 'border-slate-300 bg-slate-200/90 text-slate-700'
                          }`}
                        >
                          <span className="truncate">{form.supplierMpn || '—'}</span>
                          <Lock className="w-2.5 h-2.5 text-slate-400 shrink-0" />
                        </div>
                      )}
                      {editorSupMpnDuplicate && (
                        <p className="mt-0.5 text-[10px] font-semibold text-red-700">
                          Doublon MPN fournisseur : déjà présent sur « {editorSupMpnDuplicate.matchedProductName} » ({editorSupMpnDuplicate.matchedProductSku}).
                        </p>
                      )}
                    </div>
                    <p className="text-[10px] text-slate-400 mt-1">
                      Seuls nos identifiants boutique (SKU / EAN-13 / MPN) sont exposés sur la vitrine et les flux marketplaces.
                    </p>
                  </div>
                );
              })()}
              {editorSupplierBlockers.length > 0 && (
                <div className="p-2.5 rounded-lg border border-red-400 bg-red-50 text-red-900 text-xs space-y-1">
                  <div className="font-bold">Blocage règle fournisseur actif ({editorSupplierBlockers.length}) :</div>
                  <ul className="list-disc pl-4 space-y-0.5 text-[11px]">
                    {editorSupplierBlockers.map((b, bi) => (
                      <li key={bi}>{b.reason}</li>
                    ))}
                  </ul>
                </div>
              )}
              {editorHasBlockingConflict && (
                <div className="p-2 rounded bg-red-600 text-white text-[11px] font-bold">
                  Enregistrement bloqué tant que les doublons ou exclusions ci-dessus ne sont pas corrigés.
                </div>
              )}

              {/* Poids & Dimensions (déplacé au-dessus de Catégorie principale) */}
              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                <div>
                  <label className="block text-xs text-slate-600 mb-1">
                    Poids (kg){isFieldRequired('weightKg') && <span className="text-red-600 font-bold ml-0.5">*</span>}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.weightKg}
                    onChange={(e) => setForm({ ...form, weightKg: Math.max(0, Number(e.target.value)) })}
                    className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-md font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">
                    Dimensions L×l×H (cm){isFieldRequired('dimensionsCm') && <span className="text-red-600 font-bold ml-0.5">*</span>}
                  </label>
                  <div className="flex gap-1">
                    <input type="number" value={form.lengthCm} onChange={(e) => setForm({ ...form, lengthCm: Number(e.target.value) })} className="w-full px-1.5 py-1.5 text-xs border border-slate-300 rounded font-mono" />
                    <input type="number" value={form.widthCm} onChange={(e) => setForm({ ...form, widthCm: Number(e.target.value) })} className="w-full px-1.5 py-1.5 text-xs border border-slate-300 rounded font-mono" />
                    <input type="number" value={form.heightCm} onChange={(e) => setForm({ ...form, heightCm: Number(e.target.value) })} className="w-full px-1.5 py-1.5 text-xs border border-slate-300 rounded font-mono" />
                  </div>
                </div>
              </div>

              {/* Garantie produit & État du produit (juste en dessous de Poids & Dimensions) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Garantie produit{isFieldRequired('warrantyId') && <span className="text-red-600 font-bold ml-0.5">*</span>}
                  </label>
                  <select
                    value={form.warrantyId ?? ''}
                    onChange={(e) =>
                      setForm({ ...form, warrantyId: e.target.value ? Number(e.target.value) : null })
                    }
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                  >
                    <option value="">Garantie par défaut boutique</option>
                    {(data.productWarranties || []).map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name} ({w.durationMonths} mois)
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    État du produit{isFieldRequired('conditionId') && <span className="text-red-600 font-bold ml-0.5">*</span>}
                  </label>
                  <select
                    value={form.conditionId ?? ''}
                    onChange={(e) =>
                      setForm({ ...form, conditionId: e.target.value ? Number(e.target.value) : null })
                    }
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                  >
                    <option value="">État par défaut (Neuf)</option>
                    {(data.productConditions || []).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.googleCondition})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Catégorie principale{isFieldRequired('categoryId') && <span className="text-red-600 font-bold ml-0.5">*</span>}
                </label>
                <SearchableSelect
                  value={form.categoryId}
                  onChange={(v) => {
                    const nextId = v ? Number(v) : null;
                    setForm((prev) => {
                      const nextSet = new Set(prev.categoryIds || []);
                      if (prev.categoryId && prev.categoryId !== nextId) {
                        // Conserver si d'autres sous-catégories sont sélectionnées, sinon remplacer la catégorie racine principale
                        const hasOtherSub = (prev.categoryIds || []).some((id) => {
                          const c = data.categories.find((x) => x.id === id);
                          return c?.parentId === prev.categoryId;
                        });
                        if (!hasOtherSub) nextSet.delete(prev.categoryId);
                      }
                      if (nextId) nextSet.add(nextId);
                      const keepSub =
                        prev.subCategoryId &&
                        data.categories.some((c) => c.id === prev.subCategoryId && c.parentId === nextId)
                          ? prev.subCategoryId
                          : null;
                      const resolved = resolveProductCategoryClassification(
                        {
                          categoryIds: Array.from(nextSet),
                          defaultCategoryId:
                            prev.defaultCategoryId && nextSet.has(prev.defaultCategoryId)
                              ? prev.defaultCategoryId
                              : nextId,
                          categoryId: nextId,
                          subCategoryId: keepSub,
                        },
                        data.categories
                      );
                      return { ...prev, ...resolved };
                    });
                  }}
                  placeholder="Rechercher une catégorie..."
                  options={rootCats.map((c) => ({ value: c.id, label: c.name, subLabel: c.isActive ? 'Active' : 'Inactive' }))}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Sous-catégorie{isFieldRequired('subCategoryId') && <span className="text-red-600 font-bold ml-0.5">*</span>}
                </label>
                <SearchableSelect
                  value={form.subCategoryId}
                  onChange={(v) => {
                    const nextSubId = v ? Number(v) : null;
                    const subObj = nextSubId ? data.categories.find((c) => c.id === nextSubId) : null;
                    setForm((prev) => {
                      const nextSet = new Set(prev.categoryIds || []);
                      if (nextSubId) {
                        nextSet.add(nextSubId);
                        if (subObj?.parentId) nextSet.add(subObj.parentId);
                      }
                      const resolved = resolveProductCategoryClassification(
                        {
                          categoryIds: Array.from(nextSet),
                          defaultCategoryId: prev.defaultCategoryId ?? nextSubId ?? subObj?.parentId ?? prev.categoryId,
                          categoryId: subObj?.parentId ?? prev.categoryId,
                          subCategoryId: nextSubId,
                        },
                        data.categories
                      );
                      return { ...prev, ...resolved };
                    });
                  }}
                  placeholder="Rechercher une sous-catégorie..."
                  options={childCats.map((c) => ({
                    value: c.id,
                    label: c.name,
                    subLabel: data.categories.find((r) => r.id === c.parentId)?.name,
                  }))}
                />
              </div>

              {/* Arborescence multi-catégories & Catégorie par défaut */}
              <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                      <FolderTree className="w-3.5 h-3.5 text-blue-700" />
                      <span>
                        Catégories associées &amp; Catégorie par défaut
                        {isFieldRequired('defaultCategoryId') && <span className="text-red-600 font-bold ml-0.5">*</span>}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Cochez plusieurs catégories ou sous-catégories et choisissez celle par défaut.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowCatTree((v) => !v)}
                    className="text-[11px] font-semibold text-blue-700 hover:text-blue-900 cursor-pointer"
                  >
                    {showCatTree ? 'Réduire' : 'Déplier'} ({(form.categoryIds || []).length})
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="font-semibold text-slate-600">Catégorie par défaut actuelle :</span>
                  {form.defaultCategoryId ? (
                    <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-900 border border-emerald-300 font-bold">
                      {data.categories.find((c) => c.id === form.defaultCategoryId)?.name || `#${form.defaultCategoryId}`}
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-200 font-medium">
                      Aucune définie
                    </span>
                  )}
                </div>

                {showCatTree && (
                  <div className="space-y-2">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={catTreeSearch}
                        onChange={(e) => setCatTreeSearch(e.target.value)}
                        placeholder="Filtrer les catégories..."
                        className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                      />
                    </div>
                    <div className="max-h-52 overflow-y-auto bg-white border border-slate-200 rounded-md divide-y divide-slate-100">
                      {(() => {
                        const q = catTreeSearch.trim().toLowerCase();
                        const toggleCatInSet = (catItem: Category) => {
                          setForm((prev) => {
                            const nextSet = new Set<number>(prev.categoryIds || []);
                            const exists = nextSet.has(catItem.id);
                            if (exists) {
                              nextSet.delete(catItem.id);
                              if (!catItem.parentId) {
                                // Si on décoche une catégorie parente, on retire aussi ses enfants
                                data.categories
                                  .filter((child) => child.parentId === catItem.id)
                                  .forEach((child) => nextSet.delete(child.id));
                              }
                            } else {
                              nextSet.add(catItem.id);
                              if (catItem.parentId) nextSet.add(catItem.parentId);
                            }
                            const resolved = resolveProductCategoryClassification(
                              {
                                categoryIds: Array.from(nextSet),
                                defaultCategoryId:
                                  prev.defaultCategoryId && nextSet.has(prev.defaultCategoryId)
                                    ? prev.defaultCategoryId
                                    : null,
                                categoryId: nextSet.has(prev.categoryId || -1) ? prev.categoryId : null,
                                subCategoryId: nextSet.has(prev.subCategoryId || -1) ? prev.subCategoryId : null,
                              },
                              data.categories
                            );
                            return { ...prev, ...resolved };
                          });
                        };

                        const setAsDefaultCategory = (catItem: Category) => {
                          setForm((prev) => {
                            const nextSet = new Set<number>(prev.categoryIds || []);
                            nextSet.add(catItem.id);
                            if (catItem.parentId) nextSet.add(catItem.parentId);
                            const resolved = resolveProductCategoryClassification(
                              {
                                categoryIds: Array.from(nextSet),
                                defaultCategoryId: catItem.id,
                                categoryId: catItem.parentId ? catItem.parentId : catItem.id,
                                subCategoryId: catItem.parentId ? catItem.id : prev.subCategoryId,
                              },
                              data.categories
                            );
                            return { ...prev, ...resolved };
                          });
                        };

                        const visibleRoots = rootCats.filter((rc) => {
                          if (!q) return true;
                          if (rc.name.toLowerCase().includes(q)) return true;
                          return data.categories.some(
                            (ch) => ch.parentId === rc.id && ch.name.toLowerCase().includes(q)
                          );
                        });

                        if (visibleRoots.length === 0) {
                          return (
                            <div className="p-3 text-center text-[11px] text-slate-400">
                              Aucune catégorie correspondante.
                            </div>
                          );
                        }

                        return visibleRoots.map((rc) => {
                          const children = data.categories.filter(
                            (ch) =>
                              ch.parentId === rc.id &&
                              (!q || ch.name.toLowerCase().includes(q) || rc.name.toLowerCase().includes(q))
                          );
                          const rcChecked = (form.categoryIds || []).includes(rc.id);
                          const rcDefault = form.defaultCategoryId === rc.id;
                          return (
                            <div key={rc.id} className="px-2.5 py-1.5 space-y-1">
                              <div className="flex items-center justify-between gap-2 text-xs">
                                <label className="flex items-center gap-2 min-w-0 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={rcChecked}
                                    onChange={() => toggleCatInSet(rc)}
                                    className="rounded border-slate-300 text-blue-700"
                                  />
                                  <span className={`truncate ${rcChecked ? 'font-semibold text-slate-900' : 'text-slate-700'}`}>
                                    {rc.name}
                                  </span>
                                </label>
                                <label
                                  className={`flex items-center gap-1 text-[10.5px] px-1.5 py-0.5 rounded border cursor-pointer shrink-0 ${
                                    rcDefault
                                      ? 'bg-emerald-50 border-emerald-400 text-emerald-800 font-bold'
                                      : 'border-slate-200 text-slate-500 hover:bg-slate-50'
                                  }`}
                                >
                                  <input
                                    type="radio"
                                    name="product-default-category"
                                    checked={rcDefault}
                                    onChange={() => setAsDefaultCategory(rc)}
                                    className="accent-emerald-700"
                                  />
                                  <span>Par défaut</span>
                                </label>
                              </div>
                              {children.length > 0 && (
                                <div className="pl-5 space-y-1 border-l border-slate-200 ml-1.5">
                                  {children.map((ch) => {
                                    const chChecked = (form.categoryIds || []).includes(ch.id);
                                    const chDefault = form.defaultCategoryId === ch.id;
                                    return (
                                      <div key={ch.id} className="flex items-center justify-between gap-2 text-xs">
                                        <label className="flex items-center gap-2 min-w-0 cursor-pointer">
                                          <input
                                            type="checkbox"
                                            checked={chChecked}
                                            onChange={() => toggleCatInSet(ch)}
                                            className="rounded border-slate-300 text-blue-700"
                                          />
                                          <span className={`truncate ${chChecked ? 'font-medium text-slate-900' : 'text-slate-600'}`}>
                                            {ch.name}
                                          </span>
                                        </label>
                                        <label
                                          className={`flex items-center gap-1 text-[10.5px] px-1.5 py-0.5 rounded border cursor-pointer shrink-0 ${
                                            chDefault
                                              ? 'bg-emerald-50 border-emerald-400 text-emerald-800 font-bold'
                                              : 'border-slate-200 text-slate-500 hover:bg-slate-50'
                                          }`}
                                        >
                                          <input
                                            type="radio"
                                            name="product-default-category"
                                            checked={chDefault}
                                            onChange={() => setAsDefaultCategory(ch)}
                                            className="accent-emerald-700"
                                          />
                                          <span>Par défaut</span>
                                        </label>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          );
                        });
                      })()}
                    </div>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Marque{isFieldRequired('brandId') && <span className="text-red-600 font-bold ml-0.5">*</span>}
                </label>
                <SearchableSelect
                  value={form.brandId}
                  onChange={(v) => setForm({ ...form, brandId: v ? Number(v) : null })}
                  placeholder="Rechercher une marque..."
                  options={data.brands.map((b) => ({ value: b.id, label: b.name, subLabel: b.isActive ? 'Active' : 'Inactive' }))}
                />
              </div>

              <div className="pt-2 border-t border-slate-100 space-y-2.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Règle d’activation selon le stock</label>
                  <select
                    value={form.stockActivationMode}
                    onChange={(e) => setForm({ ...form, stockActivationMode: e.target.value as any })}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                  >
                    <option value="manual">Manuel (case ci-dessous)</option>
                    <option value="internal_only">Actif uniquement si stock réel &gt; 0</option>
                    <option value="virtual_only">Actif uniquement si stock fournisseur &gt; 0</option>
                    <option value="internal_or_virtual">Actif si stock réel OU fournisseur &gt; 0</option>
                  </select>
                </div>
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.isActive}
                    onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                  />
                  <span>Produit activé et visible en boutique</span>
                </label>
                <label className="flex items-center gap-2 text-xs font-medium text-amber-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.isDraft}
                    onChange={(e) => setForm({ ...form, isDraft: e.target.checked, isActive: e.target.checked ? false : form.isActive })}
                  />
                  <span>Mode Brouillon (inactif jusqu’à validation)</span>
                </label>
              </div>

              {/* Mise en avant Site Vitrine */}
              <div className="pt-3 border-t border-slate-200 space-y-2">
                <div className="text-xs font-semibold text-slate-800">Affichage Accueil Site Vitrine</div>
                <div className="grid grid-cols-3 gap-2 text-xs">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.isFeatured}
                      onChange={(e) => setForm({ ...form, isFeatured: e.target.checked })}
                    />
                    <span>Phare</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.isNew}
                      onChange={(e) => setForm({ ...form, isNew: e.target.checked })}
                    />
                    <span>Nouveau</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.isSelected}
                      onChange={(e) => setForm({ ...form, isSelected: e.target.checked })}
                    />
                    <span>Sélection</span>
                  </label>
                </div>
              </div>

              {/* Normes FR / UE */}
              <div className="pt-3 border-t border-slate-200 space-y-2">
                <div className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Normes & Standards FR / UE</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(data.productStandards || [])
                    .filter((s) => s.isActive)
                    .map((std) => {
                      const active = form.standardIds.includes(std.id);
                      return (
                        <button
                          key={std.id}
                          type="button"
                          onClick={() =>
                            setForm((prev) => ({
                              ...prev,
                              standardIds: active
                                ? prev.standardIds.filter((id) => id !== std.id)
                                : [...prev.standardIds, std.id],
                            }))
                          }
                          className={`px-2 py-1 text-[11px] font-semibold rounded border cursor-pointer ${
                            active
                              ? 'bg-emerald-700 text-white border-emerald-700'
                              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                          }`}
                          title={std.description || std.name}
                        >
                          {std.code}
                        </button>
                      );
                    })}
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">
                    Champ personnalisable conformité / norme FR-UE
                  </label>
                  <input
                    type="text"
                    value={form.customComplianceNote}
                    onChange={(e) => setForm({ ...form, customComplianceNote: e.target.value })}
                    placeholder="Ex: Directive 2014/30/UE, Indice réparabilité 8,4/10, Garantie 2 ans..."
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md"
                  />
                </div>

                {/* Caractéristiques techniques (style PrestaShop 8.1 : valeur prédéfinie ou valeur personnalisée) */}
                <div className="pt-3 border-t border-slate-200 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-semibold text-slate-800">
                      Caractéristiques produit (Fiche technique PrestaShop)
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const activeFeats = (data.productFeatures || []).filter((f) => f.isActive);
                        const firstFeat = activeFeats[0];
                        if (!firstFeat) {
                          onToast('Créez d’abord une caractéristique dans le menu « Combinaisons & Caractéristiques ».', 'error');
                          return;
                        }
                        setProductFeaturesAssign((prev) => [
                          ...prev,
                          {
                            featureId: firstFeat.id,
                            featureValueId: firstFeat.values?.find((v) => v.isActive)?.id ?? null,
                            customValue: '',
                            sortOrder: prev.length + 1,
                          },
                        ]);
                      }}
                      className="px-2.5 py-1 text-[11px] font-semibold bg-blue-50 text-[#1D4ED8] border border-blue-200 rounded hover:bg-blue-100 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      Ajouter une caractéristique
                    </button>
                  </div>

                  {productFeaturesAssign.length === 0 ? (
                    <div className="text-[11px] text-slate-500 bg-slate-50 border border-dashed border-slate-200 rounded-md px-3 py-2">
                      Aucune caractéristique affectée. Ajoutez des propriétés fixes (Matière, Origine, Puissance…) qui apparaîtront dans la fiche technique de la boutique.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {productFeaturesAssign.map((row, idx) => {
                        const featDef = (data.productFeatures || []).find((f) => f.id === row.featureId);
                        const predefinedVals = (featDef?.values || []).filter((v) => v.isActive);
                        return (
                          <div
                            key={idx}
                            className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center p-2 bg-slate-50 border border-slate-200 rounded-md"
                          >
                            <div className="sm:col-span-4">
                              <select
                                value={row.featureId}
                                onChange={(e) => {
                                  const nextFeatId = Number(e.target.value);
                                  const nextFeat = (data.productFeatures || []).find((f) => f.id === nextFeatId);
                                  setProductFeaturesAssign((prev) =>
                                    prev.map((item, i) =>
                                      i === idx
                                        ? {
                                            ...item,
                                            featureId: nextFeatId,
                                            featureValueId: nextFeat?.values?.find((v) => v.isActive)?.id ?? null,
                                          }
                                        : item
                                    )
                                  );
                                }}
                                className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded bg-white"
                              >
                                {(data.productFeatures || [])
                                  .filter((f) => f.isActive || f.id === row.featureId)
                                  .map((f) => (
                                    <option key={f.id} value={f.id}>
                                      {f.name}{f.unit ? ` (${f.unit})` : ''}
                                    </option>
                                  ))}
                              </select>
                            </div>
                            <div className="sm:col-span-4">
                              <select
                                value={row.featureValueId ?? ''}
                                onChange={(e) => {
                                  const valId = e.target.value ? Number(e.target.value) : null;
                                  setProductFeaturesAssign((prev) =>
                                    prev.map((item, i) =>
                                      i === idx
                                        ? { ...item, featureValueId: valId, customValue: valId ? '' : item.customValue }
                                        : item
                                    )
                                  );
                                }}
                                className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded bg-white"
                              >
                                <option value="">— Valeur prédéfinie —</option>
                                {predefinedVals.map((v) => (
                                  <option key={v.id} value={v.id}>
                                    {v.value}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div className="sm:col-span-3">
                              <input
                                type="text"
                                value={row.customValue}
                                onChange={(e) => {
                                  const txt = e.target.value;
                                  setProductFeaturesAssign((prev) =>
                                    prev.map((item, i) =>
                                      i === idx
                                        ? {
                                            ...item,
                                            customValue: txt,
                                            featureValueId: txt.trim() ? null : item.featureValueId,
                                          }
                                        : item
                                    )
                                  );
                                }}
                                placeholder="ou valeur perso..."
                                className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded bg-white"
                              />
                            </div>
                            <div className="sm:col-span-1 flex justify-end">
                              <button
                                type="button"
                                onClick={() =>
                                  setProductFeaturesAssign((prev) => prev.filter((_, i) => i !== idx))
                                }
                                title="Retirer cette caractéristique"
                                className="p-1.5 text-red-600 hover:bg-red-50 rounded cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Part I : Certificats RoHS & Manuels fournisseur (Hors ligne par défaut) */}
                {form.supplierDocs.length > 0 && (
                  <div className="pt-2 border-t border-slate-100 space-y-2">
                    <div className="text-[11px] font-semibold text-slate-700">
                      Documents importés du fournisseur (RoHS &amp; Notices — hors ligne par défaut)
                    </div>
                    <div className="space-y-1.5">
                      {form.supplierDocs.map((doc) => (
                        <div
                          key={doc.id}
                          className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded border border-slate-200 bg-slate-50 text-[11px]"
                        >
                          <div className="min-w-0">
                            <span className="font-semibold text-slate-800">{doc.title}</span>
                            <span className="ml-1.5 text-[10px] uppercase font-mono text-slate-500">
                              [{doc.docType}]
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setForm((prev) => ({
                                ...prev,
                                supplierDocs: prev.supplierDocs.map((d) =>
                                  d.id === doc.id ? { ...d, isActive: !d.isActive } : d
                                ),
                              }))
                            }
                            className={`px-2 py-0.5 rounded font-semibold cursor-pointer shrink-0 ${
                              doc.isActive
                                ? 'bg-emerald-600 text-white'
                                : 'bg-amber-100 text-amber-900 border border-amber-300'
                            }`}
                          >
                            {doc.isActive ? 'En ligne ✓' : 'Hors ligne'}
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ONGLET 2: PHOTOS & VIDEOS */}
        {editorTab === 'media' && (
          <div className="space-y-8">
            {detectedProductMedia.length > 0 && (
              <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-300 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div className="text-xs text-amber-950">
                    <div className="font-bold">
                      {detectedProductMedia.length} fichier(s) détecté(s) comme Mode d’emploi ou Vidéo de démonstration
                    </div>
                    <div className="text-[11px] text-amber-800 mt-0.5">
                      Prévisualisez et validez pour les ranger automatiquement en <strong>Brouillon</strong> (invisibles côté boutique même si le produit est activé).
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMediaDetectModalOpen(true)}
                  className="px-3.5 py-1.5 bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold rounded-md cursor-pointer shrink-0"
                >
                  Prévisualiser &amp; vérifier ({detectedProductMedia.length})
                </button>
              </div>
            )}
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">Galerie photos & balises Meta Title</h3>
                  <p className="text-xs text-slate-500">Téléchargez vos propres images depuis votre ordinateur ou ajoutez une URL externe.</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={addPhotoFileInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={handleUploadProductPhotos}
                  />
                  <button
                    type="button"
                    disabled={uploadingPhotos || !canWrite}
                    onClick={() => addPhotoFileInputRef.current?.click()}
                    className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium rounded-md flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploadingPhotos ? 'Téléchargement...' : 'Importer une ou plusieurs photos'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={!canWrite}
                    onClick={() =>
                      setImages((prev) => [
                        ...prev,
                        {
                          url: '',
                          metaTitle: form.name,
                          altText: form.name,
                          legend: '',
                          isCover: prev.length === 0,
                          position: prev.length + 1,
                        },
                      ])
                    }
                    className="px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 text-xs font-medium rounded-md flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <ImageIcon className="w-3.5 h-3.5" />
                    <span>Ajouter par URL</span>
                  </button>
                </div>
              </div>

              {images.length === 0 ? (
                <p className="text-sm text-slate-500 py-6 text-center border border-dashed border-slate-300 rounded-lg">
                  Aucune photo ajoutée. Cliquez sur « Importer une ou plusieurs photos » ou « Ajouter par URL ».
                </p>
              ) : (
                <div className="space-y-3">
                  {images.map((img, idx) => (
                    <div key={idx} className="border border-slate-200 rounded-lg p-4 flex flex-col md:flex-row gap-4 items-start">
                      <ProductThumb url={img.url} alt={img.metaTitle || form.name} />
                      <div className="flex-1 grid grid-cols-1 md:grid-cols-2 gap-3 w-full">
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label className="block text-xs text-slate-500">URL de l’image</label>
                            <label className="text-[11px] font-semibold text-blue-700 hover:text-blue-900 inline-flex items-center gap-1 cursor-pointer">
                              <Upload className="w-3 h-3" />
                              <span>{replacingPhotoIdx === idx ? 'Envoi...' : 'Remplacer fichier'}</span>
                              <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                disabled={replacingPhotoIdx === idx || !canWrite}
                                onChange={(e) => handleReplacePhotoFile(idx, e)}
                              />
                            </label>
                          </div>
                          <input
                            type="text"
                            value={img.url}
                            placeholder="https://... ou importez un fichier depuis votre ordinateur"
                            onChange={(e) =>
                              setImages((prev) => prev.map((x, i) => (i === idx ? { ...x, url: e.target.value } : x)))
                            }
                            className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-slate-500 mb-1">Meta Title photo (SEO)</label>
                          <input
                            type="text"
                            value={img.metaTitle}
                            onChange={(e) =>
                              setImages((prev) => prev.map((x, i) => (i === idx ? { ...x, metaTitle: e.target.value } : x)))
                            }
                            className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-slate-500 mb-1">Texte alternatif (Alt)</label>
                          <input
                            type="text"
                            value={img.altText}
                            onChange={(e) =>
                              setImages((prev) => prev.map((x, i) => (i === idx ? { ...x, altText: e.target.value } : x)))
                            }
                            className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-slate-500 mb-1">Légende affichée</label>
                          <input
                            type="text"
                            value={img.legend}
                            onChange={(e) =>
                              setImages((prev) => prev.map((x, i) => (i === idx ? { ...x, legend: e.target.value } : x)))
                            }
                            className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded"
                          />
                        </div>
                      </div>
                      <div className="flex md:flex-col items-end gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setImages((prev) => prev.map((x, i) => ({ ...x, isCover: i === idx })))}
                          className={`px-2.5 py-1 text-xs font-medium rounded cursor-pointer flex items-center gap-1 ${
                            img.isCover ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                          }`}
                        >
                          {img.isCover && <Check className="w-3 h-3" />}
                          <span>{img.isCover ? 'Couverture' : 'Définir couverture'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setImages((prev) => prev.filter((_, i) => i !== idx))}
                          className="text-xs text-red-600 hover:underline cursor-pointer"
                        >
                          Retirer
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Section Vidéos */}
            <div className="pt-6 border-t border-slate-200 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                <Video className="w-4 h-4 text-blue-700" />
                Vidéos produit (lien YouTube/MP4 ou téléchargement sur notre serveur)
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-12 gap-2 text-xs">
                <input
                  value={videoTitleInput}
                  onChange={(e) => setVideoTitleInput(e.target.value)}
                  placeholder="Titre de la vidéo"
                  className="md:col-span-3 px-2.5 py-2 border border-slate-300 rounded"
                />
                <input
                  value={videoUrlInput}
                  onChange={(e) => setVideoUrlInput(e.target.value)}
                  placeholder="https://... (MP4/WebM fournisseur ou YouTube)"
                  className="md:col-span-5 px-2.5 py-2 border border-slate-300 rounded"
                />
                <button
                  type="button"
                  disabled={downloadingVideo || !videoUrlInput.trim()}
                  onClick={handleDownloadVideo}
                  className="md:col-span-2 px-3 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded font-medium inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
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
                      { title: videoTitleInput || 'Vidéo', url: videoUrlInput.trim(), sourceType: isYt ? 'youtube' : 'url', posterUrl: '', position: prev.length + 1 },
                    ]);
                    setVideoUrlInput('');
                  }}
                  className="md:col-span-2 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded font-medium cursor-pointer"
                >
                  + Lien direct
                </button>
              </div>
              {mergedDisplayVideos.length > 0 ? (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded text-xs">
                  {mergedDisplayVideos.map((v) => {
                    const isEditingManual = v.localIndex !== null && editingManualVideoIdx === v.localIndex;
                    return (
                      <div key={v.key} className="px-3 py-2.5 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          {v.posterUrl ? (
                            <img
                              src={v.posterUrl}
                              alt={v.title}
                              referrerPolicy="no-referrer"
                              className="w-12 h-9 rounded object-cover border border-slate-200 shrink-0"
                            />
                          ) : (
                            <div className="w-12 h-9 rounded bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 shrink-0">
                              <Film className="w-4 h-4" />
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            {isEditingManual ? (
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <input
                                  type="text"
                                  value={editingManualVideoDraft.title}
                                  onChange={(e) =>
                                    setEditingManualVideoDraft((d) => ({ ...d, title: e.target.value }))
                                  }
                                  className="px-2 py-1 border border-slate-300 rounded text-xs"
                                  placeholder="Titre de la vidéo"
                                />
                                <input
                                  type="text"
                                  value={editingManualVideoDraft.url}
                                  onChange={(e) =>
                                    setEditingManualVideoDraft((d) => ({ ...d, url: e.target.value }))
                                  }
                                  className="px-2 py-1 border border-slate-300 rounded text-xs font-mono"
                                  placeholder="URL vidéo"
                                />
                              </div>
                            ) : (
                              <>
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="font-semibold text-slate-900">{v.title}</span>
                                    <span
                                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                                        v.isDraft
                                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                                          : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                      }`}
                                    >
                                      {v.isDraft ? 'Brouillon' : 'Actif'}
                                    </span>
                                    <span
                                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                        v.isStudio
                                          ? 'bg-violet-100 text-violet-800 border border-violet-200'
                                          : 'bg-slate-100 text-slate-700 border border-slate-200'
                                      }`}
                                    >
                                      {v.isStudio ? 'Studio Vidéo' : 'Manuel'}
                                    </span>
                                  </div>
                                  <div className="text-[11px] font-mono text-slate-500 truncate">
                                    {v.isDraft
                                      ? '[Brouillon — masqué de la boutique et visible dans Tous les brouillons] '
                                      : `[${
                                          v.sourceType === 'server_file'
                                            ? 'Serveur local'
                                            : v.sourceType === 'ai_studio'
                                              ? 'Studio finalisée'
                                              : v.sourceType
                                        }] `}
                                    {v.url.startsWith('ai_studio_project:') ? 'Rendu Studio intégré' : v.url}
                                  </div>
                                </>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            {isEditingManual ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (v.localIndex === null) return;
                                    setVideos((prev) =>
                                      prev.map((item, i) =>
                                        i === v.localIndex
                                          ? {
                                              ...item,
                                              title: editingManualVideoDraft.title.trim() || item.title,
                                              url: editingManualVideoDraft.url.trim() || item.url,
                                            }
                                          : item
                                      )
                                    );
                                    setEditingManualVideoIdx(null);
                                    onToast('Vidéo manuelle mise à jour (pensez à enregistrer la fiche).');
                                  }}
                                  className="px-2.5 py-1 bg-blue-700 hover:bg-blue-800 text-white rounded text-[11px] font-semibold cursor-pointer"
                                >
                                  Valider
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingManualVideoIdx(null)}
                                  className="px-2 py-1 border border-slate-300 text-slate-600 rounded text-[11px] cursor-pointer"
                                >
                                  Annuler
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setEditorPreviewVideo(v.preview)}
                                  className="px-2.5 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Play className="w-3 h-3" />
                                  <span>Visualiser</span>
                                </button>
                                {v.isStudio && v.aiProjectId && onOpenVideoStudio ? (
                                  <button
                                    type="button"
                                    onClick={() => onOpenVideoStudio(v.aiProjectId!, persistedProductId ?? undefined)}
                                    className="px-2.5 py-1 bg-violet-50 hover:bg-violet-100 text-violet-700 border border-violet-200 rounded text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <Edit3 className="w-3 h-3" />
                                    <span>Rééditer</span>
                                  </button>
                                ) : v.localIndex !== null ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingManualVideoIdx(v.localIndex);
                                      setEditingManualVideoDraft({ title: v.title, url: v.url });
                                    }}
                                    className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <Edit3 className="w-3 h-3" />
                                    <span>Rééditer</span>
                                  </button>
                                ) : null}
                                {v.isDraft && v.aiProjectId ? (
                                  <button
                                    type="button"
                                    disabled={!canWrite}
                                    onClick={async () => {
                                      try {
                                        await apiFetch(`/api/video-studio/projects/${v.aiProjectId}/finalize`, {
                                          method: 'POST',
                                          body: JSON.stringify({
                                            productId: persistedProductId,
                                            productSku: form.sku,
                                          }),
                                        });
                                        await onRefresh();
                                        onToast('Vidéo activée et publiée sur ce produit !');
                                      } catch (err: any) {
                                        onToast(err?.message || 'Erreur lors de l’activation de la vidéo.', 'error');
                                      }
                                    }}
                                    className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-[11px] font-semibold cursor-pointer disabled:opacity-40"
                                  >
                                    Activer
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={!canWrite}
                                    onClick={async () => {
                                      try {
                                        if (v.aiProjectId) {
                                          await apiFetch(`/api/video-studio/projects/${v.aiProjectId}`, {
                                            method: 'PUT',
                                            body: JSON.stringify({ status: 'draft' }),
                                          });
                                          if (v.localIndex !== null) {
                                            setVideos((prev) => prev.filter((_, i) => i !== v.localIndex));
                                          }
                                          await onRefresh();
                                          onToast('Vidéo passée en brouillon (masquée côté boutique et visible dans Tous les brouillons).');
                                        } else if (v.localIndex !== null) {
                                          await apiFetch('/api/video-studio/projects', {
                                            method: 'POST',
                                            body: JSON.stringify({
                                              title: v.title,
                                              productId: persistedProductId,
                                              productSku: form.sku,
                                              platform: 'storefront',
                                              aspectRatio: '16:9',
                                              durationSec: 15,
                                              status: 'draft',
                                              renderedVideoUrl: v.url,
                                              thumbnailUrl: v.posterUrl || images[0]?.url || '',
                                              scenes: [
                                                {
                                                  id: 's1',
                                                  order: 1,
                                                  title: v.title,
                                                  caption: v.title,
                                                  durationSec: 15,
                                                  mediaUrl: v.posterUrl || images[0]?.url || '',
                                                },
                                              ],
                                            }),
                                          });
                                          setVideos((prev) => prev.filter((_, i) => i !== v.localIndex));
                                          await onRefresh();
                                          onToast('Vidéo passée en brouillon (enregistrez la fiche pour retirer l’ancienne entrée active).');
                                        }
                                      } catch (err: any) {
                                        onToast(err?.message || 'Erreur lors de la mise en brouillon.', 'error');
                                      }
                                    }}
                                    className="px-2.5 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded text-[11px] font-semibold cursor-pointer disabled:opacity-40"
                                  >
                                    Mettre en brouillon
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={!canDelete}
                                  onClick={() => {
                                    if (v.aiProjectId) {
                                      requestDelete({
                                        title: 'Supprimer cette vidéo produit ?',
                                        itemName: v.title,
                                        canDelete,
                                        roleName: data.currentEmployee?.roleName,
                                        onConfirm: async () => {
                                          await apiFetch(`/api/video-studio/projects/${v.aiProjectId}`, {
                                            method: 'DELETE',
                                          });
                                          if (v.localIndex !== null) {
                                            setVideos((prev) => prev.filter((_, i) => i !== v.localIndex));
                                          }
                                          await onRefresh();
                                          onToast('Vidéo produit supprimée.');
                                        },
                                      });
                                    } else if (v.localIndex !== null) {
                                      setVideos((prev) => prev.filter((_, i) => i !== v.localIndex));
                                      onToast('Vidéo retirée (enregistrez la fiche pour confirmer).');
                                    }
                                  }}
                                  className="px-2.5 py-1 bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 rounded text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                                >
                                  <Trash2 className="w-3 h-3" />
                                  <span>Supprimer</span>
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="p-4 rounded border border-dashed border-slate-200 text-xs text-slate-400 text-center">
                    Aucune vidéo associée. Ajoutez une vidéo manuellement ci-dessus ou cliquez sur « Créer Vidéo » en haut de cette fiche.
                  </div>
                )}
              </div>

              {/* Section Modes d'emploi de ce produit (actifs & brouillons) */}
              <div className="pt-6 border-t border-slate-200 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                    <BookOpen className="w-4 h-4 text-indigo-700" />
                    <span>Modes d’emploi de ce produit ({allProductManuals.length})</span>
                  </h3>
                  <span className="text-[11px] text-slate-500">
                    Un mode d’emploi en <strong>Brouillon</strong> reste invisible côté boutique même si le produit est activé (retrouvable aussi dans <strong>Tous les brouillons</strong>).
                  </span>
                </div>

                {allProductManuals.length === 0 ? (
                  <div className="p-4 rounded border border-dashed border-slate-200 text-xs text-slate-400 text-center">
                    Aucun mode d’emploi associé à ce produit. Utilisez le bouton « Créer Mode d’emploi » en haut de cette fiche.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded text-xs">
                    {allProductManuals.map((m) => {
                      const isManualActive = m.status === 'finalise' && m.isActive;
                      const triggerStatuses = (data.orderStatuses || []).filter(
                        (st) => st.attachProductManuals || (m.attachOnOrderStatusIds || []).includes(st.id)
                      );
                      const langsList = Object.keys(m.translations || {});
                      return (
                        <div key={m.id} className="px-3.5 py-3 flex flex-wrap items-center justify-between gap-3">
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-slate-900">{m.title}</span>
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                                  isManualActive
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : 'bg-amber-50 text-amber-800 border-amber-200'
                                }`}
                              >
                                {isManualActive ? 'Actif' : 'Brouillon'}
                              </span>
                              {langsList.length > 0 && (
                                <span className="text-[10px] font-mono uppercase text-slate-500">
                                  Langues : {langsList.join(', ')}
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {isManualActive ? (
                                <>
                                  Téléchargeable côté client (Mon Compte) — non téléchargeable avant achat.
                                  {triggerStatuses.length > 0 && (
                                    <span className="ml-1 text-indigo-700 font-medium">
                                      Déblocage auto sur statut : {triggerStatuses.map((s) => s.name).join(', ')}
                                    </span>
                                  )}
                                </>
                              ) : (
                                <span className="text-amber-700">
                                  Mode brouillon — invisible côté boutique et accessible dans « Tous les brouillons → Brouillons des Modes d’emplois ».
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                downloadProductManualPdf({
                                  manual: m,
                                  langIso: langsList[0] || 'fr',
                                  companyName: data.company?.tradeName || data.company?.companyName,
                                })
                              }
                              className="px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Download className="w-3 h-3" />
                              <span>Consulter PDF</span>
                            </button>
                            <button
                              type="button"
                              disabled={!canWrite}
                              onClick={() => {
                                setSelectedManual(m);
                                setManualModalOpen(true);
                              }}
                              className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                            >
                              <Edit3 className="w-3 h-3" />
                              <span>Éditer</span>
                            </button>
                            {isManualActive ? (
                              <button
                                type="button"
                                disabled={!canWrite}
                                onClick={async () => {
                                  try {
                                    await apiFetch(`/api/manuals/${m.id}`, {
                                      method: 'PUT',
                                      body: JSON.stringify({ ...m, status: 'en_preparation', isActive: false }),
                                    });
                                    await onRefresh();
                                    onToast('Mode d’emploi passé en brouillon (visible dans Tous les brouillons).');
                                  } catch (err: any) {
                                    onToast(err.message || 'Erreur mise à jour.', 'error');
                                  }
                                }}
                                className="px-2.5 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded text-[11px] font-semibold cursor-pointer disabled:opacity-40"
                              >
                                Mettre en brouillon
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={!canWrite}
                                onClick={async () => {
                                  try {
                                    await apiFetch(`/api/manuals/${m.id}`, {
                                      method: 'PUT',
                                      body: JSON.stringify({ ...m, status: 'finalise', isActive: true }),
                                    });
                                    await onRefresh();
                                    onToast('Mode d’emploi activé et disponible pour ce produit !');
                                  } catch (err: any) {
                                    onToast(err.message || 'Erreur activation.', 'error');
                                  }
                                }}
                                className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-[11px] font-semibold cursor-pointer disabled:opacity-40"
                              >
                                Activer
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={!canDelete}
                              onClick={() =>
                                requestDelete({
                                  title: 'Supprimer ce mode d’emploi ?',
                                  itemName: m.title,
                                  canDelete,
                                  roleName: data.currentEmployee?.roleName,
                                  onConfirm: async () => {
                                    await apiFetch(`/api/manuals/${m.id}`, { method: 'DELETE' });
                                    await onRefresh();
                                    onToast('Mode d’emploi supprimé.');
                                  },
                                })
                              }
                              className="px-2.5 py-1 bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 rounded text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Supprimer</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

        {/* ONGLET 3: PRIX & MARGE AUTO */}
        {editorTab === 'pricing' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Prix d’achat fournisseur HT (€){isFieldRequired('purchasePriceHt') && <span className="text-red-600 font-bold ml-0.5">*</span>}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={form.purchasePriceHt}
                    onChange={(e) => setForm({ ...form, purchasePriceHt: Number(e.target.value) })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Frais de port fournisseur HT (€)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={form.supplierShippingCostHt}
                    onChange={(e) => setForm({ ...form, supplierShippingCostHt: Number(e.target.value) })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Règle de marge automatique</label>
                  <select
                    value={form.marginRuleId ?? ''}
                    onChange={(e) => setForm({ ...form, marginRuleId: e.target.value ? Number(e.target.value) : null })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                  >
                    <option value="">Calcul manuel</option>
                    {data.marginRules.map((r) => (
                      <option key={r.id} value={r.id}>{r.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Règle de taxe (TVA){isFieldRequired('taxRuleId') && <span className="text-red-600 font-bold ml-0.5">*</span>}
                  </label>
                  <select
                    value={form.taxRuleId ?? ''}
                    onChange={(e) => setForm({ ...form, taxRuleId: e.target.value ? Number(e.target.value) : null })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                  >
                    {data.taxRules.map((t) => (
                      <option key={t.id} value={t.id}>{t.name} ({t.rate}%)</option>
                    ))}
                  </select>
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.includeShippingInPrice}
                  onChange={(e) => setForm({ ...form, includeShippingInPrice: e.target.checked })}
                />
                <span>Intégrer le coût de port fournisseur dans le prix de vente (livraison offerte)</span>
              </label>

              <div>
                <button
                  type="button"
                  onClick={() => applyMarginRulePreview()}
                  className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-md flex items-center gap-1.5 cursor-pointer"
                >
                  <Calculator className="w-4 h-4" />
                  <span>Recalculer automatiquement selon la règle de marge</span>
                </button>
              </div>

              <div className="grid grid-cols-2 gap-4 pt-3 border-t border-slate-200">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Prix de vente HT (€){isFieldRequired('salePrice') && <span className="text-red-600 font-bold ml-0.5">*</span>}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={form.salePriceHt}
                    onChange={(e) => {
                      const ht = Number(e.target.value);
                      const taxRate = data.taxRules.find((t) => t.id === form.taxRuleId)?.rate ?? 20;
                      const ttc = Number((ht * (1 + taxRate / 100)).toFixed(2));
                      const cost = form.purchasePriceHt + (form.includeShippingInPrice ? form.supplierShippingCostHt : 0);
                      const margin = Number((ht - cost).toFixed(2));
                      setForm({
                        ...form,
                        salePriceHt: ht,
                        salePriceTtc: ttc,
                        marginAmount: margin,
                        marginPercent: ht > 0 ? Number(((margin / ht) * 100).toFixed(1)) : 0,
                      });
                    }}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Prix de vente TTC (€){isFieldRequired('salePrice') && <span className="text-red-600 font-bold ml-0.5">*</span>}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={form.salePriceTtc}
                    onChange={(e) => {
                      const ttc = Number(e.target.value);
                      const taxRate = data.taxRules.find((t) => t.id === form.taxRuleId)?.rate ?? 20;
                      const ht = Number((ttc / (1 + taxRate / 100)).toFixed(2));
                      const cost = form.purchasePriceHt + (form.includeShippingInPrice ? form.supplierShippingCostHt : 0);
                      const margin = Number((ht - cost).toFixed(2));
                      setForm({
                        ...form,
                        salePriceTtc: ttc,
                        salePriceHt: ht,
                        marginAmount: margin,
                        marginPercent: ht > 0 ? Number(((margin / ht) * 100).toFixed(1)) : 0,
                      });
                    }}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono font-semibold"
                  />
                </div>
              </div>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-lg p-5 space-y-3 h-fit">
              <h4 className="text-xs font-semibold text-slate-700">Synthèse rentabilité</h4>
              <div className="flex justify-between text-xs">
                <span className="text-slate-500">Coût achat + port HT</span>
                <span className="font-mono font-medium tabular-nums">
                  {formatEur(form.purchasePriceHt + form.supplierShippingCostHt)}
                </span>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-slate-500">Prix de vente HT</span>
                <span className="font-mono font-medium tabular-nums">{formatEur(form.salePriceHt)}</span>
              </div>
              <div className="flex justify-between text-sm pt-2 border-t border-slate-200">
                <span className="font-semibold text-slate-900">Prix public TTC</span>
                <span className="font-mono font-bold text-slate-900 tabular-nums">{formatEur(form.salePriceTtc)}</span>
              </div>
              <div className="flex justify-between text-sm pt-2 border-t border-slate-200">
                <span className="font-semibold text-emerald-700">Marge nette HT</span>
                <span className="font-mono font-bold text-emerald-700 tabular-nums">
                  {formatEur(form.marginAmount)} ({form.marginPercent.toFixed(1)} %)
                </span>
              </div>

              {/* Réductions & Promotions liées à ce produit */}
              <div className="pt-3 border-t border-slate-200 space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                  <Tag className="w-3.5 h-3.5 text-rose-600" />
                  <span>Réductions & Promotions produit</span>
                </div>
                {product ? (
                  <>
                    {(data.promotions || [])
                      .filter(
                        (pr) =>
                          pr.scopeType === 'all' ||
                          (pr.scopeType === 'products' && (pr.productIds || []).includes(product.id)) ||
                          (pr.scopeType === 'categories' &&
                            form.categoryId &&
                            (pr.categoryIds || []).includes(form.categoryId))
                      )
                      .map((pr) => {
                        const discounted =
                          pr.discountType === 'percentage'
                            ? Math.max(0, form.salePriceTtc * (1 - pr.discountValue / 100))
                            : Math.max(0, form.salePriceTtc - pr.discountValue);
                        return (
                          <div key={pr.id} className="p-2 bg-white border border-rose-200 rounded text-[11px] space-y-0.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-slate-900">{pr.name}</span>
                              <span className="font-mono font-bold text-rose-700">
                                -{pr.discountValue}
                                {pr.discountType === 'percentage' ? '%' : '€'}
                              </span>
                            </div>
                            <div className="text-slate-500">
                              Prix avant : <span className="line-through">{formatEur(form.salePriceTtc)}</span> → Après :{' '}
                              <strong className="text-rose-700">{formatEur(discounted)}</strong>
                              {pr.code ? ` · Code ${pr.code}` : ' · Auto'}
                            </div>
                            {pr.endDate && (
                              <div className="text-[10px] text-slate-400">
                                Fin : {new Date(pr.endDate).toLocaleDateString('fr-FR')}
                              </div>
                            )}
                          </div>
                        );
                      })}

                    {canWrite && (
                      <div className="p-2.5 bg-white border border-slate-200 rounded space-y-2 text-[11px]">
                        <div className="font-semibold text-slate-800">Créer une réduction rapide sur ce produit</div>
                        <input
                          type="text"
                          value={quickPromo.name}
                          onChange={(e) => setQuickPromo({ ...quickPromo, name: e.target.value })}
                          placeholder="Nom (ex: Offre Flash -15%)"
                          className="w-full px-2 py-1 border border-slate-300 rounded"
                        />
                        <div className="grid grid-cols-2 gap-1.5">
                          <select
                            value={quickPromo.discountType}
                            onChange={(e) => setQuickPromo({ ...quickPromo, discountType: e.target.value as any })}
                            className="px-2 py-1 border border-slate-300 rounded bg-white"
                          >
                            <option value="percentage">Pourcentage (%)</option>
                            <option value="fixed">Montant fixe (€)</option>
                          </select>
                          <input
                            type="number"
                            step="0.01"
                            value={quickPromo.discountValue}
                            onChange={(e) => setQuickPromo({ ...quickPromo, discountValue: Number(e.target.value) })}
                            className="px-2 py-1 border border-slate-300 rounded font-mono"
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          <input
                            type="text"
                            value={quickPromo.code}
                            onChange={(e) => setQuickPromo({ ...quickPromo, code: e.target.value.toUpperCase() })}
                            placeholder="Code (vide = auto)"
                            className="px-2 py-1 border border-slate-300 rounded font-mono"
                          />
                          <input
                            type="date"
                            value={quickPromo.endsAt}
                            onChange={(e) => setQuickPromo({ ...quickPromo, endsAt: e.target.value })}
                            className="px-2 py-1 border border-slate-300 rounded"
                          />
                        </div>
                        <button
                          type="button"
                          disabled={quickPromo.saving || !quickPromo.name.trim()}
                          onClick={async () => {
                            setQuickPromo((q) => ({ ...q, saving: true }));
                            try {
                              await apiFetch('/api/promotions', {
                                method: 'POST',
                                body: JSON.stringify({
                                  name: quickPromo.name.trim(),
                                  code: quickPromo.code.trim(),
                                  discountType: quickPromo.discountType,
                                  discountValue: quickPromo.discountValue,
                                  scopeType: 'products',
                                  productIds: [product.id],
                                  categoryIds: [],
                                  endDate: quickPromo.endsAt || null,
                                  badgeText: quickPromo.badgeText || quickPromo.name.trim(),
                                  badgeBgColor: '#DC2626',
                                  badgeTextColor: '#FFFFFF',
                                  displayZones: ['product_card', 'product_page', 'cart', 'dedicated_promo_page'],
                                  showBeforeAfterPrice: true,
                                  showEndDate: Boolean(quickPromo.endsAt),
                                  isActive: true,
                                }),
                              });
                              setQuickPromo({
                                name: '',
                                code: '',
                                discountType: 'percentage',
                                discountValue: 15,
                                endsAt: '',
                                badgeText: 'Promo limitée',
                                saving: false,
                              });
                              onToast('Réduction produit créée.');
                              await onRefresh();
                            } catch (err: any) {
                              onToast(err.message, 'error');
                              setQuickPromo((q) => ({ ...q, saving: false }));
                            }
                          }}
                          className="w-full py-1.5 bg-rose-600 hover:bg-rose-700 text-white font-semibold rounded cursor-pointer disabled:opacity-50"
                        >
                          {quickPromo.saving ? 'Création...' : '+ Appliquer cette réduction'}
                        </button>
                      </div>
                    )}
                  </>
                ) : (
                  <p className="text-[11px] text-slate-500">
                    Enregistrez d’abord le produit pour lui rattacher une réduction dédiée ou utilisez le menu central Promotions.
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ONGLET 4: DECLINAISONS (avec mode d'activation selon stock réel ou virtuel) */}
        {editorTab === 'variants' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Déclinaisons produit & Activation par stock</h3>
                <p className="text-xs text-slate-500">Chaque déclinaison peut être activée/désactivée manuellement ou automatiquement selon son stock réel ou virtuel fournisseur.</p>
              </div>
              <button
                type="button"
                onClick={() =>
                  setVariants((prev) => [
                    ...prev,
                    {
                      sku: `${form.sku}-V${prev.length + 1}`,
                      ean13: '',
                      manufacturerCode: '',
                      supplierSku: '',
                      supplierEan13: '',
                      supplierMpn: '',
                      label: `Déclinaison ${prev.length + 1}`,
                      attributes: { Variante: `Option ${prev.length + 1}` },
                      purchasePriceHt: form.purchasePriceHt,
                      supplierShippingCostHt: form.supplierShippingCostHt,
                      salePriceHt: form.salePriceHt,
                      salePriceTtc: form.salePriceTtc,
                      internalStock: 0,
                      virtualStock: 25,
                      bufferStock: 3,
                      stockActivationMode: 'manual',
                      weightKg: form.weightKg,
                      isDefault: prev.length === 0,
                      isActive: true,
                    },
                  ])
                }
                className="px-3 py-1.5 bg-slate-900 text-white text-xs font-medium rounded-md flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Ajouter une déclinaison</span>
              </button>
            </div>

            {/* Générateur rapide depuis les Combinaisons (Couleurs, Tailles, Modèles...) */}
            {(data.attributeGroups || []).filter((g) => g.isActive && (g.values || []).length > 0).length > 0 && (
              <div className="p-3 bg-blue-50/70 border border-blue-200 rounded-lg space-y-2">
                <div className="text-[11px] font-bold text-blue-900">
                  Ajout rapide depuis vos attributs & combinaisons (Couleurs, Tailles, Modèles…)
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(data.attributeGroups || [])
                    .filter((g) => g.isActive)
                    .map((g) =>
                      (g.values || [])
                        .filter((v) => v.isActive)
                        .slice(0, 10)
                        .map((val) => (
                          <button
                            key={val.id}
                            type="button"
                            onClick={() =>
                              setVariants((prev) => [
                                ...prev,
                                {
                                  sku: `${form.sku || 'SKU'}-${val.name.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 6) || prev.length + 1}`,
                                  ean13: '',
                                  manufacturerCode: '',
                                  supplierSku: '',
                                  supplierEan13: '',
                                  supplierMpn: '',
                                  label: `${g.name} : ${val.name}`,
                                  attributes: { [g.name]: val.name },
                                  purchasePriceHt: form.purchasePriceHt,
                                  supplierShippingCostHt: form.supplierShippingCostHt,
                                  salePriceHt: form.salePriceHt,
                                  salePriceTtc: form.salePriceTtc,
                                  internalStock: 0,
                                  virtualStock: 25,
                                  bufferStock: 3,
                                  stockActivationMode: 'manual',
                                  weightKg: form.weightKg,
                                  isDefault: prev.length === 0,
                                  isActive: true,
                                },
                              ])
                            }
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] bg-white border border-blue-200 hover:border-blue-500 rounded text-slate-700 cursor-pointer"
                          >
                            {val.colorHex && (
                              <span
                                className="w-2.5 h-2.5 rounded-full border border-slate-300"
                                style={{ backgroundColor: val.colorHex }}
                              />
                            )}
                            <span className="text-slate-400">{g.name}:</span>
                            <span className="font-semibold">{val.name}</span>
                          </button>
                        ))
                    )}
                </div>
              </div>
            )}

            {variants.length === 0 ? (
              <p className="text-sm text-slate-500 py-8 text-center border border-dashed border-slate-300 rounded-lg">
                Produit simple sans déclinaison.
              </p>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                      <th className="p-2.5">Libellé</th>
                      <th className="p-2.5">SKU / EAN / MPN <span className="text-[10px] font-normal text-slate-400">(Boutique blanc · Fourn. gris)</span></th>
                      <th className="p-2.5">Vente TTC</th>
                      <th className="p-2.5">Int. / Virt. / Tamp.</th>
                      <th className="p-2.5">Stock chez Marketplaces</th>
                      <th className="p-2.5">Règle d’activation</th>
                      <th className="p-2.5 text-center">Actif</th>
                      <th className="p-2.5 text-right">Suppr.</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {variants.map((v, idx) => {
                      const vDup = variantDuplicates[idx] || {
                        skuDup: false,
                        eanDup: false,
                        mpnDup: false,
                        supSkuDup: false,
                        supEanDup: false,
                        supMpnDup: false,
                      };
                      return (
                      <tr key={idx}>
                        <td className="p-2 align-top">
                          <input
                            type="text"
                            value={v.label}
                            onChange={(e) => setVariants((prev) => prev.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x)))}
                            className="w-32 px-2 py-1 border border-slate-300 rounded"
                          />
                        </td>
                        <td className="p-2 space-y-1 align-top">
                          <input
                            type="text"
                            value={v.sku}
                            placeholder="SKU boutique"
                            title="SKU boutique de la déclinaison"
                            onChange={(e) => setVariants((prev) => prev.map((x, i) => (i === idx ? { ...x, sku: e.target.value } : x)))}
                            className={`w-36 px-2 py-1 border rounded font-mono text-xs font-bold block ${
                              vDup.skuDup
                                ? 'border-red-500 ring-1 ring-red-500 bg-red-50 text-red-900'
                                : 'border-slate-300 bg-white text-slate-900'
                            }`}
                          />
                          <input
                            type="text"
                            value={v.ean13}
                            placeholder="EAN-13 boutique"
                            title="EAN-13 boutique de la déclinaison"
                            onChange={(e) => setVariants((prev) => prev.map((x, i) => (i === idx ? { ...x, ean13: e.target.value } : x)))}
                            className={`w-36 px-2 py-0.5 border rounded font-mono text-[11px] block ${
                              vDup.eanDup
                                ? 'border-red-500 ring-1 ring-red-500 bg-red-50 text-red-900'
                                : 'border-slate-300 bg-white text-slate-800'
                            }`}
                          />
                          <input
                            type="text"
                            value={v.manufacturerCode || ''}
                            placeholder="MPN boutique"
                            title="MPN boutique de la déclinaison"
                            onChange={(e) => setVariants((prev) => prev.map((x, i) => (i === idx ? { ...x, manufacturerCode: e.target.value } : x)))}
                            className={`w-36 px-2 py-0.5 border rounded font-mono text-[11px] block ${
                              vDup.mpnDup
                                ? 'border-red-500 ring-1 ring-red-500 bg-red-50 text-red-900'
                                : 'border-slate-300 bg-white text-slate-800'
                            }`}
                          />
                          <div className="pt-1 border-t border-slate-200 space-y-0.5">
                            {canEditSupSku ? (
                              <input
                                type="text"
                                value={v.supplierSku || ''}
                                placeholder="SKU Fourn."
                                title="SKU réel fournisseur (interne uniquement)"
                                onChange={(e) => setVariants((prev) => prev.map((x, i) => (i === idx ? { ...x, supplierSku: e.target.value } : x)))}
                                className={`w-36 px-1.5 py-0.5 border rounded font-mono text-[10px] block ${
                                  vDup.supSkuDup
                                    ? 'border-red-500 ring-1 ring-red-500 bg-red-100 text-red-900'
                                    : 'border-slate-300 bg-slate-200/80 text-slate-700'
                                }`}
                              />
                            ) : (
                              <div
                                title="SKU fournisseur verrouillé en lecture seule"
                                className={`w-36 px-1.5 py-0.5 border rounded font-mono text-[10px] flex items-center justify-between gap-1 select-text cursor-not-allowed ${
                                  vDup.supSkuDup
                                    ? 'border-red-400 bg-red-100 text-red-900'
                                    : 'border-slate-300 bg-slate-200/90 text-slate-700'
                                }`}
                              >
                                <span className="truncate">{v.supplierSku || '—'}</span>
                                <Lock className="w-2.5 h-2.5 text-slate-400 shrink-0" />
                              </div>
                            )}
                            {canEditSupEan ? (
                              <input
                                type="text"
                                value={v.supplierEan13 || ''}
                                placeholder="EAN Fourn."
                                title="EAN réel fournisseur (interne uniquement)"
                                onChange={(e) => setVariants((prev) => prev.map((x, i) => (i === idx ? { ...x, supplierEan13: e.target.value } : x)))}
                                className={`w-36 px-1.5 py-0.5 border rounded font-mono text-[10px] block ${
                                  vDup.supEanDup
                                    ? 'border-red-500 ring-1 ring-red-500 bg-red-100 text-red-900'
                                    : 'border-slate-300 bg-slate-200/80 text-slate-700'
                                }`}
                              />
                            ) : (
                              <div
                                title="EAN fournisseur verrouillé en lecture seule"
                                className={`w-36 px-1.5 py-0.5 border rounded font-mono text-[10px] flex items-center justify-between gap-1 select-text cursor-not-allowed ${
                                  vDup.supEanDup
                                    ? 'border-red-400 bg-red-100 text-red-900'
                                    : 'border-slate-300 bg-slate-200/90 text-slate-700'
                                }`}
                              >
                                <span className="truncate">{v.supplierEan13 || '—'}</span>
                                <Lock className="w-2.5 h-2.5 text-slate-400 shrink-0" />
                              </div>
                            )}
                            {canEditSupMpn ? (
                              <input
                                type="text"
                                value={v.supplierMpn || ''}
                                placeholder="MPN Fourn."
                                title="MPN réel fournisseur (interne uniquement)"
                                onChange={(e) => setVariants((prev) => prev.map((x, i) => (i === idx ? { ...x, supplierMpn: e.target.value } : x)))}
                                className={`w-36 px-1.5 py-0.5 border rounded font-mono text-[10px] block ${
                                  vDup.supMpnDup
                                    ? 'border-red-500 ring-1 ring-red-500 bg-red-100 text-red-900'
                                    : 'border-slate-300 bg-slate-200/80 text-slate-700'
                                }`}
                              />
                            ) : (
                              <div
                                title="MPN fournisseur verrouillé en lecture seule"
                                className={`w-36 px-1.5 py-0.5 border rounded font-mono text-[10px] flex items-center justify-between gap-1 select-text cursor-not-allowed ${
                                  vDup.supMpnDup
                                    ? 'border-red-400 bg-red-100 text-red-900'
                                    : 'border-slate-300 bg-slate-200/90 text-slate-700'
                                }`}
                              >
                                <span className="truncate">{v.supplierMpn || '—'}</span>
                                <Lock className="w-2.5 h-2.5 text-slate-400 shrink-0" />
                              </div>
                            )}
                          </div>
                          {(vDup.skuDup || vDup.eanDup || vDup.mpnDup || vDup.supSkuDup || vDup.supEanDup || vDup.supMpnDup) && (
                            <p className="text-[10px] font-semibold text-red-700">Doublon détecté sur cette déclinaison</p>
                          )}
                        </td>
                        <td className="p-2">
                          <input
                            type="number"
                            step="0.01"
                            value={v.salePriceTtc}
                            onChange={(e) => {
                              const ttc = Number(e.target.value);
                              setVariants((prev) => prev.map((x, i) => (i === idx ? { ...x, salePriceTtc: ttc, salePriceHt: Number((ttc / 1.2).toFixed(2)) } : x)));
                            }}
                            className="w-20 px-2 py-1 border border-slate-300 rounded font-mono"
                          />
                        </td>
                        <td className="p-2">
                          <div className="flex gap-1">
                            <input type="number" value={v.internalStock} onChange={(e) => setVariants((p) => p.map((x, i) => i === idx ? { ...x, internalStock: Number(e.target.value) } : x))} className="w-12 px-1 py-1 border rounded font-mono" title="Stock réel" />
                            <input type="number" value={v.virtualStock} onChange={(e) => setVariants((p) => p.map((x, i) => i === idx ? { ...x, virtualStock: Number(e.target.value) } : x))} className="w-12 px-1 py-1 border rounded font-mono" title="Stock fournisseur" />
                            <input type="number" value={v.bufferStock} onChange={(e) => setVariants((p) => p.map((x, i) => i === idx ? { ...x, bufferStock: Number(e.target.value) } : x))} className="w-12 px-1 py-1 border rounded font-mono" title="Tampon" />
                          </div>
                        </td>
                        <td className="p-2">
                          <div className="flex flex-wrap items-center gap-1">
                            {(v.marketplaceStocks || []).filter((ms) => ms.quantity > 0).map((ms, mIdx) => {
                              const meta = getMarketplaceVisualMeta(ms.marketplaceCode);
                              return (
                                <span
                                  key={mIdx}
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold border"
                                  style={{ backgroundColor: meta.bgColor, color: meta.textColor, borderColor: meta.borderColor }}
                                >
                                  {meta.shortTag}: {ms.quantity}
                                </span>
                              );
                            })}
                            <button
                              type="button"
                              onClick={() => setEditingVariantMkpIdx(idx)}
                              className="px-2 py-0.5 bg-slate-100 hover:bg-blue-50 hover:text-blue-700 text-slate-700 border border-slate-200 rounded text-[10px] font-medium cursor-pointer"
                            >
                              Gérer ({sumMarketplaceStock(v.marketplaceStocks)})
                            </button>
                          </div>
                        </td>
                        <td className="p-2">
                          <select
                            value={v.stockActivationMode || 'manual'}
                            onChange={(e) => setVariants((p) => p.map((x, i) => i === idx ? { ...x, stockActivationMode: e.target.value as any } : x))}
                            className="px-2 py-1 border border-slate-300 rounded bg-white text-[11px]"
                          >
                            <option value="manual">Manuel</option>
                            <option value="internal_only">Stock réel &gt; 0</option>
                            <option value="virtual_only">Stock fourn. &gt; 0</option>
                            <option value="internal_or_virtual">Réel ou fourn.</option>
                          </select>
                        </td>
                        <td className="p-2 text-center">
                          <input
                            type="checkbox"
                            checked={v.isActive}
                            onChange={(e) => setVariants((p) => p.map((x, i) => i === idx ? { ...x, isActive: e.target.checked } : x))}
                          />
                        </td>
                        <td className="p-2 text-right">
                          <button
                            type="button"
                            onClick={() => setVariants((prev) => prev.filter((_, i) => i !== idx))}
                            className="text-red-600 hover:underline cursor-pointer"
                          >
                            Retirer
                          </button>
                        </td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* Modale rapide Stock chez Marketplaces pour une déclinaison */}
            {editingVariantMkpIdx !== null && variants[editingVariantMkpIdx] && (
              <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
                <div className="bg-white rounded-lg border border-slate-200 max-w-lg w-full overflow-hidden shadow-xl">
                  <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
                    <div>
                      <h4 className="text-sm font-bold text-slate-900">
                        Stock chez Marketplaces — {variants[editingVariantMkpIdx].label}
                      </h4>
                      <p className="text-[11px] text-slate-500 font-mono">{variants[editingVariantMkpIdx].sku}</p>
                    </div>
                    <button type="button" onClick={() => setEditingVariantMkpIdx(null)} className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer">
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="p-4 space-y-3 text-xs max-h-[60vh] overflow-y-auto">
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() =>
                          setVariants((prev) =>
                            prev.map((x, i) =>
                              i === editingVariantMkpIdx
                                ? {
                                    ...x,
                                    marketplaceStocks: [
                                      ...(x.marketplaceStocks || []),
                                      { marketplaceCode: 'amazon', quantity: 10, warehouseLabel: 'FBA EU' },
                                    ],
                                  }
                                : x
                            )
                          )
                        }
                        className="px-2.5 py-1.5 bg-blue-700 hover:bg-blue-800 text-white rounded font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" /> Ajouter une marketplace
                      </button>
                    </div>
                    {(variants[editingVariantMkpIdx].marketplaceStocks || []).length === 0 ? (
                      <p className="text-center py-4 text-slate-400 border border-dashed border-slate-200 rounded">
                        Aucun stock chez marketplace renseigné pour cette déclinaison.
                      </p>
                    ) : (
                      (variants[editingVariantMkpIdx].marketplaceStocks || []).map((ms, mIdx) => (
                        <div key={mIdx} className="grid grid-cols-12 gap-2 items-center bg-slate-50 p-2 rounded border border-slate-200">
                          <select
                            value={ms.marketplaceCode}
                            onChange={(e) =>
                              setVariants((prev) =>
                                prev.map((x, i) =>
                                  i === editingVariantMkpIdx
                                    ? {
                                        ...x,
                                        marketplaceStocks: (x.marketplaceStocks || []).map((row, rIdx) =>
                                          rIdx === mIdx ? { ...row, marketplaceCode: e.target.value } : row
                                        ),
                                      }
                                    : x
                                )
                              )
                            }
                            className="col-span-5 px-2 py-1.5 bg-white border border-slate-300 rounded"
                          >
                            {getAllSelectableMarketplaces().map((m) => (
                              <option key={m.code} value={m.code}>{m.name}</option>
                            ))}
                          </select>
                          <input
                            type="number"
                            min={0}
                            value={ms.quantity}
                            onChange={(e) =>
                              setVariants((prev) =>
                                prev.map((x, i) =>
                                  i === editingVariantMkpIdx
                                    ? {
                                        ...x,
                                        marketplaceStocks: (x.marketplaceStocks || []).map((row, rIdx) =>
                                          rIdx === mIdx ? { ...row, quantity: Math.max(0, Number(e.target.value)) } : row
                                        ),
                                      }
                                    : x
                                )
                              )
                            }
                            className="col-span-2 px-2 py-1.5 bg-white border border-slate-300 rounded font-mono font-bold"
                            title="Quantité en stock"
                          />
                          <input
                            type="text"
                            value={ms.warehouseLabel || ''}
                            placeholder="Entrepôt (FBA...)"
                            onChange={(e) =>
                              setVariants((prev) =>
                                prev.map((x, i) =>
                                  i === editingVariantMkpIdx
                                    ? {
                                        ...x,
                                        marketplaceStocks: (x.marketplaceStocks || []).map((row, rIdx) =>
                                          rIdx === mIdx ? { ...row, warehouseLabel: e.target.value } : row
                                        ),
                                      }
                                    : x
                                )
                              )
                            }
                            className="col-span-4 px-2 py-1.5 bg-white border border-slate-300 rounded"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setVariants((prev) =>
                                prev.map((x, i) =>
                                  i === editingVariantMkpIdx
                                    ? {
                                        ...x,
                                        marketplaceStocks: (x.marketplaceStocks || []).filter((_, rIdx) => rIdx !== mIdx),
                                      }
                                    : x
                                )
                              )
                            }
                            className="col-span-1 text-red-600 flex justify-center cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                  <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex justify-end">
                    <button
                      type="button"
                      onClick={() => setEditingVariantMkpIdx(null)}
                      className="px-3.5 py-1.5 bg-slate-900 text-white rounded text-xs font-semibold cursor-pointer"
                    >
                      Valider
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ONGLET 5: MULTIPACK PRESTASHOP */}
        {editorTab === 'pack' && (
          <div className="space-y-5 text-xs">
            <div className="p-4 bg-indigo-50/60 border border-indigo-200 rounded-lg flex flex-wrap items-center justify-between gap-3">
              <label className="flex items-center gap-2.5 text-sm font-semibold text-indigo-950 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.isPack}
                  onChange={(e) => setForm({ ...form, isPack: e.target.checked })}
                />
                <Layers className="w-4 h-4 text-indigo-700" />
                <span>Activer le mode Produit Multipack (lot de plusieurs produits existants, comme PrestaShop)</span>
              </label>
              {form.isPack && packItems.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setForm((prev) => ({
                      ...prev,
                      purchasePriceHt: Number(packSummary.costHt.toFixed(2)),
                      weightKg: Number(packSummary.weightKg.toFixed(2)),
                    }))
                  }
                  className="px-3 py-1.5 bg-indigo-700 hover:bg-indigo-800 text-white rounded font-medium cursor-pointer"
                >
                  Appliquer coût ({formatEur(packSummary.costHt)}) & poids ({packSummary.weightKg.toFixed(2)} kg) au pack
                </button>
              )}
            </div>

            {form.isPack && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex-1 min-w-[260px]">
                    <SearchableSelect
                      value={packProductPick}
                      onChange={(v) => setPackProductPick(v ? Number(v) : null)}
                      placeholder="Rechercher un produit du catalogue à inclure dans le pack..."
                      options={data.products
                        .filter((p) => p.id !== product?.id && !p.isPack)
                        .map((p) => ({
                          value: p.id,
                          label: `${p.sku} — ${p.name}`,
                          subLabel: formatEur(p.salePriceTtc),
                        }))}
                    />
                  </div>
                  <button
                    type="button"
                    disabled={!packProductPick}
                    onClick={() => {
                      if (!packProductPick) return;
                      setPackItems((prev) => {
                        const existing = prev.find((i) => i.componentProductId === packProductPick);
                        if (existing) {
                          return prev.map((i) =>
                            i.componentProductId === packProductPick ? { ...i, quantity: i.quantity + 1 } : i
                          );
                        }
                        return [...prev, { componentProductId: packProductPick, quantity: 1 }];
                      });
                      setPackProductPick(null);
                    }}
                    className="px-3.5 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    <Plus className="w-3.5 h-3.5" /> Ajouter au pack
                  </button>
                </div>

                {packItems.length === 0 ? (
                  <p className="py-6 text-center text-slate-500 border border-dashed border-slate-300 rounded">
                    Aucun composant dans ce multipack. Sélectionnez les produits ci-dessus.
                  </p>
                ) : (
                  <div className="border border-slate-200 rounded-lg overflow-hidden">
                    <table className="w-full text-left">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                        <tr>
                          <th className="p-2.5">Produit composant</th>
                          <th className="p-2.5">Quantité dans le pack</th>
                          <th className="p-2.5 text-right">Coût achat HT</th>
                          <th className="p-2.5 text-right">Valeur vente TTC</th>
                          <th className="p-2.5 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {packItems.map((pk, idx) => {
                          const comp = data.products.find((p) => p.id === pk.componentProductId);
                          return (
                            <tr key={idx}>
                              <td className="p-2.5 font-medium text-slate-900">
                                {comp ? `${comp.sku} — ${comp.name}` : `Produit #${pk.componentProductId}`}
                              </td>
                              <td className="p-2.5">
                                <input
                                  type="number"
                                  min={1}
                                  value={pk.quantity}
                                  onChange={(e) =>
                                    setPackItems((prev) =>
                                      prev.map((x, i) => (i === idx ? { ...x, quantity: Math.max(1, Number(e.target.value)) } : x))
                                    )
                                  }
                                  className="w-20 px-2 py-1 border border-slate-300 rounded font-mono"
                                />
                              </td>
                              <td className="p-2.5 text-right font-mono">
                                {formatEur((comp?.purchasePriceHt || 0) * pk.quantity)}
                              </td>
                              <td className="p-2.5 text-right font-mono">
                                {formatEur((comp?.salePriceTtc || 0) * pk.quantity)}
                              </td>
                              <td className="p-2.5 text-right">
                                <button
                                  type="button"
                                  onClick={() => setPackItems((prev) => prev.filter((_, i) => i !== idx))}
                                  className="text-red-600 hover:underline cursor-pointer"
                                >
                                  Retirer
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                    <div className="bg-slate-50 border-t border-slate-200 p-3 flex justify-end gap-6 font-mono font-semibold text-slate-800">
                      <span>Coût total composants HT : {formatEur(packSummary.costHt)}</span>
                      <span>Valeur cumulée TTC : {formatEur(packSummary.saleTtc)}</span>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ONGLET 6: MULTI-FOURNISSEURS, DEPOT & ENTREPOTS PAYS */}
        {editorTab === 'suppliers' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-5 gap-4 pb-5 border-b border-slate-200">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Stock réel dépôt</label>
                <input
                  type="number"
                  value={form.internalStock}
                  onChange={(e) => setForm({ ...form, internalStock: Number(e.target.value) })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Emplacement dépôt</label>
                <input
                  type="text"
                  value={form.depotLocation}
                  onChange={(e) => setForm({ ...form, depotLocation: e.target.value })}
                  placeholder="Allée A - Étagère 2"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Stock virtuel fourn.</label>
                <input
                  type="number"
                  value={form.virtualStock}
                  onChange={(e) => setForm({ ...form, virtualStock: Number(e.target.value) })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Stock tampon</label>
                <input
                  type="number"
                  value={form.bufferStock}
                  onChange={(e) => setForm({ ...form, bufferStock: Number(e.target.value) })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Seuil alerte faible</label>
                <input
                  type="number"
                  value={form.lowStockThreshold}
                  onChange={(e) => setForm({ ...form, lowStockThreshold: Number(e.target.value) })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono"
                />
              </div>
            </div>

            {/* ARRIVAGES FOURNISSEURS EN COURS (Achats entrepôt non réceptionnés / non affectés) */}
            <div className="p-3.5 rounded-lg border border-sky-200 bg-sky-50/50 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold text-sky-950 flex items-center gap-2">
                  <Truck className="w-4 h-4 text-sky-700" />
                  <span>Arrivages fournisseurs en cours</span>
                </div>
                <span
                  className={`px-2.5 py-0.5 rounded-full font-mono font-bold text-[11px] ${
                    (editorIncoming?.totalIncomingQty || 0) > 0
                      ? 'bg-sky-700 text-white'
                      : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  {(editorIncoming?.totalIncomingQty || 0) > 0
                    ? `${editorIncoming!.totalIncomingQty} en cours d’arrivage`
                    : '00 en cours d’arrivage'}
                </span>
              </div>
              {!editorIncoming || editorIncoming.orders.length === 0 ? (
                <p className="text-[11px] text-slate-600">
                  Aucune commande d’achat fournisseur en cours pour ce produit (00 en cours d’arrivage).
                </p>
              ) : (
                <div className="space-y-1.5">
                  {editorIncoming.orders.map((ord, idx) => (
                    <div
                      key={`${ord.restockOrderId}_${idx}`}
                      className="bg-white border border-sky-200 rounded-md px-3 py-2 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div>
                        <span className="font-mono font-bold text-slate-900">{ord.orderNumber}</span>
                        <span className="mx-1.5 text-slate-300">·</span>
                        <span className="font-semibold text-sky-900">{ord.supplierName}</span>
                        {ord.variantLabel && (
                          <span className="ml-2 px-1.5 py-0.5 text-[10px] bg-indigo-100 text-indigo-800 rounded">
                            Déclinaison : {ord.variantLabel}
                          </span>
                        )}
                        <div className="text-[10.5px] text-slate-500 mt-0.5">
                          État : <strong>{ord.statusLabel}</strong>
                          {ord.orderedAt && ` · Commandé le ${new Date(ord.orderedAt).toLocaleDateString('fr-FR')}`}
                          {ord.expectedDeliveryAt && ` · Livraison est. ${new Date(ord.expectedDeliveryAt).toLocaleDateString('fr-FR')}`}
                        </div>
                      </div>
                      <span className="font-mono font-black text-sky-800 text-sm">
                        +{ord.quantityIncoming} u.
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* STOCK CHEZ MARKETPLACES (Livrable C : Amazon FBA, Cdiscount Octopia, Fnac, etc.) */}
            <div className="space-y-3 pb-5 border-b border-slate-200 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                    <Store className="w-4 h-4 text-orange-600" />
                    <span>Stock chez Marketplaces (FBA, Octopia, Fnac, etc.)</span>
                  </h3>
                  <p className="text-xs text-slate-500">
                    Renseignez manuellement vos quantités stockées dans les entrepôts des marketplaces. Lorsqu’une commande est importée de la marketplace correspondante, le stock est déduit automatiquement.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setMarketplaceStocks((prev) => [
                      ...prev,
                      { marketplaceCode: 'amazon', quantity: 15, warehouseLabel: 'FBA Europe', sku: form.sku },
                    ])
                  }
                  className="px-3 py-1.5 bg-orange-600 hover:bg-orange-700 text-white rounded font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Ajouter un stock marketplace
                </button>
              </div>
              {marketplaceStocks.length === 0 ? (
                <p className="text-center py-4 text-slate-400 border border-dashed border-slate-200 rounded bg-slate-50/50">
                  Aucun stock enregistré chez une marketplace pour ce produit.
                </p>
              ) : (
                <div className="space-y-2">
                  {marketplaceStocks.map((ms, idx) => {
                    const meta = getMarketplaceVisualMeta(ms.marketplaceCode);
                    return (
                      <div key={idx} className="grid grid-cols-12 gap-2 items-center bg-slate-50 p-2.5 rounded-md border border-slate-200">
                        <div className="col-span-4 flex items-center gap-2">
                          <span
                            className="px-1.5 py-0.5 rounded text-[10px] font-bold border shrink-0"
                            style={{ backgroundColor: meta.bgColor, color: meta.textColor, borderColor: meta.borderColor }}
                          >
                            {meta.shortTag}
                          </span>
                          <select
                            value={ms.marketplaceCode}
                            onChange={(e) =>
                              setMarketplaceStocks((p) =>
                                p.map((x, i) => (i === idx ? { ...x, marketplaceCode: e.target.value } : x))
                              )
                            }
                            className="w-full px-2 py-1.5 bg-white border border-slate-300 rounded font-medium"
                          >
                            {getAllSelectableMarketplaces().map((m) => (
                              <option key={m.code} value={m.code}>{m.name}</option>
                            ))}
                          </select>
                        </div>
                        <div className="col-span-2">
                          <input
                            type="number"
                            min={0}
                            value={ms.quantity}
                            onChange={(e) =>
                              setMarketplaceStocks((p) =>
                                p.map((x, i) => (i === idx ? { ...x, quantity: Math.max(0, Number(e.target.value)) } : x))
                              )
                            }
                            className="w-full px-2 py-1.5 bg-white border border-slate-300 rounded font-mono font-bold text-slate-900"
                            title="Quantité stockée chez la marketplace"
                          />
                        </div>
                        <input
                          value={ms.warehouseLabel || ''}
                          onChange={(e) =>
                            setMarketplaceStocks((p) =>
                              p.map((x, i) => (i === idx ? { ...x, warehouseLabel: e.target.value } : x))
                            )
                          }
                          className="col-span-3 px-2 py-1.5 bg-white border border-slate-300 rounded"
                          placeholder="Entrepôt (ex: FBA FR, Octopia)"
                        />
                        <input
                          value={ms.sku || ''}
                          onChange={(e) =>
                            setMarketplaceStocks((p) =>
                              p.map((x, i) => (i === idx ? { ...x, sku: e.target.value } : x))
                            )
                          }
                          className="col-span-2 px-2 py-1.5 bg-white border border-slate-300 rounded font-mono"
                          placeholder="SKU / ASIN"
                        />
                        <button
                          type="button"
                          onClick={() => setMarketplaceStocks((p) => p.filter((_, i) => i !== idx))}
                          className="col-span-1 text-red-600 flex justify-center cursor-pointer"
                          title="Retirer cette ligne"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Canal TikTok Shop & Enchères Live */}
            <div className="space-y-3 pb-5 border-b border-slate-200 text-xs">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">TikTok Shop &amp; Enchères Live (Canal &amp; Liens marché)</h3>
                <p className="text-xs text-slate-500">
                  Choisissez si ce produit est vendu sur la Boutique TikTok, en Enchères Live uniquement, sur les deux, ou exclu de TikTok.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-rose-50/50 border border-rose-200 rounded-lg p-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Canal de vente TikTok</label>
                  <select
                    value={tiktokChannel}
                    onChange={(e) => setTiktokChannel(e.target.value as any)}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-md bg-white font-semibold"
                  >
                    <option value="both">Boutique + Enchères Live</option>
                    <option value="live_auction_only">Enchères Live uniquement</option>
                    <option value="shop_only">Boutique TikTok uniquement</option>
                    <option value="disabled">Désactivé sur TikTok</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Prix départ enchère TTC (€)</label>
                  <input
                    type="number"
                    min={0}
                    step={0.5}
                    value={tiktokStartPrice}
                    onChange={(e) => setTiktokStartPrice(e.target.value)}
                    placeholder="Auto (ex: 1 €)"
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-md bg-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Prix de réserve TTC (€)</label>
                  <input
                    type="number"
                    min={0}
                    step={0.5}
                    value={tiktokReservePrice}
                    onChange={(e) => setTiktokReservePrice(e.target.value)}
                    placeholder="Optionnel"
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-md bg-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Palier d’enchère (€)</label>
                  <input
                    type="number"
                    min={0}
                    step={0.5}
                    value={tiktokBidStep}
                    onChange={(e) => setTiktokBidStep(e.target.value)}
                    placeholder="Auto (ex: 2 €)"
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-md bg-white font-mono"
                  />
                </div>
                <div className="sm:col-span-2 lg:col-span-4">
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Liens sites où le produit est vendu sur le marché (1 par ligne : <span className="font-mono">Nom | https://...</span>)
                  </label>
                  <textarea
                    rows={2}
                    value={tiktokRefLinksText}
                    onChange={(e) => setTiktokRefLinksText(e.target.value)}
                    placeholder={'Sephora | https://www.sephora.fr/...\nNocibé | https://www.nocibe.fr/...'}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-md bg-white font-mono text-[11px]"
                  />
                </div>
              </div>
            </div>

            {/* Entrepôts pays fournisseur avec drapeaux */}
            <div className="space-y-2.5 pb-5 border-b border-slate-200 text-xs">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">Entrepôts fournisseur par pays (drapeaux)</h3>
                  <p className="text-xs text-slate-500">Suivez le stock fournisseur par pays d’expédition (France, Allemagne, Chine, Espagne, etc.).</p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setWarehouses((prev) => [...prev, { countryCode: 'DE', label: 'Entrepôt Allemagne', stock: 30, leadTimeDays: 3 }])
                  }
                  className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded font-medium inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Ajouter entrepôt
                </button>
              </div>
              {warehouses.map((w, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center bg-slate-50 p-2 rounded border border-slate-200">
                  <select
                    value={w.countryCode}
                    onChange={(e) => setWarehouses((p) => p.map((x, i) => (i === idx ? { ...x, countryCode: e.target.value } : x)))}
                    className="col-span-3 px-2 py-1.5 bg-white border border-slate-300 rounded"
                  >
                    {Object.entries(WAREHOUSE_FLAGS).map(([code, flag]) => (
                      <option key={code} value={code}>{flag} {code}</option>
                    ))}
                  </select>
                  <input value={w.label} onChange={(e) => setWarehouses((p) => p.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x)))} className="col-span-4 px-2 py-1.5 bg-white border rounded" placeholder="Libellé" />
                  <input type="number" value={w.stock} onChange={(e) => setWarehouses((p) => p.map((x, i) => (i === idx ? { ...x, stock: Number(e.target.value) } : x)))} className="col-span-2 px-2 py-1.5 bg-white border rounded font-mono" title="Stock" />
                  <input type="number" value={w.leadTimeDays} onChange={(e) => setWarehouses((p) => p.map((x, i) => (i === idx ? { ...x, leadTimeDays: Number(e.target.value) } : x)))} className="col-span-2 px-2 py-1.5 bg-white border rounded font-mono" title="Délai (j)" />
                  <button type="button" onClick={() => setWarehouses((p) => p.filter((_, i) => i !== idx))} className="col-span-1 text-red-600 flex justify-center">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            {/* Sources multi-fournisseurs */}
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Sources multi-fournisseurs liées à ce produit</h3>
                <p className="text-xs text-slate-500">Reliez un même produit à plusieurs fournisseurs pour sécuriser l’approvisionnement.</p>
              </div>
              <button
                type="button"
                onClick={() =>
                  setSupplierLinks((prev) => [
                    ...prev,
                    {
                      supplierId: data.suppliers[1]?.id || data.suppliers[0]?.id || 1,
                      supplierSku: `SUP-${form.sku}`,
                      supplierProductUrl: '',
                      purchasePriceHt: form.purchasePriceHt,
                      shippingCostHt: form.supplierShippingCostHt,
                      virtualStock: 40,
                      bufferStock: 5,
                      leadTimeDays: 5,
                      isPrimary: prev.length === 0,
                    },
                  ])
                }
                className="px-3 py-1.5 bg-slate-900 text-white text-xs font-medium rounded-md flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Lier un fournisseur</span>
              </button>
            </div>

            {supplierLinks.length > 0 && (
              <div className="space-y-3">
                {supplierLinks.map((link, idx) => (
                  <div key={idx} className="border border-slate-200 rounded-lg p-3.5 grid grid-cols-1 md:grid-cols-6 gap-3 items-end text-xs">
                    <div>
                      <label className="block text-slate-500 mb-1">Fournisseur</label>
                      <select
                        value={link.supplierId}
                        onChange={(e) => setSupplierLinks((prev) => prev.map((x, i) => (i === idx ? { ...x, supplierId: Number(e.target.value) } : x)))}
                        className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white"
                      >
                        {data.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="flex items-center gap-1 text-[10px] text-slate-500 mb-1">
                        {!canEditSupSku && Boolean((link as any).id) && <Lock className="w-2.5 h-2.5 text-slate-500" />}
                        <span>SKU Fournisseur</span>
                      </label>
                      {canEditSupSku || !((link as any).id) ? (
                        <input type="text" value={link.supplierSku} onChange={(e) => setSupplierLinks((prev) => prev.map((x, i) => (i === idx ? { ...x, supplierSku: e.target.value } : x)))} className="w-full px-2 py-1 text-[10px] border border-slate-300 bg-slate-200/80 text-slate-700 rounded font-mono" />
                      ) : (
                        <div
                          title="SKU fournisseur verrouillé en lecture seule"
                          className="w-full px-2 py-1 text-[10px] border border-slate-300 bg-slate-200/90 text-slate-700 rounded font-mono flex items-center justify-between gap-1 select-text cursor-not-allowed"
                        >
                          <span className="truncate">{link.supplierSku || '—'}</span>
                          <Lock className="w-2.5 h-2.5 text-slate-400 shrink-0" />
                        </div>
                      )}
                    </div>
                    <div>
                      <label className="block text-slate-500 mb-1">Achat HT (€)</label>
                      <input type="number" step="0.01" value={link.purchasePriceHt} onChange={(e) => setSupplierLinks((prev) => prev.map((x, i) => (i === idx ? { ...x, purchasePriceHt: Number(e.target.value) } : x)))} className="w-full px-2 py-1.5 border border-slate-300 rounded font-mono" />
                    </div>
                    <div>
                      <label className="block text-slate-500 mb-1">Port HT (€)</label>
                      <input type="number" step="0.01" value={link.shippingCostHt} onChange={(e) => setSupplierLinks((prev) => prev.map((x, i) => (i === idx ? { ...x, shippingCostHt: Number(e.target.value) } : x)))} className="w-full px-2 py-1.5 border border-slate-300 rounded font-mono" />
                    </div>
                    <div>
                      <label className="block text-slate-500 mb-1">Stock Virt. / Délai (j)</label>
                      <div className="flex gap-1">
                        <input type="number" value={link.virtualStock} onChange={(e) => setSupplierLinks((prev) => prev.map((x, i) => (i === idx ? { ...x, virtualStock: Number(e.target.value) } : x)))} className="w-1/2 px-2 py-1.5 border border-slate-300 rounded font-mono" />
                        <input type="number" value={link.leadTimeDays} onChange={(e) => setSupplierLinks((prev) => prev.map((x, i) => (i === idx ? { ...x, leadTimeDays: Number(e.target.value) } : x)))} className="w-1/2 px-2 py-1.5 border border-slate-300 rounded font-mono" />
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <label className="flex items-center gap-1 cursor-pointer">
                        <input type="radio" checked={link.isPrimary} onChange={() => setSupplierLinks((prev) => prev.map((x, i) => ({ ...x, isPrimary: i === idx })))} />
                        <span>Principal</span>
                      </label>
                      <button type="button" onClick={() => setSupplierLinks((prev) => prev.filter((_, i) => i !== idx))} className="text-red-600 hover:underline cursor-pointer">
                        Retirer
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ONGLET TRANSPORT (STYLE PRESTASHOP + REGLES FOURNISSEUR) */}
        {editorTab === 'transport' && (
          <ProductTransportTab
            data={data}
            form={{
              weightKg: form.weightKg,
              lengthCm: form.lengthCm,
              widthCm: form.widthCm,
              heightCm: form.heightCm,
              defaultSupplierId: form.defaultSupplierId,
              categoryId: form.categoryId,
              shippingRuleId: form.shippingRuleId,
              selectedCarrierIds: form.selectedCarrierIds,
              freeShipping: form.freeShipping,
              additionalShippingCostHt: form.additionalShippingCostHt,
              carrierPriceOverrides: form.carrierPriceOverrides,
            }}
            onChange={(patch) => setForm((prev) => ({ ...prev, ...patch }))}
          />
        )}
      </div>

      {manualModalOpen && (
        <ManualStudioModal
          open={manualModalOpen}
          onClose={() => setManualModalOpen(false)}
          existingManual={selectedManual}
          productId={persistedProductId}
          productName={form.name || 'Nouveau produit'}
          productDescription={form.description || form.shortDescription}
          languages={data.languages}
          orderStatuses={data.orderStatuses}
          company={data.company}
          onSaved={async () => {
            setManualModalOpen(false);
            await onRefresh();
          }}
          onToast={(msg, type) => onToast(msg, type === 'error' ? 'error' : 'success')}
        />
      )}
      <VideoPreviewModal video={editorPreviewVideo} onClose={() => setEditorPreviewVideo(null)} />
      <SupplierMediaDetectionModal
        open={mediaDetectModalOpen}
        productName={form.name || form.sku || 'Produit'}
        items={detectedProductMedia}
        onClose={() => setMediaDetectModalOpen(false)}
        onConfirmItem={handleConfirmDetectedProductMedia}
        onIgnoreItem={(item) => setDismissedMediaUrls((prev) => [...prev, item.url])}
      />

      {/* Bandeau fixe d'actions en bas de page (standard du logiciel) */}
      <AdminStickyActionBar
        title={form.name || product?.name || 'Nouvelle fiche produit / Multipack'}
        subtitle={`SKU ${form.sku || '—'}${form.ean13 ? ` · EAN-13 ${form.ean13}` : ''} · ${formatEur(Number(form.salePriceTtc || 0))} TTC`}
        badge={
          <span
            className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
              form.isActive
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-slate-100 text-slate-600 border-slate-200'
            }`}
          >
            {form.isActive ? 'En ligne' : 'Hors ligne'}
          </span>
        }
        groups={[
          {
            key: 'preview',
            label: 'Aperçu vitrine',
            className: 'order-2 sm:order-1',
            content: persistedProductId ? (
              <a
                href={`/?view=store&previewProduct=${persistedProductId}`}
                target="_blank"
                rel="noopener noreferrer"
                className="px-2.5 sm:px-3 py-1.5 bg-emerald-800 hover:bg-emerald-900 text-white border border-emerald-950 text-xs font-semibold rounded-md inline-flex items-center gap-1.5 whitespace-nowrap shadow-xs"
                title="Ouvrir la fiche produit directement sur le site vitrine"
              >
                <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden md:inline">Prévisualiser sur le site</span>
                <span className="md:hidden">Aperçu</span>
              </a>
            ) : (
              <button
                type="button"
                onClick={() =>
                  onToast('Cliquez d’abord sur « Enregistrer et rester » pour prévisualiser cette fiche sur le site.', 'error')
                }
                className="px-2.5 sm:px-3 py-1.5 bg-emerald-800/75 hover:bg-emerald-900 text-white border border-emerald-950/60 text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-xs"
              >
                <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden md:inline">Prévisualiser sur le site</span>
                <span className="md:hidden">Aperçu</span>
              </button>
            ),
          },
          {
            key: 'studio_ai',
            label: 'Vidéo, Notice & SEO IA',
            className: 'order-3 sm:order-2',
            dividerClassName: 'hidden sm:block sm:order-2',
            content: (
              <>
                {onOpenVideoStudio && (
                  <button
                    type="button"
                    onClick={() => {
                      if (!persistedProductId) {
                        onToast('Cliquez d’abord sur « Enregistrer et rester » pour créer une vidéo associée à ce produit.', 'error');
                        return;
                      }
                      onOpenVideoStudio(undefined, persistedProductId);
                    }}
                    className="px-2.5 py-1.5 bg-violet-50 hover:bg-violet-100 text-violet-800 border border-violet-200 text-xs font-semibold rounded-md inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    title="Créer une vidéo produit"
                  >
                    <Film className="w-3.5 h-3.5 shrink-0" />
                    <span className="hidden xl:inline">Créer Vidéo</span>
                    <span className="xl:hidden">Vidéo</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (!persistedProductId) {
                      onToast('Cliquez d’abord sur « Enregistrer et rester » pour créer un mode d’emploi associé à ce produit.', 'error');
                      return;
                    }
                    setSelectedManual(null);
                    setManualModalOpen(true);
                  }}
                  className="px-2.5 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-xs font-semibold rounded-md inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  title="Créer un mode d'emploi"
                >
                  <BookOpen className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden xl:inline">Créer Mode d’emploi</span>
                  <span className="xl:hidden">Notice</span>
                </button>
                <button
                  type="button"
                  onClick={handleAiOptimizeSeo}
                  disabled={aiLoading}
                  className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 text-xs font-semibold rounded-md inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  title="SEO & Traductions IA"
                >
                  <Sparkles className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                  <span className="hidden xl:inline">{aiLoading ? 'IA...' : 'SEO & Traductions IA'}</span>
                  <span className="xl:hidden">{aiLoading ? 'IA...' : 'SEO IA'}</span>
                </button>
              </>
            ),
          },
          {
            key: 'save',
            label: 'Enregistrement',
            className: 'order-1 sm:order-3 pr-2 mr-0.5 border-r border-slate-200 sm:pr-0 sm:mr-0 sm:border-r-0',
            dividerClassName: 'hidden sm:block sm:order-3',
            content: (
              <>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-2.5 sm:px-3 py-1.5 border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 text-xs font-medium rounded-md inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <X className="w-3.5 h-3.5 shrink-0" />
                  <span>Fermer</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSave(true)}
                  disabled={saving || savingStay || !canWrite || editorSkuDuplicate.hasDuplicate}
                  className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  <Save className="w-3.5 h-3.5 shrink-0" />
                  <span>{savingStay ? 'Enreg...' : 'Enregistrer et rester'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSave(false)}
                  disabled={saving || savingStay || !canWrite || editorSkuDuplicate.hasDuplicate}
                  className="px-3.5 py-1.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shadow-xs"
                >
                  <Save className="w-3.5 h-3.5 shrink-0" />
                  <span>{saving ? 'Enreg...' : 'Enregistrer et quitter'}</span>
                </button>
              </>
            ),
          },
        ]}
      />
    </div>
  );
};

interface CategoriesSortableTableProps {
  data: BootstrapData;
  items: { cat: Category; isChild: boolean; parentName?: string }[];
  products: Product[];
  canWrite: boolean;
  canDelete: boolean;
  roleName?: string;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  onOpenColumnsModal: () => void;
  onFilterProductsByCategory: (catId: number) => void;
  onBatchSetActive: (catIds: number[], active: boolean) => Promise<void>;
  onToggleActive: (cat: Category) => void;
  onEdit: (cat: Category) => void;
  onDelete: (cat: Category) => void;
}

const CategoriesSortableTable: React.FC<CategoriesSortableTableProps> = ({
  data,
  items,
  products,
  canWrite,
  canDelete,
  onToast,
  onOpenColumnsModal,
  onFilterProductsByCategory,
  onBatchSetActive,
  onToggleActive,
  onEdit,
  onDelete,
}) => {
  const [search, setSearch] = useState('');
  const [levelFilter, setLevelFilter] = useState<'all' | 'root' | 'child'>('all');
  const [parentFilter, setParentFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [usageFilter, setUsageFilter] = useState<'all' | 'with_products' | 'empty'>('all');
  const [seoFilter, setSeoFilter] = useState<'all' | 'ok' | 'incomplete'>('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [batchBusy, setBatchBusy] = useState(false);

  const countMap = useMemo(() => {
    const m = new Map<number, { total: number; active: number }>();
    for (const p of products) {
      if (p.isDraft) continue;
      const catIds = new Set<number>();
      if (p.categoryId) catIds.add(p.categoryId);
      if (p.subCategoryId) catIds.add(p.subCategoryId);
      for (const cid of p.categoryIds || []) catIds.add(cid);
      for (const cid of catIds) {
        const prev = m.get(cid) || { total: 0, active: 0 };
        prev.total += 1;
        if (p.isActive) prev.active += 1;
        m.set(cid, prev);
      }
    }
    return m;
  }, [products]);

  const childCountMap = useMemo(() => {
    const m = new Map<number, number>();
    for (const row of items) {
      if (row.cat.parentId) {
        m.set(row.cat.parentId, (m.get(row.cat.parentId) || 0) + 1);
      }
    }
    return m;
  }, [items]);

  const rootCategories = useMemo(
    () => items.filter((r) => !r.cat.parentId).map((r) => r.cat),
    [items]
  );

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter(({ cat, isChild, parentName }) => {
      if (levelFilter === 'root' && isChild) return false;
      if (levelFilter === 'child' && !isChild) return false;
      if (parentFilter !== 'all') {
        if (String(cat.parentId || '') !== parentFilter && String(cat.id) !== parentFilter) return false;
      }
      if (statusFilter === 'active' && !cat.isActive) return false;
      if (statusFilter === 'inactive' && cat.isActive) return false;

      const prodStats = countMap.get(cat.id) || { total: 0, active: 0 };
      if (usageFilter === 'with_products' && prodStats.total === 0) return false;
      if (usageFilter === 'empty' && prodStats.total > 0) return false;

      const frSeo = cat.translations?.fr;
      const hasSeo = Boolean(frSeo?.metaTitle || frSeo?.metaDescription);
      if (seoFilter === 'ok' && !hasSeo) return false;
      if (seoFilter === 'incomplete' && hasSeo) return false;

      if (!q) return true;
      return (
        cat.name.toLowerCase().includes(q) ||
        cat.slug.toLowerCase().includes(q) ||
        (cat.description || '').toLowerCase().includes(q) ||
        (parentName || '').toLowerCase().includes(q) ||
        (frSeo?.metaTitle || '').toLowerCase().includes(q) ||
        (frSeo?.metaKeywords || '').toLowerCase().includes(q) ||
        (frSeo?.metaDescription || '').toLowerCase().includes(q)
      );
    });
  }, [items, search, levelFilter, parentFilter, statusFilter, usageFilter, seoFilter, countMap]);

  useEffect(() => {
    setPage(1);
  }, [search, levelFilter, parentFilter, statusFilter, usageFilter, seoFilter]);

  const catSort = useTableSort<{ cat: Category; isChild: boolean; parentName?: string }, string>(
    filteredItems,
    useMemo(
      () => ({
        category_name: (row) => row.cat.name,
        level_type: (row) => (row.isChild ? 1 : 0),
        slug: (row) => row.cat.slug,
        parent: (row) => row.parentName || '',
        products_count: (row) => countMap.get(row.cat.id)?.total || 0,
        seo_status: (row) => (row.cat.translations?.fr?.metaTitle ? 1 : 0),
        status: (row) => (row.cat.isActive ? 1 : 0),
      }),
      [countMap]
    ),
    null
  );

  const paginatedItems = useMemo(() => {
    const start = (page - 1) * pageSize;
    return catSort.sortedItems.slice(start, start + pageSize);
  }, [catSort.sortedItems, page, pageSize]);

  const activeCols = useMemo(
    () =>
      resolveListColumns('categories', data.company?.adminUiConfig?.listColumnsConfig).filter(
        (c) => c.visible
      ),
    [data.company?.adminUiConfig?.listColumnsConfig]
  );

  const hasFilters =
    search.trim() !== '' ||
    levelFilter !== 'all' ||
    parentFilter !== 'all' ||
    statusFilter !== 'all' ||
    usageFilter !== 'all' ||
    seoFilter !== 'all';

  const resetFilters = () => {
    setSearch('');
    setLevelFilter('all');
    setParentFilter('all');
    setStatusFilter('all');
    setUsageFilter('all');
    setSeoFilter('all');
  };

  const allPageSelected =
    paginatedItems.length > 0 && paginatedItems.every((r) => selectedIds.includes(r.cat.id));

  const copyToClipboard = (val: string, label: string) => {
    if (!val) return;
    navigator.clipboard?.writeText(val);
    onToast(`${label} copié : ${val}`);
  };

  const handleCellAction = (
    action: string,
    row: { cat: Category; isChild: boolean; parentName?: string },
    copyValue: string,
    copyLabel: string
  ) => {
    if (action === 'none') return;
    if (action === 'open_category_modal') {
      onEdit(row.cat);
    } else if (action === 'go_to_products_filtered') {
      onFilterProductsByCategory(row.cat.id);
    } else if (action === 'filter_by_value') {
      if (copyLabel === 'Niveau') {
        setLevelFilter(row.isChild ? 'child' : 'root');
      } else if (row.cat.parentId) {
        setParentFilter(String(row.cat.parentId));
      } else {
        setParentFilter(String(row.cat.id));
      }
    } else if (action === 'copy_value') {
      copyToClipboard(copyValue, copyLabel);
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      {/* Barre de recherche et filtrage contextuel façon liste Produits */}
      <div className="p-4 border-b border-slate-200 space-y-2.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[240px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher par nom, slug, description, Meta Title, mots-clés SEO ou parent..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>
          <select
            value={levelFilter}
            onChange={(e) => setLevelFilter(e.target.value as any)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white text-slate-700"
          >
            <option value="all">Tous niveaux ({items.length})</option>
            <option value="root">Catégories racines ({rootCategories.length})</option>
            <option value="child">Sous-catégories ({items.length - rootCategories.length})</option>
          </select>
          <select
            value={parentFilter}
            onChange={(e) => setParentFilter(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white text-slate-700"
          >
            <option value="all">Toutes parentes</option>
            {rootCategories.map((rc) => (
              <option key={rc.id} value={String(rc.id)}>
                Parente : {rc.name}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as any)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white text-slate-700"
          >
            <option value="all">Tous statuts</option>
            <option value="active">Actives uniquement</option>
            <option value="inactive">Masquées uniquement</option>
          </select>
          <select
            value={usageFilter}
            onChange={(e) => setUsageFilter(e.target.value as any)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white text-slate-700"
          >
            <option value="all">Produits liés (tous)</option>
            <option value="with_products">Avec produits (&gt; 0)</option>
            <option value="empty">Vides (0 produit)</option>
          </select>
          <select
            value={seoFilter}
            onChange={(e) => setSeoFilter(e.target.value as any)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white text-slate-700"
          >
            <option value="all">SEO (tous)</option>
            <option value="ok">SEO configuré</option>
            <option value="incomplete">SEO à compléter</option>
          </select>
          {hasFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="px-3 py-2 border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Réinitialiser</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenColumnsModal}
            className="px-3 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Colonnes &amp; Liens</span>
          </button>
        </div>
      </div>

      {/* Barre d'actions groupées */}
      {selectedIds.length > 0 && canWrite && (
        <div className="px-4 py-2.5 bg-blue-50 border-b border-blue-200 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-1 rounded-md bg-blue-700 text-white font-bold">
              {selectedIds.length} sélectionnée(s)
            </span>
            <button
              type="button"
              disabled={batchBusy}
              onClick={async () => {
                setBatchBusy(true);
                await onBatchSetActive(selectedIds, true);
                setSelectedIds([]);
                setBatchBusy(false);
              }}
              className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer disabled:opacity-50"
            >
              Activer la sélection
            </button>
            <button
              type="button"
              disabled={batchBusy}
              onClick={async () => {
                setBatchBusy(true);
                await onBatchSetActive(selectedIds, false);
                setSelectedIds([]);
                setBatchBusy(false);
              }}
              className="px-2.5 py-1 rounded bg-slate-700 hover:bg-slate-800 text-white font-semibold cursor-pointer disabled:opacity-50"
            >
              Masquer la sélection
            </button>
          </div>
          <button
            type="button"
            onClick={() => setSelectedIds([])}
            className="text-slate-600 hover:text-slate-900 font-medium cursor-pointer"
          >
            Tout désélectionner
          </button>
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
              <th className="py-2.5 px-3 w-9 text-center">
                <input
                  type="checkbox"
                  checked={allPageSelected}
                  onChange={(e) => {
                    if (e.target.checked) {
                      setSelectedIds(Array.from(new Set([...selectedIds, ...paginatedItems.map((r) => r.cat.id)])));
                    } else {
                      const pageSet = new Set(paginatedItems.map((r) => r.cat.id));
                      setSelectedIds((prev) => prev.filter((id) => !pageSet.has(id)));
                    }
                  }}
                />
              </th>
              {activeCols.map((col) => {
                const label = col.customLabel?.trim() || col.def.label;
                const align =
                  col.id === 'products_count' || col.id === 'seo_status' || col.id === 'status'
                    ? 'center'
                    : 'left';
                return (
                  <SortableTh
                    key={col.id}
                    label={label}
                    sortKey={col.id}
                    sort={catSort.sort}
                    onSort={catSort.toggleSort}
                    align={align}
                    className="py-2.5 px-4"
                  />
                );
              })}
              <th className="py-2.5 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm">
            {paginatedItems.length === 0 ? (
              <tr>
                <td colSpan={activeCols.length + 2} className="py-10 text-center text-slate-400 text-xs">
                  Aucune catégorie ne correspond aux filtres sélectionnés.
                </td>
              </tr>
            ) : (
              paginatedItems.map((row) => {
                const { cat, isChild, parentName } = row;
                const frSeo = cat.translations?.fr;
                const hasSeo = Boolean(frSeo?.metaTitle || frSeo?.metaDescription);
                const prodStats = countMap.get(cat.id) || { total: 0, active: 0 };
                const childCount = childCountMap.get(cat.id) || 0;
                const transCount = Object.keys(cat.translations || {}).filter((k) => k !== 'fr').length;

                return (
                  <tr key={cat.id} className="hover:bg-slate-50">
                    <td className="py-3 px-3 text-center">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(cat.id)}
                        onChange={(e) => {
                          setSelectedIds((prev) =>
                            e.target.checked
                              ? [...prev, cat.id]
                              : prev.filter((id) => id !== cat.id)
                          );
                        }}
                      />
                    </td>
                    {activeCols.map((col) => {
                      const detailed = col.detailLevel === 'detailed';
                      if (col.id === 'category_name') {
                        return (
                          <td key={col.id} className="py-3 px-4">
                            <button
                              type="button"
                              onClick={() => handleCellAction(col.clickAction, row, cat.name, 'Nom catégorie')}
                              className={`text-left flex items-center gap-2 ${isChild ? 'pl-5' : ''} ${
                                col.clickAction !== 'none' ? 'hover:text-blue-700 cursor-pointer' : ''
                              }`}
                            >
                              {isChild ? (
                                <span className="text-slate-400 text-xs">↳</span>
                              ) : (
                                <FolderTree className="w-4 h-4 text-[#1D4ED8] shrink-0" />
                              )}
                              <div>
                                <div className="font-medium text-slate-900">{cat.name}</div>
                                {detailed && cat.description && (
                                  <div className="text-[11px] text-slate-500 line-clamp-1">{cat.description}</div>
                                )}
                              </div>
                            </button>
                          </td>
                        );
                      }
                      if (col.id === 'level_type') {
                        return (
                          <td key={col.id} className="py-3 px-4">
                            <button
                              type="button"
                              onClick={() => handleCellAction(col.clickAction, row, isChild ? 'Sous-cat.' : 'Racine', 'Niveau')}
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold border ${
                                isChild
                                  ? 'bg-slate-50 text-slate-700 border-slate-200'
                                  : 'bg-blue-50 text-blue-700 border-blue-200'
                              } ${col.clickAction !== 'none' ? 'cursor-pointer hover:opacity-80' : ''}`}
                            >
                              {isChild ? 'Sous-catégorie' : 'Racine'}
                              {detailed && !isChild && childCount > 0 ? ` (${childCount} sous-cat.)` : ''}
                            </button>
                          </td>
                        );
                      }
                      if (col.id === 'slug') {
                        return (
                          <td key={col.id} className="py-3 px-4">
                            <button
                              type="button"
                              onClick={() => handleCellAction(col.clickAction, row, `/${cat.slug}`, 'Slug')}
                              className={`text-left font-mono text-xs text-slate-600 ${
                                col.clickAction !== 'none' ? 'hover:text-blue-700 cursor-pointer' : ''
                              }`}
                            >
                              <div>/{cat.slug}</div>
                              {detailed && transCount > 0 && (
                                <div className="text-[10px] font-sans text-slate-400">
                                  +{transCount} langue(s) traduite(s)
                                </div>
                              )}
                            </button>
                          </td>
                        );
                      }
                      if (col.id === 'parent') {
                        return (
                          <td key={col.id} className="py-3 px-4 text-xs text-slate-600">
                            {parentName ? (
                              <button
                                type="button"
                                onClick={() => handleCellAction(col.clickAction, row, parentName, 'Parente')}
                                className={`px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium ${
                                  col.clickAction !== 'none' ? 'hover:bg-blue-50 hover:text-blue-700 cursor-pointer' : ''
                                }`}
                              >
                                {parentName}
                              </button>
                            ) : (
                              <span className="text-slate-400">Racine</span>
                            )}
                          </td>
                        );
                      }
                      if (col.id === 'products_count') {
                        return (
                          <td key={col.id} className="py-3 px-4 text-center">
                            <button
                              type="button"
                              onClick={() => handleCellAction(col.clickAction, row, String(prodStats.total), 'Nb produits')}
                              className={`inline-flex flex-col items-center font-mono text-xs font-semibold text-slate-700 ${
                                col.clickAction !== 'none' ? 'hover:text-blue-700 cursor-pointer' : ''
                              }`}
                              title="Cliquer pour voir les produits associés"
                            >
                              <span>{prodStats.total}</span>
                              {detailed && prodStats.total > 0 && (
                                <span className="text-[10px] font-sans font-normal text-slate-400">
                                  dont {prodStats.active} actif(s)
                                </span>
                              )}
                            </button>
                          </td>
                        );
                      }
                      if (col.id === 'seo_status') {
                        return (
                          <td key={col.id} className="py-3 px-4 text-center">
                            <button
                              type="button"
                              onClick={() => handleCellAction(col.clickAction, row, frSeo?.metaTitle || '', 'Meta Title')}
                              className={`inline-flex flex-col items-center gap-0.5 ${
                                col.clickAction !== 'none' ? 'cursor-pointer' : ''
                              }`}
                            >
                              {hasSeo ? (
                                <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                  SEO OK
                                </span>
                              ) : (
                                <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-amber-50 text-amber-700 border border-amber-200">
                                  À compléter
                                </span>
                              )}
                              {detailed && frSeo?.metaTitle && (
                                <span className="text-[10px] text-slate-400 max-w-[160px] truncate">
                                  {frSeo.metaTitle}
                                </span>
                              )}
                            </button>
                          </td>
                        );
                      }
                      if (col.id === 'status') {
                        return (
                          <td key={col.id} className="py-3 px-4 text-center">
                            <button
                              type="button"
                              disabled={!canWrite}
                              onClick={() => onToggleActive(cat)}
                              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium cursor-pointer disabled:opacity-50 ${
                                cat.isActive
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : 'bg-slate-100 text-slate-500 border border-slate-200'
                              }`}
                            >
                              {cat.isActive ? 'Active' : 'Masquée'}
                            </button>
                          </td>
                        );
                      }
                      return <td key={col.id} className="py-3 px-4 text-xs text-slate-400">—</td>;
                    })}
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        {prodStats.total > 0 && (
                          <button
                            type="button"
                            onClick={() => onFilterProductsByCategory(cat.id)}
                            className="p-1.5 text-slate-400 hover:text-indigo-700 hover:bg-indigo-50 rounded cursor-pointer"
                            title={`Voir les ${prodStats.total} produit(s) dans Catalogue → Produits`}
                          >
                            <Package className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={!canWrite}
                          onClick={() => onEdit(cat)}
                          className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded cursor-pointer disabled:opacity-40"
                          title="Éditer catégorie & SEO"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          disabled={!canDelete}
                          onClick={() => onDelete(cat)}
                          className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded cursor-pointer disabled:opacity-40"
                          title="Supprimer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <AdminPaginationBar
        totalItems={catSort.sortedItems.length}
        page={page}
        pageSize={pageSize}
        onPageChange={setPage}
        onPageSizeChange={setPageSize}
        pageSizeOptions={[50, 100, 250, 500, 1000]}
        itemLabel="catégories"
      />
    </div>
  );
};


