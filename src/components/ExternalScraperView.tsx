import React, { useMemo, useState } from 'react';
import { RichHtmlEditor } from './RichHtmlEditor.tsx';
import {
  GOOGLE_PRODUCT_TITLE_MAX,
  PRESTASHOP_PRODUCT_TITLE_MAX,
  SeoCounterBadge,
  getSeoInputClasses,
} from './SeoLengthField.tsx';
import {
  Globe,
  ExternalLink,
  RefreshCw,
  Plus,
  Trash2,
  Edit3,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Save,
  X,
  Image as ImageIcon,
  Layers,
  UploadCloud,
  Search,
  Settings,
  History,
  Package,
  Loader2,
  Sparkles,
  Barcode,
} from 'lucide-react';
import type {
  BootstrapData,
  ExternalScrapeDraft,
  ExternalScrapeSite,
  ExternalScrapeVariant,
  ExternalSyncFrequency,
} from '../types/erp.ts';
import { formatEur } from '../types/erp.ts';
import { apiFetch } from '../lib/api.ts';
import type { DeleteRequest } from './ConfirmDeleteModal.tsx';
import { ExternalScraperPanel } from './ExternalScraperPanel.tsx';
import { LogPeriodPurgeBar } from './LogPeriodPurgeBar.tsx';
import { findCatalogSkuDuplicate, findCatalogEanDuplicate } from '../lib/skuDuplicateCheck.ts';

interface Props {
  data: BootstrapData;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  requestDelete: (req: DeleteRequest) => void;
  canWrite: boolean;
  canDelete: boolean;
  onOpenMarginRulesExternal?: () => void;
}

const FREQ_OPTIONS: Array<{ value: ExternalSyncFrequency; label: string }> = [
  { value: '1h', label: 'Toutes les heures (1h)' },
  { value: '3h', label: 'Toutes les 3 heures' },
  { value: '6h', label: 'Toutes les 6 heures' },
  { value: '12h', label: 'Toutes les 12 heures' },
  { value: '24h', label: '1 fois par jour (24h)' },
  { value: 'weekly', label: '1 fois par semaine' },
  { value: 'manual', label: 'Manuel uniquement' },
];

export const ExternalScraperView: React.FC<Props> = ({
  data,
  onRefresh,
  onToast,
  requestDelete,
  canWrite,
  canDelete,
  onOpenMarginRulesExternal,
}) => {
  const sites = data.externalScrapeSites || [];
  const drafts = data.externalScrapeDrafts || [];
  const logs = data.externalScrapeLogs || [];

  const [subTab, setSubTab] = useState<'drafts' | 'sites' | 'tracked'>('drafts');
  const [showQuickScrape, setShowQuickScrape] = useState(false);
  const [siteFilter, setSiteFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [editingDraft, setEditingDraft] = useState<ExternalScrapeDraft | null>(null);
  const [savingDraft, setSavingDraft] = useState(false);
  const [publishingId, setPublishingId] = useState<number | null>(null);
  const [syncingSiteId, setSyncingSiteId] = useState<number | 'all' | null>(null);
  const [siteModal, setSiteModal] = useState<Partial<ExternalScrapeSite> | null>(null);
  const [savingSite, setSavingSite] = useState(false);
  const [newImageUrl, setNewImageUrl] = useState('');
  const [autoGenerateMpn, setAutoGenerateMpn] = useState(true);

  const editSkuDup = useMemo(
    () => (editingDraft ? findCatalogSkuDuplicate(editingDraft.sku, data.products) : null),
    [editingDraft, data.products]
  );
  const editEanDup = useMemo(
    () => (editingDraft?.ean13 ? findCatalogEanDuplicate(editingDraft.ean13, data.products) : null),
    [editingDraft, data.products]
  );
  const editHasDup = Boolean(editSkuDup || editEanDup);

  const draftItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return drafts.filter((d) => {
      if (d.status !== 'draft') return false;
      if (siteFilter !== 'all' && d.siteDomain !== siteFilter) return false;
      if (!q) return true;
      return (
        d.name.toLowerCase().includes(q) ||
        d.sku.toLowerCase().includes(q) ||
        d.siteDomain.toLowerCase().includes(q) ||
        d.brandName.toLowerCase().includes(q)
      );
    });
  }, [drafts, siteFilter, search]);

  const publishedItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return drafts.filter((d) => {
      if (d.status !== 'published') return false;
      if (siteFilter !== 'all' && d.siteDomain !== siteFilter) return false;
      if (!q) return true;
      return d.name.toLowerCase().includes(q) || d.siteDomain.toLowerCase().includes(q);
    });
  }, [drafts, siteFilter, search]);

  const uniqueDomains = useMemo(() => {
    const set = new Set<string>();
    sites.forEach((s) => set.add(s.domain));
    drafts.forEach((d) => {
      if (d.siteDomain) set.add(d.siteDomain);
    });
    return Array.from(set).sort();
  }, [sites, drafts]);

  const handleSaveDraft = async (recalc = false) => {
    if (!editingDraft) return;
    if (editHasDup) {
      onToast(
        editSkuDup
          ? `Sauvegarde bloquée : SKU « ${editSkuDup.sku} » déjà utilisé sur « ${editSkuDup.matchedProductName} ».`
          : `Sauvegarde bloquée : EAN-13 « ${editEanDup?.value} » déjà utilisé sur « ${editEanDup?.matchedProductName} ».`,
        'error'
      );
      return;
    }
    setSavingDraft(true);
    try {
      const updated = await apiFetch<ExternalScrapeDraft>(`/api/external-scraper/drafts/${editingDraft.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          name: editingDraft.name,
          sku: editingDraft.sku,
          ean13: editingDraft.ean13,
          brandName: editingDraft.brandName,
          shortDescription: editingDraft.shortDescription,
          description: editingDraft.description,
          priceTtcScraped: Number(editingDraft.priceTtcScraped) || 0,
          taxRate: Number(editingDraft.taxRate) || 20,
          shippingCostHt: Number(editingDraft.shippingCostHt) || 0,
          availability: editingDraft.availability,
          stockQuantity: Math.max(0, Math.round(Number(editingDraft.stockQuantity) || 0)),
          categoryId: editingDraft.categoryId ?? null,
          subCategoryId: editingDraft.subCategoryId ?? null,
          brandId: editingDraft.brandId ?? null,
          marginRuleId: editingDraft.marginRuleId ?? null,
          salePriceHt: Number(editingDraft.salePriceHt) || 0,
          salePriceTtc: Number(editingDraft.salePriceTtc) || 0,
          images: editingDraft.images || [],
          variants: editingDraft.variants || [],
          syncEnabled: editingDraft.syncEnabled,
          recalculatePricing: recalc,
        }),
      });
      setEditingDraft(updated);
      onToast(recalc ? 'Tarifs recalculés selon la règle de marge.' : 'Brouillon sauvegardé.');
      await onRefresh();
    } catch (err: any) {
      onToast(err?.message || 'Erreur lors de la sauvegarde du brouillon.', 'error');
    } finally {
      setSavingDraft(false);
    }
  };

  const handlePublishDraft = async (draft: ExternalScrapeDraft) => {
    const skuHit = findCatalogSkuDuplicate(draft.sku, data.products);
    const eanHit = draft.ean13 ? findCatalogEanDuplicate(draft.ean13, data.products) : null;
    if (skuHit || eanHit) {
      onToast(
        skuHit
          ? `Publication bloquée : SKU « ${skuHit.sku} » déjà présent sur « ${skuHit.matchedProductName} ».`
          : `Publication bloquée : EAN-13 « ${eanHit?.value} » déjà présent sur « ${eanHit?.matchedProductName} ».`,
        'error'
      );
      return;
    }
    setPublishingId(draft.id);
    try {
      await apiFetch(`/api/external-scraper/drafts/${draft.id}/publish`, {
        method: 'POST',
        body: JSON.stringify({ autoGenerateMpn }),
      });
      onToast(`Produit « ${draft.name} » publié au Catalogue !`);
      if (editingDraft?.id === draft.id) setEditingDraft(null);
      await onRefresh();
    } catch (err: any) {
      onToast(err?.message || 'Erreur lors de la publication.', 'error');
    } finally {
      setPublishingId(null);
    }
  };

  const handleSaveSite = async () => {
    if (!siteModal || !siteModal.name?.trim() || !siteModal.domain?.trim()) {
      onToast('Veuillez indiquer le nom et le domaine du site externe.', 'error');
      return;
    }
    setSavingSite(true);
    try {
      if (siteModal.id) {
        await apiFetch(`/api/external-scraper/sites/${siteModal.id}`, {
          method: 'PUT',
          body: JSON.stringify(siteModal),
        });
        onToast(`Paramètres de « ${siteModal.name} » enregistrés.`);
      } else {
        await apiFetch('/api/external-scraper/sites', {
          method: 'POST',
          body: JSON.stringify(siteModal),
        });
        onToast(`Site externe « ${siteModal.name} » ajouté.`);
      }
      setSiteModal(null);
      await onRefresh();
    } catch (err: any) {
      onToast(err?.message || 'Erreur enregistrement du site externe.', 'error');
    } finally {
      setSavingSite(false);
    }
  };

  const handleSyncSite = async (siteId: number | 'all') => {
    setSyncingSiteId(siteId);
    try {
      const endpoint =
        siteId === 'all' ? '/api/external-scraper/sync-all' : `/api/external-scraper/sites/${siteId}/sync`;
      const res = await apiFetch<{ message: string }>(endpoint, { method: 'POST' });
      onToast(res.message || 'Synchronisation terminée.');
      await onRefresh();
    } catch (err: any) {
      onToast(err?.message || 'Erreur lors de la synchronisation.', 'error');
    } finally {
      setSyncingSiteId(null);
    }
  };

  const renderAvailabilityBadge = (av: string, qty: number) => {
    if (av === 'out_of_stock' || qty <= 0) {
      return (
        <span className="px-2 py-0.5 rounded bg-red-100 text-red-700 text-[10px] font-bold">
          Rupture (0)
        </span>
      );
    }
    if (av === 'preorder') {
      return (
        <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
          Précommande ({qty})
        </span>
      );
    }
    return (
      <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">
        En stock ({qty})
      </span>
    );
  };

  return (
    <div className="space-y-4">
      {/* En-tête */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Globe className="w-4 h-4 text-cyan-700" />
              Scraping sites externes — Pré-import brouillons &amp; Suivi automatique
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Éditez vos produits scrapés avant publication au catalogue et planifiez les fréquences de mise à jour des
              prix, disponibilités et quantités par site externe.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {onOpenMarginRulesExternal && (
              <button
                type="button"
                onClick={onOpenMarginRulesExternal}
                className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Settings className="w-3.5 h-3.5" />
                Règles de prix Scraping externe
              </button>
            )}
            {canWrite && (
              <>
                <button
                  type="button"
                  disabled={syncingSiteId !== null}
                  onClick={() => handleSyncSite('all')}
                  className="px-3 py-1.5 bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncingSiteId === 'all' ? 'animate-spin' : ''}`} />
                  Tout synchroniser
                </button>
                <button
                  type="button"
                  onClick={() => setShowQuickScrape((v) => !v)}
                  className="px-3.5 py-1.5 bg-cyan-700 hover:bg-cyan-800 text-white text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Scraper un nouveau produit
                </button>
              </>
            )}
          </div>
        </div>

        {/* Barre rapide de scraping */}
        {showQuickScrape && (
          <ExternalScraperPanel
            categories={data.categories}
            sites={sites}
            onToast={onToast}
            onDraftCreated={async (draft, site, warning) => {
              onToast(
                warning
                  ? `Brouillon créé (${site.domain}) : ${warning}`
                  : `Produit « ${draft.name} » scrapé depuis ${site.domain}.`
              );
              await onRefresh();
              setSubTab('drafts');
              setEditingDraft(draft);
            }}
          />
        )}

        {/* Sous-onglets */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setSubTab('drafts')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer ${
                subTab === 'drafts'
                  ? 'bg-cyan-700 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <Package className="w-3.5 h-3.5" />
              Brouillons pré-importés
              <span className="px-1.5 py-0.5 rounded bg-black/15 text-[10px] font-mono">
                {drafts.filter((d) => d.status === 'draft').length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('sites')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer ${
                subTab === 'sites'
                  ? 'bg-cyan-700 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              Sites externes &amp; Fréquences de MAJ
              <span className="px-1.5 py-0.5 rounded bg-black/15 text-[10px] font-mono">{sites.length}</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('tracked')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer ${
                subTab === 'tracked'
                  ? 'bg-cyan-700 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              Produits publiés suivis &amp; Journal
              <span className="px-1.5 py-0.5 rounded bg-black/15 text-[10px] font-mono">
                {drafts.filter((d) => d.status === 'published').length}
              </span>
            </button>
          </div>

          {(subTab === 'drafts' || subTab === 'tracked') && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Rechercher un produit..."
                  className="pl-8 pr-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white w-48"
                />
              </div>
              <select
                value={siteFilter}
                onChange={(e) => setSiteFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
              >
                <option value="all">Tous les sites externes ({uniqueDomains.length})</option>
                {uniqueDomains.map((dom) => (
                  <option key={dom} value={dom}>
                    {dom}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      {/* ONGLET 1 : BROUILLONS PRÉ-IMPORTÉS */}
      {subTab === 'drafts' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          {draftItems.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <Globe className="w-8 h-8 text-slate-300 mx-auto" />
              <div className="text-sm font-semibold text-slate-700">Aucun brouillon de scraping externe</div>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Utilisez le bouton « Scraper un nouveau produit » ci-dessus ou « Créer nouveau produit → Scraping site
                externe » dans le Catalogue pour pré-importer des fiches produits.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="text-left px-3 py-2.5 font-semibold">Produit scrapé</th>
                    <th className="text-left px-3 py-2.5 font-semibold">Site externe</th>
                    <th className="text-right px-3 py-2.5 font-semibold">Prix scrapé</th>
                    <th className="text-right px-3 py-2.5 font-semibold">PV calculé TTC</th>
                    <th className="text-center px-3 py-2.5 font-semibold">Dispo / Stock</th>
                    <th className="text-center px-3 py-2.5 font-semibold">Médias / Décl.</th>
                    <th className="text-right px-3 py-2.5 font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {draftItems.map((d) => {
                    const appliedRule = data.marginRules.find((r) => r.id === d.marginRuleId);
                    return (
                      <tr key={d.id} className="hover:bg-slate-50/70">
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-2.5">
                            {d.images?.[0] ? (
                              <img
                                src={d.images[0]}
                                alt={d.name}
                                referrerPolicy="no-referrer"
                                className="w-10 h-10 rounded object-cover border border-slate-200 shrink-0"
                              />
                            ) : (
                              <div className="w-10 h-10 rounded bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 shrink-0">
                                <Package className="w-4 h-4" />
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="font-semibold text-slate-900 truncate max-w-[260px]">{d.name}</div>
                              <div className="text-[11px] text-slate-500 flex items-center gap-2">
                                <span className="font-mono">{d.sku}</span>
                                {d.brandName && <span>· {d.brandName}</span>}
                                {d.ean13 && <span className="font-mono">· EAN {d.ean13}</span>}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="font-semibold text-cyan-800">{d.siteName || d.siteDomain}</div>
                          <a
                            href={d.sourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[11px] text-slate-500 hover:text-cyan-700 inline-flex items-center gap-1"
                          >
                            <span>{d.siteDomain}</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <div className="font-semibold text-slate-900">{formatEur(d.priceTtcScraped)} TTC</div>
                          <div className="text-[10px] text-slate-500">
                            {formatEur(d.priceHtScraped)} HT (TVA {d.taxRate}%)
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <div className="font-bold text-emerald-700">{formatEur(d.salePriceTtc)}</div>
                          <div className="text-[10px] text-slate-500">
                            Marge {formatEur(d.marginAmount)} ({d.marginPercent}%)
                          </div>
                          {appliedRule && (
                            <div className="text-[10px] text-cyan-700 truncate max-w-[140px] ml-auto">
                              Règle : {appliedRule.name}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-center">
                          {renderAvailabilityBadge(d.availability, d.stockQuantity)}
                        </td>
                        <td className="px-3 py-2.5 text-center text-[11px] text-slate-600">
                          <div>{d.images?.length || 0} photo(s)</div>
                          <div>{d.variants?.length || 0} déclinaison(s)</div>
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setEditingDraft(d)}
                              className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded font-semibold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Edit3 className="w-3 h-3" /> Éditer
                            </button>
                            {canWrite && (
                              <button
                                type="button"
                                disabled={publishingId === d.id}
                                onClick={() => handlePublishDraft(d)}
                                className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                              >
                                {publishingId === d.id ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <UploadCloud className="w-3 h-3" />
                                )}
                                Publier
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() =>
                                  requestDelete({
                                    title: 'Supprimer ce brouillon scrapé',
                                    itemName: d.name,
                                    canDelete,
                                    roleName: data.currentEmployee?.roleName,
                                    onConfirm: async () => {
                                      await apiFetch(`/api/external-scraper/drafts/${d.id}`, { method: 'DELETE' });
                                      onToast('Brouillon supprimé.');
                                      await onRefresh();
                                    },
                                  })
                                }
                                className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                                title="Supprimer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ONGLET 2 : SITES EXTERNES & FRÉQUENCES DE MAJ */}
      {subTab === 'sites' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-xs text-slate-600">
              Configurez ici les fréquences de vérification (prix, disponibilité, quantité en stock) pour chaque site
              externe scrapé.
            </p>
            {canWrite && (
              <button
                type="button"
                onClick={() =>
                  setSiteModal({
                    name: '',
                    domain: '',
                    baseUrl: '',
                    syncEnabled: true,
                    priceSyncFrequency: '24h',
                    availabilitySyncFrequency: '6h',
                    stockQtySyncFrequency: '12h',
                    autoUpdateProductPrice: true,
                    autoDisableOutOfStock: true,
                    defaultTaxRate: 20,
                    defaultShippingCostHt: 0,
                    defaultMarginRuleId: null,
                    currency: 'EUR',
                    notes: '',
                    isActive: true,
                  })
                }
                className="px-3 py-1.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Ajouter un site externe
              </button>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            {sites.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                Aucun site externe configuré pour le moment. Ils sont créés automatiquement dès votre premier scraping
                ou manuellement via le bouton ci-dessus.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="text-left px-3 py-2.5 font-semibold">Site externe</th>
                      <th className="text-left px-3 py-2.5 font-semibold">Fréquences de MAJ</th>
                      <th className="text-left px-3 py-2.5 font-semibold">Automatisation</th>
                      <th className="text-left px-3 py-2.5 font-semibold">Produits liés</th>
                      <th className="text-left px-3 py-2.5 font-semibold">Dernière sync</th>
                      <th className="text-right px-3 py-2.5 font-semibold">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {sites.map((s) => {
                      const linkedCount = drafts.filter((d) => d.siteDomain === s.domain && d.status !== 'archived').length;
                      const defRule = data.marginRules.find((r) => r.id === s.defaultMarginRuleId);
                      return (
                        <tr key={s.id} className="hover:bg-slate-50/70">
                          <td className="px-3 py-2.5">
                            <div className="font-bold text-slate-900">{s.name}</div>
                            <a
                              href={s.baseUrl || `https://${s.domain}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[11px] text-cyan-700 hover:underline inline-flex items-center gap-1"
                            >
                              {s.domain}
                              <ExternalLink className="w-3 h-3" />
                            </a>
                            <div className="text-[10px] text-slate-500 mt-0.5">
                              TVA déf. {s.defaultTaxRate}% · Port déf. {formatEur(s.defaultShippingCostHt)}
                              {defRule ? ` · Règle : ${defRule.name}` : ''}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 space-y-1 text-[11px]">
                            <div>
                              Prix : <strong>{s.priceSyncFrequency}</strong>
                            </div>
                            <div>
                              Disponibilité : <strong>{s.availabilitySyncFrequency}</strong>
                            </div>
                            <div>
                              Quantité : <strong>{s.stockQtySyncFrequency}</strong>
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-[11px] space-y-1">
                            <div>
                              Sync auto :{' '}
                              <span className={s.syncEnabled ? 'text-emerald-700 font-bold' : 'text-slate-400'}>
                                {s.syncEnabled ? 'Activée' : 'Désactivée'}
                              </span>
                            </div>
                            <div className="text-slate-600">
                              {s.autoUpdateProductPrice ? '✓ MAJ prix vente auto' : '✗ Prix figés'}
                            </div>
                            <div className="text-slate-600">
                              {s.autoDisableOutOfStock ? '✓ Désactiver si rupture' : '✗ Garder actif'}
                            </div>
                          </td>
                          <td className="px-3 py-2.5">
                            <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-800 font-mono font-bold">
                              {linkedCount} fiche(s)
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-[11px]">
                            {s.lastSyncedAt ? (
                              <>
                                <div className="text-slate-700">
                                  {new Date(s.lastSyncedAt).toLocaleString('fr-FR')}
                                </div>
                                <div
                                  className={
                                    s.lastSyncStatus === 'error'
                                      ? 'text-red-600'
                                      : s.lastSyncStatus === 'warning'
                                        ? 'text-amber-700'
                                        : 'text-emerald-700'
                                  }
                                >
                                  {s.lastSyncMessage || s.lastSyncStatus}
                                </div>
                              </>
                            ) : (
                              <span className="text-slate-400">Jamais synchronisé</span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              {canWrite && (
                                <>
                                  <button
                                    type="button"
                                    disabled={syncingSiteId !== null}
                                    onClick={() => handleSyncSite(s.id)}
                                    className="px-2.5 py-1 bg-cyan-700 hover:bg-cyan-800 text-white rounded font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                  >
                                    <RefreshCw
                                      className={`w-3 h-3 ${syncingSiteId === s.id ? 'animate-spin' : ''}`}
                                    />
                                    Sync
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setSiteModal(s)}
                                    className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded font-semibold inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <Settings className="w-3 h-3" /> Config
                                  </button>
                                </>
                              )}
                              {canDelete && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    requestDelete({
                                      title: 'Supprimer ce site externe',
                                      itemName: `${s.name} (${s.domain})`,
                                      canDelete,
                                      roleName: data.currentEmployee?.roleName,
                                      onConfirm: async () => {
                                        await apiFetch(`/api/external-scraper/sites/${s.id}`, { method: 'DELETE' });
                                        onToast('Site externe supprimé.');
                                        await onRefresh();
                                      },
                                    })
                                  }
                                  className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ONGLET 3 : PRODUITS PUBLIÉS SUIVIS & JOURNAL */}
      {subTab === 'tracked' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-800">
              Produits publiés au Catalogue liés à un site externe ({publishedItems.length})
            </div>
            {publishedItems.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                Aucun produit scrapé n&apos;a encore été publié au Catalogue.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="text-left px-3 py-2 font-semibold">Produit</th>
                      <th className="text-left px-3 py-2 font-semibold">Site externe</th>
                      <th className="text-right px-3 py-2 font-semibold">Prix source TTC</th>
                      <th className="text-right px-3 py-2 font-semibold">PV Catalogue TTC</th>
                      <th className="text-center px-3 py-2 font-semibold">Dispo / Stock</th>
                      <th className="text-left px-3 py-2 font-semibold">Dernier contrôle</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {publishedItems.map((p) => (
                      <tr key={p.id}>
                        <td className="px-3 py-2">
                          <div className="font-semibold text-slate-900">{p.name}</div>
                          <div className="text-[11px] text-slate-500">
                            ID Catalogue #{p.publishedProductId || '-'} · SKU {p.sku}
                          </div>
                        </td>
                        <td className="px-3 py-2">
                          <a
                            href={p.sourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-cyan-700 hover:underline inline-flex items-center gap-1 font-medium"
                          >
                            {p.siteDomain}
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </td>
                        <td className="px-3 py-2 text-right font-medium">{formatEur(p.priceTtcScraped)}</td>
                        <td className="px-3 py-2 text-right font-bold text-emerald-700">
                          {formatEur(p.salePriceTtc)}
                        </td>
                        <td className="px-3 py-2 text-center">
                          {renderAvailabilityBadge(p.availability, p.stockQuantity)}
                        </td>
                        <td className="px-3 py-2 text-[11px] text-slate-600">
                          <div>{new Date(p.lastScrapedAt).toLocaleString('fr-FR')}</div>
                          {p.lastSyncError && <div className="text-red-600">{p.lastSyncError}</div>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Journal des synchronisations */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-slate-800">
              <span>Historique des extractions &amp; synchronisations ({logs.length})</span>
              <LogPeriodPurgeBar
                section="external_scrape_logs"
                sectionLabel="Journaux Scraping externe"
                onPurged={onRefresh}
                onToast={onToast}
                canDelete={canDelete}
                requestDelete={requestDelete}
                compact
              />
            </div>
            {logs.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">Aucun événement enregistré.</div>
            ) : (
              <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto text-xs">
                {logs.map((l) => (
                  <div key={l.id} className="px-4 py-2.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 min-w-0">
                      {l.status === 'error' ? (
                        <AlertTriangle className="w-3.5 h-3.5 text-red-600 shrink-0" />
                      ) : l.status === 'warning' ? (
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      )}
                      <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 shrink-0">
                        {l.siteDomain || 'global'}
                      </span>
                      <span className="text-slate-800 truncate">{l.message}</span>
                    </div>
                    <span className="text-[11px] text-slate-400 whitespace-nowrap">
                      {new Date(l.createdAt).toLocaleString('fr-FR')}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODALE D'ÉDITION COMPLÈTE D'UN BROUILLON SCRAPÉ */}
      {editingDraft && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-xl border border-slate-200 max-w-4xl w-full my-auto shadow-xl overflow-hidden">
            <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900 truncate">
                  Édition du brouillon scrapé — {editingDraft.siteDomain}
                </h3>
                <a
                  href={editingDraft.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[11px] text-cyan-700 hover:underline inline-flex items-center gap-1 truncate max-w-xl"
                >
                  {editingDraft.sourceUrl}
                  <ExternalLink className="w-3 h-3 shrink-0" />
                </a>
              </div>
              <button
                type="button"
                onClick={() => setEditingDraft(null)}
                className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 max-h-[75vh] overflow-y-auto space-y-4 text-xs">
              {/* Identité produit */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                    <label className="block font-semibold text-slate-700">Nom du produit</label>
                    <SeoCounterBadge
                      length={(editingDraft.name || '').length}
                      max={GOOGLE_PRODUCT_TITLE_MAX}
                      label={`max ${GOOGLE_PRODUCT_TITLE_MAX} car. Google (et ${PRESTASHOP_PRODUCT_TITLE_MAX} Prestashop)`}
                    />
                  </div>
                  <input
                    type="text"
                    value={editingDraft.name}
                    onChange={(e) => setEditingDraft({ ...editingDraft, name: e.target.value })}
                    className={getSeoInputClasses((editingDraft.name || '').length, GOOGLE_PRODUCT_TITLE_MAX, 'w-full px-3 py-1.5 border rounded-md transition-colors')}
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">SKU Boutique</label>
                  <input
                    type="text"
                    value={editingDraft.sku}
                    onChange={(e) => setEditingDraft({ ...editingDraft, sku: e.target.value })}
                    className={`w-full px-3 py-1.5 border rounded-md font-mono ${
                      editSkuDup ? 'border-red-500 bg-red-100 text-red-900' : 'border-slate-300'
                    }`}
                  />
                  {editSkuDup && (
                    <p className="text-[10px] font-semibold text-red-700 mt-0.5">
                      Doublon SKU : déjà présent sur « {editSkuDup.matchedProductName} »
                    </p>
                  )}
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">EAN-13 Boutique (auto-généré si vide)</label>
                  <input
                    type="text"
                    value={editingDraft.ean13}
                    onChange={(e) => setEditingDraft({ ...editingDraft, ean13: e.target.value })}
                    className={`w-full px-3 py-1.5 border rounded-md font-mono ${
                      editEanDup ? 'border-red-500 bg-red-100 text-red-900' : 'border-slate-300'
                    }`}
                  />
                  {editEanDup && (
                    <p className="text-[10px] font-semibold text-red-700 mt-0.5">
                      Doublon EAN-13 : déjà présent sur « {editEanDup.matchedProductName} »
                    </p>
                  )}
                </div>
                <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-md px-3 py-2">
                  <div className="text-[10px] text-slate-500">
                    Réf. source site externe (informative) : <strong className="font-mono text-slate-700">{editingDraft.siteDomain}</strong>
                  </div>
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-indigo-800 bg-indigo-50 border border-indigo-200 px-2.5 py-1 rounded cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoGenerateMpn}
                      onChange={(e) => setAutoGenerateMpn(e.target.checked)}
                    />
                    <Barcode className="w-3.5 h-3.5 text-indigo-600" />
                    <span>Générer le code MPN (produits &amp; variantes)</span>
                  </label>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Marque</label>
                  <input
                    type="text"
                    value={editingDraft.brandName}
                    onChange={(e) => setEditingDraft({ ...editingDraft, brandName: e.target.value })}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Catégorie</label>
                  <select
                    value={editingDraft.categoryId ?? ''}
                    onChange={(e) =>
                      setEditingDraft({ ...editingDraft, categoryId: e.target.value ? Number(e.target.value) : null })
                    }
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-md bg-white"
                  >
                    <option value="">-- Sans catégorie --</option>
                    {data.categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.parentId ? `↳ ${c.name}` : c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Prix, TVA, Règle de marge & Stock */}
              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-800">Prix, TVA, Marge &amp; Disponibilité</span>
                  <button
                    type="button"
                    disabled={savingDraft}
                    onClick={() => handleSaveDraft(true)}
                    className="px-2.5 py-1 bg-cyan-700 hover:bg-cyan-800 text-white rounded text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3" /> Recalculer PV selon règle de marge
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div>
                    <label className="block text-[11px] text-slate-600 mb-1">Prix source TTC (€)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={editingDraft.priceTtcScraped}
                      onChange={(e) =>
                        setEditingDraft({ ...editingDraft, priceTtcScraped: Number(e.target.value) || 0 })
                      }
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-600 mb-1">TVA (%)</label>
                    <input
                      type="number"
                      step="0.1"
                      value={editingDraft.taxRate}
                      onChange={(e) => setEditingDraft({ ...editingDraft, taxRate: Number(e.target.value) || 20 })}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-600 mb-1">Frais de port HT (€)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={editingDraft.shippingCostHt}
                      onChange={(e) =>
                        setEditingDraft({ ...editingDraft, shippingCostHt: Number(e.target.value) || 0 })
                      }
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-600 mb-1">Règle de marge</label>
                    <select
                      value={editingDraft.marginRuleId ?? ''}
                      onChange={(e) =>
                        setEditingDraft({
                          ...editingDraft,
                          marginRuleId: e.target.value ? Number(e.target.value) : null,
                        })
                      }
                      className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white"
                    >
                      <option value="">Auto (meilleure règle)</option>
                      {data.marginRules.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-emerald-700 font-semibold mb-1">PV Vente TTC (€)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={editingDraft.salePriceTtc}
                      onChange={(e) => {
                        const ttc = Number(e.target.value) || 0;
                        const ht = Number((ttc / (1 + (editingDraft.taxRate || 20) / 100)).toFixed(2));
                        setEditingDraft({ ...editingDraft, salePriceTtc: ttc, salePriceHt: ht });
                      }}
                      className="w-full px-2.5 py-1.5 border border-emerald-300 rounded bg-emerald-50/40 font-bold text-emerald-900"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-600 mb-1">Disponibilité</label>
                    <select
                      value={editingDraft.availability}
                      onChange={(e) =>
                        setEditingDraft({
                          ...editingDraft,
                          availability: e.target.value as ExternalScrapeDraft['availability'],
                        })
                      }
                      className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white"
                    >
                      <option value="in_stock">En stock</option>
                      <option value="out_of_stock">Rupture de stock</option>
                      <option value="preorder">Précommande</option>
                      <option value="unknown">Inconnu</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-600 mb-1">Quantité stock</label>
                    <input
                      type="number"
                      min="0"
                      value={editingDraft.stockQuantity}
                      onChange={(e) =>
                        setEditingDraft({ ...editingDraft, stockQuantity: Math.max(0, Number(e.target.value) || 0) })
                      }
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                    />
                  </div>
                  <div className="flex items-end pb-1">
                    <label className="inline-flex items-center gap-2 text-[11px] font-medium cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editingDraft.syncEnabled}
                        onChange={(e) => setEditingDraft({ ...editingDraft, syncEnabled: e.target.checked })}
                      />
                      Suivre prix &amp; stock auto
                    </label>
                  </div>
                </div>
              </div>

              {/* Résumé & Description complète */}
              <div className="space-y-2.5">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Résumé produit (description courte)</label>
                  <RichHtmlEditor
                    value={editingDraft.shortDescription}
                    onChange={(html) => setEditingDraft({ ...editingDraft, shortDescription: html })}
                    minHeightPx={110}
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Description complète</label>
                  <RichHtmlEditor
                    value={editingDraft.description}
                    onChange={(html) => setEditingDraft({ ...editingDraft, description: html })}
                    minHeightPx={180}
                  />
                </div>
              </div>

              {/* Photos extraites */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="font-semibold text-slate-700 flex items-center gap-1.5">
                    <ImageIcon className="w-3.5 h-3.5 text-blue-700" />
                    Photos extraites ({editingDraft.images.length})
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="url"
                      value={newImageUrl}
                      onChange={(e) => setNewImageUrl(e.target.value)}
                      placeholder="https://... (ajouter photo)"
                      className="px-2 py-1 text-[11px] border border-slate-300 rounded w-56"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const trimmed = newImageUrl.trim();
                        if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://')) return;
                        setEditingDraft({ ...editingDraft, images: [...editingDraft.images, trimmed] });
                        setNewImageUrl('');
                      }}
                      className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 rounded text-[11px] font-semibold cursor-pointer"
                    >
                      + Ajouter
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {editingDraft.images.map((img, idx) => (
                    <div key={`${img}-${idx}`} className="relative group w-20 h-20 rounded border border-slate-200 overflow-hidden bg-slate-50">
                      <img src={img} alt="" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={() =>
                          setEditingDraft({
                            ...editingDraft,
                            images: editingDraft.images.filter((_, i) => i !== idx),
                          })
                        }
                        className="absolute top-0.5 right-0.5 p-0.5 bg-red-600 text-white rounded opacity-0 group-hover:opacity-100 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Combinaisons / Déclinaisons */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="font-semibold text-slate-700 flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-indigo-700" />
                    Combinaisons / Déclinaisons ({editingDraft.variants.length})
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const next: ExternalScrapeVariant = {
                        label: `Modèle ${editingDraft.variants.length + 1}`,
                        attributes: { Modèle: `Option ${editingDraft.variants.length + 1}` },
                        priceTtc: editingDraft.priceTtcScraped,
                        stockQuantity: 10,
                        availability: 'in_stock',
                        sku: `${editingDraft.sku}-V${editingDraft.variants.length + 1}`,
                        ean13: '',
                      };
                      setEditingDraft({ ...editingDraft, variants: [...editingDraft.variants, next] });
                    }}
                    className="px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 rounded text-[11px] font-semibold cursor-pointer"
                  >
                    + Ajouter déclinaison
                  </button>
                </div>
                {editingDraft.variants.length > 0 && (
                  <div className="space-y-1.5">
                    {editingDraft.variants.map((v, idx) => (
                      <div key={idx} className="grid grid-cols-12 gap-2 items-center p-2 rounded bg-slate-50 border border-slate-200">
                        <input
                          type="text"
                          value={v.label}
                          onChange={(e) => {
                            const list = [...editingDraft.variants];
                            list[idx] = { ...v, label: e.target.value };
                            setEditingDraft({ ...editingDraft, variants: list });
                          }}
                          className="col-span-4 px-2 py-1 border border-slate-300 rounded bg-white text-[11px]"
                          placeholder="Couleur / Taille / Modèle"
                        />
                        <input
                          type="text"
                          value={v.sku}
                          onChange={(e) => {
                            const list = [...editingDraft.variants];
                            list[idx] = { ...v, sku: e.target.value };
                            setEditingDraft({ ...editingDraft, variants: list });
                          }}
                          className="col-span-3 px-2 py-1 border border-slate-300 rounded bg-white text-[11px] font-mono"
                          placeholder="SKU"
                        />
                        <input
                          type="number"
                          step="0.01"
                          value={v.priceTtc}
                          onChange={(e) => {
                            const list = [...editingDraft.variants];
                            list[idx] = { ...v, priceTtc: Number(e.target.value) || 0 };
                            setEditingDraft({ ...editingDraft, variants: list });
                          }}
                          className="col-span-2 px-2 py-1 border border-slate-300 rounded bg-white text-[11px]"
                          placeholder="Prix TTC"
                        />
                        <input
                          type="number"
                          min="0"
                          value={v.stockQuantity}
                          onChange={(e) => {
                            const list = [...editingDraft.variants];
                            list[idx] = { ...v, stockQuantity: Math.max(0, Number(e.target.value) || 0) };
                            setEditingDraft({ ...editingDraft, variants: list });
                          }}
                          className="col-span-2 px-2 py-1 border border-slate-300 rounded bg-white text-[11px]"
                          placeholder="Qté"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setEditingDraft({
                              ...editingDraft,
                              variants: editingDraft.variants.filter((_, i) => i !== idx),
                            })
                          }
                          className="col-span-1 p-1 text-red-500 hover:text-red-700 cursor-pointer flex justify-center"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setEditingDraft(null)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md cursor-pointer"
              >
                Fermer
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={savingDraft || editHasDup}
                  onClick={() => handleSaveDraft(false)}
                  className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  {editHasDup ? 'Doublon détecté — bloqué' : savingDraft ? 'Enregistrement...' : 'Enregistrer le brouillon'}
                </button>
                <button
                  type="button"
                  disabled={publishingId === editingDraft.id || editHasDup}
                  onClick={async () => {
                    await handleSaveDraft(false);
                    await handlePublishDraft(editingDraft);
                  }}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <UploadCloud className="w-3.5 h-3.5" />
                  Finaliser &amp; Publier au Catalogue
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODALE CONFIGURATION SITE EXTERNE & FRÉQUENCES */}
      {siteModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-xl border border-slate-200 max-w-xl w-full my-auto shadow-xl overflow-hidden">
            <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                {siteModal.id ? `Configurer « ${siteModal.name} »` : 'Ajouter un site externe à surveiller'}
              </h3>
              <button
                type="button"
                onClick={() => setSiteModal(null)}
                className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Nom du site *</label>
                  <input
                    type="text"
                    value={siteModal.name || ''}
                    onChange={(e) => setSiteModal({ ...siteModal, name: e.target.value })}
                    placeholder="Ex: Leroy Merlin, IKEA, ManoMano..."
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Domaine *</label>
                  <input
                    type="text"
                    value={siteModal.domain || ''}
                    onChange={(e) => setSiteModal({ ...siteModal, domain: e.target.value })}
                    placeholder="Ex: leroymerlin.fr"
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-md font-mono"
                  />
                </div>
              </div>

              <div className="p-3 rounded-lg bg-cyan-50/50 border border-cyan-200 space-y-2.5">
                <div className="font-bold text-cyan-950">Fréquences de mise à jour automatique</div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">MAJ Prix</label>
                    <select
                      value={siteModal.priceSyncFrequency || '24h'}
                      onChange={(e) =>
                        setSiteModal({ ...siteModal, priceSyncFrequency: e.target.value as ExternalSyncFrequency })
                      }
                      className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white"
                    >
                      {FREQ_OPTIONS.map((f) => (
                        <option key={f.value} value={f.value}>
                          {f.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">MAJ Disponibilité</label>
                    <select
                      value={siteModal.availabilitySyncFrequency || '6h'}
                      onChange={(e) =>
                        setSiteModal({
                          ...siteModal,
                          availabilitySyncFrequency: e.target.value as ExternalSyncFrequency,
                        })
                      }
                      className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white"
                    >
                      {FREQ_OPTIONS.map((f) => (
                        <option key={f.value} value={f.value}>
                          {f.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">MAJ Quantité / Stock</label>
                    <select
                      value={siteModal.stockQtySyncFrequency || '12h'}
                      onChange={(e) =>
                        setSiteModal({
                          ...siteModal,
                          stockQtySyncFrequency: e.target.value as ExternalSyncFrequency,
                        })
                      }
                      className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white"
                    >
                      {FREQ_OPTIONS.map((f) => (
                        <option key={f.value} value={f.value}>
                          {f.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">TVA par défaut (%)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={siteModal.defaultTaxRate ?? 20}
                    onChange={(e) => setSiteModal({ ...siteModal, defaultTaxRate: Number(e.target.value) || 20 })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Port HT par défaut (€)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={siteModal.defaultShippingCostHt ?? 0}
                    onChange={(e) => setSiteModal({ ...siteModal, defaultShippingCostHt: Number(e.target.value) || 0 })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Règle de marge par défaut</label>
                  <select
                    value={siteModal.defaultMarginRuleId ?? ''}
                    onChange={(e) =>
                      setSiteModal({
                        ...siteModal,
                        defaultMarginRuleId: e.target.value ? Number(e.target.value) : null,
                      })
                    }
                    className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white"
                  >
                    <option value="">Auto (règles conditionnelles)</option>
                    {data.marginRules.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1.5 pt-1">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={siteModal.syncEnabled !== false}
                    onChange={(e) => setSiteModal({ ...siteModal, syncEnabled: e.target.checked })}
                  />
                  <span>Activer la synchronisation planifiée pour ce site</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={siteModal.autoUpdateProductPrice !== false}
                    onChange={(e) => setSiteModal({ ...siteModal, autoUpdateProductPrice: e.target.checked })}
                  />
                  <span>Recalculer et mettre à jour automatiquement le prix de vente au Catalogue si le prix change</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={siteModal.autoDisableOutOfStock !== false}
                    onChange={(e) => setSiteModal({ ...siteModal, autoDisableOutOfStock: e.target.checked })}
                  />
                  <span>Désactiver automatiquement le produit au Catalogue s&apos;il passe en rupture sur le site externe</span>
                </label>
              </div>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setSiteModal(null)}
                className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={savingSite}
                onClick={handleSaveSite}
                className="px-4 py-1.5 text-xs bg-blue-700 hover:bg-blue-800 text-white font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                {savingSite ? 'Enregistrement...' : 'Enregistrer'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
