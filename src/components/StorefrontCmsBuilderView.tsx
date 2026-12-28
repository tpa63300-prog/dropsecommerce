import React, { useMemo, useState } from 'react';
import { AdminStickyActionBar } from './AdminStickyActionBar.tsx';
import {
  Check,
  ExternalLink,
  Eye,
  EyeOff,
  FileCode2,
  Globe,
  GripVertical,
  Layout,
  Link2,
  Palette,
  Plus,
  Save,
  Search,
  ShoppingBag,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { BootstrapData, CmsPage, FooterLink } from '../types/erp.ts';
import {
  DEFAULT_STOREFRONT_CONFIG,
  STOREFRONT_THEMES,
  resolveStorefrontTheme,
  type ProductPageBlock,
  type StorefrontConfig,
  type StorefrontPageSection,
} from '../lib/storefrontThemes.ts';
import { apiFetch } from '../lib/api.ts';
import type { DeleteRequest } from './ConfirmDeleteModal.tsx';

interface Props {
  data: BootstrapData;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
  onRequestDelete: (req: DeleteRequest) => void;
  onOpenStorefront: () => void;
  canWrite: boolean;
  canDelete: boolean;
  roleName: string;
}

export function StorefrontCmsBuilderView({
  data,
  onRefresh,
  onToast,
  onRequestDelete,
  onOpenStorefront,
  canWrite,
  canDelete,
  roleName,
}: Props) {
  const [tab, setTab] = useState<'themes' | 'home_builder' | 'pdp_builder' | 'cms_pages' | 'footer_links'>('themes');

  // Hydrate full storefront config from companySettings
  const initialConfig: StorefrontConfig = useMemo(() => {
    const raw = (data.company?.storefrontConfig || {}) as Partial<StorefrontConfig>;
    return {
      ...DEFAULT_STOREFRONT_CONFIG,
      ...raw,
      overrides: {
        ...DEFAULT_STOREFRONT_CONFIG.overrides,
        ...(raw.overrides || {}),
      },
      homeSections:
        Array.isArray(raw.homeSections) && raw.homeSections.length > 0
          ? raw.homeSections
          : DEFAULT_STOREFRONT_CONFIG.homeSections,
      productPageBlocks:
        Array.isArray(raw.productPageBlocks) && raw.productPageBlocks.length > 0
          ? raw.productPageBlocks
          : DEFAULT_STOREFRONT_CONFIG.productPageBlocks,
      footerColumns:
        Array.isArray(raw.footerColumns) && raw.footerColumns.length > 0
          ? raw.footerColumns
          : DEFAULT_STOREFRONT_CONFIG.footerColumns,
      homeSeo: {
        ...DEFAULT_STOREFRONT_CONFIG.homeSeo,
        ...(raw.homeSeo || {}),
      },
    };
  }, [data.company?.storefrontConfig]);

  const [config, setConfig] = useState<StorefrontConfig>(initialConfig);
  const [savingConfig, setSavingConfig] = useState(false);

  // Theme filter
  const [themeCat, setThemeCat] = useState<string>('Tous');
  const [themeSearch, setThemeSearch] = useState('');

  // Drag state
  const [dragHomeId, setDragHomeId] = useState<string | null>(null);
  const [dragPdpKey, setDragPdpKey] = useState<string | null>(null);

  // CMS page modal
  const [editingCms, setEditingCms] = useState<Partial<CmsPage> | null>(null);
  const [savingCms, setSavingCms] = useState(false);

  // Footer link form
  const [newLink, setNewLink] = useState({
    columnKey: 'informations' as FooterLink['columnKey'],
    label: '',
    linkType: 'cms' as FooterLink['linkType'],
    targetValue: '',
    openNewTab: false,
  });

  const themeCategories = useMemo(
    () => ['Tous', ...Array.from(new Set(STOREFRONT_THEMES.map((t) => t.category)))],
    []
  );

  const filteredThemes = useMemo(() => {
    return STOREFRONT_THEMES.filter((t) => {
      if (themeCat !== 'Tous' && t.category !== themeCat) return false;
      if (themeSearch.trim()) {
        const q = themeSearch.toLowerCase();
        return t.name.toLowerCase().includes(q) || t.category.toLowerCase().includes(q);
      }
      return true;
    });
  }, [themeCat, themeSearch]);

  const resolvedTheme = useMemo(() => resolveStorefrontTheme(config), [config]);

  const handleSaveStorefrontConfig = async () => {
    if (!data.company) return;
    setSavingConfig(true);
    try {
      await apiFetch('/api/settings/company', {
        method: 'PUT',
        body: JSON.stringify({
          companyName: data.company.companyName,
          tradeName: data.company.tradeName,
          siret: data.company.siret,
          vatNumber: data.company.vatNumber,
          address: data.company.address,
          postalCode: data.company.postalCode,
          city: data.company.city,
          countryIso: data.company.countryIso,
          email: data.company.email,
          phone: data.company.phone,
          website: data.company.website,
          currency: data.company.currency,
          timezone: data.company.timezone,
          logoUrl: data.company.logoUrl,
          storefrontLogoUrl: data.company.storefrontLogoUrl,
          prepDelayMin: data.company.prepDelayMin,
          prepDelayMax: data.company.prepDelayMax,
          prepDelayUnit: data.company.prepDelayUnit,
          prepDelayLogoUrl: data.company.prepDelayLogoUrl,
          showPrepLogo: data.company.showPrepLogo,
          showPrepOnProduct: data.company.showPrepOnProduct,
          showPrepOnCart: data.company.showPrepOnCart,
          orderLayoutConfig: data.company.orderLayoutConfig,
          logRetentionDays: data.company.logRetentionDays,
          autoPurgeLogs: data.company.autoPurgeLogs,
          workspaceModulesConfig: data.company.workspaceModulesConfig,
          rgpdSettings: data.company.rgpdSettings,
          contactConfig: data.company.contactConfig,
          storefrontConfig: config,
        }),
      });
      await onRefresh();
      onToast('Configuration du Site Vitrine enregistrée et appliquée en direct.', 'success');
    } catch (e: any) {
      onToast(e.message || 'Erreur sauvegarde site vitrine.', 'error');
    } finally {
      setSavingConfig(false);
    }
  };

  // Drag & Drop Homepage Sections
  const handleDropHomeSection = (targetId: string) => {
    if (!dragHomeId || dragHomeId === targetId) return;
    const list = [...config.homeSections];
    const fromIdx = list.findIndex((s) => s.id === dragHomeId);
    const toIdx = list.findIndex((s) => s.id === targetId);
    if (fromIdx < 0 || toIdx < 0) return;
    const [moved] = list.splice(fromIdx, 1);
    moved.zone = list[toIdx]?.zone || moved.zone;
    list.splice(toIdx, 0, moved);
    const reordered = list.map((s, idx) => ({ ...s, order: idx + 1 }));
    setConfig({ ...config, homeSections: reordered });
    setDragHomeId(null);
  };

  const addCustomHomeSection = () => {
    const id = `sec_custom_${Date.now()}`;
    const next: StorefrontPageSection = {
      id,
      type: 'custom_text',
      title: 'Bloc personnalisé (HTML / Promo)',
      subtitle: 'Contenu libre éditable',
      visible: true,
      zone: 'main',
      order: config.homeSections.length + 1,
      titleSizePx: 20,
      customHtml: '<p>Ajoutez votre propre texte, avantages clients ou bannière HTML ici.</p>',
    };
    setConfig({ ...config, homeSections: [...config.homeSections, next] });
  };

  // Drag & Drop Product Page (PDP) Blocks
  const handleDropPdpBlock = (targetKey: string, targetZone?: ProductPageBlock['zone']) => {
    if (!dragPdpKey || dragPdpKey === targetKey) return;
    const list = [...config.productPageBlocks];
    const fromIdx = list.findIndex((b) => b.key === dragPdpKey);
    const toIdx = list.findIndex((b) => b.key === targetKey);
    if (fromIdx < 0) return;
    const [moved] = list.splice(fromIdx, 1);
    if (targetZone) moved.zone = targetZone;
    else if (toIdx >= 0) moved.zone = list[toIdx].zone;
    list.splice(toIdx >= 0 ? toIdx : list.length, 0, moved);
    setConfig({
      ...config,
      productPageBlocks: list.map((b, i) => ({ ...b, order: i + 1 })),
    });
    setDragPdpKey(null);
  };

  const handleHeroImageUpload = (file: File | null) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setConfig({
          ...config,
          overrides: { ...config.overrides, heroImageUrl: reader.result },
        });
      }
    };
    reader.readAsDataURL(file);
  };

  // CMS Pages CRUD
  const openNewCms = (pageType: 'cms' | 'custom_page') => {
    setEditingCms({
      title: '',
      slug: '',
      pageType,
      editorMode: 'html',
      contentHtml: '<h2>Titre de la page</h2><p>Rédigez votre contenu ici...</p>',
      contentText: '',
      blocksConfig: [],
      metaTitle: '',
      metaDescription: '',
      metaKeywords: '',
      robotsIndex: true,
      robotsFollow: true,
      showInFooter: pageType === 'cms',
      footerColumn: 'informations',
      showInHeader: pageType === 'custom_page',
      isActive: true,
      sortOrder: (data.cmsPages || []).length + 1,
    });
  };

  const handleSaveCms = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCms || !editingCms.title?.trim()) return;
    setSavingCms(true);
    try {
      const slug =
        editingCms.slug?.trim() ||
        editingCms.title
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '');
      const payload = {
        ...editingCms,
        slug,
        metaTitle: editingCms.metaTitle || editingCms.title,
      };
      if (editingCms.id) {
        await apiFetch(`/api/cms-pages/${editingCms.id}`, { method: 'PUT', body: JSON.stringify(payload) });
        onToast('Page enregistrée.', 'success');
      } else {
        await apiFetch('/api/cms-pages', { method: 'POST', body: JSON.stringify(payload) });
        onToast('Nouvelle page créée.', 'success');
      }
      setEditingCms(null);
      await onRefresh();
    } catch (err: any) {
      onToast(err.message, 'error');
    } finally {
      setSavingCms(false);
    }
  };

  const handleCreateFooterLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLink.label.trim() || !newLink.targetValue.trim()) {
      onToast('Veuillez indiquer le libellé et la cible du lien.', 'error');
      return;
    }
    try {
      await apiFetch('/api/footer-links', {
        method: 'POST',
        body: JSON.stringify({
          ...newLink,
          isActive: true,
          sortOrder: (data.footerLinks || []).length + 1,
        }),
      });
      setNewLink({ ...newLink, label: '', targetValue: '' });
      await onRefresh();
      onToast('Lien ajouté au pied de page.', 'success');
    } catch (err: any) {
      onToast(err.message, 'error');
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Bar */}
      <div className="bg-white border border-slate-200 rounded-md p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-slate-900">
            Site Vitrine, 45 Thèmes, Builders Glisser-Déposer & Pages CMS
          </h1>
          <p className="text-xs text-slate-500">
            Personnalisez l’apparence complète de votre boutique en ligne, l’ordre des sections par glisser-déposer, les pages CMS/SEO et le pied de page.
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-2">
        {[
          { id: 'themes', label: `55 Thèmes (dont 10 Marketplaces)`, icon: Palette },
          { id: 'home_builder', label: 'Builder Accueil & Panier (Drag & Drop)', icon: Layout },
          { id: 'pdp_builder', label: 'Builder Page Produit (Drag & Drop)', icon: ShoppingBag },
          { id: 'cms_pages', label: `Pages CMS & Perso (${(data.cmsPages || []).length})`, icon: FileCode2 },
          { id: 'footer_links', label: `Pied de page (${(data.footerLinks || []).length})`, icon: Link2 },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as any)}
              className={`px-3 py-2 text-xs font-semibold rounded-md inline-flex items-center gap-1.5 ${
                tab === t.id
                  ? 'bg-blue-600 text-white'
                  : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: 55 THEMES (DONT 10 MARKETPLACES) & STYLE OVERRIDES */}
      {tab === 'themes' && (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
          <div className="xl:col-span-2 bg-white border border-slate-200 rounded-md p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1">
                {themeCategories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setThemeCat(cat)}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded cursor-pointer ${
                      themeCat === cat
                        ? cat === 'Marketplaces'
                          ? 'bg-orange-600 text-white'
                          : 'bg-slate-900 text-white'
                        : cat === 'Marketplaces'
                          ? 'bg-orange-50 text-orange-800 border border-orange-200 hover:bg-orange-100'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {cat === 'Marketplaces' ? 'Marketplaces (10)' : cat}
                  </button>
                ))}
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={themeSearch}
                  onChange={(e) => setThemeSearch(e.target.value)}
                  placeholder="Filtrer (Amazon, Temu, SHEIN...)"
                  className="pl-8 pr-3 py-1 text-xs border border-slate-300 rounded"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 max-h-[540px] overflow-y-auto pr-1">
              {filteredThemes.map((t) => {
                const selected = config.themeId === t.id;
                const isMp = Boolean(t.marketplaceStyle);
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() =>
                      setConfig({
                        ...config,
                        themeId: t.id,
                        overrides: {
                          ...config.overrides,
                          primaryColor: t.primaryColor,
                          accentColor: t.accentColor,
                          priceColor: t.priceColor,
                          promoColor: t.promoColor,
                          addToCartBg: t.primaryColor,
                        },
                      })
                    }
                    className={`text-left rounded-md border overflow-hidden transition cursor-pointer ${
                      selected
                        ? 'border-blue-600 ring-2 ring-blue-200'
                        : isMp
                          ? 'border-orange-200 hover:border-orange-400'
                          : 'border-slate-200 hover:border-slate-400'
                    }`}
                  >
                    {/* Miniature theme preview */}
                    <div className="h-16 p-2 flex flex-col justify-between" style={{ backgroundColor: t.canvasBg }}>
                      <div className="h-3.5 rounded-sm flex items-center justify-between px-1.5" style={{ backgroundColor: t.headerBg }}>
                        <span className="w-8 h-1.5 rounded-full" style={{ backgroundColor: t.headerText }} />
                        <span className="w-5 h-1.5 rounded-full" style={{ backgroundColor: t.searchAccent || t.primaryColor }} />
                      </div>
                      <div className="flex items-center gap-1.5">
                        <div className="flex-1 h-7 rounded-sm border p-1" style={{ backgroundColor: t.surfaceBg, borderColor: t.borderColor }}>
                          <div className="w-10 h-1.5 rounded-full mb-1" style={{ backgroundColor: t.textColor }} />
                          <div className="w-6 h-1.5 rounded-full" style={{ backgroundColor: t.priceColor }} />
                        </div>
                        <div className="w-8 h-5 rounded-sm" style={{ backgroundColor: t.primaryColor }} />
                      </div>
                    </div>
                    <div className="px-2.5 py-2 bg-white flex items-center justify-between gap-1">
                      <div className="min-w-0">
                        <div className="text-[11px] font-bold text-slate-900 truncate">{t.name}</div>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <span className={`text-[10px] ${isMp ? 'px-1.5 py-0.2 rounded bg-orange-100 text-orange-800 font-semibold' : 'text-slate-500'}`}>
                            {isMp ? 'Marketplace' : t.category}
                          </span>
                        </div>
                      </div>
                      {selected && <Check className="w-4 h-4 text-blue-600 shrink-0" />}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Style Overrides */}
          <div className="bg-white border border-slate-200 rounded-md p-4 space-y-3 text-xs">
            <h3 className="text-sm font-bold text-slate-900">Personnalisation fine du thème actif</h3>
            <p className="text-[11px] text-slate-500">
              Thème de base : <strong>{resolvedTheme.name}</strong>. Modifiez librement couleurs, tailles de polices, bouton « Ajouter au panier » et icônes stock.
            </p>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-slate-600 mb-1">Couleur primaire</label>
                <input
                  type="color"
                  value={config.overrides.primaryColor || resolvedTheme.primaryColor}
                  onChange={(e) => setConfig({ ...config, overrides: { ...config.overrides, primaryColor: e.target.value } })}
                  className="w-full h-8 border border-slate-300 rounded cursor-pointer"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">Couleur prix produit</label>
                <input
                  type="color"
                  value={config.overrides.priceColor || resolvedTheme.priceColor}
                  onChange={(e) => setConfig({ ...config, overrides: { ...config.overrides, priceColor: e.target.value } })}
                  className="w-full h-8 border border-slate-300 rounded cursor-pointer"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">Fond bouton Panier</label>
                <input
                  type="color"
                  value={config.overrides.addToCartBg || resolvedTheme.primaryColor}
                  onChange={(e) => setConfig({ ...config, overrides: { ...config.overrides, addToCartBg: e.target.value } })}
                  className="w-full h-8 border border-slate-300 rounded cursor-pointer"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">Texte bouton Panier</label>
                <input
                  type="color"
                  value={config.overrides.addToCartText || '#FFFFFF'}
                  onChange={(e) => setConfig({ ...config, overrides: { ...config.overrides, addToCartText: e.target.value } })}
                  className="w-full h-8 border border-slate-300 rounded cursor-pointer"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-slate-600 mb-1">Libellé bouton Panier</label>
                <input
                  type="text"
                  value={config.overrides.addToCartLabel || 'Ajouter au panier'}
                  onChange={(e) => setConfig({ ...config, overrides: { ...config.overrides, addToCartLabel: e.target.value } })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">Icône bouton Panier</label>
                <select
                  value={config.overrides.addToCartIcon || 'cart'}
                  onChange={(e) => setConfig({ ...config, overrides: { ...config.overrides, addToCartIcon: e.target.value as any } })}
                  className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white"
                >
                  <option value="cart">Caddie</option>
                  <option value="bag">Sac boutique</option>
                  <option value="plus">Signe +</option>
                  <option value="check">Coche</option>
                  <option value="none">Aucune icône</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-slate-600 mb-1">Titre Hero (px)</label>
                <input
                  type="number"
                  min={22}
                  max={64}
                  value={config.overrides.heroTitleSizePx || 40}
                  onChange={(e) => setConfig({ ...config, overrides: { ...config.overrides, heroTitleSizePx: Number(e.target.value) } })}
                  className="w-full px-2 py-1.5 border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">Prix PDP (px)</label>
                <input
                  type="number"
                  min={16}
                  max={48}
                  value={config.overrides.priceFontSizePx || 26}
                  onChange={(e) => setConfig({ ...config, overrides: { ...config.overrides, priceFontSizePx: Number(e.target.value) } })}
                  className="w-full px-2 py-1.5 border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">Arrondi (px)</label>
                <input
                  type="number"
                  min={0}
                  max={24}
                  value={config.overrides.radiusPx ?? resolvedTheme.radiusPx}
                  onChange={(e) => setConfig({ ...config, overrides: { ...config.overrides, radiusPx: Number(e.target.value) } })}
                  className="w-full px-2 py-1.5 border border-slate-300 rounded"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-slate-600 mb-1">Icône Stock</label>
                <select
                  value={config.overrides.stockIconStyle || 'check'}
                  onChange={(e) => setConfig({ ...config, overrides: { ...config.overrides, stockIconStyle: e.target.value as any } })}
                  className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white"
                >
                  <option value="check">Coche verte</option>
                  <option value="truck">Camion</option>
                  <option value="box">Colis</option>
                  <option value="none">Texte seul</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-600 mb-1">Couleur En stock</label>
                <input
                  type="color"
                  value={config.overrides.stockInColor || '#15803D'}
                  onChange={(e) => setConfig({ ...config, overrides: { ...config.overrides, stockInColor: e.target.value } })}
                  className="w-full h-8 border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">Couleur Rupture</label>
                <input
                  type="color"
                  value={config.overrides.stockOutColor || '#DC2626'}
                  onChange={(e) => setConfig({ ...config, overrides: { ...config.overrides, stockOutColor: e.target.value } })}
                  className="w-full h-8 border border-slate-300 rounded"
                />
              </div>
            </div>

            {/* Hero Texts & Image */}
            <div className="pt-2 border-t border-slate-200 space-y-2">
              <div className="font-semibold text-slate-800">Contenu de la bannière Hero</div>
              <input
                type="text"
                value={config.overrides.heroTitle || ''}
                onChange={(e) => setConfig({ ...config, overrides: { ...config.overrides, heroTitle: e.target.value } })}
                placeholder="Titre Hero"
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
              />
              <textarea
                rows={2}
                value={config.overrides.heroSubtitle || ''}
                onChange={(e) => setConfig({ ...config, overrides: { ...config.overrides, heroSubtitle: e.target.value } })}
                placeholder="Sous-titre Hero"
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
              />
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={config.overrides.heroCtaLabel || ''}
                  onChange={(e) => setConfig({ ...config, overrides: { ...config.overrides, heroCtaLabel: e.target.value } })}
                  placeholder="Texte bouton CTA"
                  className="flex-1 px-2.5 py-1.5 border border-slate-300 rounded"
                />
                <label className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded cursor-pointer inline-flex items-center gap-1">
                  <Upload className="w-3.5 h-3.5" /> Image Hero
                  <input type="file" accept="image/*" className="hidden" onChange={(e) => handleHeroImageUpload(e.target.files?.[0] || null)} />
                </label>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: HOMEPAGE & CART DRAG & DROP BUILDER */}
      {tab === 'home_builder' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-md p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Sections Page d’Accueil (Glisser-Déposer)</h3>
                <p className="text-[11px] text-slate-500">
                  Saisissez une ligne par sa poignée pour réorganiser l’ordre exact d’affichage sur la boutique.
                </p>
              </div>
              <button
                type="button"
                onClick={addCustomHomeSection}
                className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> Bloc personnalisé
              </button>
            </div>

            <div className="space-y-2">
              {config.homeSections.map((sec, idx) => (
                <div
                  key={sec.id}
                  draggable
                  onDragStart={() => setDragHomeId(sec.id)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => handleDropHomeSection(sec.id)}
                  className={`p-3 border rounded-md bg-slate-50 space-y-2 cursor-move ${
                    dragHomeId === sec.id ? 'border-blue-500 bg-blue-50 opacity-75' : 'border-slate-200'
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <GripVertical className="w-4 h-4 text-slate-400 shrink-0" />
                    <span className="text-[11px] font-mono bg-slate-200 text-slate-700 px-1.5 py-0.5 rounded">
                      #{idx + 1}
                    </span>
                    <input
                      type="text"
                      value={sec.title}
                      onChange={(e) => {
                        const next = [...config.homeSections];
                        next[idx] = { ...sec, title: e.target.value };
                        setConfig({ ...config, homeSections: next });
                      }}
                      className="flex-1 min-w-[160px] px-2 py-1 text-xs font-semibold bg-white border border-slate-300 rounded"
                    />
                    <select
                      value={sec.zone}
                      onChange={(e) => {
                        const next = [...config.homeSections];
                        next[idx] = { ...sec, zone: e.target.value as any };
                        setConfig({ ...config, homeSections: next });
                      }}
                      className="px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                    >
                      <option value="top">Zone Haut</option>
                      <option value="main">Zone Principale</option>
                      <option value="bottom">Zone Bas</option>
                    </select>
                    <input
                      type="number"
                      min={14}
                      max={40}
                      value={sec.titleSizePx || 22}
                      onChange={(e) => {
                        const next = [...config.homeSections];
                        next[idx] = { ...sec, titleSizePx: Number(e.target.value) };
                        setConfig({ ...config, homeSections: next });
                      }}
                      title="Taille du titre en pixels"
                      className="w-16 px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const next = [...config.homeSections];
                        next[idx] = { ...sec, visible: !sec.visible };
                        setConfig({ ...config, homeSections: next });
                      }}
                      className={`p-1.5 rounded ${sec.visible ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-500'}`}
                      title={sec.visible ? 'Visible' : 'Masquée'}
                    >
                      {sec.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                    </button>
                    {sec.type === 'custom_text' && (
                      <button
                        type="button"
                        onClick={() =>
                          setConfig({
                            ...config,
                            homeSections: config.homeSections.filter((s) => s.id !== sec.id),
                          })
                        }
                        className="p-1.5 text-red-600 hover:bg-red-50 rounded"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {sec.type === 'selected_categories' && (
                    <div className="pl-6 flex flex-wrap gap-1.5 pt-1">
                      <span className="text-[11px] text-slate-500 w-full">
                        Catégories à afficher (laisser vide = toutes les catégories actives) :
                      </span>
                      {data.categories.filter((c) => c.isActive).map((cat) => {
                        const chosen = (sec.categoryIds || []).includes(cat.id);
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() => {
                              const prevIds = sec.categoryIds || [];
                              const next = [...config.homeSections];
                              next[idx] = {
                                ...sec,
                                categoryIds: chosen ? prevIds.filter((i) => i !== cat.id) : [...prevIds, cat.id],
                              };
                              setConfig({ ...config, homeSections: next });
                            }}
                            className={`px-2 py-0.5 text-[11px] rounded border ${
                              chosen ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-700 border-slate-300'
                            }`}
                          >
                            {cat.name}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {sec.type === 'custom_text' && (
                    <textarea
                      rows={2}
                      value={sec.customHtml || ''}
                      onChange={(e) => {
                        const next = [...config.homeSections];
                        next[idx] = { ...sec, customHtml: e.target.value };
                        setConfig({ ...config, homeSections: next });
                      }}
                      className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded"
                      placeholder="Contenu HTML ou texte du bloc personnalisé..."
                    />
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Checkout / Carriers / SEO Controls */}
          <div className="space-y-4">
            <div className="bg-white border border-slate-200 rounded-md p-4 space-y-2.5 text-xs">
              <h3 className="text-sm font-bold text-slate-900">Panier, Compte Client & Transporteurs</h3>
              {[
                { key: 'showAccountLinkNextToCart', label: 'Afficher « Mon Compte » à côté du Panier' },
                { key: 'allowGuestCheckout', label: 'Autoriser la commande en mode Invité' },
                { key: 'allowAccountCreation', label: 'Autoriser la création de compte client complet' },
                { key: 'showShippingCostsInCart', label: 'Afficher les frais de livraison dans le panier' },
                { key: 'showCarriersOnCart', label: 'Afficher le choix des transporteurs & délais dans le panier' },
                { key: 'showCarriersOnProduct', label: 'Afficher les transporteurs & délais sur la page produit' },
                { key: 'showCarriersOnHome', label: 'Afficher le bandeau transporteurs sur l’accueil' },
              ].map((opt) => (
                <label key={opt.key} className="flex items-center gap-2 cursor-pointer py-0.5">
                  <input
                    type="checkbox"
                    checked={Boolean((config as any)[opt.key])}
                    onChange={(e) => setConfig({ ...config, [opt.key]: e.target.checked })}
                    className="rounded border-slate-300 text-blue-600"
                  />
                  <span className="text-slate-700">{opt.label}</span>
                </label>
              ))}
            </div>

            <div className="bg-white border border-slate-200 rounded-md p-4 space-y-2.5 text-xs">
              <div className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                <Globe className="w-4 h-4 text-blue-600" />
                SEO & Visibilité Moteurs (Page d’Accueil)
              </div>
              <div>
                <label className="block text-slate-600 mb-1">Meta Title Accueil</label>
                <input
                  type="text"
                  value={config.homeSeo.metaTitle}
                  onChange={(e) => setConfig({ ...config, homeSeo: { ...config.homeSeo, metaTitle: e.target.value } })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">Meta Description Accueil</label>
                <textarea
                  rows={2}
                  value={config.homeSeo.metaDescription}
                  onChange={(e) =>
                    setConfig({ ...config, homeSeo: { ...config.homeSeo, metaDescription: e.target.value } })
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                />
              </div>
              <div className="flex gap-4 pt-1">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.homeSeo.robotsIndex}
                    onChange={(e) =>
                      setConfig({ ...config, homeSeo: { ...config.homeSeo, robotsIndex: e.target.checked } })
                    }
                  />
                  Indexable (index)
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.homeSeo.robotsFollow}
                    onChange={(e) =>
                      setConfig({ ...config, homeSeo: { ...config.homeSeo, robotsFollow: e.target.checked } })
                    }
                  />
                  Suivre liens (follow)
                </label>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: PRODUCT PAGE (PDP) DRAG & DROP BUILDER */}
      {tab === 'pdp_builder' && (
        <div className="bg-white border border-slate-200 rounded-md p-4 space-y-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Builder Page Produit (Glisser-Déposer entre Colonne Gauche, Colonne Droite et Bas de page)
            </h3>
            <p className="text-xs text-slate-500">
              Glissez chaque bloc produit où vous le souhaitez, masquez-le ou ajustez sa couleur et taille de texte.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {(['left', 'right', 'bottom'] as const).map((zone) => {
              const zoneLabel =
                zone === 'left'
                  ? 'Colonne Gauche (Visuels / Médias)'
                  : zone === 'right'
                  ? 'Colonne Droite (Prix, Stock, Panier)'
                  : 'Zone Basse (Description, Notices, Similaires)';
              const zoneBlocks = config.productPageBlocks
                .filter((b) => b.zone === zone)
                .sort((a, b) => a.order - b.order);

              return (
                <div
                  key={zone}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (dragPdpKey && zoneBlocks.length === 0) {
                      setConfig({
                        ...config,
                        productPageBlocks: config.productPageBlocks.map((b) =>
                          b.key === dragPdpKey ? { ...b, zone } : b
                        ),
                      });
                      setDragPdpKey(null);
                    }
                  }}
                  className="border border-slate-200 rounded-md bg-slate-50 p-3 space-y-2 min-h-[260px]"
                >
                  <div className="text-xs font-bold text-slate-800 uppercase tracking-wide border-b border-slate-200 pb-1.5">
                    {zoneLabel}
                  </div>
                  {zoneBlocks.map((blk) => (
                    <div
                      key={blk.key}
                      draggable
                      onDragStart={() => setDragPdpKey(blk.key)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.stopPropagation();
                        handleDropPdpBlock(blk.key, zone);
                      }}
                      className={`p-2.5 bg-white border rounded shadow-xs space-y-2 cursor-move ${
                        dragPdpKey === blk.key ? 'border-blue-500 opacity-60' : 'border-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <GripVertical className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="text-xs font-semibold text-slate-800 truncate">{blk.label}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setConfig({
                              ...config,
                              productPageBlocks: config.productPageBlocks.map((b) =>
                                b.key === blk.key ? { ...b, visible: !b.visible } : b
                              ),
                            })
                          }
                          className={`p-1 rounded ${blk.visible ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-500'}`}
                        >
                          {blk.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                      <div className="flex items-center gap-2 text-[11px]">
                        <select
                          value={blk.zone}
                          onChange={(e) =>
                            setConfig({
                              ...config,
                              productPageBlocks: config.productPageBlocks.map((b) =>
                                b.key === blk.key ? { ...b, zone: e.target.value as any } : b
                              ),
                            })
                          }
                          className="px-1.5 py-0.5 border border-slate-300 rounded bg-white"
                        >
                          <option value="left">Gauche</option>
                          <option value="right">Droite</option>
                          <option value="bottom">Bas</option>
                        </select>
                        <input
                          type="number"
                          min={11}
                          max={44}
                          placeholder="px"
                          value={blk.fontSizePx || ''}
                          onChange={(e) =>
                            setConfig({
                              ...config,
                              productPageBlocks: config.productPageBlocks.map((b) =>
                                b.key === blk.key ? { ...b, fontSizePx: e.target.value ? Number(e.target.value) : undefined } : b
                              ),
                            })
                          }
                          title="Taille texte (px)"
                          className="w-14 px-1.5 py-0.5 border border-slate-300 rounded"
                        />
                        <input
                          type="color"
                          value={blk.textColor || '#0F172A'}
                          onChange={(e) =>
                            setConfig({
                              ...config,
                              productPageBlocks: config.productPageBlocks.map((b) =>
                                b.key === blk.key ? { ...b, textColor: e.target.value } : b
                              ),
                            })
                          }
                          title="Couleur texte"
                          className="w-7 h-6 border border-slate-300 rounded cursor-pointer"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 4: CMS & CUSTOM PAGES (HTML / TEXT + SEO / ROBOTS) */}
      {tab === 'cms_pages' && (
        <div className="space-y-3">
          {canWrite && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => openNewCms('cms')}
                className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded inline-flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" /> Nouvelle page CMS (Pied de page)
              </button>
              <button
                type="button"
                onClick={() => openNewCms('custom_page')}
                className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded inline-flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" /> Nouvelle page personnalisée (Landing / Menu)
              </button>
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-md overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-600 uppercase">
                <tr>
                  <th className="py-2.5 px-3">Titre & URL</th>
                  <th className="py-2.5 px-3">Type</th>
                  <th className="py-2.5 px-3">Mode</th>
                  <th className="py-2.5 px-3">SEO Robots</th>
                  <th className="py-2.5 px-3">Placement</th>
                  <th className="py-2.5 px-3">État</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data.cmsPages || []).map((pg) => (
                  <tr key={pg.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-3">
                      <div className="font-semibold text-slate-900">{pg.title}</div>
                      <div className="text-[11px] font-mono text-slate-500">/page/{pg.slug}</div>
                    </td>
                    <td className="py-2.5 px-3">
                      {pg.pageType === 'custom_page' ? 'Page personnalisée' : 'Page CMS'}
                    </td>
                    <td className="py-2.5 px-3 uppercase font-mono text-[11px]">{pg.editorMode}</td>
                    <td className="py-2.5 px-3 font-mono text-[11px]">
                      {pg.robotsIndex ? 'index' : 'noindex'}, {pg.robotsFollow ? 'follow' : 'nofollow'}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600">
                      {pg.showInHeader && 'En-tête · '}
                      {pg.showInFooter ? `Pied (${pg.footerColumn})` : 'Lien direct'}
                    </td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                          pg.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {pg.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right space-x-1">
                      {canWrite && (
                        <button
                          type="button"
                          onClick={() => setEditingCms(pg)}
                          className="px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded"
                        >
                          Éditer
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          onRequestDelete({
                            title: 'Supprimer la page CMS',
                            itemName: pg.title,
                            canDelete,
                            roleName,
                            onConfirm: async () => {
                              await apiFetch(`/api/cms-pages/${pg.id}`, { method: 'DELETE' });
                              await onRefresh();
                              onToast('Page supprimée.', 'success');
                            },
                          })
                        }
                        className="p-1.5 text-red-600 hover:bg-red-50 rounded align-middle"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 5: FOOTER LINKS & COLUMNS */}
      {tab === 'footer_links' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="bg-white border border-slate-200 rounded-md p-4 space-y-3 text-xs">
            <h3 className="text-sm font-bold text-slate-900">Colonnes du Pied de Page</h3>
            {config.footerColumns.map((col, idx) => (
              <div key={col.key} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={col.visible}
                  onChange={(e) => {
                    const next = [...config.footerColumns];
                    next[idx] = { ...col, visible: e.target.checked };
                    setConfig({ ...config, footerColumns: next });
                  }}
                />
                <input
                  type="text"
                  value={col.title}
                  onChange={(e) => {
                    const next = [...config.footerColumns];
                    next[idx] = { ...col, title: e.target.value };
                    setConfig({ ...config, footerColumns: next });
                  }}
                  className="flex-1 px-2.5 py-1.5 border border-slate-300 rounded"
                />
              </div>
            ))}

            {canWrite && (
              <form onSubmit={handleCreateFooterLink} className="pt-3 border-t border-slate-200 space-y-2">
                <div className="font-semibold text-slate-800">Ajouter un lien pied de page</div>
                <select
                  value={newLink.columnKey}
                  onChange={(e) => setNewLink({ ...newLink, columnKey: e.target.value as any })}
                  className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white"
                >
                  {config.footerColumns.map((c) => (
                    <option key={c.key} value={c.key}>
                      Colonne : {c.title}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  required
                  value={newLink.label}
                  onChange={(e) => setNewLink({ ...newLink, label: e.target.value })}
                  placeholder="Libellé affiché (ex. Livraison & Retours)"
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                />
                <select
                  value={newLink.linkType}
                  onChange={(e) => setNewLink({ ...newLink, linkType: e.target.value as any, targetValue: '' })}
                  className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white"
                >
                  <option value="cms">Page CMS / Personnalisée</option>
                  <option value="store_route">Route boutique (promotions, contact, account, unsubscribe)</option>
                  <option value="url">URL externe (https://...)</option>
                </select>
                {newLink.linkType === 'cms' ? (
                  <select
                    value={newLink.targetValue}
                    onChange={(e) => setNewLink({ ...newLink, targetValue: e.target.value })}
                    className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white"
                  >
                    <option value="">— Choisir une page CMS —</option>
                    {(data.cmsPages || []).map((p) => (
                      <option key={p.id} value={p.slug}>
                        {p.title} (/{p.slug})
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    required
                    value={newLink.targetValue}
                    onChange={(e) => setNewLink({ ...newLink, targetValue: e.target.value })}
                    placeholder={newLink.linkType === 'store_route' ? 'contact, promotions, account, unsubscribe' : 'https://...'}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                  />
                )}
                <button
                  type="submit"
                  className="w-full py-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded"
                >
                  Ajouter au pied de page
                </button>
              </form>
            )}
          </div>

          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-md overflow-hidden">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-600 uppercase">
                <tr>
                  <th className="py-2.5 px-3">Colonne</th>
                  <th className="py-2.5 px-3">Libellé</th>
                  <th className="py-2.5 px-3">Type</th>
                  <th className="py-2.5 px-3">Cible</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data.footerLinks || []).map((lk) => (
                  <tr key={lk.id} className="hover:bg-slate-50">
                    <td className="py-2 px-3 font-medium text-slate-700">{lk.columnKey}</td>
                    <td className="py-2 px-3 font-semibold text-slate-900">{lk.label}</td>
                    <td className="py-2 px-3 font-mono text-[11px]">{lk.linkType}</td>
                    <td className="py-2 px-3 font-mono text-[11px] text-blue-700">{lk.targetValue}</td>
                    <td className="py-2 px-3 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          onRequestDelete({
                            title: 'Supprimer le lien pied de page',
                            itemName: lk.label,
                            canDelete,
                            roleName,
                            onConfirm: async () => {
                              await apiFetch(`/api/footer-links/${lk.id}`, { method: 'DELETE' });
                              await onRefresh();
                              onToast('Lien supprimé.', 'success');
                            },
                          })
                        }
                        className="p-1 text-red-600 hover:bg-red-50 rounded"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* CMS PAGE EDITOR MODAL */}
      {editingCms && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveCms}
            className="bg-white rounded-lg border border-slate-200 max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden"
          >
            <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between">
              <span className="text-sm font-semibold">
                {editingCms.id ? 'Éditer la page CMS / Personnalisée' : 'Créer une page CMS / Personnalisée'}
              </span>
              <button type="button" onClick={() => setEditingCms(null)} className="text-slate-300 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Titre de la page *</label>
                  <input
                    type="text"
                    required
                    value={editingCms.title || ''}
                    onChange={(e) => setEditingCms({ ...editingCms, title: e.target.value })}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Slug URL (ex. mentions-legales)</label>
                  <input
                    type="text"
                    value={editingCms.slug || ''}
                    onChange={(e) => setEditingCms({ ...editingCms, slug: e.target.value })}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Éditeur de contenu</label>
                  <select
                    value={editingCms.editorMode || 'html'}
                    onChange={(e) => setEditingCms({ ...editingCms, editorMode: e.target.value as any })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                  >
                    <option value="html">Éditeur HTML enrichi</option>
                    <option value="text">Texte brut structuré</option>
                  </select>
                </div>
              </div>

              {editingCms.editorMode === 'html' ? (
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Contenu HTML (filtré en sécurité à l’affichage)</label>
                  <textarea
                    rows={8}
                    value={editingCms.contentHtml || ''}
                    onChange={(e) => setEditingCms({ ...editingCms, contentHtml: e.target.value })}
                    className="w-full px-3 py-2 font-mono text-xs border border-slate-300 rounded"
                  />
                </div>
              ) : (
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Contenu Texte brut</label>
                  <textarea
                    rows={8}
                    value={editingCms.contentText || ''}
                    onChange={(e) => setEditingCms({ ...editingCms, contentText: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded"
                  />
                </div>
              )}

              {/* SEO & Robots */}
              <div className="p-3 bg-slate-50 border border-slate-200 rounded space-y-2.5">
                <div className="font-semibold text-slate-800">SEO & Référencement moteurs de recherche</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-600 mb-1">Meta Title</label>
                    <input
                      type="text"
                      value={editingCms.metaTitle || ''}
                      onChange={(e) => setEditingCms({ ...editingCms, metaTitle: e.target.value })}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">Mots-clés SEO</label>
                    <input
                      type="text"
                      value={editingCms.metaKeywords || ''}
                      onChange={(e) => setEditingCms({ ...editingCms, metaKeywords: e.target.value })}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Meta Description</label>
                  <textarea
                    rows={2}
                    value={editingCms.metaDescription || ''}
                    onChange={(e) => setEditingCms({ ...editingCms, metaDescription: e.target.value })}
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded"
                  />
                </div>
                <div className="flex flex-wrap gap-4 pt-1">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editingCms.robotsIndex ?? true}
                      onChange={(e) => setEditingCms({ ...editingCms, robotsIndex: e.target.checked })}
                    />
                    Visible moteurs de recherche (index)
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editingCms.robotsFollow ?? true}
                      onChange={(e) => setEditingCms({ ...editingCms, robotsFollow: e.target.checked })}
                    />
                    Suivre les liens (follow)
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editingCms.showInHeader ?? false}
                      onChange={(e) => setEditingCms({ ...editingCms, showInHeader: e.target.checked })}
                    />
                    Afficher dans le menu haut
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editingCms.showInFooter ?? true}
                      onChange={(e) => setEditingCms({ ...editingCms, showInFooter: e.target.checked })}
                    />
                    Afficher en pied de page
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editingCms.isActive ?? true}
                      onChange={(e) => setEditingCms({ ...editingCms, isActive: e.target.checked })}
                    />
                    Page active
                  </label>
                </div>
              </div>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingCms(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={savingCms}
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded disabled:opacity-50"
              >
                {savingCms ? 'Enregistrement...' : 'Enregistrer la page'}
              </button>
            </div>
          </form>
        </div>
      )}

      <AdminStickyActionBar
        title="Thèmes, Apparence & CMS"
        subtitle={
          tab === 'themes'
            ? 'Onglet : 55 Thèmes & Styles'
            : tab === 'home_builder'
              ? 'Onglet : Builder Accueil & Panier'
              : tab === 'pdp_builder'
                ? 'Onglet : Builder Page Produit'
                : tab === 'cms_pages'
                  ? 'Onglet : Pages CMS & Perso'
                  : 'Onglet : Pied de page'
        }
        badge={
          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
            Site Vitrine
          </span>
        }
        groups={[
          {
            key: 'preview',
            label: 'Aperçu boutique',
            content: (
              <button
                type="button"
                onClick={onOpenStorefront}
                className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                <span>Ouvrir le Site Vitrine</span>
              </button>
            ),
          },
          ...(canWrite
            ? [
                {
                  key: 'save',
                  label: 'Enregistrer la boutique',
                  content: (
                    <button
                      type="button"
                      disabled={savingConfig}
                      onClick={handleSaveStorefrontConfig}
                      className="px-4 py-1.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shadow-xs"
                    >
                      <Save className="w-3.5 h-3.5 shrink-0" />
                      <span>{savingConfig ? 'Enregistrement...' : 'Enregistrer le Site Vitrine'}</span>
                    </button>
                  ),
                },
              ]
            : []),
        ]}
      />
    </div>
  );
}
