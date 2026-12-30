import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Layers,
  Search,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  Ban,
  Plus,
  Truck,
  Globe,
  FileText,
  Package,
  RefreshCw,
  ShieldCheck,
  Tag,
  Barcode,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import type { BootstrapData, ProductSupplierDoc } from '../types/erp.ts';
import { formatEur } from '../types/erp.ts';
import { formatDualEurUsd } from '../lib/currency.ts';
import {
  detectSupplierManualsAndVideos,
  type DetectedSupplierMediaItem,
} from '../lib/supplierMediaDetector.ts';
import { SupplierMediaDetectionModal } from './SupplierMediaDetectionModal.tsx';
import {
  findCatalogSkuDuplicate,
  findCatalogEanDuplicate,
  findCatalogSupplierIdentifierDuplicate,
  evaluateSupplierImportBlockRules,
  extractSupplierBlacklistConfig,
} from '../lib/skuDuplicateCheck.ts';

interface BulkPreviewVariant {
  supplierSku: string;
  sku: string;
  mpn: string;
  label: string;
  attributes: Record<string, string>;
  purchasePriceHt: number;
  salePriceHt: number;
  salePriceTtc: number;
  inStock: boolean;
  virtualStock: number;
  isDuplicate: boolean;
}

interface BulkPreviewItem {
  supplierSku: string;
  supplierEan13?: string;
  supplierMpn?: string;
  ean13?: string;
  sku: string;
  mpn: string;
  name: string;
  rawTitle: string;
  slug?: string;
  shortDescription: string;
  description: string;
  metaTitle?: string;
  metaDescription?: string;
  supplierCategory: string;
  mappedCategoryId: number | null;
  supplierBrandName: string;
  mappedBrandId: number | null;
  purchasePriceHt: number;
  supplierShippingCostHt: number;
  salePriceHt: number;
  salePriceTtc: number;
  marginAmount: number;
  marginPercent: number;
  freeShipping: boolean;
  includeShippingInPrice: boolean;
  matchedRuleName: string;
  weightKg: number;
  lengthCm: number;
  widthCm: number;
  heightCm: number;
  warehouseCountry: string;
  inStock: boolean;
  virtualStock: number;
  warrantyId: number | null;
  conditionId: number | null;
  recommendedCarrier: {
    name: string;
    costHt: number;
    daysMin: number;
    daysMax: number;
    dutyFreeDdp: boolean;
    matchedShopCarrierId: number | null;
  };
  imageUrl: string;
  supplierDocs: ProductSupplierDoc[];
  variants: BulkPreviewVariant[];
  isDuplicate: boolean;
  blockedReasons: string[];
  canImport: boolean;
  qualityScore: number;
  seoOptimized: boolean;
  translations: Record<string, any>;
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
  data: BootstrapData;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  canWrite: boolean;
}

const SUPPLIER_CATEGORY_PRESETS = [
  'Chargeurs & Alimentation USB-C',
  'Audio Sans Fil & Écouteurs',
  'Éclairage LED & Bureau',
  'Montres Connectées & Wearables',
  'Accessoires Informatique & Hubs',
  'Maison Connectée & Domotique',
  'Accessoires Auto & Moto',
  'Câbles & Adaptateurs',
];

export const BulkSupplierImportModal: React.FC<Props> = ({
  isOpen,
  onClose,
  data,
  onRefresh,
  onToast,
  canWrite,
}) => {
  // Seuls les fournisseurs dropshipping dont le module est ACTIVÉ sont proposés
  const activeSupplierModules = useMemo(
    () => (data.modules || []).filter((m) => m.category === 'supplier_connector' && m.isEnabled),
    [data.modules]
  );

  const eligibleSuppliers = useMemo(() => {
    const matched: Array<(typeof data.suppliers)[number] & { _matchedModuleCode?: string }> = [];
    const seenIds = new Set<number>();
    const allSuppliers = data.suppliers || [];

    for (const mod of activeSupplierModules) {
      const modCodeLower = mod.code.toLowerCase();
      const prefix = modCodeLower.split('_')[0];
      const modNameLower = mod.name.toLowerCase();

      const found =
        allSuppliers.find((s) => (s.moduleCode || '').toLowerCase() === modCodeLower) ||
        allSuppliers.find((s) => (s.code || '').toLowerCase() === modCodeLower) ||
        allSuppliers.find(
          (s) =>
            (s.code || '').toLowerCase().includes(prefix) ||
            (s.name || '').toLowerCase().includes(prefix) ||
            modNameLower.includes((s.name || '').toLowerCase())
        );

      if (found && !seenIds.has(found.id)) {
        seenIds.add(found.id);
        matched.push({ ...found, _matchedModuleCode: mod.code });
      }
    }
    return matched;
  }, [data.suppliers, activeSupplierModules]);

  const [selectedSupplierId, setSelectedSupplierId] = useState<number>(() => eligibleSuppliers[0]?.id || 0);
  const [selectionMode, setSelectionMode] = useState<
    'categories' | 'new_arrivals' | 'best_sellers' | 'category_url' | 'specific_skus'
  >('categories');
  const [selectedCategories, setSelectedCategories] = useState<string[]>([
    'Chargeurs & Alimentation USB-C',
    'Audio Sans Fil & Écouteurs',
  ]);
  const [newArrivalsSinceDays, setNewArrivalsSinceDays] = useState<number>(30);
  const [categoryUrl, setCategoryUrl] = useState<string>('');
  const [specificSkusText, setSpecificSkusText] = useState<string>('');
  const [limit, setLimit] = useState<number>(12);

  // Preview state
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [items, setItems] = useState<BulkPreviewItem[]>([]);
  const [selectedSkus, setSelectedSkus] = useState<Record<string, boolean>>({});
  const [unmatchedCategories, setUnmatchedCategories] = useState<string[]>([]);
  const [missingShopLanguages, setMissingShopLanguages] = useState<string[]>([]);
  const [hasSearched, setHasSearched] = useState(false);

  // Import & AI options
  const [autoGenerateEan13, setAutoGenerateEan13] = useState(true);
  const [autoGenerateMpn, setAutoGenerateMpn] = useState(true);
  const [autoCreateBrands, setAutoCreateBrands] = useState(true);
  const [defaultBrandId, setDefaultBrandId] = useState<number | null>(null);
  const [optimizingAi, setOptimizingAi] = useState(false);
  const [importing, setImporting] = useState(false);
  const [creatingCatName, setCreatingCatName] = useState<string | null>(null);
  const [activatingLangIso, setActivatingLangIso] = useState<string | null>(null);
  const [dismissedBulkMediaUrls, setDismissedBulkMediaUrls] = useState<string[]>([]);
  const [bulkDetectModalOpen, setBulkDetectModalOpen] = useState(false);
  const [validatedBulkMedia, setValidatedBulkMedia] = useState<
    Array<{ supplierSku: string; productName: string; item: DetectedSupplierMediaItem }>
  >([]);

  const activeSupplierObj = useMemo(
    () => eligibleSuppliers.find((s) => s.id === selectedSupplierId) || null,
    [eligibleSuppliers, selectedSupplierId]
  );

  const activeSupplierBlacklistConfig = useMemo(() => {
    const modCode = (activeSupplierObj?._matchedModuleCode || activeSupplierObj?.moduleCode || '').toLowerCase();
    const mod = activeSupplierModules.find((m) => m.code.toLowerCase() === modCode) || activeSupplierModules[0] || null;
    return extractSupplierBlacklistConfig(mod?.config, activeSupplierObj?.name);
  }, [activeSupplierObj, activeSupplierModules]);

  const itemBlockersMap = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const it of items) {
      const reasons: string[] = [...(it.blockedReasons || [])];
      const skuHit = findCatalogSkuDuplicate(it.sku, data.products);
      if (skuHit) {
        const msg = `Doublon SKU « ${it.sku} » déjà présent sur « ${skuHit.matchedProductName} »`;
        if (!reasons.includes(msg)) reasons.push(msg);
      }
      if (it.supplierSku && it.supplierSku.toUpperCase() !== it.sku.toUpperCase()) {
        const supHit = findCatalogSupplierIdentifierDuplicate('supplierSku', it.supplierSku, data.products);
        if (supHit) {
          const msg = `Doublon SKU Fournisseur « ${it.supplierSku} » déjà présent sur « ${supHit.matchedProductName} »`;
          if (!reasons.includes(msg)) reasons.push(msg);
        }
      }
      if (it.ean13) {
        const eanHit = findCatalogEanDuplicate(it.ean13, data.products);
        if (eanHit) {
          const msg = `Doublon EAN-13 « ${it.ean13} » déjà présent sur « ${eanHit.matchedProductName} »`;
          if (!reasons.includes(msg)) reasons.push(msg);
        }
      }
      if (it.supplierEan13) {
        const seHit = findCatalogSupplierIdentifierDuplicate('supplierEan13', it.supplierEan13, data.products);
        if (seHit) {
          const msg = `Doublon EAN Fournisseur « ${it.supplierEan13} » déjà présent sur « ${seHit.matchedProductName} »`;
          if (!reasons.includes(msg)) reasons.push(msg);
        }
      }
      if (it.supplierMpn) {
        const smHit = findCatalogSupplierIdentifierDuplicate('supplierMpn', it.supplierMpn, data.products);
        if (smHit) {
          const msg = `Doublon MPN Fournisseur « ${it.supplierMpn} » déjà présent sur « ${smHit.matchedProductName} »`;
          if (!reasons.includes(msg)) reasons.push(msg);
        }
      }
      const catName =
        (it.mappedCategoryId ? data.categories.find((c) => c.id === it.mappedCategoryId)?.name : '') ||
        it.supplierCategory ||
        '';
      const brandName =
        (it.mappedBrandId ? data.brands.find((b) => b.id === it.mappedBrandId)?.name : '') ||
        it.supplierBrandName ||
        '';
      const blBlockers = evaluateSupplierImportBlockRules(
        {
          name: it.name,
          description: `${it.shortDescription} ${it.description}`,
          sku: it.sku,
          supplierSku: it.supplierSku,
          categoryName: catName,
          brandName,
          variantSkus: (it.variants || []).map((v) => v.sku),
        },
        activeSupplierBlacklistConfig
      );
      for (const b of blBlockers) {
        if (!reasons.includes(b.reason)) reasons.push(b.reason);
      }
      map.set(it.supplierSku, reasons);
    }
    return map;
  }, [items, data.products, data.categories, data.brands, activeSupplierBlacklistConfig]);

  const isItemEligible = (it: BulkPreviewItem) =>
    it.canImport && (itemBlockersMap.get(it.supplierSku)?.length || 0) === 0;

  const selectedItems = useMemo(
    () => items.filter((it) => selectedSkus[it.supplierSku] && it.canImport && (itemBlockersMap.get(it.supplierSku)?.length || 0) === 0),
    [items, selectedSkus, itemBlockersMap]
  );

  // Détection automatique de notices/modes d'emploi et vidéos démo dans les produits pré-chargés
  const bulkDetectedEntries = useMemo(() => {
    const entries: Array<{ supplierSku: string; productName: string; item: DetectedSupplierMediaItem }> = [];
    for (const it of items) {
      const found = detectSupplierManualsAndVideos({
        images: it.imageUrl ? [{ id: it.supplierSku, url: it.imageUrl, metaTitle: it.name }] : [],
        supplierDocs: it.supplierDocs || [],
        videos: Array.isArray((it as any).videos) ? (it as any).videos : [],
        alreadyHandledUrls: dismissedBulkMediaUrls,
      });
      for (const f of found) {
        entries.push({
          supplierSku: it.supplierSku,
          productName: it.name,
          item: {
            ...f,
            id: `${it.supplierSku}::${f.id}`,
            title: `${f.title} (${it.supplierSku})`,
          },
        });
      }
    }
    return entries;
  }, [items, dismissedBulkMediaUrls]);

  const detectedBulkMediaItems = useMemo(
    () => bulkDetectedEntries.map((e) => e.item),
    [bulkDetectedEntries]
  );

  useEffect(() => {
    if (eligibleSuppliers.length > 0 && !eligibleSuppliers.some((s) => s.id === selectedSupplierId)) {
      setSelectedSupplierId(eligibleSuppliers[0].id);
    }
  }, [eligibleSuppliers, selectedSupplierId, isOpen]);

  if (!isOpen) return null;

  const activeSupplier = eligibleSuppliers.find((s) => s.id === selectedSupplierId) || eligibleSuppliers[0] || null;
  const activeMod = activeSupplier
    ? activeSupplierModules.find(
        (m) =>
          m.code === (activeSupplier as any)._matchedModuleCode ||
          m.code === activeSupplier.moduleCode ||
          m.code.toLowerCase() === (activeSupplier.code || '').toLowerCase()
      ) || null
    : null;

  const activeLangCodes = (data.languages || []).filter((l) => l.isActive).map((l) => l.isoCode);

  const toggleCategoryChip = (cat: string) => {
    setSelectedCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  const handleLoadPreview = async () => {
    if (!activeSupplier) {
      onToast('Aucun fournisseur dropshipping actif sélectionné.', 'error');
      return;
    }
    setLoadingPreview(true);
    try {
      const skusArray = specificSkusText
        .split(/[\n,;]+/)
        .map((s) => s.trim())
        .filter(Boolean);

      if (selectionMode === 'specific_skus' && skusArray.length === 0) {
        onToast('Veuillez saisir au moins un SKU ou une référence de déclinaison.', 'error');
        setLoadingPreview(false);
        return;
      }

      const res = await apiFetch<{
        items: BulkPreviewItem[];
        unmatchedCategories: string[];
        missingShopLanguages: string[];
        totalBlocked: number;
      }>(`/api/suppliers/${activeSupplier.id}/bulk-preview`, {
        method: 'POST',
        body: JSON.stringify({
          selectionMode,
          selectedCategories,
          newArrivalsSinceDays,
          categoryUrl,
          specificSkus: skusArray,
          limit,
        }),
      });

      setItems(res.items || []);
      setUnmatchedCategories(res.unmatchedCategories || []);
      setMissingShopLanguages(res.missingShopLanguages || []);
      setHasSearched(true);

      const initialSelection: Record<string, boolean> = {};
      for (const it of res.items || []) {
        initialSelection[it.supplierSku] = it.canImport;
      }
      setSelectedSkus(initialSelection);

      onToast(
        `${res.items?.length || 0} produit(s) chargé(s) depuis l’API ${activeSupplier.name}${
          res.totalBlocked ? ` (${res.totalBlocked} bloqué(s) par anti-doublon ou blacklist)` : ''
        }.`
      );
    } catch (err: any) {
      onToast(err?.message || 'Erreur lors de la récupération du catalogue fournisseur.', 'error');
    } finally {
      setLoadingPreview(false);
    }
  };

  // Créer une catégorie boutique directement et la matcher avec la catégorie fournisseur
  const handleInlineCreateAndMatchCategory = async (supplierCatName: string) => {
    if (!canWrite) return;
    setCreatingCatName(supplierCatName);
    try {
      const slug = supplierCatName
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');

      const created = await apiFetch<{ id: number; name: string }>('/api/categories', {
        method: 'POST',
        body: JSON.stringify({
          name: supplierCatName,
          slug: slug || `cat-${Date.now()}`,
          description: `Catégorie créée automatiquement lors de l'import ${activeSupplier?.name || ''}`,
          isActive: true,
        }),
      });

      // Persister le matching dans le module fournisseur
      if (activeMod) {
        const nextCfg = {
          ...(activeMod.config || {}),
          categoryMappings: {
            ...((activeMod.config || {}).categoryMappings || {}),
            [supplierCatName]: created.id,
          },
        };
        await apiFetch(`/api/modules/${activeMod.code}/config`, {
          method: 'PUT',
          body: JSON.stringify({ config: nextCfg }),
        });
      }

      // Mettre à jour localement les items en attente
      setItems((prev) =>
        prev.map((it) =>
          it.supplierCategory === supplierCatName
            ? { ...it, mappedCategoryId: created.id, qualityScore: Math.min(100, it.qualityScore + 12) }
            : it
        )
      );
      setUnmatchedCategories((prev) => prev.filter((c) => c !== supplierCatName));
      await onRefresh();
      onToast(`Catégorie « ${created.name} » créée et associée au fournisseur !`);
    } catch (err: any) {
      onToast(err?.message || 'Impossible de créer la catégorie.', 'error');
    } finally {
      setCreatingCatName(null);
    }
  };

  // Activer une langue inactive de la boutique en 1 clic
  const handleActivateShopLanguage = async (iso: string) => {
    if (!canWrite) return;
    const langObj = (data.languages || []).find((l) => l.isoCode.toLowerCase() === iso.toLowerCase());
    if (!langObj) {
      onToast(`Langue ${iso.toUpperCase()} introuvable dans les langues configurées.`, 'error');
      return;
    }
    setActivatingLangIso(iso);
    try {
      await apiFetch(`/api/settings/languages/${langObj.id}`, {
        method: 'PUT',
        body: JSON.stringify({ ...langObj, isActive: true }),
      });
      setMissingShopLanguages((prev) => prev.filter((l) => l.toLowerCase() !== iso.toLowerCase()));
      await onRefresh();
      onToast(`Langue « ${langObj.name} » (${iso.toUpperCase()}) activée pour votre boutique et les traductions IA !`);
    } catch (err: any) {
      onToast(err?.message || 'Erreur lors de l’activation de la langue.', 'error');
    } finally {
      setActivatingLangIso(null);
    }
  };

  // Optimisation IA SEO & Traduction naturelle en masse (zéro traduction "Tarzan")
  const handleBatchAiSeo = async () => {
    if (selectedItems.length === 0) {
      onToast('Sélectionnez au moins un produit éligible pour l’optimisation IA.', 'error');
      return;
    }
    setOptimizingAi(true);
    try {
      const targetLanguages = activeLangCodes.length > 0 ? activeLangCodes : ['fr'];
      const res = await apiFetch<{ results: any[] }>('/api/ai/bulk-optimize-seo', {
        method: 'POST',
        body: JSON.stringify({
          targetLanguages,
          items: selectedItems.map((it) => ({
            supplierSku: it.supplierSku,
            rawTitle: it.rawTitle || it.name,
            supplierCategory: it.supplierCategory,
            variantLabels: (it.variants || []).map((v) => v.label),
          })),
        }),
      });

      const bySku = new Map((res.results || []).map((r) => [r.supplierSku, r]));
      setItems((prev) =>
        prev.map((it) => {
          const hit = bySku.get(it.supplierSku);
          if (!hit) return it;
          return {
            ...it,
            name: hit.name || it.name,
            slug: hit.slug || it.slug,
            shortDescription: hit.shortDescription || it.shortDescription,
            description: hit.description || it.description,
            metaTitle: hit.metaTitle || it.metaTitle,
            metaDescription: hit.metaDescription || it.metaDescription,
            translations: hit.translations || it.translations,
            qualityScore: hit.qualityScore || 94,
            seoOptimized: true,
          };
        })
      );
      onToast(
        `Optimisation IA SEO & traductions naturelles terminées pour ${selectedItems.length} produit(s) (${targetLanguages.join(', ').toUpperCase()}) !`
      );
    } catch (err: any) {
      onToast(err?.message || 'Erreur lors de l’optimisation IA en masse.', 'error');
    } finally {
      setOptimizingAi(false);
    }
  };

  const handleBulkImport = async (publishMode: 'draft' | 'online') => {
    if (!canWrite || !activeSupplier) return;
    if (selectedItems.length === 0) {
      onToast('Sélectionnez au moins un produit valide à importer.', 'error');
      return;
    }
    setImporting(true);
    try {
      const res = await apiFetch<{
        importedCount: number;
        skippedDuplicates: number;
        duplicateMessage?: string | null;
        createdProducts?: Array<{ id: number; sku: string; supplierSku: string; name: string }>;
      }>(`/api/suppliers/${activeSupplier.id}/bulk-import`, {
        method: 'POST',
        body: JSON.stringify({
          publishMode,
          autoGenerateEan13,
          autoGenerateMpn,
          autoCreateBrands,
          defaultBrandId,
          items: selectedItems.map((it) => ({
            ...it,
            supplierSku: it.supplierSku || '',
            supplierEan13: it.supplierEan13 || it.ean13 || '',
            supplierMpn: it.supplierMpn || it.mpn || '',
          })),
        }),
      });

      // Créer les notices et vidéos démo validées en mode BROUILLON associées aux produits créés (invisibles côté boutique)
      if (validatedBulkMedia.length > 0) {
        const createdList = res.createdProducts || [];
        for (const entry of validatedBulkMedia) {
          const matchedProd = createdList.find(
            (cp) =>
              cp.supplierSku.toUpperCase() === entry.supplierSku.toUpperCase() ||
              cp.sku.toUpperCase() === entry.supplierSku.toUpperCase()
          );
          try {
            if (entry.item.kind === 'manual') {
              await apiFetch('/api/manuals', {
                method: 'POST',
                body: JSON.stringify({
                  productId: matchedProd?.id ?? null,
                  title: entry.item.title || `Mode d’emploi — ${entry.productName}`,
                  status: 'en_preparation',
                  isActive: false,
                  sourceImages: entry.item.previewType === 'image' ? [entry.item.url] : [],
                  translations: {
                    fr: {
                      title: entry.item.title || `Mode d’emploi — ${entry.productName}`,
                      summary: `Notice fournisseur (${activeSupplier.name}) rangée en brouillon lors de l’import en masse.`,
                      sections: [{ title: 'Source détectée', content: entry.item.url }],
                    },
                  },
                }),
              });
            } else {
              await apiFetch('/api/video-studio/projects', {
                method: 'POST',
                body: JSON.stringify({
                  title: entry.item.title || `Vidéo démo — ${entry.productName}`,
                  productId: matchedProd?.id ?? null,
                  productSku: matchedProd?.sku || entry.supplierSku,
                  platform: 'storefront',
                  aspectRatio: '16:9',
                  durationSec: 15,
                  status: 'draft',
                  renderedVideoUrl: entry.item.url,
                  thumbnailUrl: '',
                  scenes: [
                    {
                      id: 'bulk-demo-1',
                      order: 1,
                      title: entry.item.title || 'Démonstration produit',
                      caption: `Vidéo démo détectée (${activeSupplier.name}) — brouillon à vérifier`,
                      durationSec: 15,
                      mediaUrl: '',
                    },
                  ],
                }),
              });
            }
          } catch {
            // Non bloquant
          }
        }
      }

      await onRefresh();
      onToast(
        `${res.importedCount} produit(s) importé(s) ${
          publishMode === 'draft' ? 'en Brouillon (à valider)' : 'directement EN LIGNE'
        }${
          res.skippedDuplicates
            ? ` · ${res.skippedDuplicates} produit(s) ignoré(s) — Import bloqué : Doublon SKU déjà présent dans le catalogue`
            : ''
        }${
          validatedBulkMedia.length > 0
            ? ` · ${validatedBulkMedia.length} notice(s)/vidéo(s) rangée(s) en brouillon (invisibles boutique)`
            : ''
        }. Les certificats RoHS & manuels sont conservés hors ligne par défaut.`
      );
      onClose();
    } catch (err: any) {
      onToast(err?.message || 'Erreur lors de l’import en masse.', 'error');
    } finally {
      setImporting(false);
    }
  };

  const updateItemField = (supplierSku: string, patch: Partial<BulkPreviewItem>) => {
    setItems((prev) => prev.map((it) => (it.supplierSku === supplierSku ? { ...it, ...patch } : it)));
  };

  const toggleAllEligible = (checked: boolean) => {
    const next: Record<string, boolean> = {};
    for (const it of items) {
      next[it.supplierSku] = checked && it.canImport;
    }
    setSelectedSkus(next);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-6xl max-h-[93vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-blue-600/20 border border-blue-400/30 flex items-center justify-center shrink-0">
              <Layers className="w-5 h-5 text-blue-300" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold truncate">
                Import API Fournisseur en Masse — Dropshipping Multi-Catalogue
              </h2>
              <p className="text-xs text-slate-300 truncate">
                Pré-import intelligent avec règles de création, anti-doublons SKU/variantes, blacklists, transport DDP, EAN-13 et SEO IA
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5 bg-slate-50">
          {eligibleSuppliers.length === 0 ? (
            <div className="bg-amber-50 border border-amber-200 rounded-lg p-6 text-center space-y-2">
              <AlertTriangle className="w-8 h-8 text-amber-600 mx-auto" />
              <h3 className="text-sm font-bold text-amber-950">Aucun module fournisseur dropshipping activé</h3>
              <p className="text-xs text-amber-800 max-w-lg mx-auto">
                Activez d’abord un module fournisseur (par exemple Sunsky Online, CJ Dropshipping, BigBuy ou AliExpress) dans{' '}
                <strong>Paramétrage → Modules &amp; Connecteurs</strong> pour débloquer l’import API en masse.
              </p>
            </div>
          ) : (
            <>
              {/* Étape 1 : Sélection fournisseur & critères */}
              <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      1. Fournisseur dropshipping actif
                    </label>
                    <select
                      value={activeSupplier?.id || ''}
                      onChange={(e) => {
                        setSelectedSupplierId(Number(e.target.value));
                        setItems([]);
                        setHasSearched(false);
                      }}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white font-semibold"
                    >
                      {eligibleSuppliers.map((sup) => (
                        <option key={sup.id} value={sup.id}>
                          {sup.name} ({sup.code} · {sup.currency})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      2. Source / Mode de sélection
                    </label>
                    <select
                      value={selectionMode}
                      onChange={(e) => setSelectionMode(e.target.value as any)}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
                    >
                      <option value="categories">Par catégories &amp; sous-catégories fournisseur</option>
                      <option value="new_arrivals">Nouveautés fournisseur (selon date)</option>
                      <option value="best_sellers">Top des ventes fournisseur</option>
                      <option value="category_url">Via URL d’une catégorie / sélection fournisseur</option>
                      <option value="specific_skus">Liste exacte de SKU / références combinaisons</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      3. Volume max à pré-charger
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={1}
                        max={100}
                        value={limit}
                        onChange={(e) => setLimit(Math.max(1, Math.min(100, Number(e.target.value) || 12)))}
                        className="w-24 px-3 py-2 text-xs border border-slate-300 rounded-md bg-white font-mono"
                      />
                      <button
                        type="button"
                        disabled={loadingPreview}
                        onClick={handleLoadPreview}
                        className="flex-1 px-4 py-2 text-xs font-semibold bg-blue-700 hover:bg-blue-800 text-white rounded-md inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        {loadingPreview ? (
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Search className="w-3.5 h-3.5" />
                        )}
                        <span>{loadingPreview ? 'Interrogation API…' : 'Pré-charger depuis l’API'}</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Critères contextuels selon le mode choisi */}
                {selectionMode === 'categories' && (
                  <div className="pt-2 border-t border-slate-100 space-y-2">
                    <div className="text-xs font-semibold text-slate-700">
                      Sélectionnez une ou plusieurs catégories fournisseur à analyser :
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {SUPPLIER_CATEGORY_PRESETS.map((cat) => {
                        const active = selectedCategories.includes(cat);
                        return (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => toggleCategoryChip(cat)}
                            className={`px-2.5 py-1 text-xs rounded-md border cursor-pointer transition-colors ${
                              active
                                ? 'bg-blue-50 border-blue-400 text-blue-800 font-semibold'
                                : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                            }`}
                          >
                            {active ? '✓ ' : '+ '}
                            {cat}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {selectionMode === 'new_arrivals' && (
                  <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-3 text-xs">
                    <span className="font-semibold text-slate-700">Nouveautés publiées depuis les :</span>
                    {[7, 15, 30, 60, 90].map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setNewArrivalsSinceDays(d)}
                        className={`px-2.5 py-1 rounded-md border cursor-pointer ${
                          newArrivalsSinceDays === d
                            ? 'bg-blue-700 text-white border-blue-700 font-semibold'
                            : 'bg-white border-slate-300 text-slate-700'
                        }`}
                      >
                        {d} derniers jours
                      </button>
                    ))}
                  </div>
                )}

                {selectionMode === 'category_url' && (
                  <div className="pt-2 border-t border-slate-100 space-y-1">
                    <label className="block text-xs font-semibold text-slate-700">
                      Lien (URL) de la catégorie ou collection chez {activeSupplier?.name}
                    </label>
                    <input
                      type="url"
                      value={categoryUrl}
                      onChange={(e) => setCategoryUrl(e.target.value)}
                      placeholder="https://www.sunsky-online.com/list/101234/USB-C-GaN-Chargers.htm"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md font-mono"
                    />
                  </div>
                )}

                {selectionMode === 'specific_skus' && (
                  <div className="pt-2 border-t border-slate-100 space-y-1">
                    <label className="block text-xs font-semibold text-slate-700">
                      Références SKU exactes ou SKU de combinaisons à importer (1 par ligne ou séparés par virgule)
                    </label>
                    <textarea
                      rows={3}
                      value={specificSkusText}
                      onChange={(e) => setSpecificSkusText(e.target.value)}
                      placeholder="SUN-GAN100-PRO, SUN-ANC-TW90&#10;EDA005128901A"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md font-mono"
                    />
                  </div>
                )}
              </div>

              {/* Alertes intelligentes : Catégories non matchées + Langues boutique inactives */}
              {hasSearched && (unmatchedCategories.length > 0 || missingShopLanguages.length > 0) && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                  {unmatchedCategories.length > 0 && (
                    <div className="bg-amber-50 border border-amber-200 rounded-lg p-3.5 space-y-2">
                      <div className="flex items-center gap-2 text-xs font-bold text-amber-950">
                        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                        <span>
                          {unmatchedCategories.length} catégorie(s) fournisseur non encore matchée(s)
                        </span>
                      </div>
                      <p className="text-[11px] text-amber-800">
                        Créez et associez chaque catégorie manquante directement sans quitter cet assistant :
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {unmatchedCategories.map((cat) => (
                          <button
                            key={cat}
                            type="button"
                            disabled={!canWrite || creatingCatName === cat}
                            onClick={() => handleInlineCreateAndMatchCategory(cat)}
                            className="px-2.5 py-1 text-[11px] font-semibold bg-white border border-amber-300 text-amber-900 hover:bg-amber-100 rounded-md inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <Plus className="w-3 h-3" />
                            <span>
                              {creatingCatName === cat ? 'Création…' : `Créer & associer « ${cat} »`}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {missingShopLanguages.length > 0 && (
                    <div className="bg-blue-50 border border-blue-200 rounded-lg p-3.5 space-y-2">
                      <div className="flex items-center gap-2 text-xs font-bold text-blue-950">
                        <Globe className="w-4 h-4 text-blue-700 shrink-0" />
                        <span>
                          Langues proposées par le fournisseur mais désactivées sur votre boutique
                        </span>
                      </div>
                      <p className="text-[11px] text-blue-800">
                        Activez les langues souhaitées en 1 clic pour importer et traduire automatiquement vos fiches :
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {missingShopLanguages.map((iso) => (
                          <button
                            key={iso}
                            type="button"
                            disabled={!canWrite || activatingLangIso === iso}
                            onClick={() => handleActivateShopLanguage(iso)}
                            className="px-2.5 py-1 text-[11px] font-semibold bg-white border border-blue-300 text-blue-900 hover:bg-blue-100 rounded-md inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <Plus className="w-3 h-3" />
                            <span>
                              {activatingLangIso === iso ? 'Activation…' : `Activer ${iso.toUpperCase()}`}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Détection automatique de notices/modes d'emploi et vidéos de démonstration fournisseur */}
              {hasSearched && (detectedBulkMediaItems.length > 0 || validatedBulkMedia.length > 0) && (
                <div className="bg-amber-50 border border-amber-300 rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <div className="text-xs text-amber-950">
                      <div className="font-bold">
                        {detectedBulkMediaItems.length > 0
                          ? `${detectedBulkMediaItems.length} notice(s) ou vidéo(s) de démonstration fournisseur détectée(s) à vérifier`
                          : `${validatedBulkMedia.length} notice(s)/vidéo(s) validée(s) et prêtes à être rangées en brouillon`}
                      </div>
                      <div className="text-[11px] text-amber-800 mt-0.5">
                        Les fichiers validés seront enregistrés en <strong>Brouillon</strong> (invisibles côté boutique même si les produits sont publiés en ligne).
                      </div>
                    </div>
                  </div>
                  {detectedBulkMediaItems.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setBulkDetectModalOpen(true)}
                      className="px-3.5 py-1.5 bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold rounded-md cursor-pointer shrink-0"
                    >
                      Prévisualiser &amp; vérifier ({detectedBulkMediaItems.length})
                    </button>
                  )}
                </div>
              )}

              {/* Barre d'options globales d'import + Bouton 1-clic SEO IA */}
              {hasSearched && items.length > 0 && (
                <div className="bg-white border border-slate-200 rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-4 text-xs">
                    <label className="inline-flex items-center gap-1.5 font-medium text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={autoGenerateEan13}
                        onChange={(e) => setAutoGenerateEan13(e.target.checked)}
                      />
                      <Barcode className="w-3.5 h-3.5 text-slate-500" />
                      <span>Générer EAN-13 en masse (produits &amp; variantes)</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 font-medium text-indigo-800 bg-indigo-50 border border-indigo-200 px-2 py-1 rounded cursor-pointer">
                      <input
                        type="checkbox"
                        checked={autoGenerateMpn}
                        onChange={(e) => setAutoGenerateMpn(e.target.checked)}
                      />
                      <Barcode className="w-3.5 h-3.5 text-indigo-600" />
                      <span>Générer le code MPN (produits &amp; variantes)</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 font-medium text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={autoCreateBrands}
                        onChange={(e) => setAutoCreateBrands(e.target.checked)}
                      />
                      <Tag className="w-3.5 h-3.5 text-slate-500" />
                      <span>Créer marques inconnues automatiquement</span>
                    </label>
                    <div className="inline-flex items-center gap-1.5">
                      <span className="text-slate-500">Marque par défaut :</span>
                      <select
                        value={defaultBrandId ?? ''}
                        onChange={(e) => setDefaultBrandId(e.target.value ? Number(e.target.value) : null)}
                        className="px-2 py-1 text-xs border border-slate-300 rounded-md bg-white"
                      >
                        <option value="">Aucune (sans marque)</option>
                        {(data.brands || []).map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={optimizingAi || selectedItems.length === 0}
                    onClick={handleBatchAiSeo}
                    className="px-3.5 py-2 text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    {optimizingAi ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {optimizingAi
                        ? 'Optimisation IA en cours…'
                        : `Optimiser SEO & Traductions IA en 1 clic (${selectedItems.length})`}
                    </span>
                  </button>
                </div>
              )}

              {/* Tableau de pré-visualisation */}
              {hasSearched && (
                <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                  <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-3">
                      <label className="inline-flex items-center gap-1.5 font-semibold text-slate-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={
                            items.some((i) => i.canImport) &&
                            items.filter((i) => i.canImport).every((i) => selectedSkus[i.supplierSku])
                          }
                          onChange={(e) => toggleAllEligible(e.target.checked)}
                        />
                        <span>Tout sélectionner ({selectedItems.length} / {items.length})</span>
                      </label>
                      <span className="text-slate-400">·</span>
                      <span className="text-slate-600">
                        Certificats RoHS &amp; manuels fournisseur sont importés <strong>hors ligne par défaut</strong>
                      </span>
                    </div>
                    <span className="text-[11px] text-slate-500">
                      Langues actives boutique : <strong>{activeLangCodes.join(', ').toUpperCase() || 'FR'}</strong>
                    </span>
                  </div>

                  {items.length === 0 ? (
                    <div className="p-8 text-center text-xs text-slate-500">
                      Aucun produit trouvé pour ces critères.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-200">
                      {items.map((item) => {
                        const rowBlockers = itemBlockersMap.get(item.supplierSku) || [];
                        const eligible = isItemEligible(item);
                        const checked = Boolean(selectedSkus[item.supplierSku] && eligible);
                        return (
                          <div
                            key={item.supplierSku}
                            className={`p-4 flex flex-col lg:flex-row gap-4 ${
                              !eligible ? 'bg-red-100/70 border-l-4 border-red-500' : checked ? 'bg-white' : 'bg-slate-50/50'
                            }`}
                          >
                            {/* Checkbox + Image */}
                            <div className="flex items-start gap-3 shrink-0">
                              <input
                                type="checkbox"
                                disabled={!eligible}
                                checked={checked}
                                onChange={(e) =>
                                  setSelectedSkus((prev) => ({ ...prev, [item.supplierSku]: e.target.checked }))
                                }
                                className="mt-1"
                              />
                              <img
                                src={item.imageUrl}
                                alt={item.name}
                                className="w-16 h-16 rounded-md object-cover border border-slate-200 bg-slate-100 shrink-0"
                              />
                            </div>

                            {/* Infos principales + Matching */}
                            <div className="flex-1 min-w-0 space-y-2">
                              <div className="flex flex-wrap items-start justify-between gap-2">
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-mono text-[11px] font-bold text-slate-700 bg-slate-100 px-1.5 py-0.5 rounded">
                                      Boutique : {item.sku}
                                    </span>
                                    {item.supplierSku && item.supplierSku !== item.sku && (
                                      <span className="font-mono text-[10px] text-slate-500 bg-slate-50 border border-slate-200 px-1.5 py-0.5 rounded">
                                        SKU Fourn. : {item.supplierSku}
                                      </span>
                                    )}
                                    {item.mpn && (
                                      <span className="font-mono text-[10px] text-slate-500">MPN: {item.mpn}</span>
                                    )}
                                    {item.supplierEan13 && (
                                      <span className="font-mono text-[10px] text-slate-400">EAN Fourn.: {item.supplierEan13}</span>
                                    )}
                                    {item.seoOptimized ? (
                                      <span className="text-[11px] font-semibold text-emerald-700 inline-flex items-center gap-1">
                                        <Sparkles className="w-3 h-3" /> SEO IA OK ({item.qualityScore}/100)
                                      </span>
                                    ) : (
                                      <span className="text-[11px] text-slate-500">
                                        Score qualité : {item.qualityScore}/100
                                      </span>
                                    )}
                                  </div>
                                  <input
                                    type="text"
                                    value={item.name}
                                    onChange={(e) => updateItemField(item.supplierSku, { name: e.target.value })}
                                    className="mt-1 w-full text-xs font-bold text-slate-900 bg-transparent border-b border-transparent hover:border-slate-300 focus:border-blue-600 focus:outline-none py-0.5"
                                  />
                                </div>

                                {/* Prix & Marge */}
                                <div className="text-right shrink-0">
                                  <div className="text-sm font-bold text-slate-900 font-mono tabular-nums">
                                    {formatEur(item.salePriceTtc)} TTC
                                  </div>
                                  <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                                    Achat {formatDualEurUsd(item.purchasePriceHt, data.currencies)} HT · Port{' '}
                                    {formatEur(item.supplierShippingCostHt)}
                                  </div>
                                  <div className="text-[11px] font-semibold text-emerald-700 font-mono tabular-nums">
                                    Marge : +{formatEur(item.marginAmount)} ({item.marginPercent.toFixed(1)}%)
                                    {item.freeShipping ? ' · Livraison offerte incluse' : ''}
                                  </div>
                                </div>
                              </div>

                              {/* Blocage anti-doublon / blacklist */}
                              {!eligible && (
                                <div className="px-3 py-1.5 bg-red-100 border border-red-300 rounded text-xs text-red-900 flex items-start gap-2">
                                  <Ban className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                                  <span>
                                    <strong>Import bloqué (même en brouillon) :</strong> {rowBlockers.join(' · ')}
                                  </span>
                                </div>
                              )}

                              {/* Selecteurs Catégorie / Garantie / État / Stock / Transporteur DDP */}
                              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2 text-[11px]">
                                <div>
                                  <span className="text-slate-500 block">
                                    Catégorie boutique ({item.supplierCategory})
                                  </span>
                                  <select
                                    value={item.mappedCategoryId ?? ''}
                                    onChange={(e) =>
                                      updateItemField(item.supplierSku, {
                                        mappedCategoryId: e.target.value ? Number(e.target.value) : null,
                                      })
                                    }
                                    className={`w-full mt-0.5 px-2 py-1 border rounded bg-white ${
                                      !item.mappedCategoryId ? 'border-amber-400 bg-amber-50' : 'border-slate-300'
                                    }`}
                                  >
                                    <option value="">-- Non associée --</option>
                                    {(data.categories || []).map((c) => (
                                      <option key={c.id} value={c.id}>
                                        {c.name}
                                      </option>
                                    ))}
                                  </select>
                                </div>

                                <div>
                                  <span className="text-slate-500 block">Garantie</span>
                                  <select
                                    value={item.warrantyId ?? ''}
                                    onChange={(e) =>
                                      updateItemField(item.supplierSku, {
                                        warrantyId: e.target.value ? Number(e.target.value) : null,
                                      })
                                    }
                                    className="w-full mt-0.5 px-2 py-1 border border-slate-300 rounded bg-white"
                                  >
                                    <option value="">Par défaut</option>
                                    {(data.productWarranties || []).map((w) => (
                                      <option key={w.id} value={w.id}>
                                        {w.name}
                                      </option>
                                    ))}
                                  </select>
                                </div>

                                <div>
                                  <span className="text-slate-500 block">État produit</span>
                                  <select
                                    value={item.conditionId ?? ''}
                                    onChange={(e) =>
                                      updateItemField(item.supplierSku, {
                                        conditionId: e.target.value ? Number(e.target.value) : null,
                                      })
                                    }
                                    className="w-full mt-0.5 px-2 py-1 border border-slate-300 rounded bg-white"
                                  >
                                    <option value="">Par défaut</option>
                                    {(data.productConditions || []).map((c) => (
                                      <option key={c.id} value={c.id}>
                                        {c.name}
                                      </option>
                                    ))}
                                  </select>
                                </div>

                                <div className="bg-slate-50 border border-slate-200 rounded px-2 py-1">
                                  <div className="flex items-center gap-1 font-semibold text-slate-700">
                                    <Truck className="w-3 h-3 text-blue-700 shrink-0" />
                                    <span className="truncate">{item.recommendedCarrier.name}</span>
                                  </div>
                                  <div className="text-[10px] text-slate-500">
                                    {item.recommendedCarrier.daysMin}–{item.recommendedCarrier.daysMax}j ·{' '}
                                    {item.weightKg}kg ({item.lengthCm}×{item.widthCm}×{item.heightCm}cm) · Stock virtuel :{' '}
                                    <strong>{item.virtualStock}</strong>
                                  </div>
                                </div>
                              </div>

                              {/* Déclinaisons + Documents RoHS/Manuels hors ligne */}
                              <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600 pt-1">
                                {item.variants.length > 0 && (
                                  <span className="inline-flex items-center gap-1 text-slate-700">
                                    <Package className="w-3.5 h-3.5 text-slate-400" />
                                    <strong>{item.variants.length} déclinaison(s)</strong> :{' '}
                                    {item.variants
                                      .map((v) => `${v.label}${v.inStock ? '' : ' (rupture → 0)'}`)
                                      .join(', ')}
                                  </span>
                                )}
                                {item.supplierDocs.length > 0 && (
                                  <span className="inline-flex items-center gap-1 text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded">
                                    <FileText className="w-3 h-3" />
                                    {item.supplierDocs.length} doc(s) ({item.supplierDocs.map((d) => d.docType.toUpperCase()).join(' + ')}) —{' '}
                                    <strong>Hors ligne par défaut</strong>
                                  </span>
                                )}
                                {item.matchedRuleName && (
                                  <span className="inline-flex items-center gap-1 text-blue-700">
                                    <ShieldCheck className="w-3 h-3" />
                                    Règle : {item.matchedRuleName}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer actions */}
        <div className="px-6 py-3.5 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="text-xs text-slate-500">
            {selectedItems.length > 0 ? (
              <span>
                <strong>{selectedItems.length}</strong> produit(s) prêt(s) à importer · Contrôle anti-doublon actif sur SKU parents et déclinaisons
              </span>
            ) : (
              <span>Pré-chargez un lot depuis l’API fournisseur pour vérifier prix, stocks, catégories et SEO.</span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 rounded-md cursor-pointer"
            >
              Fermer
            </button>
            <button
              type="button"
              disabled={!canWrite || importing || selectedItems.length === 0}
              onClick={() => handleBulkImport('draft')}
              className="px-4 py-2 text-xs font-semibold border border-blue-300 bg-blue-50 hover:bg-blue-100 text-blue-900 rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{importing ? 'Import…' : `Importer en Brouillon (${selectedItems.length})`}</span>
            </button>
            <button
              type="button"
              disabled={!canWrite || importing || selectedItems.length === 0}
              onClick={() => handleBulkImport('online')}
              className="px-4 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{importing ? 'Import…' : `Publier en ligne (${selectedItems.length})`}</span>
            </button>
          </div>
        </div>
      </div>

      <SupplierMediaDetectionModal
        open={bulkDetectModalOpen}
        productName={activeSupplier ? `Import en masse — ${activeSupplier.name}` : 'Import en masse'}
        items={detectedBulkMediaItems}
        onClose={() => setBulkDetectModalOpen(false)}
        onConfirmItem={(item) => {
          const entry = bulkDetectedEntries.find((e) => e.item.id === item.id);
          if (entry) {
            setValidatedBulkMedia((prev) => [...prev, entry]);
          }
          setDismissedBulkMediaUrls((prev) => [...prev, item.url]);
          onToast(
            `${item.kind === 'manual' ? 'Mode d’emploi' : 'Vidéo démo'} validé : sera classé en brouillon lors de l’import.`
          );
        }}
        onIgnoreItem={(item) => setDismissedBulkMediaUrls((prev) => [...prev, item.url])}
      />
    </div>
  );
};
