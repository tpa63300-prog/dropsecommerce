import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { BootstrapData, SeoAuditLog } from '../types/erp.ts';
import { apiFetch } from '../lib/api.ts';
import {
  Globe,
  Sparkles,
  Wand2,
  Search,
  RefreshCw,
  Edit3,
  Save,
  X,
  Image as ImageIcon,
  FileText,
  Package,
  History,
  CheckCircle2,
  AlertTriangle,
  Code2,
  Map,
  FolderTree,
} from 'lucide-react';
import { NativeSitemapPanel } from './NativeSitemapPanel.tsx';
import { RichHtmlEditor } from './RichHtmlEditor.tsx';
import {
  GOOGLE_META_DESC_MAX,
  GOOGLE_META_TITLE_MAX,
  SeoCounterBadge,
  getSeoInputClasses,
  stripMetaSpecialChars,
} from './SeoLengthField.tsx';
import { LogPeriodPurgeBar } from './LogPeriodPurgeBar.tsx';

interface Props {
  data: BootstrapData;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  canWrite: boolean;
  embeddedInUnifiedHub?: boolean;
}

interface ProductSeoAudit {
  id: number;
  sku: string;
  name: string;
  slug: string;
  metaTitle: string;
  metaDescription: string;
  shortDescription: string;
  salePriceTtc: number;
  ean13: string;
  isActive: boolean;
  isDraft: boolean;
  imagesCount: number;
  missingAltCount: number;
  score: number;
  issues: string[];
}

interface CategorySeoAudit {
  id: number;
  parentId: number | null;
  parentName: string | null;
  isSubcategory: boolean;
  name: string;
  slug: string;
  metaTitle: string;
  metaDescription: string;
  description: string;
  isActive: boolean;
  productsCount: number;
  score: number;
  issues: string[];
}

interface CmsSeoAudit {
  id: number;
  title: string;
  slug: string;
  metaTitle: string;
  metaDescription: string;
  isActive: boolean;
  score: number;
  issues: string[];
}

interface ImageSeoAudit {
  id: number;
  productId: number;
  productName: string;
  url: string;
  altText: string;
  metaTitle: string;
  legend: string;
  isCover: boolean;
  isOptimized: boolean;
}

interface AuditPayload {
  summary: {
    avgProductScore: number;
    avgCategoryScore?: number;
    avgCmsScore: number;
    totalProducts: number;
    lowScoreProducts: number;
    totalCategories?: number;
    lowScoreCategories?: number;
    totalCms: number;
    totalImages: number;
    optimizedImages: number;
    missingAltImages: number;
  };
  products: ProductSeoAudit[];
  categories?: CategorySeoAudit[];
  cmsPages: CmsSeoAudit[];
  images: ImageSeoAudit[];
  logs: SeoAuditLog[];
}

type SeoTab = 'products' | 'categories' | 'cms' | 'images' | 'sitemap' | 'logs';

function scoreBadge(score: number) {
  if (score >= 85) return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  if (score >= 60) return 'bg-amber-50 text-amber-800 border-amber-200';
  return 'bg-red-50 text-red-700 border-red-200';
}

export const SeoProView: React.FC<Props> = ({ data, onRefresh, onToast, canWrite, embeddedInUnifiedHub }) => {
  const [audit, setAudit] = useState<AuditPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<SeoTab>('products');
  const [search, setSearch] = useState('');
  const [onlyWeak, setOnlyWeak] = useState(false);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);

  // Modales édition manuelle
  const [editProd, setEditProd] = useState<ProductSeoAudit | null>(null);
  const [editCat, setEditCat] = useState<CategorySeoAudit | null>(null);
  const [editCms, setEditCms] = useState<CmsSeoAudit | null>(null);
  const [editImg, setEditImg] = useState<ImageSeoAudit | null>(null);
  const [showSchema, setShowSchema] = useState(false);

  const loadAudit = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<AuditPayload>('/api/seo/audit');
      setAudit(res);
    } catch (e: any) {
      onToast(e.message || 'Impossible de charger l’audit SEO.', 'error');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    loadAudit();
  }, [loadAudit]);

  useEffect(() => {
    setSelectedIds([]);
  }, [tab]);

  const filteredProducts = useMemo(() => {
    if (!audit) return [];
    const q = search.trim().toLowerCase();
    return audit.products.filter((p) => {
      if (onlyWeak && p.score >= 70) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.metaTitle || '').toLowerCase().includes(q) ||
        (p.slug || '').toLowerCase().includes(q)
      );
    });
  }, [audit, search, onlyWeak]);

  const filteredCategories = useMemo(() => {
    if (!audit?.categories) return [];
    const q = search.trim().toLowerCase();
    return audit.categories.filter((c) => {
      if (onlyWeak && c.score >= 70) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        (c.parentName || '').toLowerCase().includes(q) ||
        (c.metaTitle || '').toLowerCase().includes(q) ||
        (c.slug || '').toLowerCase().includes(q)
      );
    });
  }, [audit, search, onlyWeak]);

  const filteredCms = useMemo(() => {
    if (!audit) return [];
    const q = search.trim().toLowerCase();
    return audit.cmsPages.filter((c) => {
      if (onlyWeak && c.score >= 70) return false;
      if (!q) return true;
      return c.title.toLowerCase().includes(q) || (c.slug || '').toLowerCase().includes(q);
    });
  }, [audit, search, onlyWeak]);

  const filteredImages = useMemo(() => {
    if (!audit) return [];
    const q = search.trim().toLowerCase();
    return audit.images.filter((im) => {
      if (onlyWeak && im.isOptimized) return false;
      if (!q) return true;
      return (
        im.productName.toLowerCase().includes(q) ||
        (im.altText || '').toLowerCase().includes(q) ||
        (im.metaTitle || '').toLowerCase().includes(q)
      );
    });
  }, [audit, search, onlyWeak]);

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleSelectAll = (ids: number[]) => {
    const capped = ids.slice(0, 40);
    const allSelected = capped.length > 0 && capped.every((id) => selectedIds.includes(id));
    setSelectedIds(allSelected ? [] : capped);
  };

  const runOptimize = async (targetType: 'product' | 'category' | 'cms' | 'images', ids: number[], useAi: boolean) => {
    if (!canWrite) return onToast('Droits insuffisants.', 'error');
    if (ids.length === 0) return onToast('Sélectionnez au moins un élément à optimiser.', 'error');
    setBusy(true);
    try {
      const res = await apiFetch<{ ok: boolean; updatedCount: number }>('/api/seo/optimize', {
        method: 'POST',
        body: JSON.stringify({ targetType, ids: ids.slice(0, 40), useAi }),
      });
      onToast(
        `${res.updatedCount} élément(s) optimisé(s) ${useAi ? 'par IA (Gemini)' : 'par règles SEO automatiques (sans IA)'}.`
      );
      setSelectedIds([]);
      await Promise.all([loadAudit(), onRefresh()]);
    } catch (e: any) {
      onToast(e.message || 'Erreur optimisation SEO.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const saveManualProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editProd) return;
    setBusy(true);
    try {
      const res = await apiFetch<{ scoreBefore: number; scoreAfter: number }>(`/api/seo/product/${editProd.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          metaTitle: editProd.metaTitle,
          metaDescription: editProd.metaDescription,
          slug: editProd.slug,
          shortDescription: editProd.shortDescription,
        }),
      });
      onToast(`SEO produit enregistré (score ${res.scoreBefore} → ${res.scoreAfter}/100).`);
      setEditProd(null);
      await Promise.all([loadAudit(), onRefresh()]);
    } catch (err: any) {
      onToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const saveManualCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editCat) return;
    setBusy(true);
    try {
      const res = await apiFetch<{ scoreBefore: number; scoreAfter: number }>(`/api/seo/category/${editCat.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          metaTitle: editCat.metaTitle,
          metaDescription: editCat.metaDescription,
          slug: editCat.slug,
          description: editCat.description,
        }),
      });
      onToast(`SEO catégorie enregistré (score ${res.scoreBefore} → ${res.scoreAfter}/100).`);
      setEditCat(null);
      await Promise.all([loadAudit(), onRefresh()]);
    } catch (err: any) {
      onToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const saveManualCms = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editCms) return;
    setBusy(true);
    try {
      const res = await apiFetch<{ scoreBefore: number; scoreAfter: number }>(`/api/seo/cms/${editCms.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          metaTitle: editCms.metaTitle,
          metaDescription: editCms.metaDescription,
          slug: editCms.slug,
        }),
      });
      onToast(`SEO page CMS enregistré (score ${res.scoreBefore} → ${res.scoreAfter}/100).`);
      setEditCms(null);
      await Promise.all([loadAudit(), onRefresh()]);
    } catch (err: any) {
      onToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const saveManualImage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editImg) return;
    setBusy(true);
    try {
      await apiFetch(`/api/seo/image/${editImg.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          altText: editImg.altText,
          metaTitle: editImg.metaTitle,
          legend: editImg.legend,
        }),
      });
      onToast('Balises ALT, Title et légende image enregistrées.');
      setEditImg(null);
      await Promise.all([loadAudit(), onRefresh()]);
    } catch (err: any) {
      onToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const shopDomain = (data.company?.website || 'https://votre-boutique.fr').replace(/\/$/, '');

  return (
    <div className="space-y-4">
      {/* En-tête compact + KPIs synthétiques sur 1 ligne */}
      <div className="bg-white border border-slate-200 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          {!embeddedInUnifiedHub && (
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Globe className="w-4 h-4 text-teal-600" />
              <span>Audit &amp; SEO en masse</span>
            </h2>
          )}
          {audit && (
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <span className="px-2.5 py-1 rounded-md bg-slate-50 border border-slate-200 font-semibold text-slate-700">
                Produits : <strong className="text-slate-950">{audit.summary.avgProductScore}/100</strong> ({audit.summary.totalProducts})
              </span>
              <span className="px-2.5 py-1 rounded-md bg-teal-50 border border-teal-200 font-semibold text-teal-800">
                Catégories : <strong>{audit.summary.avgCategoryScore ?? 100}/100</strong> ({audit.summary.totalCategories ?? 0})
              </span>
              <span className="px-2.5 py-1 rounded-md bg-slate-50 border border-slate-200 font-semibold text-slate-700">
                CMS : <strong className="text-slate-950">{audit.summary.avgCmsScore}/100</strong>
              </span>
              <span className="px-2.5 py-1 rounded-md bg-amber-50 border border-amber-200 font-semibold text-amber-800">
                ALT images : <strong>{audit.summary.optimizedImages}/{audit.summary.totalImages}</strong>
              </span>
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={loadAudit}
          disabled={loading}
          className="px-3 py-1.5 text-xs font-semibold border border-slate-300 bg-white hover:bg-slate-50 rounded-md flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Relancer l’audit</span>
        </button>
      </div>

      {/* Sous-onglets + Barre d'actions lot */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 border border-slate-200 p-1.5 rounded-lg">
          {([
            ['products', `Produits (${audit?.products.length ?? 0})`, Package],
            ['categories', `Catégories & Sous-cat. (${audit?.categories?.length ?? 0})`, FolderTree],
            ['cms', `Pages CMS (${audit?.cmsPages.length ?? 0})`, FileText],
            ['images', `Images ALT/Title (${audit?.images.length ?? 0})`, ImageIcon],
            ['sitemap', 'Sitemap XML & Google', Map],
            ['logs', `Journal SEO (${audit?.logs.length ?? 0})`, History],
          ] as [SeoTab, string, React.FC<{ className?: string }>][]).map(([key, label, Icon]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md border flex items-center gap-1.5 cursor-pointer transition-all ${
                tab === key
                  ? 'bg-teal-700 text-white border-teal-800 shadow-xs ring-2 ring-teal-200'
                  : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300 hover:text-slate-900'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {tab !== 'logs' && tab !== 'sitemap' && (
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 text-xs text-slate-700 bg-white border border-slate-300 px-2.5 py-1.5 rounded-md cursor-pointer">
              <input type="checkbox" checked={onlyWeak} onChange={(e) => setOnlyWeak(e.target.checked)} />
              <span>{tab === 'images' ? 'ALT manquants uniquement' : 'Scores < 70 uniquement'}</span>
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filtrer..."
                className="pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md w-48"
              />
            </div>
          </div>
        )}
      </div>

      {/* Barre d'optimisation par lot */}
      {tab !== 'logs' && tab !== 'sitemap' && selectedIds.length > 0 && (
        <div className="bg-teal-50 border border-teal-200 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs font-semibold text-teal-900">
            {selectedIds.length} élément(s) sélectionné(s) pour optimisation SEO en lot
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy || !canWrite}
              onClick={() =>
                runOptimize(
                  tab === 'products' ? 'product' : tab === 'categories' ? 'category' : tab === 'cms' ? 'cms' : 'images',
                  selectedIds,
                  true
                )
              }
              className="px-3 py-1.5 bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold rounded-md flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{busy ? 'Optimisation...' : 'Optimiser en lot avec IA'}</span>
            </button>
            <button
              type="button"
              disabled={busy || !canWrite}
              onClick={() =>
                runOptimize(
                  tab === 'products' ? 'product' : tab === 'categories' ? 'category' : tab === 'cms' ? 'cms' : 'images',
                  selectedIds,
                  false
                )
              }
              className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-md flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Wand2 className="w-3.5 h-3.5" />
              <span>Optimiser en lot sans IA (règles)</span>
            </button>
          </div>
        </div>
      )}

      {/* ONGLET PRODUITS */}
      {tab === 'products' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600 uppercase">
                  <th className="py-2.5 px-3 w-8">
                    <input
                      type="checkbox"
                      checked={filteredProducts.length > 0 && filteredProducts.slice(0, 40).every((p) => selectedIds.includes(p.id))}
                      onChange={() => toggleSelectAll(filteredProducts.map((p) => p.id))}
                    />
                  </th>
                  <th className="py-2.5 px-3">Produit & Slug</th>
                  <th className="py-2.5 px-3">Meta Title & Meta Description</th>
                  <th className="py-2.5 px-3 text-center">Score</th>
                  <th className="py-2.5 px-3">Points à corriger</th>
                  <th className="py-2.5 px-3 text-right">Actions SEO</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredProducts.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-3">
                      <input type="checkbox" checked={selectedIds.includes(p.id)} onChange={() => toggleSelect(p.id)} />
                    </td>
                    <td className="py-3 px-3 max-w-[230px]">
                      <div className="font-semibold text-slate-900 truncate">{p.name}</div>
                      <div className="text-[11px] font-mono text-slate-500 truncate">/{p.slug || 'sans-slug'}</div>
                      <div className="text-[10px] text-slate-400">
                        SKU {p.sku} · {p.imagesCount} photo(s){p.missingAltCount > 0 ? ` (${p.missingAltCount} ALT manquant)` : ''}
                      </div>
                    </td>
                    <td className="py-3 px-3 max-w-[320px]">
                      <div className="font-medium text-blue-800 truncate">{p.metaTitle || <span className="text-red-500 italic">Meta Title vide</span>}</div>
                      <div className="text-[11px] text-slate-600 line-clamp-2 mt-0.5">
                        {p.metaDescription || <span className="text-red-500 italic">Meta Description vide</span>}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-center">
                      <span className={`inline-block px-2 py-0.5 text-xs font-bold rounded border ${scoreBadge(p.score)}`}>
                        {p.score}/100
                      </span>
                    </td>
                    <td className="py-3 px-3 max-w-[220px]">
                      {p.issues.length === 0 ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Parfait
                        </span>
                      ) : (
                        <ul className="space-y-0.5 text-[11px] text-amber-800">
                          {p.issues.slice(0, 3).map((iss, idx) => (
                            <li key={idx} className="flex items-start gap-1">
                              <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5 text-amber-600" />
                              <span>{iss}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          disabled={busy || !canWrite}
                          onClick={() => runOptimize('product', [p.id], true)}
                          className="px-2 py-1 bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 rounded text-[11px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          title="Optimiser ce produit avec IA"
                        >
                          <Sparkles className="w-3 h-3" /> IA
                        </button>
                        <button
                          type="button"
                          disabled={busy || !canWrite}
                          onClick={() => runOptimize('product', [p.id], false)}
                          className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-[11px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          title="Optimiser ce produit sans IA (règles)"
                        >
                          <Wand2 className="w-3 h-3" /> Règles
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditProd(p);
                            setShowSchema(false);
                          }}
                          className="p-1.5 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded cursor-pointer"
                          title="Éditer manuellement & voir SERP/JSON-LD"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {filteredProducts.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-400">
                      Aucun produit à afficher.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ONGLET CATÉGORIES & SOUS-CATÉGORIES */}
      {tab === 'categories' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600 uppercase">
                  <th className="py-2.5 px-3 w-8">
                    <input
                      type="checkbox"
                      checked={filteredCategories.length > 0 && filteredCategories.slice(0, 40).every((c) => selectedIds.includes(c.id))}
                      onChange={() => toggleSelectAll(filteredCategories.map((c) => c.id))}
                    />
                  </th>
                  <th className="py-2.5 px-3">Catégorie / Sous-catégorie</th>
                  <th className="py-2.5 px-3">Meta Title &amp; Meta Description</th>
                  <th className="py-2.5 px-3 text-center">Score</th>
                  <th className="py-2.5 px-3">Points à corriger</th>
                  <th className="py-2.5 px-3 text-right">Actions SEO</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredCategories.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-3">
                      <input type="checkbox" checked={selectedIds.includes(c.id)} onChange={() => toggleSelect(c.id)} />
                    </td>
                    <td className="py-3 px-3 max-w-[240px]">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold border shrink-0 ${
                            c.isSubcategory
                              ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                              : 'bg-teal-50 text-teal-800 border-teal-200'
                          }`}
                        >
                          {c.isSubcategory ? 'Sous-cat.' : 'Catégorie'}
                        </span>
                        <span className="font-semibold text-slate-900 truncate">{c.name}</span>
                      </div>
                      {c.parentName && (
                        <div className="text-[10px] text-slate-500 mt-0.5">Parent : {c.parentName}</div>
                      )}
                      <div className="text-[11px] font-mono text-slate-500 truncate">
                        /categorie/{c.slug} · {c.productsCount} produit(s)
                      </div>
                    </td>
                    <td className="py-3 px-3 max-w-[320px]">
                      <div className="font-medium text-blue-800 truncate">
                        {c.metaTitle || <span className="text-red-500 italic">Meta Title vide</span>}
                      </div>
                      <div className="text-[11px] text-slate-600 line-clamp-2 mt-0.5">
                        {c.metaDescription || <span className="text-red-500 italic">Meta Description vide</span>}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-center">
                      <span className={`inline-block px-2 py-0.5 text-xs font-bold rounded border ${scoreBadge(c.score)}`}>
                        {c.score}/100
                      </span>
                    </td>
                    <td className="py-3 px-3 max-w-[220px]">
                      {c.issues.length === 0 ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Parfait
                        </span>
                      ) : (
                        <ul className="space-y-0.5 text-[11px] text-amber-800">
                          {c.issues.slice(0, 3).map((iss, idx) => (
                            <li key={idx} className="flex items-start gap-1">
                              <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5 text-amber-600" />
                              <span>{iss}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          disabled={busy || !canWrite}
                          onClick={() => runOptimize('category', [c.id], true)}
                          className="px-2 py-1 bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 rounded text-[11px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          title="Optimiser cette catégorie / sous-catégorie avec IA"
                        >
                          <Sparkles className="w-3 h-3" /> IA
                        </button>
                        <button
                          type="button"
                          disabled={busy || !canWrite}
                          onClick={() => runOptimize('category', [c.id], false)}
                          className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-[11px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          title="Optimiser sans IA (règles)"
                        >
                          <Wand2 className="w-3 h-3" /> Règles
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditCat(c)}
                          className="p-1.5 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded cursor-pointer"
                          title="Éditer manuellement SEO & SERP"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {filteredCategories.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-400">
                      Aucune catégorie ou sous-catégorie à afficher.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ONGLET PAGES CMS */}
      {tab === 'cms' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600 uppercase">
                  <th className="py-2.5 px-3 w-8">
                    <input
                      type="checkbox"
                      checked={filteredCms.length > 0 && filteredCms.slice(0, 40).every((c) => selectedIds.includes(c.id))}
                      onChange={() => toggleSelectAll(filteredCms.map((c) => c.id))}
                    />
                  </th>
                  <th className="py-2.5 px-3">Page CMS & URL</th>
                  <th className="py-2.5 px-3">Meta Title & Meta Description</th>
                  <th className="py-2.5 px-3 text-center">Score</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredCms.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-3">
                      <input type="checkbox" checked={selectedIds.includes(c.id)} onChange={() => toggleSelect(c.id)} />
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-semibold text-slate-900">{c.title}</div>
                      <div className="text-[11px] font-mono text-slate-500">/cms/{c.slug}</div>
                    </td>
                    <td className="py-3 px-3 max-w-[380px]">
                      <div className="font-medium text-blue-800 truncate">{c.metaTitle || <span className="text-red-500 italic">Meta Title manquant</span>}</div>
                      <div className="text-[11px] text-slate-600 line-clamp-2 mt-0.5">{c.metaDescription || <span className="text-red-500 italic">Meta Description manquante</span>}</div>
                    </td>
                    <td className="py-3 px-3 text-center">
                      <span className={`inline-block px-2 py-0.5 text-xs font-bold rounded border ${scoreBadge(c.score)}`}>
                        {c.score}/100
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          disabled={busy || !canWrite}
                          onClick={() => runOptimize('cms', [c.id], true)}
                          className="px-2 py-1 bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 rounded text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                        >
                          <Sparkles className="w-3 h-3" /> IA
                        </button>
                        <button
                          type="button"
                          disabled={busy || !canWrite}
                          onClick={() => runOptimize('cms', [c.id], false)}
                          className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                        >
                          <Wand2 className="w-3 h-3" /> Règles
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditCms(c)}
                          className="p-1.5 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ONGLET IMAGES ALT / TITLE */}
      {tab === 'images' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600 uppercase">
                  <th className="py-2.5 px-3 w-8">
                    <input
                      type="checkbox"
                      checked={filteredImages.length > 0 && filteredImages.slice(0, 40).every((im) => selectedIds.includes(im.id))}
                      onChange={() => toggleSelectAll(filteredImages.map((im) => im.id))}
                    />
                  </th>
                  <th className="py-2.5 px-3">Aperçu & Produit</th>
                  <th className="py-2.5 px-3">Balise ALT</th>
                  <th className="py-2.5 px-3">Attribut Title / Légende</th>
                  <th className="py-2.5 px-3 text-center">Statut</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredImages.map((im) => (
                  <tr key={im.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-3">
                      <input type="checkbox" checked={selectedIds.includes(im.id)} onChange={() => toggleSelect(im.id)} />
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-2.5">
                        <img
                          src={im.url}
                          alt={im.altText || im.productName}
                          className="w-10 h-10 object-cover rounded border border-slate-200 bg-slate-50 shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 truncate max-w-[200px]">{im.productName}</div>
                          <div className="text-[10px] text-slate-400">{im.isCover ? 'Image principale' : `Image #${im.id}`}</div>
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 px-3 max-w-[220px]">
                      {im.altText ? (
                        <span className="text-slate-800">{im.altText}</span>
                      ) : (
                        <span className="text-red-500 italic">ALT manquant</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 max-w-[220px]">
                      {im.metaTitle ? (
                        <span className="text-slate-700">{im.metaTitle}</span>
                      ) : (
                        <span className="text-amber-600 italic">Title manquant</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <span
                        className={`inline-block px-2 py-0.5 text-[11px] font-semibold rounded border ${
                          im.isOptimized
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-amber-50 text-amber-800 border-amber-200'
                        }`}
                      >
                        {im.isOptimized ? 'Optimisée' : 'À optimiser'}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          disabled={busy || !canWrite}
                          onClick={() => runOptimize('images', [im.id], false)}
                          className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-[11px] font-semibold cursor-pointer"
                        >
                          Auto-ALT
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditImg(im)}
                          className="p-1.5 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {filteredImages.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-400">
                      Aucune image produit trouvée.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ONGLET SITEMAP XML & GOOGLE SEARCH CONSOLE (NATIF) */}
      {tab === 'sitemap' && (
        <NativeSitemapPanel onToast={onToast} onRefresh={onRefresh} canWrite={canWrite} />
      )}

      {/* ONGLET JOURNAL */}
      {tab === 'logs' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-800">
              Journal des optimisations &amp; audits SEO ({(audit?.logs || []).length})
            </span>
            <LogPeriodPurgeBar
              section="seo_audit_logs"
              sectionLabel="Journaux SEO Pro"
              onPurged={loadAudit}
              onToast={onToast}
              compact
            />
          </div>
          <div className="divide-y divide-slate-100">
            {(audit?.logs || []).length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">Aucune optimisation SEO enregistrée pour le moment.</div>
            ) : (
            (audit?.logs || []).map((l) => (
              <div key={l.id} className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-semibold text-slate-900">{l.targetLabel}</span>
                  <span className="mx-2 text-slate-300">·</span>
                  <span className="text-slate-600">{l.changesSummary}</span>
                </div>
                <div className="flex items-center gap-2 text-[11px]">
                  <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold uppercase">{l.mode}</span>
                  <span className="font-mono font-semibold text-emerald-700">
                    {l.scoreBefore} → {l.scoreAfter}/100
                  </span>
                  <span className="text-slate-400">{new Date(l.createdAt).toLocaleString('fr-FR')}</span>
                </div>
              </div>
            ))
          )}
          </div>
        </div>
      )}

      {/* MODALE ÉDITION PRODUIT + SERP + JSON-LD */}
      {editProd && (
        <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
          <form onSubmit={saveManualProduct} className="bg-white rounded-lg border border-slate-200 max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Édition SEO Produit — {editProd.name}</h3>
                <p className="text-xs text-slate-500">Aperçu temps réel Google SERP & balises méta</p>
              </div>
              <button type="button" onClick={() => setEditProd(null)} className="text-slate-400 hover:text-slate-800 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Aperçu SERP Google */}
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-1">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Aperçu résultat Google (SERP)</div>
              <div className="text-xs text-emerald-700 font-mono truncate">
                {shopDomain}/produit/{editProd.slug || 'mon-produit'}
              </div>
              <div className="text-base font-semibold text-blue-700 leading-snug">
                {editProd.metaTitle || editProd.name}
              </div>
              <div className="text-xs text-slate-600 leading-relaxed">
                {editProd.metaDescription || 'Ajoutez une meta description persuasive de 120 à 160 caractères pour augmenter votre taux de clic.'}
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs mb-1">
                  <label className="font-medium text-slate-700">Balise Meta Title</label>
                  <SeoCounterBadge
                    length={(editProd.metaTitle || '').length}
                    max={GOOGLE_META_TITLE_MAX}
                    label={`max ${GOOGLE_META_TITLE_MAX} car. Google`}
                  />
                </div>
                <input
                  type="text"
                  value={editProd.metaTitle}
                  onChange={(e) => setEditProd({ ...editProd, metaTitle: e.target.value })}
                  className={getSeoInputClasses((editProd.metaTitle || '').length, GOOGLE_META_TITLE_MAX, 'w-full px-3 py-2 text-sm border rounded-md transition-colors')}
                />
              </div>
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs mb-1">
                  <label className="font-medium text-slate-700">Meta Description</label>
                  <SeoCounterBadge
                    length={stripMetaSpecialChars(editProd.metaDescription || '').trim().length}
                    max={GOOGLE_META_DESC_MAX}
                    label={`max ${GOOGLE_META_DESC_MAX} car. Google`}
                  />
                </div>
                <textarea
                  rows={3}
                  value={stripMetaSpecialChars(editProd.metaDescription || '')}
                  onChange={(e) => setEditProd({ ...editProd, metaDescription: stripMetaSpecialChars(e.target.value) })}
                  className={getSeoInputClasses(stripMetaSpecialChars(editProd.metaDescription || '').trim().length, GOOGLE_META_DESC_MAX, 'w-full px-3 py-2 text-sm border rounded-md transition-colors')}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Slug URL réécrite</label>
                <input
                  type="text"
                  value={editProd.slug}
                  onChange={(e) => setEditProd({ ...editProd, slug: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Description courte (intro fiche produit)</label>
                <RichHtmlEditor
                  value={editProd.shortDescription}
                  onChange={(html) => setEditProd({ ...editProd, shortDescription: html })}
                  minHeightPx={110}
                />
              </div>
            </div>

            <div>
              <button
                type="button"
                onClick={() => setShowSchema((s) => !s)}
                className="text-xs font-semibold text-teal-700 hover:underline flex items-center gap-1 cursor-pointer"
              >
                <Code2 className="w-3.5 h-3.5" />
                <span>{showSchema ? 'Masquer Schema.org JSON-LD' : 'Afficher Schema.org Product JSON-LD généré'}</span>
              </button>
              {showSchema && (
                <pre className="mt-2 p-3 bg-slate-900 text-emerald-300 rounded-md text-[11px] overflow-x-auto font-mono">
                  {JSON.stringify(
                    {
                      '@context': 'https://schema.org',
                      '@type': 'Product',
                      name: editProd.name,
                      sku: editProd.sku,
                      gtin13: editProd.ean13 || undefined,
                      description: editProd.metaDescription || editProd.shortDescription,
                      offers: {
                        '@type': 'Offer',
                        priceCurrency: data.company?.currency || 'EUR',
                        price: editProd.salePriceTtc.toFixed(2),
                        availability: 'https://schema.org/InStock',
                      },
                    },
                    null,
                    2
                  )}
                </pre>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
              <button type="button" onClick={() => setEditProd(null)} className="px-3.5 py-2 border border-slate-300 text-xs font-medium rounded-md cursor-pointer">
                Annuler
              </button>
              <button type="submit" disabled={busy || !canWrite} className="px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold rounded-md flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
                <Save className="w-3.5 h-3.5" />
                <span>Enregistrer SEO</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODALE ÉDITION CATÉGORIE / SOUS-CATÉGORIE */}
      {editCat && (
        <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
          <form onSubmit={saveManualCategory} className="bg-white rounded-lg border border-slate-200 max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Édition SEO {editCat.isSubcategory ? 'Sous-catégorie' : 'Catégorie'} — {editCat.name}
                </h3>
                {editCat.parentName && (
                  <p className="text-xs text-slate-500">Catégorie parente : {editCat.parentName}</p>
                )}
              </div>
              <button type="button" onClick={() => setEditCat(null)} className="text-slate-400 hover:text-slate-800 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-1">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Aperçu résultat Google (SERP)</div>
              <div className="text-xs text-emerald-700 font-mono truncate">
                {shopDomain}/categorie/{editCat.slug}
              </div>
              <div className="text-base font-semibold text-blue-700 leading-snug">
                {editCat.metaTitle || editCat.name}
              </div>
              <div className="text-xs text-slate-600 leading-relaxed">
                {editCat.metaDescription || 'Ajoutez une meta description de 120 à 160 caractères pour cette catégorie.'}
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <label className="font-medium text-slate-700">Balise Meta Title</label>
                  <span className={`font-mono ${editCat.metaTitle.length > 65 ? 'text-red-600' : 'text-emerald-700'}`}>
                    {editCat.metaTitle.length}/65 car.
                  </span>
                </div>
                <input
                  type="text"
                  value={editCat.metaTitle}
                  onChange={(e) => setEditCat({ ...editCat, metaTitle: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <label className="font-medium text-slate-700">Meta Description</label>
                  <span className={`font-mono ${editCat.metaDescription.length > 160 ? 'text-red-600' : 'text-emerald-700'}`}>
                    {editCat.metaDescription.length}/160 car.
                  </span>
                </div>
                <textarea
                  rows={3}
                  value={editCat.metaDescription}
                  onChange={(e) => setEditCat({ ...editCat, metaDescription: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Slug URL réécrite</label>
                <input
                  type="text"
                  value={editCat.slug}
                  onChange={(e) => setEditCat({ ...editCat, slug: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Texte éditorial SEO de la catégorie</label>
                <textarea
                  rows={4}
                  value={editCat.description}
                  onChange={(e) => setEditCat({ ...editCat, description: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
              <button type="button" onClick={() => setEditCat(null)} className="px-3.5 py-2 border border-slate-300 text-xs font-medium rounded-md cursor-pointer">
                Annuler
              </button>
              <button type="submit" disabled={busy || !canWrite} className="px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold rounded-md flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
                <Save className="w-3.5 h-3.5" />
                <span>Enregistrer SEO</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODALE ÉDITION CMS */}
      {editCms && (
        <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
          <form onSubmit={saveManualCms} className="bg-white rounded-lg border border-slate-200 max-w-xl w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-sm font-bold text-slate-900">Édition SEO Page CMS — {editCms.title}</h3>
              <button type="button" onClick={() => setEditCms(null)} className="text-slate-400 hover:text-slate-800 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Meta Title ({editCms.metaTitle.length}/65)</label>
                <input
                  type="text"
                  value={editCms.metaTitle}
                  onChange={(e) => setEditCms({ ...editCms, metaTitle: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Meta Description ({editCms.metaDescription.length}/160)</label>
                <textarea
                  rows={3}
                  value={editCms.metaDescription}
                  onChange={(e) => setEditCms({ ...editCms, metaDescription: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Slug URL</label>
                <input
                  type="text"
                  value={editCms.slug}
                  onChange={(e) => setEditCms({ ...editCms, slug: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
              <button type="button" onClick={() => setEditCms(null)} className="px-3.5 py-2 border border-slate-300 text-xs font-medium rounded-md cursor-pointer">
                Annuler
              </button>
              <button type="submit" disabled={busy || !canWrite} className="px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold rounded-md flex items-center gap-1.5 cursor-pointer">
                <Save className="w-3.5 h-3.5" /> Enregistrer
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODALE ÉDITION IMAGE ALT/TITLE */}
      {editImg && (
        <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
          <form onSubmit={saveManualImage} className="bg-white rounded-lg border border-slate-200 max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-sm font-bold text-slate-900">SEO Image — {editImg.productName}</h3>
              <button type="button" onClick={() => setEditImg(null)} className="text-slate-400 hover:text-slate-800 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex items-center gap-3">
              <img src={editImg.url} alt={editImg.altText} className="w-16 h-16 object-cover rounded border border-slate-200" />
              <div className="text-xs text-slate-500">
                Optimisez la balise ALT (Google Images & accessibilité) ainsi que l’attribut Title et la légende.
              </div>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Attribut ALT</label>
                <input
                  type="text"
                  value={editImg.altText}
                  onChange={(e) => setEditImg({ ...editImg, altText: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Attribut Title</label>
                <input
                  type="text"
                  value={editImg.metaTitle}
                  onChange={(e) => setEditImg({ ...editImg, metaTitle: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Légende</label>
                <input
                  type="text"
                  value={editImg.legend}
                  onChange={(e) => setEditImg({ ...editImg, legend: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
              <button type="button" onClick={() => setEditImg(null)} className="px-3.5 py-2 border border-slate-300 text-xs font-medium rounded-md cursor-pointer">
                Annuler
              </button>
              <button type="submit" disabled={busy || !canWrite} className="px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold rounded-md flex items-center gap-1.5 cursor-pointer">
                <Save className="w-3.5 h-3.5" /> Enregistrer
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
