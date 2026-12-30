import React, { useEffect, useMemo, useState } from 'react';
import { RichHtmlEditor } from './RichHtmlEditor.tsx';
import {
  GOOGLE_PRODUCT_TITLE_MAX,
  PRESTASHOP_PRODUCT_TITLE_MAX,
  SeoCounterBadge,
  getSeoInputClasses,
} from './SeoLengthField.tsx';
import {
  FileEdit,
  Search,
  Package,
  Globe,
  ExternalLink,
  Film,
  BookOpen,
  Sparkles,
  CheckCircle2,
  Edit3,
  Trash2,
  UploadCloud,
  Loader2,
  Filter,
  Save,
  X,
  Image as ImageIcon,
  Layers,
  Building2,
  ArrowUp,
  ArrowDown,
  ArrowUpDown,
  SlidersHorizontal,
  RotateCcw,
  AlertTriangle,
  Calendar,
} from 'lucide-react';
import { AdminPaginationBar } from './AdminPaginationBar.tsx';
import { ListColumnsConfigModal } from './ListColumnsConfigModal.tsx';
import { SortableTh, useTableSort } from './SortableTableHeader.tsx';
import { resolveListColumns } from '../lib/listColumns.ts';
import type {
  AiVideoProject,
  BootstrapData,
  ExternalScrapeDraft,
  Product,
  ProductManual,
  Supplier,
  SupplierImportDraft,
} from '../types/erp.ts';
import { formatEur } from '../types/erp.ts';
import { apiFetch } from '../lib/api.ts';
import { getActiveDropshipSuppliers } from '../lib/activeSuppliers.ts';
import type { DeleteRequest } from './ConfirmDeleteModal.tsx';
import { SupplierImportWorkbench } from './SupplierImportWorkbench.tsx';
import { ManualStudioModal } from './ManualStudioModal.tsx';
import {
  detectSupplierManualsAndVideos,
  type DetectedSupplierMediaItem,
} from '../lib/supplierMediaDetector.ts';
import { SupplierMediaDetectionModal } from './SupplierMediaDetectionModal.tsx';
import { HighlightText, matchesSearchTokens, getMatchedSnippet } from './HighlightText.tsx';
import { ProductIdentifiersStack } from './ProductIdentifiersStack.tsx';

type DraftSourceFilter =
  | 'all'
  | 'supplier_api'
  | 'supplier_product'
  | 'external_scrape'
  | 'manual_product'
  | 'ai_video'
  | 'manual_pdf';

interface Props {
  data: BootstrapData;
  initialWorkbench?: { supplier: Supplier; draft: SupplierImportDraft | null } | null;
  onClearInitialWorkbench?: () => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  requestDelete: (req: DeleteRequest) => void;
  canWrite: boolean;
  canDelete: boolean;
  onEditProduct: (productId: number) => void;
  onOpenVideoProject: (projectId: number) => void;
}

export const CentralDraftsView: React.FC<Props> = ({
  data,
  initialWorkbench,
  onClearInitialWorkbench,
  onRefresh,
  onToast,
  requestDelete,
  canWrite,
  canDelete,
  onEditProduct,
  onOpenVideoProject,
}) => {
  const [sourceFilter, setSourceFilter] = useState<DraftSourceFilter>('all');
  const [supplierFilter, setSupplierFilter] = useState<string>('all');
  const [externalSiteFilter, setExternalSiteFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [completenessFilter, setCompletenessFilter] = useState<
    'all' | 'ready' | 'missing_photo' | 'missing_ean' | 'missing_price' | 'missing_category' | 'unlinked_media'
  >('all');
  const [dateFilter, setDateFilter] = useState<'all' | 'today' | '7d' | '30d'>('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [showColumnsModal, setShowColumnsModal] = useState(false);
  const [selectedUids, setSelectedUids] = useState<string[]>([]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  // Studio Pré-Import fournisseur ouvert depuis la centrale
  const [workbench, setWorkbench] = useState<{
    supplier: Supplier;
    draft: SupplierImportDraft | null;
  } | null>(null);

  // Modale d'édition rapide pour un brouillon Scraping site externe
  const [editingExtDraft, setEditingExtDraft] = useState<ExternalScrapeDraft | null>(null);
  const [savingExtDraft, setSavingExtDraft] = useState(false);
  const [dismissedExtMediaUrls, setDismissedExtMediaUrls] = useState<string[]>([]);
  const [extDetectModalOpen, setExtDetectModalOpen] = useState(false);

  // Modale Studio Notices & Manuels
  const [manualModal, setManualModal] = useState<ProductManual | null>(null);

  const detectedExtMedia = useMemo(() => {
    if (!editingExtDraft) return [];
    return detectSupplierManualsAndVideos({
      images: (editingExtDraft.images || []).map((url, idx) => ({
        id: `ext-img-${idx}`,
        url,
        metaTitle: editingExtDraft.name,
      })),
      alreadyHandledUrls: dismissedExtMediaUrls,
    });
  }, [editingExtDraft, dismissedExtMediaUrls]);

  const handleConfirmDetectedExtMedia = async (item: DetectedSupplierMediaItem) => {
    if (!editingExtDraft) return;
    try {
      if (item.kind === 'manual') {
        await apiFetch('/api/manuals', {
          method: 'POST',
          body: JSON.stringify({
            productId: null,
            title: item.title || `Mode d’emploi — ${editingExtDraft.name}`,
            status: 'en_preparation',
            isActive: false,
            sourceImages: item.previewType === 'image' ? [item.url] : [],
            translations: {
              fr: {
                title: item.title || `Mode d’emploi — ${editingExtDraft.name}`,
                summary: `Notice détectée sur ${editingExtDraft.siteDomain} pour « ${editingExtDraft.name} » (${editingExtDraft.sku}).`,
                sections: [{ title: 'Source détectée', content: item.url }],
              },
            },
          }),
        });
        setEditingExtDraft((prev) =>
          prev ? { ...prev, images: prev.images.filter((u) => u !== item.url) } : prev
        );
        setDismissedExtMediaUrls((prev) => [...prev, item.url]);
        await onRefresh();
        onToast('Notice déplacée en Mode d’emploi (Brouillon) — invisible côté boutique.');
      } else {
        await apiFetch('/api/video-studio/projects', {
          method: 'POST',
          body: JSON.stringify({
            title: item.title || `Vidéo démo — ${editingExtDraft.name}`,
            productId: null,
            productSku: editingExtDraft.sku,
            platform: 'storefront',
            aspectRatio: '16:9',
            durationSec: 15,
            status: 'draft',
            renderedVideoUrl: item.url,
            thumbnailUrl: editingExtDraft.images?.[0] || '',
            scenes: [
              {
                id: 'ext-demo-1',
                order: 1,
                title: item.title || 'Démonstration produit',
                caption: `Vidéo détectée sur ${editingExtDraft.siteDomain}`,
                durationSec: 15,
                mediaUrl: editingExtDraft.images?.[0] || '',
              },
            ],
          }),
        });
        setEditingExtDraft((prev) =>
          prev ? { ...prev, images: prev.images.filter((u) => u !== item.url) } : prev
        );
        setDismissedExtMediaUrls((prev) => [...prev, item.url]);
        await onRefresh();
        onToast('Vidéo de démonstration déplacée en Vidéo (Brouillon) — invisible côté boutique.');
      }
    } catch (err: any) {
      onToast(err?.message || 'Erreur lors du classement en brouillon.', 'error');
    }
  };

  useEffect(() => {
    if (!initialWorkbench) return;
    setWorkbench(initialWorkbench);
    onClearInitialWorkbench?.();
  }, [initialWorkbench, onClearInitialWorkbench]);

  // 1. Sources de brouillons
  const importDrafts = useMemo(
    () => (data.importDrafts || []).filter((d) => d.status === 'draft'),
    [data.importDrafts]
  );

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

  const externalScrapeDrafts = useMemo(
    () => (data.externalScrapeDrafts || []).filter((d) => d.status === 'draft'),
    [data.externalScrapeDrafts]
  );

  const videoDrafts = useMemo(
    () => (data.aiVideoProjects || []).filter((v) => v.status === 'draft'),
    [data.aiVideoProjects]
  );

  const manualPdfDrafts = useMemo(
    () => (data.productManuals || []).filter((m) => m.status === 'en_preparation' || !m.isActive),
    [data.productManuals]
  );

  const totalDrafts =
    importDrafts.length +
    supplierDraftProducts.length +
    externalScrapeDrafts.length +
    manualDraftProducts.length +
    videoDrafts.length +
    manualPdfDrafts.length;

  const uniqueExternalDomains = useMemo(() => {
    const s = new Set<string>();
    externalScrapeDrafts.forEach((d) => {
      if (d.siteDomain) s.add(d.siteDomain);
    });
    return Array.from(s).sort();
  }, [externalScrapeDrafts]);

  const categoryMap = useMemo(() => new Map(data.categories.map((c) => [c.id, c])), [data.categories]);

  // Liste unifiée filtrée
  type UnifiedDraftRow = {
    uid: string;
    kind: Exclude<DraftSourceFilter, 'all'>;
    badgeLabel: string;
    badgeClass: string;
    title: string;
    subtitle: string;
    meta: string;
    thumb?: string;
    sku?: string;
    supplierSku?: string;
    ean13?: string;
    supplierEan13?: string;
    mpn?: string;
    supplierMpn?: string;
    brandName?: string;
    supplierId?: number | null;
    supplierName?: string;
    siteDomain?: string;
    categoryId?: number | null;
    categoryLabel?: string;
    purchaseHt?: number | null;
    saleTtc?: number | null;
    marginPercent?: number | null;
    photosCount: number;
    variantsCount: number;
    linkedProductId?: number | null;
    linkedProductName?: string;
    linkedProductSku?: string;
    missingFlags: string[];
    updatedAt: string;
    rawImportDraft?: SupplierImportDraft;
    rawProduct?: Product;
    rawExternalDraft?: ExternalScrapeDraft;
    rawVideo?: AiVideoProject;
    rawManual?: ProductManual;
  };

  const unifiedRows = useMemo<UnifiedDraftRow[]>(() => {
    const rows: UnifiedDraftRow[] = [];

    for (const d of importDrafts) {
      const sup = data.suppliers.find((s) => s.id === d.supplierId);
      const isClipper = Boolean(d.payload?.sourceUrl || d.payload?.clipUrl);
      const pHt = Number(d.payload?.purchasePriceHt || 0);
      const pvTtc = Number(d.payload?.salePriceTtc || 0);
      const imgs = Array.isArray(d.payload?.images) ? d.payload.images : [];
      const catId = d.payload?.categoryId ? Number(d.payload.categoryId) : null;
      const catObj = catId ? categoryMap.get(catId) : null;
      const storeSku = String(d.payload?.sku || '');
      const supSku = String(d.payload?.realSupplierSku || d.supplierSku || '');
      const ean = String(d.payload?.ean13 || '');
      const supEan = String(d.payload?.supplierEan13 || '');
      const storeMpn = String(d.payload?.mpn || d.payload?.manufacturerCode || '');
      const supMpn = String(d.payload?.supplierMpn || '');
      const brandIdVal = d.payload?.brandId ? Number(d.payload.brandId) : null;
      const brandNameVal =
        String(d.payload?.brandName || '') ||
        (brandIdVal ? (data.brands || []).find((b) => b.id === brandIdVal)?.name || '' : '');
      const missingFlags: string[] = [];
      if (imgs.length === 0) missingFlags.push('Sans photo');
      if (!ean) missingFlags.push('Sans EAN');
      if (pvTtc <= 0) missingFlags.push('Prix = 0');
      if (!catId) missingFlags.push('Sans catégorie');
      rows.push({
        uid: `import-${d.id}`,
        kind: 'supplier_api',
        badgeLabel: isClipper ? 'Site fournisseur (Clipper)' : 'API Fournisseur (Pré-import)',
        badgeClass: 'bg-amber-100 text-amber-800 border-amber-200',
        title: d.title || supSku || storeSku || `Pré-import #${d.id}`,
        subtitle: `Fournisseur : ${sup?.name || `#${d.supplierId}`} · SKU : ${storeSku || supSku || '—'}`,
        meta: `Achat HT : ${formatEur(pHt)} · PV TTC : ${formatEur(pvTtc)}`,
        thumb: imgs[0]?.url || (typeof imgs[0] === 'string' ? imgs[0] : undefined),
        sku: storeSku,
        supplierSku: supSku,
        ean13: ean,
        supplierEan13: supEan,
        mpn: storeMpn,
        supplierMpn: supMpn,
        brandName: brandNameVal,
        supplierId: d.supplierId,
        supplierName: sup?.name || `#${d.supplierId}`,
        categoryId: catId,
        categoryLabel: catObj?.name || '',
        purchaseHt: pHt,
        saleTtc: pvTtc,
        marginPercent: pHt > 0 && pvTtc > 0 ? ((pvTtc / 1.2 - pHt) / (pvTtc / 1.2)) * 100 : null,
        photosCount: imgs.length,
        variantsCount: Array.isArray(d.payload?.variants) ? d.payload.variants.length : 0,
        missingFlags,
        updatedAt: d.updatedAt || d.createdAt,
        rawImportDraft: d,
      });
    }

    for (const p of supplierDraftProducts) {
      const supId = p.defaultSupplierId || p.supplierLinks?.[0]?.supplierId || null;
      const sup = supId ? data.suppliers.find((s) => s.id === supId) : null;
      const cover = p.images.find((i) => i.isCover)?.url || p.images[0]?.url;
      const catObj = p.categoryId ? categoryMap.get(p.categoryId) : null;
      const brandObj = p.brandId ? (data.brands || []).find((b) => b.id === p.brandId) : null;
      const missingFlags: string[] = [];
      if (p.images.length === 0) missingFlags.push('Sans photo');
      if (!p.ean13) missingFlags.push('Sans EAN');
      if (p.salePriceTtc <= 0) missingFlags.push('Prix = 0');
      if (!p.categoryId) missingFlags.push('Sans catégorie');
      rows.push({
        uid: `prod-sup-${p.id}`,
        kind: 'supplier_product',
        badgeLabel: 'Produit Fournisseur (Brouillon)',
        badgeClass: 'bg-blue-100 text-blue-800 border-blue-200',
        title: p.name,
        subtitle: `Fournisseur : ${sup?.name || 'Fournisseur'} · SKU : ${p.sku}`,
        meta: `PV TTC : ${formatEur(p.salePriceTtc)} · Marge : ${p.marginPercent.toFixed(1)}% · ${p.variants?.length || 0} décl.`,
        thumb: cover,
        sku: p.sku,
        supplierSku: p.supplierSku || p.supplierLinks?.[0]?.supplierSku || '',
        ean13: p.ean13,
        supplierEan13: p.supplierEan13 || '',
        mpn: p.manufacturerCode || '',
        supplierMpn: p.supplierMpn || '',
        brandName: brandObj?.name || '',
        supplierId: supId,
        supplierName: sup?.name || 'Fournisseur',
        categoryId: p.categoryId,
        categoryLabel: catObj?.name || '',
        purchaseHt: p.purchasePriceHt,
        saleTtc: p.salePriceTtc,
        marginPercent: p.marginPercent,
        photosCount: p.images.length,
        variantsCount: p.variants?.length || 0,
        missingFlags,
        updatedAt: String((p as any).updatedAt || (p as any).createdAt || ''),
        rawProduct: p,
      });
    }

    for (const ext of externalScrapeDrafts) {
      const catObj = ext.categoryId ? categoryMap.get(ext.categoryId) : null;
      const extAny = ext as any;
      const missingFlags: string[] = [];
      if (!ext.images || ext.images.length === 0) missingFlags.push('Sans photo');
      if (!ext.ean13) missingFlags.push('Sans EAN');
      if (ext.salePriceTtc <= 0) missingFlags.push('Prix = 0');
      if (!ext.categoryId) missingFlags.push('Sans catégorie');
      rows.push({
        uid: `ext-${ext.id}`,
        kind: 'external_scrape',
        badgeLabel: 'Scraping site externe',
        badgeClass: 'bg-cyan-100 text-cyan-800 border-cyan-200',
        title: ext.name,
        subtitle: `Site externe : ${ext.siteName || ext.siteDomain} (${ext.siteDomain}) · SKU : ${ext.sku}`,
        meta: `Scrapé : ${formatEur(ext.priceTtcScraped)} TTC → PV : ${formatEur(ext.salePriceTtc)} TTC · ${ext.images?.length || 0} photo(s) · ${ext.variants?.length || 0} décl.`,
        thumb: ext.images?.[0],
        sku: ext.sku,
        supplierSku: String(extAny.supplierSku || ''),
        ean13: ext.ean13 || '',
        supplierEan13: String(extAny.supplierEan13 || ''),
        mpn: String(extAny.manufacturerCode || extAny.mpn || ''),
        supplierMpn: String(extAny.supplierMpn || ''),
        brandName: ext.brandName || '',
        siteDomain: ext.siteDomain,
        supplierName: ext.siteName || ext.siteDomain,
        categoryId: ext.categoryId,
        categoryLabel: catObj?.name || '',
        purchaseHt: ext.priceTtcScraped,
        saleTtc: ext.salePriceTtc,
        photosCount: ext.images?.length || 0,
        variantsCount: ext.variants?.length || 0,
        missingFlags,
        updatedAt: ext.updatedAt || ext.createdAt,
        rawExternalDraft: ext,
      });
    }

    for (const p of manualDraftProducts) {
      const cover = p.images.find((i) => i.isCover)?.url || p.images[0]?.url;
      const catObj = p.categoryId ? categoryMap.get(p.categoryId) : null;
      const brandObj = p.brandId ? (data.brands || []).find((b) => b.id === p.brandId) : null;
      const missingFlags: string[] = [];
      if (p.images.length === 0) missingFlags.push('Sans photo');
      if (!p.ean13) missingFlags.push('Sans EAN');
      if (p.salePriceTtc <= 0) missingFlags.push('Prix = 0');
      if (!p.categoryId) missingFlags.push('Sans catégorie');
      rows.push({
        uid: `prod-man-${p.id}`,
        kind: 'manual_product',
        badgeLabel: 'Création manuelle',
        badgeClass: 'bg-slate-200 text-slate-800 border-slate-300',
        title: p.name,
        subtitle: `SKU : ${p.sku}${p.ean13 ? ` · EAN : ${p.ean13}` : ''}`,
        meta: `PV TTC : ${formatEur(p.salePriceTtc)} · Stock interne : ${p.internalStock}`,
        thumb: cover,
        sku: p.sku,
        supplierSku: p.supplierSku || '',
        ean13: p.ean13,
        supplierEan13: p.supplierEan13 || '',
        mpn: p.manufacturerCode || '',
        supplierMpn: p.supplierMpn || '',
        brandName: brandObj?.name || '',
        supplierName: 'Manuel interne',
        categoryId: p.categoryId,
        categoryLabel: catObj?.name || '',
        purchaseHt: p.purchasePriceHt,
        saleTtc: p.salePriceTtc,
        marginPercent: p.marginPercent,
        photosCount: p.images.length,
        variantsCount: p.variants?.length || 0,
        missingFlags,
        updatedAt: String((p as any).updatedAt || (p as any).createdAt || ''),
        rawProduct: p,
      });
    }

    for (const v of videoDrafts) {
      const linkedProd = v.productId ? data.products.find((p) => p.id === v.productId) : null;
      const missingFlags: string[] = [];
      if (!linkedProd) missingFlags.push('Sans produit associé');
      rows.push({
        uid: `video-${v.id}`,
        kind: 'ai_video',
        badgeLabel: 'Brouillon Vidéo',
        badgeClass: 'bg-violet-100 text-violet-800 border-violet-200',
        title: v.title,
        subtitle: `Plateforme : ${v.platform.toUpperCase()} (${v.aspectRatio}) · ${v.durationSec}s${linkedProd ? ` · Produit : ${linkedProd.name} (${linkedProd.sku})` : ''}`,
        meta: `${v.scenes?.length || 0} scène(s) · Hook : ${(v.hookText || '—').slice(0, 60)}`,
        thumb: v.thumbnailUrl || linkedProd?.images?.[0]?.url || undefined,
        sku: v.productSku || linkedProd?.sku || '',
        supplierSku: linkedProd?.supplierSku || linkedProd?.supplierLinks?.[0]?.supplierSku || '',
        ean13: linkedProd?.ean13 || '',
        supplierEan13: linkedProd?.supplierEan13 || '',
        mpn: linkedProd?.manufacturerCode || '',
        supplierMpn: linkedProd?.supplierMpn || '',
        supplierName: `${v.platform.toUpperCase()} (${v.aspectRatio})`,
        photosCount: v.scenes?.length || 0,
        variantsCount: 0,
        linkedProductId: linkedProd?.id ?? null,
        linkedProductName: linkedProd?.name || '',
        linkedProductSku: linkedProd?.sku || '',
        missingFlags,
        updatedAt: v.updatedAt || v.createdAt,
        rawVideo: v,
      });
    }

    for (const m of manualPdfDrafts) {
      const linkedProd = m.productId ? data.products.find((p) => p.id === m.productId) : null;
      const langs = Object.keys(m.translations || {});
      const missingFlags: string[] = [];
      if (!linkedProd) missingFlags.push('Sans produit associé');
      rows.push({
        uid: `manual-${m.id}`,
        kind: 'manual_pdf',
        badgeLabel: 'Mode d’emploi (Brouillon)',
        badgeClass: 'bg-indigo-100 text-indigo-800 border-indigo-200',
        title: m.title,
        subtitle: linkedProd
          ? `Produit associé : ${linkedProd.name} (${linkedProd.sku})`
          : 'Ce mode d’emploi n’est associé à aucun produit',
        meta: `Langues : ${langs.length ? langs.map((l) => l.toUpperCase()).join(', ') : 'FR'} · ${m.schematized ? 'Schématisé' : 'Standard'}`,
        thumb: m.sourceImages?.[0] || linkedProd?.images?.[0]?.url || undefined,
        sku: linkedProd?.sku || '',
        supplierSku: linkedProd?.supplierSku || linkedProd?.supplierLinks?.[0]?.supplierSku || '',
        ean13: linkedProd?.ean13 || '',
        supplierEan13: linkedProd?.supplierEan13 || '',
        mpn: linkedProd?.manufacturerCode || '',
        supplierMpn: linkedProd?.supplierMpn || '',
        supplierName: langs.length ? langs.map((l) => l.toUpperCase()).join(', ') : 'FR',
        photosCount: m.sourceImages?.length || 0,
        variantsCount: 0,
        linkedProductId: linkedProd?.id ?? null,
        linkedProductName: linkedProd?.name || '',
        linkedProductSku: linkedProd?.sku || '',
        missingFlags,
        updatedAt: m.updatedAt || m.createdAt,
        rawManual: m,
      });
    }

    const q = search.trim();
    const nowMs = Date.now();
    return rows.filter((r) => {
      if (sourceFilter !== 'all' && r.kind !== sourceFilter) return false;
      if (supplierFilter !== 'all' && r.supplierId !== Number(supplierFilter)) return false;
      if (externalSiteFilter !== 'all' && r.siteDomain !== externalSiteFilter) return false;
      if (categoryFilter === 'none') {
        if (r.categoryId) return false;
      } else if (categoryFilter !== 'all') {
        if (String(r.categoryId || '') !== categoryFilter) return false;
      }
      if (completenessFilter === 'ready' && r.missingFlags.length > 0) return false;
      if (completenessFilter === 'missing_photo' && !r.missingFlags.includes('Sans photo')) return false;
      if (completenessFilter === 'missing_ean' && !r.missingFlags.includes('Sans EAN')) return false;
      if (completenessFilter === 'missing_price' && !r.missingFlags.includes('Prix = 0')) return false;
      if (completenessFilter === 'missing_category' && !r.missingFlags.includes('Sans catégorie')) return false;
      if (completenessFilter === 'unlinked_media' && !r.missingFlags.includes('Sans produit associé')) return false;

      if (dateFilter !== 'all') {
        const dtMs = new Date(r.updatedAt || 0).getTime();
        if (!Number.isFinite(dtMs) || dtMs <= 0) return false;
        const maxAgeMs =
          dateFilter === 'today' ? 86400000 : dateFilter === '7d' ? 7 * 86400000 : 30 * 86400000;
        if (nowMs - dtMs > maxAgeMs) return false;
      }

      if (!q) return true;
      const impVariants = Array.isArray(r.rawImportDraft?.payload?.variants)
        ? (r.rawImportDraft!.payload!.variants as any[])
            .map((v) => `${v?.sku || ''} ${v?.ean13 || ''} ${v?.mpn || ''} ${v?.supplierSku || ''} ${v?.supplierEan13 || ''} ${v?.supplierMpn || ''} ${v?.label || ''}`)
            .join(' ')
        : '';
      const prodExtras = r.rawProduct
        ? [
            ...(r.rawProduct.supplierLinks || []).map((l) => l.supplierSku || ''),
            ...(r.rawProduct.variants || []).map(
              (v) => `${v.label || ''} ${v.sku || ''} ${v.ean13 || ''} ${v.manufacturerCode || ''} ${v.supplierSku || ''} ${v.supplierEan13 || ''} ${v.supplierMpn || ''}`
            ),
            (r.rawProduct.shortDescription || '').replace(/<[^>]+>/g, ' '),
            (r.rawProduct.description || '').replace(/<[^>]+>/g, ' '),
          ].join(' ')
        : '';
      const extExtras = r.rawExternalDraft
        ? [
            ...(r.rawExternalDraft.variants || []).map((v: any) => `${v?.sku || ''} ${v?.ean13 || ''} ${v?.mpn || ''} ${v?.supplierSku || ''} ${v?.label || ''}`),
            (r.rawExternalDraft.description || '').replace(/<[^>]+>/g, ' '),
          ].join(' ')
        : '';
      const hay = [
        r.title,
        r.subtitle,
        r.meta,
        r.badgeLabel,
        r.sku || '',
        r.supplierSku || '',
        r.ean13 || '',
        r.supplierEan13 || '',
        r.mpn || '',
        r.supplierMpn || '',
        r.brandName || '',
        r.supplierName || '',
        r.siteDomain || '',
        r.categoryLabel || '',
        r.linkedProductName || '',
        r.linkedProductSku || '',
        impVariants,
        prodExtras,
        extExtras,
      ].join(' ');
      return matchesSearchTokens(hay, q);
    });
  }, [
    importDrafts,
    supplierDraftProducts,
    externalScrapeDrafts,
    manualDraftProducts,
    videoDrafts,
    manualPdfDrafts,
    data.suppliers,
    data.products,
    data.brands,
    categoryMap,
    sourceFilter,
    supplierFilter,
    externalSiteFilter,
    categoryFilter,
    completenessFilter,
    dateFilter,
    search,
  ]);

  const {
    sort: draftSort,
    toggleSort: toggleDraftSort,
    sortedItems: sortedDraftRows,
  } = useTableSort(
    unifiedRows,
    useMemo(
      () => ({
        draft_item: (r: UnifiedDraftRow) => r.title,
        source_type: (r: UnifiedDraftRow) => r.badgeLabel,
        supplier_site: (r: UnifiedDraftRow) => r.supplierName || '',
        category_brand: (r: UnifiedDraftRow) => r.categoryLabel || r.linkedProductName || '',
        pricing_meta: (r: UnifiedDraftRow) => r.saleTtc ?? -1,
        completeness: (r: UnifiedDraftRow) => r.missingFlags.length,
        updated_at: (r: UnifiedDraftRow) => new Date(r.updatedAt || 0).getTime(),
      }),
      []
    ),
    { key: 'updated_at', dir: 'desc' }
  );

  useEffect(() => {
    setPage(1);
  }, [sourceFilter, supplierFilter, externalSiteFilter, categoryFilter, completenessFilter, dateFilter, search]);

  const paginatedRows = useMemo(() => {
    const start = (page - 1) * pageSize;
    return sortedDraftRows.slice(start, start + pageSize);
  }, [sortedDraftRows, page, pageSize]);

  const activeDraftCols = useMemo(
    () => resolveListColumns('drafts', data.company?.adminUiConfig?.listColumnsConfig).filter((c) => c.visible),
    [data.company?.adminUiConfig?.listColumnsConfig]
  );

  const hasActiveFilters =
    sourceFilter !== 'all' ||
    supplierFilter !== 'all' ||
    externalSiteFilter !== 'all' ||
    categoryFilter !== 'all' ||
    completenessFilter !== 'all' ||
    dateFilter !== 'all' ||
    search.trim().length > 0;

  const resetFilters = () => {
    setSourceFilter('all');
    setSupplierFilter('all');
    setExternalSiteFilter('all');
    setCategoryFilter('all');
    setCompletenessFilter('all');
    setDateFilter('all');
    setSearch('');
  };

  const openDraftRow = (row: UnifiedDraftRow) => {
    if (row.rawImportDraft) {
      const sup = data.suppliers.find((s) => s.id === row.rawImportDraft!.supplierId);
      if (!sup) {
        onToast('Fournisseur introuvable.', 'error');
        return;
      }
      setWorkbench({ supplier: sup, draft: row.rawImportDraft });
    } else if (row.rawProduct) {
      onEditProduct(row.rawProduct.id);
    } else if (row.rawExternalDraft) {
      setEditingExtDraft(row.rawExternalDraft);
    } else if (row.rawVideo) {
      onOpenVideoProject(row.rawVideo.id);
    } else if (row.rawManual) {
      setManualModal(row.rawManual);
    }
  };

  const handleBulkPublishProducts = async () => {
    const targets = sortedDraftRows.filter((r) => selectedUids.includes(r.uid) && (r.rawProduct || r.rawExternalDraft));
    if (targets.length === 0) {
      onToast('Aucun produit ou brouillon scraping publiable dans la sélection.', 'error');
      return;
    }
    setBulkBusy(true);
    let ok = 0;
    try {
      for (const r of targets) {
        if (r.rawProduct) {
          await apiFetch(`/api/products/${r.rawProduct.id}/toggle`, {
            method: 'PATCH',
            body: JSON.stringify({ isActive: true, isDraft: false }),
          });
          ok++;
        } else if (r.rawExternalDraft) {
          await apiFetch(`/api/external-scraper/drafts/${r.rawExternalDraft.id}/publish`, { method: 'POST' });
          ok++;
        }
      }
      setSelectedUids([]);
      onToast(`${ok} brouillon(s) activé(s) et publié(s) au Catalogue !`);
      await onRefresh();
    } catch (err: any) {
      onToast(err?.message || 'Erreur lors de la publication groupée.', 'error');
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkDeleteSelected = () => {
    const targets = sortedDraftRows.filter((r) => selectedUids.includes(r.uid));
    if (targets.length === 0) return;
    requestDelete({
      title: `Supprimer ${targets.length} brouillon(s) sélectionné(s)`,
      itemName: `${targets.length} élément(s) en brouillon`,
      canDelete,
      roleName: data.currentEmployee?.roleName,
      onConfirm: async () => {
        for (const r of targets) {
          if (r.rawImportDraft) await apiFetch(`/api/import-drafts/${r.rawImportDraft.id}`, { method: 'DELETE' });
          else if (r.rawProduct) await apiFetch(`/api/products/${r.rawProduct.id}`, { method: 'DELETE' });
          else if (r.rawExternalDraft) await apiFetch(`/api/external-scraper/drafts/${r.rawExternalDraft.id}`, { method: 'DELETE' });
          else if (r.rawVideo) await apiFetch(`/api/video-studio/projects/${r.rawVideo.id}`, { method: 'DELETE' });
          else if (r.rawManual) await apiFetch(`/api/manuals/${r.rawManual.id}`, { method: 'DELETE' });
        }
        setSelectedUids([]);
        onToast(`${targets.length} brouillon(s) supprimé(s).`);
        await onRefresh();
      },
    });
  };

  const handleActivateProductDraft = async (p: Product) => {
    setBusyKey(`prod-${p.id}`);
    try {
      await apiFetch(`/api/products/${p.id}/toggle`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: true, isDraft: false }),
      });
      onToast(`Produit « ${p.name} » finalisé, activé et publié dans le Catalogue !`);
      await onRefresh();
    } catch (err: any) {
      onToast(err?.message || 'Erreur lors de la publication du produit.', 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const handlePublishExternalDraft = async (ext: ExternalScrapeDraft) => {
    setBusyKey(`ext-${ext.id}`);
    try {
      await apiFetch(`/api/external-scraper/drafts/${ext.id}/publish`, { method: 'POST' });
      onToast(`Produit scrapé « ${ext.name} » publié au Catalogue !`);
      if (editingExtDraft?.id === ext.id) setEditingExtDraft(null);
      await onRefresh();
    } catch (err: any) {
      onToast(err?.message || 'Erreur lors de la publication.', 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const handleSaveExternalDraft = async () => {
    if (!editingExtDraft) return;
    setSavingExtDraft(true);
    try {
      const updated = await apiFetch<ExternalScrapeDraft>(`/api/external-scraper/drafts/${editingExtDraft.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          name: editingExtDraft.name,
          sku: editingExtDraft.sku,
          ean13: editingExtDraft.ean13,
          brandName: editingExtDraft.brandName,
          shortDescription: editingExtDraft.shortDescription,
          description: editingExtDraft.description,
          priceTtcScraped: Number(editingExtDraft.priceTtcScraped) || 0,
          taxRate: Number(editingExtDraft.taxRate) || 20,
          shippingCostHt: Number(editingExtDraft.shippingCostHt) || 0,
          availability: editingExtDraft.availability,
          stockQuantity: Math.max(0, Math.round(Number(editingExtDraft.stockQuantity) || 0)),
          categoryId: editingExtDraft.categoryId ?? null,
          marginRuleId: editingExtDraft.marginRuleId ?? null,
          salePriceTtc: Number(editingExtDraft.salePriceTtc) || 0,
          salePriceHt: Number(editingExtDraft.salePriceHt) || 0,
          images: editingExtDraft.images,
          variants: editingExtDraft.variants,
          recalculatePricing: false,
        }),
      });
      setEditingExtDraft(updated);
      onToast('Brouillon scraping enregistré.');
      await onRefresh();
    } catch (err: any) {
      onToast(err?.message || 'Erreur sauvegarde brouillon.', 'error');
    } finally {
      setSavingExtDraft(false);
    }
  };

  const handleFinalizeVideoDraft = async (v: AiVideoProject) => {
    setBusyKey(`video-${v.id}`);
    try {
      await apiFetch(`/api/video-studio/projects/${v.id}/finalize`, { method: 'POST' });
      onToast(
        v.productId
          ? `Vidéo « ${v.title} » finalisée et activée sur le produit associé !`
          : `Vidéo « ${v.title} » finalisée et accessible dans Catalogue → Vidéos actives non associées !`
      );
      await onRefresh();
    } catch (err: any) {
      onToast(err?.message || 'Erreur lors de la finalisation de la vidéo.', 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const handleFinalizeManualDraft = async (m: ProductManual) => {
    setBusyKey(`manual-${m.id}`);
    try {
      await apiFetch(`/api/manuals/${m.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          ...m,
          status: 'finalise',
          isActive: true,
        }),
      });
      onToast(`Notice « ${m.title} » finalisée et activée !`);
      await onRefresh();
    } catch (err: any) {
      onToast(err?.message || 'Erreur activation de la notice.', 'error');
    } finally {
      setBusyKey(null);
    }
  };

  // Si le Studio Pré-Import fournisseur est ouvert
  if (workbench) {
    return (
      <SupplierImportWorkbench
        supplier={workbench.supplier}
        initialDraft={workbench.draft}
        data={data}
        onClose={() => setWorkbench(null)}
        onRefresh={onRefresh}
        notify={onToast}
      />
    );
  }

  const filterChips: Array<{ key: DraftSourceFilter; label: string; count: number; icon: React.ReactNode }> = [
    { key: 'all', label: 'Tous les brouillons', count: totalDrafts, icon: <FileEdit className="w-3.5 h-3.5" /> },
    {
      key: 'supplier_api',
      label: 'API / Site Fournisseur',
      count: importDrafts.length,
      icon: <Sparkles className="w-3.5 h-3.5 text-amber-600" />,
    },
    {
      key: 'supplier_product',
      label: 'Produits Fournisseurs',
      count: supplierDraftProducts.length,
      icon: <Building2 className="w-3.5 h-3.5 text-blue-600" />,
    },
    {
      key: 'external_scrape',
      label: 'Scraping site externe',
      count: externalScrapeDrafts.length,
      icon: <ExternalLink className="w-3.5 h-3.5 text-cyan-700" />,
    },
    {
      key: 'manual_product',
      label: 'Création manuelle',
      count: manualDraftProducts.length,
      icon: <Package className="w-3.5 h-3.5 text-slate-600" />,
    },
    {
      key: 'ai_video',
      label: 'Brouillons de Vidéos',
      count: videoDrafts.length,
      icon: <Film className="w-3.5 h-3.5 text-violet-600" />,
    },
    {
      key: 'manual_pdf',
      label: 'Brouillons des Modes d’emplois',
      count: manualPdfDrafts.length,
      icon: <BookOpen className="w-3.5 h-3.5 text-indigo-600" />,
    },
  ];

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {/* Barre recherche & filtres complets style Produits + menu déroulant Type de brouillon + bouton Colonnes & Liens */}
        <div className="p-4 border-b border-slate-200 flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher par titre, SKU, EAN-13, MPN (boutique ou fournisseur), site, produit..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>

          <select
            value={sourceFilter}
            onChange={(e) => {
              const next = e.target.value as DraftSourceFilter;
              setSourceFilter(next);
              if (next !== 'supplier_api' && next !== 'supplier_product' && next !== 'all') {
                setSupplierFilter('all');
              }
              if (next !== 'external_scrape' && next !== 'all') {
                setExternalSiteFilter('all');
              }
            }}
            className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white text-slate-700 font-medium"
            title="Filtrer par type de brouillon"
          >
            {filterChips.map((chip) => (
              <option key={chip.key} value={chip.key}>
                {chip.key === 'all'
                  ? `Tous les types (${chip.count})`
                  : `${chip.label} (${chip.count})`}
              </option>
            ))}
          </select>

          <select
            value={supplierFilter}
            onChange={(e) => setSupplierFilter(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white text-slate-700"
            title="Filtrer par fournisseur actif"
          >
            <option value="all">Par Fournisseur (tous)</option>
            {getActiveDropshipSuppliers(data.suppliers, data.modules).map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.code})
              </option>
            ))}
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white text-slate-700"
            title="Filtrer par catégorie"
          >
            <option value="all">Toutes catégories</option>
            <option value="none">Sans catégorie</option>
            {data.categories.map((c) => (
              <option key={c.id} value={String(c.id)}>
                {c.parentId ? `↳ ${c.name}` : c.name}
              </option>
            ))}
          </select>

          {uniqueExternalDomains.length > 0 && (
            <select
              value={externalSiteFilter}
              onChange={(e) => setExternalSiteFilter(e.target.value)}
              className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white text-slate-700"
            >
              <option value="all">Tous sites externes ({uniqueExternalDomains.length})</option>
              {uniqueExternalDomains.map((dom) => (
                <option key={dom} value={dom}>
                  {dom}
                </option>
              ))}
            </select>
          )}

          <select
            value={completenessFilter}
            onChange={(e) => setCompletenessFilter(e.target.value as any)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white text-slate-700"
            title="Filtrer par complétude / éléments manquants"
          >
            <option value="all">Complétude (tous)</option>
            <option value="ready">Complets (prêts à publier)</option>
            <option value="missing_photo">Sans photo</option>
            <option value="missing_ean">Sans EAN-13</option>
            <option value="missing_price">Sans prix (0 €)</option>
            <option value="missing_category">Sans catégorie</option>
            <option value="unlinked_media">Vidéos / Notices sans produit</option>
          </select>

          <select
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value as any)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white text-slate-700"
            title="Filtrer par date de modification"
          >
            <option value="all">Toutes périodes</option>
            <option value="today">Aujourd’hui (24h)</option>
            <option value="7d">7 derniers jours</option>
            <option value="30d">30 derniers jours</option>
          </select>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="px-2.5 py-2 border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold rounded-md inline-flex items-center gap-1 cursor-pointer"
              title="Réinitialiser tous les filtres"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Réinitialiser</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowColumnsModal(true)}
            className="px-3 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Colonnes &amp; Liens</span>
          </button>
        </div>

        {/* Barre actions groupées */}
        {selectedUids.length > 0 && canWrite && (
          <div className="px-4 py-2.5 bg-blue-50 border-b border-blue-200 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-1 rounded-md bg-blue-700 text-white font-bold">
                {selectedUids.length} sélectionné(s)
              </span>
              {selectedUids.length < sortedDraftRows.length && (
                <button
                  type="button"
                  onClick={() => setSelectedUids(sortedDraftRows.map((r) => r.uid))}
                  className="text-blue-800 underline font-semibold cursor-pointer"
                >
                  Tout sélectionner ({sortedDraftRows.length})
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedUids([])}
                className="text-slate-600 hover:text-slate-900 underline cursor-pointer"
              >
                Effacer sélection
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={bulkBusy}
                onClick={handleBulkPublishProducts}
                className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-md inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Activer &amp; Publier la sélection</span>
              </button>
              {canDelete && (
                <button
                  type="button"
                  disabled={bulkBusy}
                  onClick={handleBulkDeleteSelected}
                  className="px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white font-semibold rounded-md inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Supprimer la sélection</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Tableau style Produits */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                <th className="py-2.5 pl-4 pr-2 w-8">
                  <input
                    type="checkbox"
                    aria-label="Sélectionner la page"
                    checked={paginatedRows.length > 0 && paginatedRows.every((r) => selectedUids.includes(r.uid))}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setSelectedUids((prev) => Array.from(new Set([...prev, ...paginatedRows.map((r) => r.uid)])));
                      } else {
                        const pageSet = new Set(paginatedRows.map((r) => r.uid));
                        setSelectedUids((prev) => prev.filter((id) => !pageSet.has(id)));
                      }
                    }}
                    className="cursor-pointer"
                  />
                </th>
                {activeDraftCols.map((col) => (
                  <SortableTh
                    key={col.id}
                    label={col.customLabel || col.def.label}
                    sortKey={(col.id in { draft_item: 1, source_type: 1, supplier_site: 1, category_brand: 1, pricing_meta: 1, completeness: 1, updated_at: 1 } ? col.id : 'updated_at') as any}
                    sort={draftSort}
                    onSort={toggleDraftSort}
                    align={col.id === 'pricing_meta' ? 'right' : col.id === 'completeness' ? 'center' : 'left'}
                    className="py-2.5 px-4"
                  />
                ))}
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-300 text-sm">
              {paginatedRows.length === 0 ? (
                <tr>
                  <td colSpan={activeDraftCols.length + 2} className="py-12 text-center">
                    <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
                    <div className="text-sm font-semibold text-slate-700">Aucun brouillon pour ces filtres</div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Ajustez vos critères ou réinitialisez les filtres pour afficher tous vos brouillons.
                    </p>
                  </td>
                </tr>
              ) : (
                paginatedRows.map((row) => {
                  const isBusy =
                    busyKey === `prod-${row.rawProduct?.id}` ||
                    busyKey === `ext-${row.rawExternalDraft?.id}` ||
                    busyKey === `video-${row.rawVideo?.id}` ||
                    busyKey === `manual-${row.rawManual?.id}`;

                  return (
                    <tr
                      key={row.uid}
                      className={`border-b border-slate-300 hover:bg-blue-50/35 transition-colors ${selectedUids.includes(row.uid) ? 'bg-blue-50/50' : 'odd:bg-white even:bg-slate-50/40'}`}
                    >
                      <td className="py-3 pl-4 pr-2 w-8">
                        <input
                          type="checkbox"
                          aria-label={`Sélectionner ${row.title}`}
                          checked={selectedUids.includes(row.uid)}
                          onChange={() =>
                            setSelectedUids((prev) =>
                              prev.includes(row.uid) ? prev.filter((x) => x !== row.uid) : [...prev, row.uid]
                            )
                          }
                          className="cursor-pointer"
                        />
                      </td>

                      {activeDraftCols.map((col) => {
                        const det = col.detailLevel === 'detailed';
                        const act = col.clickAction;
                        switch (col.id) {
                          case 'draft_item':
                            return (
                              <td key={col.id} className="py-3 px-4">
                                <div className="flex items-center gap-3">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (act === 'open_draft_modal') openDraftRow(row);
                                      else if (act === 'copy_value') {
                                        const val = row.sku || row.title;
                                        navigator.clipboard?.writeText(val);
                                        onToast(`Copié : ${val}`);
                                      }
                                    }}
                                    className="shrink-0 cursor-pointer"
                                  >
                                    {row.thumb ? (
                                      <img
                                        src={row.thumb}
                                        alt={row.title}
                                        referrerPolicy="no-referrer"
                                        className="w-11 h-11 rounded object-cover border border-slate-200 shrink-0 bg-slate-50"
                                      />
                                    ) : (
                                      <div className="w-11 h-11 rounded bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 shrink-0">
                                        {row.kind === 'ai_video' ? (
                                          <Film className="w-5 h-5 text-violet-500" />
                                        ) : row.kind === 'manual_pdf' ? (
                                          <BookOpen className="w-5 h-5 text-indigo-500" />
                                        ) : row.kind === 'external_scrape' ? (
                                          <Globe className="w-5 h-5 text-cyan-600" />
                                        ) : (
                                          <Package className="w-5 h-5" />
                                        )}
                                      </div>
                                    )}
                                  </button>
                                  <div className="min-w-0">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (act === 'open_draft_modal') openDraftRow(row);
                                        else if (act === 'copy_value') {
                                          const val = row.sku || row.supplierSku || row.title;
                                          navigator.clipboard?.writeText(val);
                                          onToast(`Copié : ${val}`);
                                        }
                                      }}
                                      className={`font-medium text-slate-900 truncate max-w-[260px] text-left block ${
                                        act !== 'none' ? 'hover:text-blue-700 hover:underline cursor-pointer' : 'cursor-default'
                                      }`}
                                    >
                                      <HighlightText text={row.title} query={search} />
                                    </button>
                                    {(row.sku || row.supplierSku || row.ean13 || row.supplierEan13 || row.mpn || row.supplierMpn) ? (
                                      <ProductIdentifiersStack
                                        sku={row.sku}
                                        supplierSku={row.supplierSku}
                                        ean13={row.ean13}
                                        supplierEan13={row.supplierEan13}
                                        mpn={row.mpn}
                                        supplierMpn={row.supplierMpn}
                                        query={search}
                                        variantsCount={det ? row.variantsCount : undefined}
                                      />
                                    ) : det ? (
                                      <div className="text-[11px] font-sans text-slate-500 truncate max-w-[240px] mt-0.5">
                                        <HighlightText text={row.subtitle} query={search} />
                                      </div>
                                    ) : null}
                                    {search.trim() && (() => {
                                      const qToks = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
                                      const hitsValue = (val?: string | null) => {
                                        const low = (val || '').trim().toLowerCase();
                                        return Boolean(low && qToks.some((t) => low.includes(t)));
                                      };
                                      const extraHits: Array<{ label: string; value: string; isSupplier?: boolean }> = [];
                                      if (row.rawProduct) {
                                        for (const l of (row.rawProduct.supplierLinks || []).slice(1)) {
                                          if (hitsValue(l.supplierSku)) extraHits.push({ label: 'SKU Fourn.', value: l.supplierSku, isSupplier: true });
                                        }
                                        for (const v of row.rawProduct.variants || []) {
                                          if (hitsValue(v.sku)) extraHits.push({ label: `Décl. SKU (${v.label})`, value: v.sku });
                                          if (hitsValue(v.ean13)) extraHits.push({ label: `Décl. EAN (${v.label})`, value: v.ean13 });
                                          if (hitsValue(v.manufacturerCode)) extraHits.push({ label: `Décl. MPN (${v.label})`, value: v.manufacturerCode || '' });
                                          if (hitsValue(v.supplierSku)) extraHits.push({ label: `Décl. SKU Fourn. (${v.label})`, value: v.supplierSku!, isSupplier: true });
                                          if (hitsValue(v.supplierEan13)) extraHits.push({ label: `Décl. EAN Fourn. (${v.label})`, value: v.supplierEan13!, isSupplier: true });
                                          if (hitsValue(v.supplierMpn)) extraHits.push({ label: `Décl. MPN Fourn. (${v.label})`, value: v.supplierMpn!, isSupplier: true });
                                        }
                                      }
                                      const descRaw = row.rawProduct
                                        ? `${row.rawProduct.shortDescription || ''} ${row.rawProduct.description || ''}`
                                        : row.rawExternalDraft?.description || '';
                                      const descSnippet = getMatchedSnippet(descRaw, search);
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
                                                  <HighlightText text={m.value} query={search} />
                                                </span>
                                              ))}
                                            </div>
                                          )}
                                          {descSnippet && (
                                            <div className="text-[10px] text-slate-600 line-clamp-1">
                                              <HighlightText text={descSnippet} query={search} />
                                            </div>
                                          )}
                                        </div>
                                      );
                                    })()}
                                  </div>
                                </div>
                              </td>
                            );

                          case 'source_type':
                            return (
                              <td
                                key={col.id}
                                className="py-3 px-4 text-xs"
                                onClick={() => {
                                  if (act === 'filter_by_value') setSourceFilter(row.kind);
                                  else if (act === 'open_draft_modal') openDraftRow(row);
                                }}
                              >
                                <span
                                  className={`inline-flex items-center px-2 py-0.5 text-[11px] font-bold rounded border ${row.badgeClass} ${
                                    act !== 'none' ? 'cursor-pointer hover:opacity-85' : ''
                                  }`}
                                >
                                  <HighlightText text={row.badgeLabel} query={search} />
                                </span>
                                {det && row.siteDomain && (
                                  <div className="text-[11px] text-cyan-700 font-mono mt-0.5">
                                    <HighlightText text={row.siteDomain} query={search} />
                                  </div>
                                )}
                              </td>
                            );

                          case 'supplier_site':
                            return (
                              <td
                                key={col.id}
                                className="py-3 px-4 text-xs"
                                onClick={() => {
                                  if (act === 'filter_by_value') {
                                    if (row.supplierId) setSupplierFilter(String(row.supplierId));
                                    else if (row.siteDomain) setExternalSiteFilter(row.siteDomain);
                                  } else if (act === 'copy_value' && (row.sku || row.supplierSku)) {
                                    const val = row.sku || row.supplierSku || '';
                                    navigator.clipboard?.writeText(val);
                                    onToast(`SKU copié : ${val}`);
                                  }
                                }}
                              >
                                <div className={`font-medium text-slate-800 ${act !== 'none' ? 'cursor-pointer hover:text-blue-700' : ''}`}>
                                  {row.supplierName ? <HighlightText text={row.supplierName} query={search} /> : '—'}
                                </div>
                                {det && (row.sku || row.supplierSku) && (
                                  <div className="flex flex-wrap items-center gap-1 mt-0.5 font-mono text-[10.5px] text-slate-500">
                                    <span>
                                      SKU : <HighlightText text={row.sku || '—'} query={search} />
                                    </span>
                                    {row.supplierSku && (
                                      <>
                                        <span className="font-sans">.</span>
                                        <span className="px-1 py-0.5 rounded bg-slate-200/90 border border-slate-300/80 text-slate-700 text-[9px] leading-none">
                                          <HighlightText text={row.supplierSku} query={search} />
                                        </span>
                                      </>
                                    )}
                                  </div>
                                )}
                              </td>
                            );

                          case 'category_brand':
                            return (
                              <td key={col.id} className="py-3 px-4 text-xs">
                                {row.linkedProductId ? (
                                  <button
                                    type="button"
                                    onClick={() => onEditProduct(row.linkedProductId!)}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 text-[11px] font-semibold cursor-pointer"
                                  >
                                    <Package className="w-3 h-3 shrink-0" />
                                    <span className="truncate max-w-[180px]">
                                      <HighlightText text={row.linkedProductName} query={search} /> (<HighlightText text={row.linkedProductSku} query={search} />)
                                    </span>
                                  </button>
                                ) : (
                                  <div>
                                    <span className="font-medium text-slate-800">
                                      <HighlightText
                                        text={row.categoryLabel || (row.kind === 'ai_video' || row.kind === 'manual_pdf' ? 'Non associée' : 'Sans catégorie')}
                                        query={search}
                                      />
                                    </span>
                                    {det && row.brandName && (
                                      <div className="text-[11px] text-slate-500">
                                        Marque : <HighlightText text={row.brandName} query={search} />
                                      </div>
                                    )}
                                  </div>
                                )}
                              </td>
                            );

                          case 'pricing_meta':
                            return (
                              <td
                                key={col.id}
                                className="py-3 px-4 text-right text-xs whitespace-nowrap"
                                onClick={() => act === 'open_draft_modal' && openDraftRow(row)}
                              >
                                {row.saleTtc !== undefined && row.saleTtc !== null ? (
                                  <>
                                    <div className="font-mono text-sm font-semibold text-slate-900">
                                      {formatEur(row.saleTtc)}
                                    </div>
                                    {det && (
                                      <div className="text-[11px] text-slate-500 font-mono">
                                        {row.purchaseHt !== undefined && row.purchaseHt !== null ? `Achat ${formatEur(row.purchaseHt)} · ` : ''}
                                        {row.photosCount} ph. · {row.variantsCount} décl.
                                      </div>
                                    )}
                                  </>
                                ) : (
                                  <div className="text-slate-600 text-right">
                                    <HighlightText text={row.meta} query={search} />
                                  </div>
                                )}
                              </td>
                            );

                          case 'completeness':
                            return (
                              <td
                                key={col.id}
                                className="py-3 px-4 text-center text-xs"
                                onClick={() => act === 'open_draft_modal' && openDraftRow(row)}
                              >
                                {row.missingFlags.length === 0 ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-semibold">
                                    <CheckCircle2 className="w-3 h-3" />
                                    Prêt
                                  </span>
                                ) : (
                                  <div className="inline-flex flex-wrap justify-center gap-1">
                                    {det ? (
                                      row.missingFlags.map((flag) => (
                                        <span
                                          key={flag}
                                          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-semibold"
                                        >
                                          <AlertTriangle className="w-2.5 h-2.5" />
                                          {flag}
                                        </span>
                                      ))
                                    ) : (
                                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-semibold">
                                        <AlertTriangle className="w-3 h-3" />
                                        {row.missingFlags.length} alerte(s)
                                      </span>
                                    )}
                                  </div>
                                )}
                              </td>
                            );

                          case 'updated_at':
                            return (
                              <td key={col.id} className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                                {row.updatedAt ? (
                                  <div className="inline-flex items-center gap-1">
                                    <Calendar className="w-3 h-3 text-slate-400" />
                                    <span>
                                      {det
                                        ? new Date(row.updatedAt).toLocaleString('fr-FR', {
                                            day: '2-digit',
                                            month: '2-digit',
                                            year: 'numeric',
                                            hour: '2-digit',
                                            minute: '2-digit',
                                          })
                                        : new Date(row.updatedAt).toLocaleDateString('fr-FR')}
                                    </span>
                                  </div>
                                ) : (
                                  '—'
                                )}
                              </td>
                            );

                          default:
                            return <td key={col.id} className="py-3 px-4 text-xs">—</td>;
                        }
                      })}

                      {/* Actions directes selon le type de brouillon */}
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {row.rawImportDraft && (
                            <>
                              <button
                                type="button"
                                disabled={!canWrite}
                                onClick={() => openDraftRow(row)}
                                className="px-2.5 py-1.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                                Finaliser
                              </button>
                              {canDelete && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    requestDelete({
                                      title: 'Supprimer ce brouillon fournisseur',
                                      itemName: row.title,
                                      canDelete,
                                      roleName: data.currentEmployee?.roleName,
                                      onConfirm: async () => {
                                        await apiFetch(`/api/import-drafts/${row.rawImportDraft!.id}`, { method: 'DELETE' });
                                        onToast('Brouillon fournisseur supprimé.');
                                        await onRefresh();
                                      },
                                    })
                                  }
                                  className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded cursor-pointer"
                                  title="Supprimer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </>
                          )}

                          {row.rawProduct && (
                            <>
                              <button
                                type="button"
                                disabled={!canWrite || isBusy}
                                onClick={() => handleActivateProductDraft(row.rawProduct!)}
                                className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                              >
                                {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                                Publier
                              </button>
                              <button
                                type="button"
                                disabled={!canWrite}
                                onClick={() => onEditProduct(row.rawProduct!.id)}
                                className="p-1.5 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded cursor-pointer"
                                title="Éditer"
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                              {canDelete && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    requestDelete({
                                      title: 'Supprimer ce produit brouillon',
                                      itemName: `${row.rawProduct!.name} (${row.rawProduct!.sku})`,
                                      canDelete,
                                      roleName: data.currentEmployee?.roleName,
                                      onConfirm: async () => {
                                        await apiFetch(`/api/products/${row.rawProduct!.id}`, { method: 'DELETE' });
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
                              )}
                            </>
                          )}

                          {row.rawExternalDraft && (
                            <>
                              <button
                                type="button"
                                disabled={!canWrite || isBusy}
                                onClick={() => handlePublishExternalDraft(row.rawExternalDraft!)}
                                className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                              >
                                {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <UploadCloud className="w-3.5 h-3.5" />}
                                Publier
                              </button>
                              <button
                                type="button"
                                disabled={!canWrite}
                                onClick={() => setEditingExtDraft(row.rawExternalDraft!)}
                                className="p-1.5 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded cursor-pointer"
                                title="Modifier"
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                              {canDelete && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    requestDelete({
                                      title: 'Supprimer ce brouillon scrapé',
                                      itemName: row.title,
                                      canDelete,
                                      roleName: data.currentEmployee?.roleName,
                                      onConfirm: async () => {
                                        await apiFetch(`/api/external-scraper/drafts/${row.rawExternalDraft!.id}`, {
                                          method: 'DELETE',
                                        });
                                        onToast('Brouillon scraping supprimé.');
                                        await onRefresh();
                                      },
                                    })
                                  }
                                  className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded cursor-pointer"
                                  title="Supprimer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </>
                          )}

                          {row.rawVideo && (
                            <>
                              <button
                                type="button"
                                disabled={!canWrite || isBusy}
                                onClick={() => handleFinalizeVideoDraft(row.rawVideo!)}
                                className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                              >
                                {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                                Finaliser
                              </button>
                              <button
                                type="button"
                                onClick={() => onOpenVideoProject(row.rawVideo!.id)}
                                className="p-1.5 text-violet-700 hover:bg-violet-50 rounded cursor-pointer"
                                title="Éditer vidéo"
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                              {canDelete && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    requestDelete({
                                      title: 'Supprimer cette vidéo brouillon',
                                      itemName: row.title,
                                      canDelete,
                                      roleName: data.currentEmployee?.roleName,
                                      onConfirm: async () => {
                                        await apiFetch(`/api/video-studio/projects/${row.rawVideo!.id}`, {
                                          method: 'DELETE',
                                        });
                                        onToast('Vidéo brouillon supprimée.');
                                        await onRefresh();
                                      },
                                    })
                                  }
                                  className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded cursor-pointer"
                                  title="Supprimer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </>
                          )}

                          {row.rawManual && (
                            <>
                              <button
                                type="button"
                                disabled={!canWrite || isBusy}
                                onClick={() => handleFinalizeManualDraft(row.rawManual!)}
                                className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                              >
                                {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                                Activer
                              </button>
                              <button
                                type="button"
                                disabled={!canWrite}
                                onClick={() => setManualModal(row.rawManual!)}
                                className="p-1.5 text-indigo-700 hover:bg-indigo-50 rounded cursor-pointer"
                                title="Éditer notice"
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                              {canDelete && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    requestDelete({
                                      title: 'Supprimer cette notice en brouillon',
                                      itemName: row.title,
                                      canDelete,
                                      roleName: data.currentEmployee?.roleName,
                                      onConfirm: async () => {
                                        await apiFetch(`/api/manuals/${row.rawManual!.id}`, { method: 'DELETE' });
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
                              )}
                            </>
                          )}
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
          totalItems={sortedDraftRows.length}
          page={page}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
          itemLabel="brouillons"
          pageSizeOptions={[50, 100, 250, 500, 1000]}
        />
      </div>

      <ListColumnsConfigModal
        isOpen={showColumnsModal}
        onClose={() => setShowColumnsModal(false)}
        initialListKey="drafts"
        data={data}
        onRefresh={onRefresh}
        onToast={onToast}
      />

      {/* Modale d'édition d'un brouillon Scraping site externe */}
      {editingExtDraft && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-xl border border-slate-200 max-w-3xl w-full my-auto shadow-xl overflow-hidden">
            <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h4 className="text-sm font-bold text-slate-900">
                  Modifier le brouillon Scraping — {editingExtDraft.siteDomain}
                </h4>
                <a
                  href={editingExtDraft.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[11px] text-cyan-700 hover:underline inline-flex items-center gap-1"
                >
                  {editingExtDraft.sourceUrl} <ExternalLink className="w-3 h-3" />
                </a>
              </div>
              <button
                type="button"
                onClick={() => setEditingExtDraft(null)}
                className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 max-h-[70vh] overflow-y-auto space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                    <label className="block font-semibold text-slate-700">Nom du produit</label>
                    <SeoCounterBadge
                      length={(editingExtDraft.name || '').length}
                      max={GOOGLE_PRODUCT_TITLE_MAX}
                      label={`max ${GOOGLE_PRODUCT_TITLE_MAX} car. Google (et ${PRESTASHOP_PRODUCT_TITLE_MAX} Prestashop)`}
                    />
                  </div>
                  <input
                    type="text"
                    value={editingExtDraft.name}
                    onChange={(e) => setEditingExtDraft({ ...editingExtDraft, name: e.target.value })}
                    className={getSeoInputClasses((editingExtDraft.name || '').length, GOOGLE_PRODUCT_TITLE_MAX, 'w-full px-3 py-1.5 border rounded transition-colors')}
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">SKU</label>
                  <input
                    type="text"
                    value={editingExtDraft.sku}
                    onChange={(e) => setEditingExtDraft({ ...editingExtDraft, sku: e.target.value })}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Catégorie</label>
                  <select
                    value={editingExtDraft.categoryId ?? ''}
                    onChange={(e) =>
                      setEditingExtDraft({
                        ...editingExtDraft,
                        categoryId: e.target.value ? Number(e.target.value) : null,
                      })
                    }
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                  >
                    <option value="">-- Sans catégorie --</option>
                    {data.categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.parentId ? `↳ ${c.name}` : c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Prix source TTC (€)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={editingExtDraft.priceTtcScraped}
                    onChange={(e) =>
                      setEditingExtDraft({ ...editingExtDraft, priceTtcScraped: Number(e.target.value) || 0 })
                    }
                    className="w-full px-3 py-1.5 border border-slate-300 rounded"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-emerald-700 mb-1">PV Vente TTC (€)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={editingExtDraft.salePriceTtc}
                    onChange={(e) => {
                      const ttc = Number(e.target.value) || 0;
                      const ht = Number((ttc / (1 + (editingExtDraft.taxRate || 20) / 100)).toFixed(2));
                      setEditingExtDraft({ ...editingExtDraft, salePriceTtc: ttc, salePriceHt: ht });
                    }}
                    className="w-full px-3 py-1.5 border border-emerald-300 rounded font-bold text-emerald-900"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Résumé</label>
                <RichHtmlEditor
                  value={editingExtDraft.shortDescription}
                  onChange={(html) => setEditingExtDraft({ ...editingExtDraft, shortDescription: html })}
                  minHeightPx={110}
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Description complète</label>
                <RichHtmlEditor
                  value={editingExtDraft.description}
                  onChange={(html) => setEditingExtDraft({ ...editingExtDraft, description: html })}
                  minHeightPx={170}
                />
              </div>
              {detectedExtMedia.length > 0 && (
                <div className="p-3 rounded-lg bg-amber-50 border border-amber-300 flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs text-amber-950">
                    <strong>{detectedExtMedia.length} média(s) détecté(s)</strong> (notice / mode d’emploi ou vidéo démo). Prévisualisez avant classement en brouillon.
                  </div>
                  <button
                    type="button"
                    onClick={() => setExtDetectModalOpen(true)}
                    className="px-3 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded text-xs font-semibold cursor-pointer"
                  >
                    Prévisualiser &amp; vérifier ({detectedExtMedia.length})
                  </button>
                </div>
              )}
              <div className="flex items-center gap-4 text-[11px] text-slate-600">
                <span className="inline-flex items-center gap-1">
                  <ImageIcon className="w-3.5 h-3.5" /> {editingExtDraft.images.length} photo(s)
                </span>
                <span className="inline-flex items-center gap-1">
                  <Layers className="w-3.5 h-3.5" /> {editingExtDraft.variants.length} déclinaison(s)
                </span>
              </div>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
              <button
                type="button"
                onClick={() => setEditingExtDraft(null)}
                className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded cursor-pointer"
              >
                Fermer
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={savingExtDraft}
                  onClick={handleSaveExternalDraft}
                  className="px-3.5 py-1.5 text-xs bg-blue-700 hover:bg-blue-800 text-white font-semibold rounded inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  {savingExtDraft ? 'Sauvegarde...' : 'Enregistrer'}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await handleSaveExternalDraft();
                    await handlePublishExternalDraft(editingExtDraft);
                  }}
                  className="px-3.5 py-1.5 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <UploadCloud className="w-3.5 h-3.5" />
                  Finaliser &amp; Publier
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modale Studio Notices & Manuels */}
      {manualModal && (
        <ManualStudioModal
          open={true}
          onClose={() => setManualModal(null)}
          existingManual={manualModal}
          productId={manualModal.productId}
          importDraftId={manualModal.importDraftId}
          productName={
            data.products.find((p) => p.id === manualModal.productId)?.name || manualModal.title
          }
          productDescription={
            data.products.find((p) => p.id === manualModal.productId)?.description || ''
          }
          products={data.products}
          allowProductSelect={true}
          languages={data.languages}
          orderStatuses={data.orderStatuses}
          company={data.company}
          onSaved={async () => {
            setManualModal(null);
            await onRefresh();
          }}
          onToast={(msg, type) => onToast(msg, type === 'error' ? 'error' : 'success')}
        />
      )}

      <SupplierMediaDetectionModal
        open={extDetectModalOpen}
        productName={editingExtDraft?.name || 'Brouillon scrapé'}
        items={detectedExtMedia}
        onClose={() => setExtDetectModalOpen(false)}
        onConfirmItem={handleConfirmDetectedExtMedia}
        onIgnoreItem={(item) => setDismissedExtMediaUrls((prev) => [...prev, item.url])}
      />
    </div>
  );
};
