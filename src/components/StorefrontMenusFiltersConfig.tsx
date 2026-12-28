import React, { useMemo, useState } from 'react';
import { AdminStickyActionBar } from './AdminStickyActionBar.tsx';
import {
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Eye,
  EyeOff,
  Filter,
  Flame,
  Globe,
  GripVertical,
  Heart,
  Home,
  Layers,
  LayoutGrid,
  Menu,
  Package,
  Palette,
  Phone,
  Plus,
  Save,
  Scale,
  Shield,
  Sparkles,
  Star,
  Tag,
  Trash2,
  Truck,
  Wand2,
  Zap,
} from 'lucide-react';
import type { BootstrapData } from '../types/erp.ts';
import {
  DEFAULT_MENUS_FILTERS_CONFIG,
  DEFAULT_STOREFRONT_CONFIG,
  type SeoFacetLandingPage,
  type StorefrontConfig,
  type StorefrontCustomMenuItem,
  type StorefrontFacetFilterRule,
  type StorefrontMenusFiltersConfig,
} from '../lib/storefrontThemes.ts';
import { apiFetch } from '../lib/api.ts';

interface Props {
  data: BootstrapData;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  canWrite: boolean;
}

const ICON_OPTIONS: Array<{
  value: StorefrontCustomMenuItem['iconName'];
  label: string;
}> = [
  { value: 'none', label: 'Sans icône' },
  { value: 'home', label: 'Maison (Accueil)' },
  { value: 'grid', label: 'Grille (Catalogue)' },
  { value: 'layers', label: 'Catégories / Univers' },
  { value: 'tag', label: 'Étiquette Promo' },
  { value: 'flame', label: 'Flamme (Offres Flash)' },
  { value: 'sparkles', label: 'Nouveautés' },
  { value: 'zap', label: 'Éclair (Express)' },
  { value: 'star', label: 'Étoile (Top Ventes)' },
  { value: 'box', label: 'Colis / Produit' },
  { value: 'truck', label: 'Livraison' },
  { value: 'shield', label: 'Garantie' },
  { value: 'heart', label: 'Coups de cœur' },
  { value: 'phone', label: 'Contact / SAV' },
];

export function renderMenuIcon(iconName: StorefrontCustomMenuItem['iconName'], className = 'w-3.5 h-3.5') {
  switch (iconName) {
    case 'home':
      return <Home className={className} />;
    case 'grid':
      return <LayoutGrid className={className} />;
    case 'layers':
      return <Layers className={className} />;
    case 'tag':
      return <Tag className={className} />;
    case 'flame':
      return <Flame className={className} />;
    case 'sparkles':
      return <Sparkles className={className} />;
    case 'zap':
      return <Zap className={className} />;
    case 'star':
      return <Star className={className} />;
    case 'box':
      return <Package className={className} />;
    case 'truck':
      return <Truck className={className} />;
    case 'shield':
      return <Shield className={className} />;
    case 'heart':
      return <Heart className={className} />;
    case 'phone':
      return <Phone className={className} />;
    default:
      return null;
  }
}

const FONT_FAMILIES = [
  { value: 'inherit', label: 'Police du thème actif (auto)' },
  { value: '"Plus Jakarta Sans", system-ui, sans-serif', label: 'Plus Jakarta Sans (Moderne)' },
  { value: '"Public Sans", system-ui, sans-serif', label: 'Public Sans (Marketplace)' },
  { value: '"Playfair Display", Georgia, serif', label: 'Playfair Display (Éditorial / Luxe)' },
  { value: '"JetBrains Mono", monospace', label: 'JetBrains Mono (Technique / B2B)' },
];

export const StorefrontMenusFiltersConfigPanel: React.FC<Props> = ({
  data,
  onRefresh,
  onToast,
  canWrite,
}) => {
  const initialCfg: StorefrontMenusFiltersConfig = useMemo(() => {
    const sf = (data.company?.storefrontConfig || {}) as Partial<StorefrontConfig>;
    const raw = sf.menusFiltersConfig;
    if (!raw) return DEFAULT_MENUS_FILTERS_CONFIG;
    return {
      ...DEFAULT_MENUS_FILTERS_CONFIG,
      ...raw,
      menuStyle: {
        ...DEFAULT_MENUS_FILTERS_CONFIG.menuStyle,
        ...(raw.menuStyle || {}),
      },
      menuItems:
        Array.isArray(raw.menuItems) && raw.menuItems.length > 0
          ? raw.menuItems
          : DEFAULT_MENUS_FILTERS_CONFIG.menuItems,
      filters:
        Array.isArray(raw.filters) && raw.filters.length > 0
          ? raw.filters
          : DEFAULT_MENUS_FILTERS_CONFIG.filters,
      filtersVisibleOn:
        Array.isArray(raw.filtersVisibleOn) && raw.filtersVisibleOn.length > 0
          ? raw.filtersVisibleOn
          : DEFAULT_MENUS_FILTERS_CONFIG.filtersVisibleOn,
    };
  }, [data.company?.storefrontConfig]);

  const [cfg, setCfg] = useState<StorefrontMenusFiltersConfig>(initialCfg);
  const [subTab, setSubTab] = useState<'menus' | 'filters' | 'seo_compare' | 'style'>('menus');
  const [expandedMenuId, setExpandedMenuId] = useState<string | null>(initialCfg.menuItems[0]?.id || null);
  const [dragMenuId, setDragMenuId] = useState<string | null>(null);
  const [dragFilterKey, setDragFilterKey] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const slugifyText = (str: string) =>
    str
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');

  const handleAutoGenerateSeoFacets = () => {
    const activeCats = (data.categories || []).filter((c) => c.isActive).slice(0, 8);
    const activeBrands = (data.brands || []).filter((b) => b.isActive).slice(0, 8);
    const activeProds = (data.products || []).filter((p) => p.isActive && !p.isDraft);
    const existingSlugs = new Set((cfg.seoFacetPages || []).map((p) => p.slug));
    const generated: SeoFacetLandingPage[] = [];

    for (const cat of activeCats) {
      for (const brand of activeBrands) {
        const count = activeProds.filter(
          (p) => (p.categoryId === cat.id || p.subCategoryId === cat.id) && p.brandId === brand.id
        ).length;
        if (count === 0) continue;
        const slug = `${slugifyText(cat.slug || cat.name)}-${slugifyText(brand.slug || brand.name)}`;
        if (existingSlugs.has(slug)) continue;
        existingSlugs.add(slug);
        generated.push({
          id: `facet_${cat.id}_${brand.id}_${Date.now()}`,
          slug,
          h1Title: `${cat.name} ${brand.name}`,
          metaTitle: `${cat.name} ${brand.name} — Meilleurs prix & livraison rapide`,
          metaDescription: `Découvrez notre sélection ${cat.name} de la marque ${brand.name} (${count} référence${count > 1 ? 's' : ''} disponible${count > 1 ? 's' : ''}). Expédition rapide et garantie constructeur.`,
          introText: `Retrouvez tous nos produits ${cat.name} signés ${brand.name}, sélectionnés pour leur qualité et disponibles avec livraison suivie.`,
          categoryId: cat.id,
          brandId: brand.id,
          onlyInStock: true,
          includeInSitemap: true,
        });
      }
    }

    if (generated.length === 0) {
      for (const cat of activeCats.slice(0, 4)) {
        const slug = `${slugifyText(cat.slug || cat.name)}-en-stock`;
        if (existingSlugs.has(slug)) continue;
        generated.push({
          id: `facet_stock_${cat.id}_${Date.now()}`,
          slug,
          h1Title: `${cat.name} en stock — Expédition rapide`,
          metaTitle: `${cat.name} en stock immédiat — Livraison suivie`,
          metaDescription: `Commandez vos articles ${cat.name} disponibles immédiatement en stock avec livraison rapide et garantie.`,
          introText: `Sélection ${cat.name} prête à être expédiée rapidement depuis nos entrepôts.`,
          categoryId: cat.id,
          brandId: null,
          onlyInStock: true,
          includeInSitemap: true,
        });
      }
    }

    setCfg((prev) => ({
      ...prev,
      seoFacetUrlsEnabled: true,
      seoFacetPages: [...(prev.seoFacetPages || []), ...generated],
    }));
    onToast(`${generated.length} page(s) à facettes SEO indexable(s) générée(s). Pensez à enregistrer.`, 'success');
  };

  const addCustomSeoFacet = () => {
    const newPage: SeoFacetLandingPage = {
      id: `facet_${Date.now()}`,
      slug: `selection-produits-${(cfg.seoFacetPages || []).length + 1}`,
      h1Title: 'Nouvelle sélection filtrée SEO',
      metaTitle: 'Sélection produits — Meilleurs prix en ligne',
      metaDescription: 'Découvrez notre sélection filtrée avec disponibilité immédiate et livraison rapide.',
      introText: '',
      categoryId: rootCategories[0]?.id ?? null,
      brandId: null,
      maxPrice: null,
      onlyInStock: true,
      includeInSitemap: true,
    };
    setCfg((prev) => ({
      ...prev,
      seoFacetPages: [...(prev.seoFacetPages || []), newPage],
    }));
  };

  const updateSeoFacet = (id: string, patch: Partial<SeoFacetLandingPage>) => {
    setCfg((prev) => ({
      ...prev,
      seoFacetPages: (prev.seoFacetPages || []).map((p) => (p.id === id ? { ...p, ...patch } : p)),
    }));
  };

  const removeSeoFacet = (id: string) => {
    setCfg((prev) => ({
      ...prev,
      seoFacetPages: (prev.seoFacetPages || []).filter((p) => p.id !== id),
    }));
  };

  const rootCategories = useMemo(
    () => (data.categories || []).filter((c) => !c.parentId),
    [data.categories]
  );

  const handleSave = async () => {
    if (!data.company || !canWrite) return;
    setSaving(true);
    try {
      const currentSf = {
        ...DEFAULT_STOREFRONT_CONFIG,
        ...((data.company.storefrontConfig || {}) as Partial<StorefrontConfig>),
        menusFiltersConfig: cfg,
      };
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
          storefrontConfig: currentSf,
        }),
      });
      await onRefresh();
      onToast('Configuration Menus, Méga-Menus & Filtres boutique enregistrée en direct.', 'success');
    } catch (e: any) {
      onToast(e.message || 'Erreur sauvegarde Menus & Filtres.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleImportCategoriesIntoMenu = () => {
    const generated: StorefrontCustomMenuItem[] = [
      {
        id: 'menu_home',
        label: 'Accueil',
        linkType: 'home',
        iconName: 'home',
        showProductCount: false,
        visible: true,
        order: 1,
        visibilityPages: ['all'],
        subItems: [],
        megaMenu: { enabled: false },
      },
      ...rootCategories.map((cat, idx): StorefrontCustomMenuItem => {
        const subs = (data.categories || []).filter((sc) => sc.parentId === cat.id);
        const catProdIds = (data.products || [])
          .filter((p) => p.categoryId === cat.id && p.isActive && !p.isDraft)
          .slice(0, 3)
          .map((p) => p.id);
        return {
          id: `menu_cat_${cat.id}`,
          label: cat.name,
          linkType: 'category',
          categoryId: cat.id,
          iconName: 'layers',
          showProductCount: true,
          visible: true,
          order: idx + 2,
          visibilityPages: ['all'],
          subItems: subs.map((sc) => ({
            id: `sub_${sc.id}`,
            label: sc.name,
            linkType: 'category',
            categoryId: sc.id,
            showProductCount: true,
          })),
          megaMenu: {
            enabled: subs.length > 0 || catProdIds.length > 0,
            bannerTitle: `Univers ${cat.name}`,
            description: cat.description || `Découvrez notre sélection ${cat.name} expédiée rapidement.`,
            bannerImageUrl: '',
            featuredProductIds: catProdIds,
          },
        };
      }),
      {
        id: 'menu_promos',
        label: 'Promotions',
        linkType: 'promotions',
        iconName: 'flame',
        showProductCount: false,
        visible: true,
        order: rootCategories.length + 2,
        visibilityPages: ['all'],
        subItems: [],
        megaMenu: { enabled: false },
      },
      {
        id: 'menu_contact',
        label: 'Contact & SAV',
        linkType: 'contact',
        iconName: 'phone',
        showProductCount: false,
        visible: true,
        order: rootCategories.length + 3,
        visibilityPages: ['all'],
        subItems: [],
        megaMenu: { enabled: false },
      },
    ];
    setCfg((prev) => ({
      ...prev,
      enabled: true,
      useCustomMenuItems: true,
      menuItems: generated,
    }));
    onToast(`${rootCategories.length} catégorie(s) et sous-catégories importées dans le constructeur de menu.`, 'success');
  };

  const addMenuItem = () => {
    const newItem: StorefrontCustomMenuItem = {
      id: `menu_${Date.now()}`,
      label: 'Nouvel élément de menu',
      linkType: 'category',
      categoryId: rootCategories[0]?.id ?? null,
      iconName: 'layers',
      showProductCount: true,
      visible: true,
      order: cfg.menuItems.length + 1,
      visibilityPages: ['all'],
      subItems: [],
      megaMenu: { enabled: false, bannerTitle: '', description: '', bannerImageUrl: '', featuredProductIds: [] },
    };
    setCfg((prev) => ({
      ...prev,
      useCustomMenuItems: true,
      menuItems: [...prev.menuItems, newItem],
    }));
    setExpandedMenuId(newItem.id);
  };

  const updateMenuItem = (id: string, patch: Partial<StorefrontCustomMenuItem>) => {
    setCfg((prev) => ({
      ...prev,
      menuItems: prev.menuItems.map((m) => (m.id === id ? { ...m, ...patch } : m)),
    }));
  };

  const removeMenuItem = (id: string) => {
    setCfg((prev) => ({
      ...prev,
      menuItems: prev.menuItems
        .filter((m) => m.id !== id)
        .map((m, idx) => ({ ...m, order: idx + 1 })),
    }));
  };

  const moveMenuItem = (fromIdx: number, toIdx: number) => {
    if (toIdx < 0 || toIdx >= cfg.menuItems.length || fromIdx === toIdx) return;
    const copy = [...cfg.menuItems];
    const [moved] = copy.splice(fromIdx, 1);
    copy.splice(toIdx, 0, moved);
    setCfg((prev) => ({
      ...prev,
      menuItems: copy.map((m, idx) => ({ ...m, order: idx + 1 })),
    }));
  };

  const handleDropMenuItem = (targetId: string) => {
    if (!dragMenuId || dragMenuId === targetId) return;
    const fromIdx = cfg.menuItems.findIndex((m) => m.id === dragMenuId);
    const toIdx = cfg.menuItems.findIndex((m) => m.id === targetId);
    if (fromIdx >= 0 && toIdx >= 0) moveMenuItem(fromIdx, toIdx);
    setDragMenuId(null);
  };

  const handleDropFilter = (targetKey: StorefrontFacetFilterRule['key']) => {
    if (!dragFilterKey || dragFilterKey === targetKey) return;
    const list = [...cfg.filters];
    const fromIdx = list.findIndex((f) => f.key === dragFilterKey);
    const toIdx = list.findIndex((f) => f.key === targetKey);
    if (fromIdx < 0 || toIdx < 0) return;
    const [moved] = list.splice(fromIdx, 1);
    list.splice(toIdx, 0, moved);
    setCfg((prev) => ({
      ...prev,
      filters: list.map((f, idx) => ({ ...f, order: idx + 1 })),
    }));
    setDragFilterKey(null);
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Menu className="w-5 h-5 text-blue-600" />
            <h2 className="text-base font-bold text-slate-900">
              Menus, Filtres Facettes SEO & Comparateur Produit (Natif)
            </h2>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Fonction native intégrée : gérez la navigation boutique (menus, méga-menus), les filtres à facettes en URLs indexables SEO pour la longue traîne et le comparateur produit côte à côte.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={cfg.enabled}
              onChange={(e) => setCfg({ ...cfg, enabled: e.target.checked })}
              className="rounded border-slate-300 text-blue-600"
            />
            Navigation & Filtres actifs en vitrine
          </label>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center gap-2 bg-slate-100 p-1.5 rounded-lg border border-slate-200">
        {[
          { id: 'menus' as const, label: `Menus & Méga-Menus (${cfg.menuItems.length})`, icon: Menu },
          { id: 'filters' as const, label: `Filtres Produits (${cfg.filters.filter((f) => f.enabled).length}/${cfg.filters.length})`, icon: Filter },
          { id: 'seo_compare' as const, label: `Comparateur & Facettes SEO (${(cfg.seoFacetPages || []).length})`, icon: Scale },
          { id: 'style' as const, label: 'Couleurs, Police & Aperçu', icon: Palette },
        ].map((t) => {
          const Icon = t.icon;
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-semibold transition cursor-pointer ${
                active ? 'bg-white text-blue-700 shadow-sm border border-slate-200' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* ==================== TAB 1: MENUS & MEGA-MENUS ==================== */}
      {subTab === 'menus' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">Emplacement du menu sur la boutique</label>
              <select
                value={cfg.menuPlacement}
                onChange={(e) =>
                  setCfg({ ...cfg, menuPlacement: e.target.value as StorefrontMenusFiltersConfig['menuPlacement'] })
                }
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="top_horizontal">Barre horizontale supérieure (classique)</option>
                <option value="left_sidebar">Menu latéral gauche (colonne dédiée)</option>
                <option value="both">Double affichage (Haut + Latéral gauche)</option>
              </select>
            </div>
            <div className="flex flex-col justify-center">
              <label className="inline-flex items-start gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cfg.useCustomMenuItems}
                  onChange={(e) => setCfg({ ...cfg, useCustomMenuItems: e.target.checked })}
                  className="mt-0.5 rounded border-slate-300 text-blue-600"
                />
                <span>
                  <strong className="block text-slate-900">Utiliser ce menu personnalisé en vitrine</strong>
                  <span className="text-[11px] text-slate-500">
                    Sinon, la boutique affiche automatiquement ses catégories natives.
                  </span>
                </span>
              </label>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={handleImportCategoriesIntoMenu}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 text-xs font-semibold cursor-pointer"
              >
                <Wand2 className="w-3.5 h-3.5" />
                Générer depuis mes catégories
              </button>
              <button
                type="button"
                onClick={addMenuItem}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Ajouter un lien
              </button>
            </div>
          </div>

          {/* Drag & drop list of menu items */}
          <div className="space-y-2.5">
            {cfg.menuItems.map((item, idx) => {
              const isExpanded = expandedMenuId === item.id;
              return (
                <div
                  key={item.id}
                  draggable
                  onDragStart={() => setDragMenuId(item.id)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => handleDropMenuItem(item.id)}
                  className={`bg-white border rounded-xl overflow-hidden transition ${
                    dragMenuId === item.id ? 'border-blue-500 ring-2 ring-blue-200 opacity-75' : 'border-slate-200'
                  }`}
                >
                  <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <GripVertical className="w-4 h-4 text-slate-400 cursor-grab shrink-0" />
                      <span className="w-6 h-6 rounded-md bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
                        {renderMenuIcon(item.iconName) || <Menu className="w-3.5 h-3.5" />}
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 truncate flex items-center gap-2">
                          <span>{item.label}</span>
                          {item.megaMenu?.enabled && (
                            <span className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-violet-100 text-violet-700">
                              Méga-Menu
                            </span>
                          )}
                          {item.subItems.length > 0 && (
                            <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-slate-200 text-slate-700">
                              {item.subItems.length} sous-lien(s)
                            </span>
                          )}
                          {item.showProductCount && (
                            <span className="text-[10px] text-slate-500 font-mono">(# produits)</span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Type : {item.linkType} · Visibilité : {(item.visibilityPages || ['all']).join(', ')}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => moveMenuItem(idx, idx - 1)}
                        disabled={idx === 0}
                        className="p-1.5 rounded hover:bg-slate-200 text-slate-600 disabled:opacity-30 cursor-pointer"
                        title="Monter"
                      >
                        <ChevronUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveMenuItem(idx, idx + 1)}
                        disabled={idx === cfg.menuItems.length - 1}
                        className="p-1.5 rounded hover:bg-slate-200 text-slate-600 disabled:opacity-30 cursor-pointer"
                        title="Descendre"
                      >
                        <ChevronDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => updateMenuItem(item.id, { visible: !item.visible })}
                        className={`p-1.5 rounded cursor-pointer ${
                          item.visible ? 'text-emerald-700 bg-emerald-50' : 'text-slate-400 bg-slate-100'
                        }`}
                        title={item.visible ? 'Visible' : 'Masqué'}
                      >
                        {item.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => setExpandedMenuId(isExpanded ? null : item.id)}
                        className="px-2.5 py-1.5 rounded bg-white border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100 inline-flex items-center gap-1 cursor-pointer"
                      >
                        {isExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                        Configurer
                      </button>
                      <button
                        type="button"
                        onClick={() => removeMenuItem(item.id)}
                        className="p-1.5 rounded text-rose-600 hover:bg-rose-50 cursor-pointer"
                        title="Supprimer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="p-4 border-t border-slate-200 space-y-4 text-xs">
                      <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                        <div>
                          <label className="block font-semibold text-slate-700 mb-1">Libellé affiché</label>
                          <input
                            type="text"
                            value={item.label}
                            onChange={(e) => updateMenuItem(item.id, { label: e.target.value })}
                            className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold text-slate-700 mb-1">Destination du lien</label>
                          <select
                            value={item.linkType}
                            onChange={(e) =>
                              updateMenuItem(item.id, {
                                linkType: e.target.value as StorefrontCustomMenuItem['linkType'],
                              })
                            }
                            className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
                          >
                            <option value="home">Page d’accueil</option>
                            <option value="all_products">Catalogue complet</option>
                            <option value="category">Catégorie / Sous-catégorie</option>
                            <option value="promotions">Promotions & Offres</option>
                            <option value="cms">Page CMS</option>
                            <option value="contact">Contact & SAV</option>
                            <option value="custom_url">URL personnalisée</option>
                          </select>
                        </div>

                        {item.linkType === 'category' && (
                          <div>
                            <label className="block font-semibold text-slate-700 mb-1">Catégorie cible</label>
                            <select
                              value={item.categoryId ?? ''}
                              onChange={(e) =>
                                updateMenuItem(item.id, {
                                  categoryId: e.target.value ? Number(e.target.value) : null,
                                })
                              }
                              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
                            >
                              <option value="">-- Choisir --</option>
                              {(data.categories || []).map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.parentId ? '↳ ' : ''}{c.name}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}

                        {item.linkType === 'cms' && (
                          <div>
                            <label className="block font-semibold text-slate-700 mb-1">Page CMS</label>
                            <select
                              value={item.cmsSlug || ''}
                              onChange={(e) => updateMenuItem(item.id, { cmsSlug: e.target.value })}
                              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
                            >
                              <option value="">-- Choisir --</option>
                              {(data.cmsPages || []).map((pg) => (
                                <option key={pg.id} value={pg.slug}>
                                  {pg.title}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}

                        {item.linkType === 'custom_url' && (
                          <div>
                            <label className="block font-semibold text-slate-700 mb-1">URL (https://...)</label>
                            <input
                              type="url"
                              value={item.customUrl || ''}
                              onChange={(e) => updateMenuItem(item.id, { customUrl: e.target.value })}
                              placeholder="https://..."
                              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
                            />
                          </div>
                        )}

                        <div>
                          <label className="block font-semibold text-slate-700 mb-1">Icône associée</label>
                          <select
                            value={item.iconName}
                            onChange={(e) =>
                              updateMenuItem(item.id, {
                                iconName: e.target.value as StorefrontCustomMenuItem['iconName'],
                              })
                            }
                            className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
                          >
                            {ICON_OPTIONS.map((ic) => (
                              <option key={ic.value} value={ic.value}>
                                {ic.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-4 pt-1">
                        <label className="inline-flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={item.showProductCount}
                            onChange={(e) => updateMenuItem(item.id, { showProductCount: e.target.checked })}
                            className="rounded border-slate-300 text-blue-600"
                          />
                          <span className="font-medium text-slate-700">Afficher le nombre de produits</span>
                        </label>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-slate-600">Afficher sur :</span>
                          {(
                            [
                              { id: 'all', label: 'Partout' },
                              { id: 'home', label: 'Accueil' },
                              { id: 'category', label: 'Catégories' },
                              { id: 'product', label: 'Produits' },
                              { id: 'promotions', label: 'Promos' },
                            ] as const
                          ).map((pg) => {
                            const selected = (item.visibilityPages || ['all']).includes(pg.id);
                            return (
                              <button
                                key={pg.id}
                                type="button"
                                onClick={() => {
                                  if (pg.id === 'all') {
                                    updateMenuItem(item.id, { visibilityPages: ['all'] });
                                    return;
                                  }
                                  const curr = (item.visibilityPages || []).filter((x) => x !== 'all');
                                  const next = selected
                                    ? curr.filter((x) => x !== pg.id)
                                    : [...curr, pg.id];
                                  updateMenuItem(item.id, {
                                    visibilityPages: next.length > 0 ? next : ['all'],
                                  });
                                }}
                                className={`px-2 py-0.5 rounded text-[11px] font-semibold border cursor-pointer ${
                                  selected
                                    ? 'bg-blue-600 text-white border-blue-600'
                                    : 'bg-white text-slate-600 border-slate-300'
                                }`}
                              >
                                {pg.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Sub-menu items */}
                      <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2.5">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-slate-800">Sous-menus déroulants ({item.subItems.length})</span>
                          <button
                            type="button"
                            onClick={() =>
                              updateMenuItem(item.id, {
                                subItems: [
                                  ...item.subItems,
                                  {
                                    id: `sub_${Date.now()}`,
                                    label: 'Sous-catégorie',
                                    linkType: 'category',
                                    categoryId: (data.categories || [])[0]?.id ?? null,
                                    showProductCount: true,
                                  },
                                ],
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white border border-slate-300 text-[11px] font-semibold hover:bg-slate-100 cursor-pointer"
                          >
                            <Plus className="w-3 h-3" /> Ajouter un sous-lien
                          </button>
                        </div>

                        {item.subItems.map((sub, sIdx) => (
                          <div key={sub.id} className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center bg-white p-2 rounded border border-slate-200">
                            <input
                              type="text"
                              value={sub.label}
                              onChange={(e) => {
                                const next = [...item.subItems];
                                next[sIdx] = { ...sub, label: e.target.value };
                                updateMenuItem(item.id, { subItems: next });
                              }}
                              className="md:col-span-4 px-2 py-1 border border-slate-300 rounded text-xs"
                              placeholder="Libellé sous-menu"
                            />
                            <select
                              value={sub.linkType}
                              onChange={(e) => {
                                const next = [...item.subItems];
                                next[sIdx] = { ...sub, linkType: e.target.value as any };
                                updateMenuItem(item.id, { subItems: next });
                              }}
                              className="md:col-span-3 px-2 py-1 border border-slate-300 rounded text-xs bg-white"
                            >
                              <option value="category">Catégorie</option>
                              <option value="cms">Page CMS</option>
                              <option value="promotions">Promotions</option>
                              <option value="all_products">Tous les produits</option>
                            </select>
                            <div className="md:col-span-4">
                              {sub.linkType === 'category' ? (
                                <select
                                  value={sub.categoryId ?? ''}
                                  onChange={(e) => {
                                    const next = [...item.subItems];
                                    next[sIdx] = { ...sub, categoryId: e.target.value ? Number(e.target.value) : null };
                                    updateMenuItem(item.id, { subItems: next });
                                  }}
                                  className="w-full px-2 py-1 border border-slate-300 rounded text-xs bg-white"
                                >
                                  <option value="">-- Catégorie --</option>
                                  {(data.categories || []).map((c) => (
                                    <option key={c.id} value={c.id}>
                                      {c.parentId ? '↳ ' : ''}{c.name}
                                    </option>
                                  ))}
                                </select>
                              ) : sub.linkType === 'cms' ? (
                                <select
                                  value={sub.cmsSlug || ''}
                                  onChange={(e) => {
                                    const next = [...item.subItems];
                                    next[sIdx] = { ...sub, cmsSlug: e.target.value };
                                    updateMenuItem(item.id, { subItems: next });
                                  }}
                                  className="w-full px-2 py-1 border border-slate-300 rounded text-xs bg-white"
                                >
                                  <option value="">-- Page CMS --</option>
                                  {(data.cmsPages || []).map((pg) => (
                                    <option key={pg.id} value={pg.slug}>
                                      {pg.title}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                <span className="text-[11px] text-slate-400">Lien direct</span>
                              )}
                            </div>
                            <div className="md:col-span-1 flex justify-end">
                              <button
                                type="button"
                                onClick={() =>
                                  updateMenuItem(item.id, {
                                    subItems: item.subItems.filter((x) => x.id !== sub.id),
                                  })
                                }
                                className="p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>

                      {/* Mega Menu editor */}
                      <div className="p-3 rounded-lg bg-violet-50/60 border border-violet-200 space-y-3">
                        <label className="inline-flex items-center gap-2 font-bold text-violet-950 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(item.megaMenu?.enabled)}
                            onChange={(e) =>
                              updateMenuItem(item.id, {
                                megaMenu: {
                                  ...(item.megaMenu || {}),
                                  enabled: e.target.checked,
                                },
                              })
                            }
                            className="rounded border-violet-300 text-violet-600"
                          />
                          Activer un Méga-Menu enrichi (bannière image + texte + produits vedettes au survol)
                        </label>

                        {item.megaMenu?.enabled && (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            <div>
                              <label className="block font-semibold text-violet-900 mb-1">Titre éditorial du Méga-Menu</label>
                              <input
                                type="text"
                                value={item.megaMenu.bannerTitle || ''}
                                onChange={(e) =>
                                  updateMenuItem(item.id, {
                                    megaMenu: { ...item.megaMenu!, bannerTitle: e.target.value },
                                  })
                                }
                                placeholder="Ex : Nouvelle Collection Printemps"
                                className="w-full px-2.5 py-1.5 border border-violet-200 rounded bg-white"
                              />
                            </div>
                            <div>
                              <label className="block font-semibold text-violet-900 mb-1">URL image bannière (optionnel)</label>
                              <input
                                type="url"
                                value={item.megaMenu.bannerImageUrl || ''}
                                onChange={(e) =>
                                  updateMenuItem(item.id, {
                                    megaMenu: { ...item.megaMenu!, bannerImageUrl: e.target.value },
                                  })
                                }
                                placeholder="https://..."
                                className="w-full px-2.5 py-1.5 border border-violet-200 rounded bg-white"
                              />
                            </div>
                            <div className="md:col-span-2">
                              <label className="block font-semibold text-violet-900 mb-1">Texte d’accroche / Description</label>
                              <input
                                type="text"
                                value={item.megaMenu.description || ''}
                                onChange={(e) =>
                                  updateMenuItem(item.id, {
                                    megaMenu: { ...item.megaMenu!, description: e.target.value },
                                  })
                                }
                                placeholder="Livraison suivie 48h et garantie 2 ans sur tout l’univers..."
                                className="w-full px-2.5 py-1.5 border border-violet-200 rounded bg-white"
                              />
                            </div>
                            <div className="md:col-span-2">
                              <label className="block font-semibold text-violet-900 mb-1">
                                Produits mis en avant dans le Méga-Menu (max 3)
                              </label>
                              <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto p-2 bg-white border border-violet-200 rounded">
                                {(data.products || [])
                                  .filter((p) => p.isActive && !p.isDraft)
                                  .slice(0, 24)
                                  .map((p) => {
                                    const chosen = (item.megaMenu?.featuredProductIds || []).includes(p.id);
                                    return (
                                      <button
                                        key={p.id}
                                        type="button"
                                        onClick={() => {
                                          const curr = item.megaMenu?.featuredProductIds || [];
                                          const next = chosen
                                            ? curr.filter((x) => x !== p.id)
                                            : curr.length < 3
                                              ? [...curr, p.id]
                                              : curr;
                                          updateMenuItem(item.id, {
                                            megaMenu: { ...item.megaMenu!, featuredProductIds: next },
                                          });
                                        }}
                                        className={`px-2 py-1 rounded text-[11px] border cursor-pointer ${
                                          chosen
                                            ? 'bg-violet-600 text-white border-violet-600 font-semibold'
                                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-violet-400'
                                        }`}
                                      >
                                        {p.name.slice(0, 32)}
                                      </button>
                                    );
                                  })}
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ==================== TAB 2: FACETED FILTERS ==================== */}
      {subTab === 'filters' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div className="flex items-center">
              <label className="inline-flex items-center gap-2 font-bold text-slate-900 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cfg.filtersEnabled}
                  onChange={(e) => setCfg({ ...cfg, filtersEnabled: e.target.checked })}
                  className="rounded border-slate-300 text-blue-600"
                />
                Activer les filtres produits en boutique
              </label>
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Emplacement des filtres</label>
              <select
                value={cfg.filtersPlacement}
                onChange={(e) =>
                  setCfg({
                    ...cfg,
                    filtersPlacement: e.target.value as StorefrontMenusFiltersConfig['filtersPlacement'],
                  })
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                <option value="left_sidebar">Colonne latérale gauche (e-commerce Pro)</option>
                <option value="top_bar">Barre horizontale au-dessus des produits</option>
                <option value="drawer">Bouton « Filtrer » ouvrant un tiroir latéral</option>
              </select>
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Pages où afficher les filtres</label>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {(
                  [
                    { id: 'category', label: 'Catégories & Recherche' },
                    { id: 'promotions', label: 'Promotions' },
                    { id: 'home', label: 'Accueil' },
                  ] as const
                ).map((pg) => {
                  const active = cfg.filtersVisibleOn.includes(pg.id);
                  return (
                    <button
                      key={pg.id}
                      type="button"
                      onClick={() => {
                        const next = active
                          ? cfg.filtersVisibleOn.filter((x) => x !== pg.id)
                          : [...cfg.filtersVisibleOn, pg.id];
                        setCfg({ ...cfg, filtersVisibleOn: next });
                      }}
                      className={`px-2.5 py-1 rounded text-[11px] font-semibold border cursor-pointer ${
                        active ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-600 border-slate-300'
                      }`}
                    >
                      {pg.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
            <div className="text-xs font-bold text-slate-800 mb-2">
              Critères de filtrage (glissez-déposez pour réordonner l’affichage boutique)
            </div>
            {cfg.filters.map((f) => (
              <div
                key={f.key}
                draggable
                onDragStart={() => setDragFilterKey(f.key)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => handleDropFilter(f.key)}
                className={`flex flex-wrap items-center justify-between gap-3 p-3 rounded-lg border ${
                  dragFilterKey === f.key ? 'border-blue-500 bg-blue-50/40' : 'border-slate-200 bg-slate-50/60'
                }`}
              >
                <div className="flex items-center gap-3 flex-1 min-w-[200px]">
                  <GripVertical className="w-4 h-4 text-slate-400 cursor-grab shrink-0" />
                  <input
                    type="checkbox"
                    checked={f.enabled}
                    onChange={(e) =>
                      setCfg({
                        ...cfg,
                        filters: cfg.filters.map((x) => (x.key === f.key ? { ...x, enabled: e.target.checked } : x)),
                      })
                    }
                    className="rounded border-slate-300 text-blue-600"
                  />
                  <input
                    type="text"
                    value={f.label}
                    onChange={(e) =>
                      setCfg({
                        ...cfg,
                        filters: cfg.filters.map((x) => (x.key === f.key ? { ...x, label: e.target.value } : x)),
                      })
                    }
                    className="flex-1 max-w-xs px-2.5 py-1.5 text-xs font-semibold border border-slate-300 rounded bg-white"
                  />
                  <span className="text-[11px] font-mono text-slate-400">{f.key}</span>
                </div>
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={f.defaultOpen}
                    onChange={(e) =>
                      setCfg({
                        ...cfg,
                        filters: cfg.filters.map((x) =>
                          x.key === f.key ? { ...x, defaultOpen: e.target.checked } : x
                        ),
                      })
                    }
                    className="rounded border-slate-300 text-blue-600"
                  />
                  Déplié par défaut
                </label>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ==================== TAB 3: COMPARATOR & SEO INDEXABLE FACET URLS ==================== */}
      {subTab === 'seo_compare' && (
        <div className="space-y-5 text-xs">
          {/* Product Comparator Native Settings */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Scale className="w-4 h-4 text-blue-600" />
                  Comparateur Produit Natif (Côte à côte en vitrine)
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Permet aux visiteurs de comparer jusqu’à 4 produits côte à côte (prix, différence de tarif, stock, avis, caractéristiques, garantie, EAN).
                </p>
              </div>
              <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 font-bold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cfg.comparatorEnabled !== false}
                  onChange={(e) => setCfg({ ...cfg, comparatorEnabled: e.target.checked })}
                  className="rounded border-slate-300 text-blue-600"
                />
                Activer le comparateur en boutique
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-5 gap-3 pt-2 border-t border-slate-100">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Max produits comparés</label>
                <select
                  value={cfg.comparatorMaxItems ?? 4}
                  onChange={(e) => setCfg({ ...cfg, comparatorMaxItems: Number(e.target.value) })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
                >
                  <option value={2}>2 produits</option>
                  <option value={3}>3 produits</option>
                  <option value={4}>4 produits (recommandé)</option>
                </select>
              </div>
              <label className="inline-flex items-center gap-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cfg.comparatorShowPriceDiff !== false}
                  onChange={(e) => setCfg({ ...cfg, comparatorShowPriceDiff: e.target.checked })}
                  className="rounded border-slate-300 text-blue-600"
                />
                <span className="font-medium text-slate-700">Écart de prix / Meilleur tarif</span>
              </label>
              <label className="inline-flex items-center gap-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cfg.comparatorShowSpecs !== false}
                  onChange={(e) => setCfg({ ...cfg, comparatorShowSpecs: e.target.checked })}
                  className="rounded border-slate-300 text-blue-600"
                />
                <span className="font-medium text-slate-700">Caractéristiques & EAN</span>
              </label>
              <label className="inline-flex items-center gap-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cfg.comparatorShowRatings !== false}
                  onChange={(e) => setCfg({ ...cfg, comparatorShowRatings: e.target.checked })}
                  className="rounded border-slate-300 text-blue-600"
                />
                <span className="font-medium text-slate-700">Notes & Avis clients</span>
              </label>
              <label className="inline-flex items-center gap-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cfg.comparatorShowStock !== false}
                  onChange={(e) => setCfg({ ...cfg, comparatorShowStock: e.target.checked })}
                  className="rounded border-slate-300 text-blue-600"
                />
                <span className="font-medium text-slate-700">Disponibilité & Délais</span>
              </label>
            </div>
          </div>

          {/* SEO Indexable Facet URLs */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Globe className="w-4 h-4 text-emerald-600" />
                  Filtres à Facettes en URLs Indexables (SEO Longue Traîne)
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Synchronise les filtres boutique avec des URLs propres partageables (<code className="font-mono">/selection/slug</code> ou paramètres SEO), balise <code className="font-mono">rel=&quot;canonical&quot;</code> anti-duplication et injection automatique dans <code className="font-mono">/sitemap.xml</code>.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleAutoGenerateSeoFacets}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 font-semibold cursor-pointer"
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  Auto-générer (Catégories × Marques)
                </button>
                <button
                  type="button"
                  onClick={addCustomSeoFacet}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Ajouter une page SEO
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-5 p-3 rounded-lg bg-slate-50 border border-slate-200">
              <label className="inline-flex items-center gap-2 font-semibold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cfg.seoFacetUrlsEnabled !== false}
                  onChange={(e) => setCfg({ ...cfg, seoFacetUrlsEnabled: e.target.checked })}
                  className="rounded border-slate-300 text-blue-600"
                />
                Synchroniser les filtres à facettes dans l’URL du navigateur
              </label>
              <label className="inline-flex items-center gap-2 font-semibold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cfg.seoFacetAutoCanonical !== false}
                  onChange={(e) => setCfg({ ...cfg, seoFacetAutoCanonical: e.target.checked })}
                  className="rounded border-slate-300 text-blue-600"
                />
                Balises Canonical & JSON-LD automatiques sur les pages facettes
              </label>
            </div>

            {(cfg.seoFacetPages || []).length === 0 ? (
              <div className="text-center py-8 border border-dashed border-slate-300 rounded-lg text-slate-500">
                Aucune page à facettes SEO personnalisée pour l’instant. Cliquez sur <strong>Auto-générer</strong> pour créer des pages indexables Catégories × Marques prêtes pour Google.
              </div>
            ) : (
              <div className="space-y-3">
                {(cfg.seoFacetPages || []).map((fp) => (
                  <div key={fp.id} className="p-3.5 rounded-lg border border-slate-200 bg-slate-50/50 space-y-2.5">
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
                      <div className="md:col-span-3">
                        <label className="block font-semibold text-slate-700 mb-1">Slug URL (/selection/...)</label>
                        <input
                          type="text"
                          value={fp.slug}
                          onChange={(e) => updateSeoFacet(fp.id, { slug: slugifyText(e.target.value) })}
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white font-mono text-[11px]"
                        />
                      </div>
                      <div className="md:col-span-3">
                        <label className="block font-semibold text-slate-700 mb-1">Titre H1 affiché</label>
                        <input
                          type="text"
                          value={fp.h1Title}
                          onChange={(e) => updateSeoFacet(fp.id, { h1Title: e.target.value })}
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                        />
                      </div>
                      <div className="md:col-span-2">
                        <label className="block font-semibold text-slate-700 mb-1">Catégorie</label>
                        <select
                          value={fp.categoryId ?? ''}
                          onChange={(e) =>
                            updateSeoFacet(fp.id, { categoryId: e.target.value ? Number(e.target.value) : null })
                          }
                          className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white"
                        >
                          <option value="">Toutes</option>
                          {(data.categories || []).map((c) => (
                            <option key={c.id} value={c.id}>{c.name}</option>
                          ))}
                        </select>
                      </div>
                      <div className="md:col-span-2">
                        <label className="block font-semibold text-slate-700 mb-1">Marque</label>
                        <select
                          value={fp.brandId ?? ''}
                          onChange={(e) =>
                            updateSeoFacet(fp.id, { brandId: e.target.value ? Number(e.target.value) : null })
                          }
                          className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white"
                        >
                          <option value="">Toutes</option>
                          {(data.brands || []).map((b) => (
                            <option key={b.id} value={b.id}>{b.name}</option>
                          ))}
                        </select>
                      </div>
                      <div className="md:col-span-1">
                        <label className="block font-semibold text-slate-700 mb-1">Prix max</label>
                        <input
                          type="number"
                          min={0}
                          value={fp.maxPrice ?? ''}
                          onChange={(e) =>
                            updateSeoFacet(fp.id, { maxPrice: e.target.value ? Number(e.target.value) : null })
                          }
                          placeholder="∞"
                          className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white"
                        />
                      </div>
                      <div className="md:col-span-1 flex justify-end">
                        <button
                          type="button"
                          onClick={() => removeSeoFacet(fp.id)}
                          className="p-2 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                          title="Supprimer cette page SEO"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block font-semibold text-slate-600 mb-1">Meta Title Google (60 car. max)</label>
                        <input
                          type="text"
                          value={fp.metaTitle}
                          onChange={(e) => updateSeoFacet(fp.id, { metaTitle: e.target.value })}
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-600 mb-1">Meta Description Google (155 car. max)</label>
                        <input
                          type="text"
                          value={fp.metaDescription}
                          onChange={(e) => updateSeoFacet(fp.id, { metaDescription: e.target.value })}
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <div className="flex flex-wrap items-center gap-4">
                        <label className="inline-flex items-center gap-1.5 text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(fp.onlyInStock)}
                            onChange={(e) => updateSeoFacet(fp.id, { onlyInStock: e.target.checked })}
                            className="rounded border-slate-300 text-blue-600"
                          />
                          Uniquement en stock
                        </label>
                        <label className="inline-flex items-center gap-1.5 text-emerald-700 font-semibold cursor-pointer">
                          <input
                            type="checkbox"
                            checked={fp.includeInSitemap !== false}
                            onChange={(e) => updateSeoFacet(fp.id, { includeInSitemap: e.target.checked })}
                            className="rounded border-slate-300 text-emerald-600"
                          />
                          Indexer dans /sitemap.xml
                        </label>
                      </div>
                      <a
                        href={`/?view=store&facet=${encodeURIComponent(fp.slug)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11px] font-semibold text-blue-600 hover:underline"
                      >
                        Prévisualiser /selection/{fp.slug} ↗
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== TAB 4: STYLE & LIVE PREVIEW ==================== */}
      {subTab === 'style' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 text-xs">
            <h3 className="text-sm font-bold text-slate-900">Personnalisation visuelle du Menu</h3>
            <p className="text-[11px] text-slate-500">
              Laissez les couleurs vides pour hériter automatiquement de votre thème boutique (y compris les 10 thèmes Marketplaces).
            </p>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Fond du menu</label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="color"
                    value={cfg.menuStyle.bgColor || '#131921'}
                    onChange={(e) =>
                      setCfg({ ...cfg, menuStyle: { ...cfg.menuStyle, bgColor: e.target.value } })
                    }
                    className="w-9 h-8 border border-slate-300 rounded cursor-pointer"
                  />
                  <button
                    type="button"
                    onClick={() => setCfg({ ...cfg, menuStyle: { ...cfg.menuStyle, bgColor: '' } })}
                    className="text-[10px] text-slate-500 underline cursor-pointer"
                  >
                    Auto
                  </button>
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Couleur texte</label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="color"
                    value={cfg.menuStyle.textColor || '#FFFFFF'}
                    onChange={(e) =>
                      setCfg({ ...cfg, menuStyle: { ...cfg.menuStyle, textColor: e.target.value } })
                    }
                    className="w-9 h-8 border border-slate-300 rounded cursor-pointer"
                  />
                  <button
                    type="button"
                    onClick={() => setCfg({ ...cfg, menuStyle: { ...cfg.menuStyle, textColor: '' } })}
                    className="text-[10px] text-slate-500 underline cursor-pointer"
                  >
                    Auto
                  </button>
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Couleur accent / survol</label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="color"
                    value={cfg.menuStyle.accentColor || '#FF9900'}
                    onChange={(e) =>
                      setCfg({ ...cfg, menuStyle: { ...cfg.menuStyle, accentColor: e.target.value } })
                    }
                    className="w-9 h-8 border border-slate-300 rounded cursor-pointer"
                  />
                  <button
                    type="button"
                    onClick={() => setCfg({ ...cfg, menuStyle: { ...cfg.menuStyle, accentColor: '' } })}
                    className="text-[10px] text-slate-500 underline cursor-pointer"
                  >
                    Auto
                  </button>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Taille de police ({cfg.menuStyle.fontSizePx}px)
                </label>
                <input
                  type="range"
                  min={11}
                  max={18}
                  value={cfg.menuStyle.fontSizePx}
                  onChange={(e) =>
                    setCfg({
                      ...cfg,
                      menuStyle: { ...cfg.menuStyle, fontSizePx: Number(e.target.value) },
                    })
                  }
                  className="w-full"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Police du menu</label>
                <select
                  value={cfg.menuStyle.fontFamily}
                  onChange={(e) =>
                    setCfg({ ...cfg, menuStyle: { ...cfg.menuStyle, fontFamily: e.target.value } })
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                >
                  {FONT_FAMILIES.map((ff) => (
                    <option key={ff.value} value={ff.value}>
                      {ff.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Live visual preview */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Aperçu en direct de la barre de menu</h3>
            <div
              className="rounded-lg px-4 py-3 flex flex-wrap items-center gap-4 border border-slate-200"
              style={{
                backgroundColor: cfg.menuStyle.bgColor || '#131921',
                color: cfg.menuStyle.textColor || '#FFFFFF',
                fontSize: `${cfg.menuStyle.fontSizePx}px`,
                fontFamily: cfg.menuStyle.fontFamily,
              }}
            >
              {cfg.menuItems
                .filter((m) => m.visible)
                .map((m, idx) => (
                  <span
                    key={m.id}
                    className="inline-flex items-center gap-1.5 font-semibold"
                    style={idx === 0 && cfg.menuStyle.accentColor ? { color: cfg.menuStyle.accentColor } : undefined}
                  >
                    {renderMenuIcon(m.iconName)}
                    <span>{m.label}</span>
                    {m.showProductCount && (
                      <span className="px-1.5 py-0.5 rounded-full bg-white/15 text-[10px] font-mono">12</span>
                    )}
                    {(m.subItems.length > 0 || m.megaMenu?.enabled) && <ChevronDown className="w-3 h-3 opacity-70" />}
                  </span>
                ))}
            </div>
            <p className="text-[11px] text-slate-500">
              Mode actif : <strong>{cfg.menuPlacement === 'top_horizontal' ? 'Menu horizontal en haut' : cfg.menuPlacement === 'left_sidebar' ? 'Menu latéral gauche' : 'Haut + Latéral gauche'}</strong> · Filtres : <strong>{cfg.filtersEnabled ? cfg.filtersPlacement : 'Désactivés'}</strong>.
            </p>
          </div>
        </div>
      )}

      <AdminStickyActionBar
        title="Menus Vitrine, Filtres Produits & Comparateur"
        subtitle={
          subTab === 'menus'
            ? 'Onglet : Menus & Méga-Menus'
            : subTab === 'filters'
              ? 'Onglet : Filtres Produits'
              : subTab === 'seo_compare'
                ? 'Onglet : Comparateur & Facettes SEO'
                : 'Onglet : Couleurs, Police & Aperçu'
        }
        badge={
          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
            Navigation Vitrine
          </span>
        }
        groups={[
          {
            key: 'save',
            label: 'Enregistrer & Publier',
            content: (
              <button
                type="button"
                onClick={handleSave}
                disabled={saving || !canWrite}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold disabled:opacity-50 cursor-pointer whitespace-nowrap shadow-xs"
              >
                <Save className="w-3.5 h-3.5 shrink-0" />
                <span>{saving ? 'Enregistrement...' : 'Enregistrer & Publier'}</span>
              </button>
            ),
          },
        ]}
      />
    </div>
  );
};
