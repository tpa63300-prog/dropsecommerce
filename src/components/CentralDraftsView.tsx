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
} from 'lucide-react';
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
  const [search, setSearch] = useState('');
  const [sortField, setSortField] = useState<'date' | 'title' | 'kind'>('date');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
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
    supplierId?: number | null;
    siteDomain?: string;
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
      rows.push({
        uid: `import-${d.id}`,
        kind: 'supplier_api',
        badgeLabel: isClipper ? 'Site fournisseur (Clipper)' : 'API Fournisseur (Pré-import)',
        badgeClass: 'bg-amber-100 text-amber-800 border-amber-200',
        title: d.title || d.supplierSku || `Pré-import #${d.id}`,
        subtitle: `Fournisseur : ${sup?.name || `#${d.supplierId}`} · SKU : ${d.supplierSku || '—'}`,
        meta: `Achat HT : ${formatEur(pHt)} · PV TTC : ${formatEur(pvTtc)}`,
        thumb: d.payload?.images?.[0]?.url || d.payload?.images?.[0] || undefined,
        supplierId: d.supplierId,
        updatedAt: d.updatedAt || d.createdAt,
        rawImportDraft: d,
      });
    }

    for (const p of supplierDraftProducts) {
      const supId = p.defaultSupplierId || p.supplierLinks?.[0]?.supplierId || null;
      const sup = supId ? data.suppliers.find((s) => s.id === supId) : null;
      const cover = p.images.find((i) => i.isCover)?.url || p.images[0]?.url;
      rows.push({
        uid: `prod-sup-${p.id}`,
        kind: 'supplier_product',
        badgeLabel: 'Produit Fournisseur (Brouillon)',
        badgeClass: 'bg-blue-100 text-blue-800 border-blue-200',
        title: p.name,
        subtitle: `Fournisseur : ${sup?.name || 'Fournisseur'} · SKU : ${p.sku}`,
        meta: `PV TTC : ${formatEur(p.salePriceTtc)} · Marge : ${p.marginPercent.toFixed(1)}% · ${p.variants?.length || 0} décl.`,
        thumb: cover,
        supplierId: supId,
        updatedAt: String((p as any).updatedAt || (p as any).createdAt || ''),
        rawProduct: p,
      });
    }

    for (const ext of externalScrapeDrafts) {
      rows.push({
        uid: `ext-${ext.id}`,
        kind: 'external_scrape',
        badgeLabel: 'Scraping site externe',
        badgeClass: 'bg-cyan-100 text-cyan-800 border-cyan-200',
        title: ext.name,
        subtitle: `Site externe : ${ext.siteName || ext.siteDomain} (${ext.siteDomain}) · SKU : ${ext.sku}`,
        meta: `Scrapé : ${formatEur(ext.priceTtcScraped)} TTC → PV : ${formatEur(ext.salePriceTtc)} TTC · ${ext.images?.length || 0} photo(s) · ${ext.variants?.length || 0} décl.`,
        thumb: ext.images?.[0],
        siteDomain: ext.siteDomain,
        updatedAt: ext.updatedAt || ext.createdAt,
        rawExternalDraft: ext,
      });
    }

    for (const p of manualDraftProducts) {
      const cover = p.images.find((i) => i.isCover)?.url || p.images[0]?.url;
      rows.push({
        uid: `prod-man-${p.id}`,
        kind: 'manual_product',
        badgeLabel: 'Création manuelle',
        badgeClass: 'bg-slate-200 text-slate-800 border-slate-300',
        title: p.name,
        subtitle: `SKU : ${p.sku}${p.ean13 ? ` · EAN : ${p.ean13}` : ''}`,
        meta: `PV TTC : ${formatEur(p.salePriceTtc)} · Stock interne : ${p.internalStock}`,
        thumb: cover,
        updatedAt: String((p as any).updatedAt || (p as any).createdAt || ''),
        rawProduct: p,
      });
    }

    for (const v of videoDrafts) {
      const linkedProd = v.productId ? data.products.find((p) => p.id === v.productId) : null;
      rows.push({
        uid: `video-${v.id}`,
        kind: 'ai_video',
        badgeLabel: 'Brouillon Vidéo',
        badgeClass: 'bg-violet-100 text-violet-800 border-violet-200',
        title: v.title,
        subtitle: `Plateforme : ${v.platform.toUpperCase()} (${v.aspectRatio}) · ${v.durationSec}s${linkedProd ? ` · Produit : ${linkedProd.name} (${linkedProd.sku})` : ''}`,
        meta: `${v.scenes?.length || 0} scène(s) · Hook : ${(v.hookText || '—').slice(0, 60)}`,
        thumb: v.thumbnailUrl || linkedProd?.images?.[0]?.url || undefined,
        updatedAt: v.updatedAt || v.createdAt,
        rawVideo: v,
      });
    }

    for (const m of manualPdfDrafts) {
      const linkedProd = m.productId ? data.products.find((p) => p.id === m.productId) : null;
      const langs = Object.keys(m.translations || {});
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
        updatedAt: m.updatedAt || m.createdAt,
        rawManual: m,
      });
    }

    const q = search.trim().toLowerCase();
    return rows
      .filter((r) => {
        if (sourceFilter !== 'all' && r.kind !== sourceFilter) return false;
        if (supplierFilter !== 'all') {
          if (r.supplierId !== Number(supplierFilter)) return false;
        }
        if (externalSiteFilter !== 'all') {
          if (r.siteDomain !== externalSiteFilter) return false;
        }
        if (!q) return true;
        return (
          r.title.toLowerCase().includes(q) ||
          r.subtitle.toLowerCase().includes(q) ||
          r.meta.toLowerCase().includes(q) ||
          r.badgeLabel.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime());
  }, [
    importDrafts,
    supplierDraftProducts,
    externalScrapeDrafts,
    manualDraftProducts,
    videoDrafts,
    manualPdfDrafts,
    data.suppliers,
    data.products,
    sourceFilter,
    supplierFilter,
    externalSiteFilter,
    search,
  ]);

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
      {/* En-tête + filtres */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <FileEdit className="w-4 h-4 text-amber-600" />
              Tous les brouillons — Produits, Pré-imports, Brouillons de Vidéos &amp; Modes d’emplois
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Tous vos contenus en brouillon regroupés au même endroit : produits, pré-imports fournisseurs, brouillons de vidéos et brouillons des modes d’emplois avec le produit associé.
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-md bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold">
            {totalDrafts} élément(s) en brouillon
          </span>
        </div>

        {/* Puces filtres par type */}
        <div className="flex flex-wrap gap-1.5">
          {filterChips.map((chip) => (
            <button
              key={chip.key}
              type="button"
              onClick={() => {
                setSourceFilter(chip.key);
                if (chip.key !== 'supplier_api' && chip.key !== 'supplier_product' && chip.key !== 'all') {
                  setSupplierFilter('all');
                }
                if (chip.key !== 'external_scrape' && chip.key !== 'all') {
                  setExternalSiteFilter('all');
                }
              }}
              className={`px-2.5 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 border transition cursor-pointer ${
                sourceFilter === chip.key
                  ? 'bg-blue-700 text-white border-blue-700'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {chip.icon}
              <span>{chip.label}</span>
              <span
                className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${
                  sourceFilter === chip.key ? 'bg-white/20 text-white' : 'bg-slate-200/80 text-slate-700'
                }`}
              >
                {chip.count}
              </span>
            </button>
          ))}
        </div>

        {/* Recherche + Filtres avancés Fournisseur / Site externe */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher par titre, SKU, fournisseur, site externe, vidéo ou notice..."
              className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
            />
          </div>

          <div className="inline-flex items-center gap-1.5">
            <Filter className="w-3.5 h-3.5 text-slate-400" />
            <select
              value={supplierFilter}
              onChange={(e) => setSupplierFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
            >
              <option value="all">Tous les fournisseurs actifs</option>
              {getActiveDropshipSuppliers(data.suppliers, data.modules).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.code})
                </option>
              ))}
            </select>
          </div>

          {uniqueExternalDomains.length > 0 && (
            <select
              value={externalSiteFilter}
              onChange={(e) => setExternalSiteFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
            >
              <option value="all">Tous les sites externes ({uniqueExternalDomains.length})</option>
              {uniqueExternalDomains.map((dom) => (
                <option key={dom} value={dom}>
                  {dom}
                </option>
              ))}
            </select>
          )}

          <div className="inline-flex items-center gap-1 ml-auto">
            {([
              { key: 'date', label: 'Date' },
              { key: 'title', label: 'Titre' },
              { key: 'kind', label: 'Type' },
            ] as const).map((opt) => {
              const active = sortField === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => {
                    if (active) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
                    else {
                      setSortField(opt.key);
                      setSortDir(opt.key === 'date' ? 'desc' : 'asc');
                    }
                  }}
                  className={`px-2 py-1 text-[11px] font-semibold rounded border inline-flex items-center gap-1 cursor-pointer ${
                    active
                      ? 'bg-blue-50 text-blue-700 border-blue-200'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <span>{opt.label}</span>
                  {active ? (
                    sortDir === 'asc' ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />
                  ) : (
                    <ArrowUpDown className="w-3 h-3 opacity-50" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Liste unifiée des brouillons */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {unifiedRows.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" />
            <div className="text-sm font-semibold text-slate-700">Aucun brouillon pour ces filtres</div>
            <p className="text-xs text-slate-500">
              Tous les éléments correspondant à vos critères sont déjà finalisés ou publiés.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {[...unifiedRows]
              .sort((a, b) => {
                const factor = sortDir === 'asc' ? 1 : -1;
                if (sortField === 'title') return a.title.localeCompare(b.title, 'fr') * factor;
                if (sortField === 'kind') return a.badgeLabel.localeCompare(b.badgeLabel, 'fr') * factor;
                return (new Date(a.updatedAt || 0).getTime() - new Date(b.updatedAt || 0).getTime()) * factor;
              })
              .map((row) => {
              const isBusy =
                busyKey === `prod-${row.rawProduct?.id}` ||
                busyKey === `ext-${row.rawExternalDraft?.id}` ||
                busyKey === `video-${row.rawVideo?.id}` ||
                busyKey === `manual-${row.rawManual?.id}`;

              return (
                <div
                  key={row.uid}
                  className="px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50/70"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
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

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`px-2 py-0.5 text-[10px] font-bold rounded border ${row.badgeClass}`}
                        >
                          {row.badgeLabel}
                        </span>
                        <span className="font-semibold text-sm text-slate-900 truncate max-w-md">{row.title}</span>
                      </div>
                      {(row.rawVideo || row.rawManual) && (() => {
                        const linkedId = row.rawVideo?.productId ?? row.rawManual?.productId ?? null;
                        const linkedProduct = linkedId ? data.products.find((p) => p.id === linkedId) : null;
                        return (
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            {linkedProduct ? (
                              <button
                                type="button"
                                onClick={() => onEditProduct(linkedProduct.id)}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 text-[11px] font-semibold cursor-pointer"
                                title="Ouvrir la fiche du produit associé"
                              >
                                <Package className="w-3 h-3 shrink-0" />
                                <span>
                                  Produit associé : {linkedProduct.name} ({linkedProduct.sku})
                                </span>
                              </button>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-medium">
                                <Package className="w-3 h-3 shrink-0" />
                                <span>
                                  {row.rawVideo
                                    ? 'Cette vidéo n’est associée à aucun produit'
                                    : 'Ce mode d’emploi n’est associé à aucun produit'}
                                </span>
                              </span>
                            )}
                          </div>
                        );
                      })()}
                      <div className="text-xs text-slate-600 mt-0.5 truncate max-w-2xl">{row.subtitle}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">{row.meta}</div>
                    </div>
                  </div>

                  {/* Actions directes selon le type de brouillon */}
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {/* 1. API / Clipper ImportDraft */}
                    {row.rawImportDraft && (
                      <>
                        <button
                          type="button"
                          disabled={!canWrite}
                          onClick={() => {
                            const sup = data.suppliers.find((s) => s.id === row.rawImportDraft!.supplierId);
                            if (!sup) {
                              onToast('Fournisseur introuvable.', 'error');
                              return;
                            }
                            setWorkbench({ supplier: sup, draft: row.rawImportDraft! });
                          }}
                          className="px-3 py-1.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          Continuer / Finaliser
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

                    {/* 2. Produit brouillon (fournisseur ou manuel) */}
                    {row.rawProduct && (
                      <>
                        <button
                          type="button"
                          disabled={!canWrite || isBusy}
                          onClick={() => handleActivateProductDraft(row.rawProduct!)}
                          className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                          Activer &amp; Publier
                        </button>
                        <button
                          type="button"
                          disabled={!canWrite}
                          onClick={() => onEditProduct(row.rawProduct!.id)}
                          className="px-2.5 py-1.5 bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 text-xs font-medium rounded inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          Éditer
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

                    {/* 3. Brouillon Scraping site externe */}
                    {row.rawExternalDraft && (
                      <>
                        <button
                          type="button"
                          disabled={!canWrite || isBusy}
                          onClick={() => handlePublishExternalDraft(row.rawExternalDraft!)}
                          className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <UploadCloud className="w-3.5 h-3.5" />}
                          Finaliser &amp; Publier
                        </button>
                        <button
                          type="button"
                          disabled={!canWrite}
                          onClick={() => setEditingExtDraft(row.rawExternalDraft!)}
                          className="px-2.5 py-1.5 bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 text-xs font-medium rounded inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          Modifier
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

                    {/* 4. Vidéo IA brouillon */}
                    {row.rawVideo && (
                      <>
                        <button
                          type="button"
                          disabled={!canWrite || isBusy}
                          onClick={() => handleFinalizeVideoDraft(row.rawVideo!)}
                          className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                          Finaliser vidéo
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenVideoProject(row.rawVideo!.id)}
                          className="px-2.5 py-1.5 bg-violet-50 border border-violet-200 hover:bg-violet-100 text-violet-800 text-xs font-semibold rounded inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          Éditer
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

                    {/* 5. Notice & Manuel brouillon */}
                    {row.rawManual && (
                      <>
                        <button
                          type="button"
                          disabled={!canWrite || isBusy}
                          onClick={() => handleFinalizeManualDraft(row.rawManual!)}
                          className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                          Finaliser &amp; Activer
                        </button>
                        <button
                          type="button"
                          disabled={!canWrite}
                          onClick={() => setManualModal(row.rawManual!)}
                          className="px-2.5 py-1.5 bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 text-indigo-800 text-xs font-semibold rounded inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          Éditer notice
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
                </div>
              );
            })}
          </div>
        )}
      </div>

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
