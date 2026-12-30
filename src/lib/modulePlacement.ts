import type { AdminUiConfig, ErpModule } from '../types/erp.ts';
import { resolveAdminMenuItems, resolveAdminMenuSections } from './adminMenus.ts';

export type AdminMenuGroup = string;
export type AdminMenuId = string;

export type ModuleDisplayMode = 'background' | 'tab' | 'sidebar_menu' | 'both';

export interface ModulePlacementConfig {
  mode: ModuleDisplayMode;
  tabMenuId: AdminMenuId;
  /** Clé d'un onglet déjà existant dans tabMenuId si on veut afficher le module en sous-onglet (vide = onglet principal) */
  tabParentKey: string;
  tabLabel: string;
  sidebarGroup: AdminMenuGroup;
  sidebarPosition: 'before' | 'after';
  sidebarAnchorMenuId: AdminMenuId;
  sidebarLabel: string;
}

export interface AdminMenuTabOption {
  key: string;
  label: string;
}

export interface AdminMenuCatalogItem {
  id: AdminMenuId;
  label: string;
  group: AdminMenuGroup;
}

export const ADMIN_MENU_GROUPS: AdminMenuGroup[] = [
  'Pilotage',
  'Vendre',
  'Opérations & Relation Client',
  'Configurer',
];

export const ADMIN_MENU_CATALOG: AdminMenuCatalogItem[] = [
  { id: 'dashboard', label: 'Tableau de bord', group: 'Pilotage' },
  { id: 'orders', label: 'Commandes', group: 'Vendre' },
  { id: 'catalog', label: 'Catalogue', group: 'Vendre' },
  { id: 'customers', label: 'Clients', group: 'Vendre' },
  { id: 'documents', label: 'Documents PDF', group: 'Vendre' },
  { id: 'dropship_suppliers', label: 'Section Fournisseurs', group: 'Vendre' },
  { id: 'marketplaces_google', label: 'Section Marketplaces', group: 'Vendre' },
  { id: 'sales_tools', label: 'Outils de ventes', group: 'Vendre' },
  { id: 'sav', label: 'SAV', group: 'Opérations & Relation Client' },
  { id: 'accounting', label: 'Comptabilité EBP', group: 'Opérations & Relation Client' },
  { id: 'modules', label: 'Modules', group: 'Configurer' },
  { id: 'settings', label: 'Paramétrage', group: 'Configurer' },
];

export const ADMIN_MENU_BY_ID: Record<string, AdminMenuCatalogItem> = ADMIN_MENU_CATALOG.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<string, AdminMenuCatalogItem>
);

export function getDynamicMenuGroups(uiCfg?: AdminUiConfig | null): string[] {
  const sections = resolveAdminMenuSections(uiCfg);
  return sections.map((s) => s.label);
}

export function getDynamicMenuCatalog(uiCfg?: AdminUiConfig | null): AdminMenuCatalogItem[] {
  const items = resolveAdminMenuItems(uiCfg);
  return items.map((m) => ({
    id: m.id,
    label: m.label,
    group: m.group,
  }));
}

export function getMenusForGroup(group: AdminMenuGroup, uiCfg?: AdminUiConfig | null): AdminMenuCatalogItem[] {
  const catalog = uiCfg ? getDynamicMenuCatalog(uiCfg) : ADMIN_MENU_CATALOG;
  return catalog.filter((m) => m.group === group);
}

export function getMenuLabelById(menuId: string, uiCfg?: AdminUiConfig | null): string {
  if (uiCfg) {
    const found = resolveAdminMenuItems(uiCfg).find((m) => m.id === menuId);
    if (found) return found.label;
  }
  return ADMIN_MENU_BY_ID[menuId]?.label || menuId;
}

/**
 * Liste des onglets natifs déjà existants dans chaque menu de l'administration,
 * permettant d'épingler n'importe quel module en tant que sous-onglet d'un onglet existant.
 */
export const ADMIN_MENU_TABS: Record<string, AdminMenuTabOption[]> = {
  catalog: [
    { key: 'products', label: 'Produits' },
    { key: 'all_drafts', label: 'Tous les brouillons' },
    { key: 'categories', label: 'Catégorie & Sous-cat.' },
    { key: 'combinations', label: 'Déclinaisons & Caractéristiques' },
  ],
  dropship_suppliers: [
    { key: 'all_active_suppliers', label: 'Tous les fournisseurs actifs & Manuels' },
    { key: 'supplier_purchases', label: 'Achat chez Fournisseurs' },
    { key: 'import_rules_sync', label: 'Règles et MAJ à l’import' },
    { key: 'dropship_tools', label: 'Outils & Contrôles Dropshipping' },
  ],
  marketplaces_google: [
    { key: 'export_rules_sync', label: 'Règles et MAJ à l’export' },
  ],
  sales_tools: [
    { key: 'promotions', label: 'Promotions & Codes' },
    { key: 'newsletter', label: 'Newsletter' },
    { key: 'reviews', label: 'Évaluations' },
    { key: 'ai', label: 'IA / SEO' },
    { key: 'abandoned_carts', label: 'Paniers abandonnés' },
    { key: 'stock_alerts', label: 'Alertes retour en stock' },
  ],
  sav: [
    { key: 'inbox', label: 'Boîte SAV unifiée' },
    { key: 'rma', label: 'Retours & Échanges RMA' },
    { key: 'templates', label: 'Réponses rapides & Templates' },
    { key: 'warranties', label: 'Garanties légales & Extensions' },
    { key: 'csat', label: 'Satisfaction CSAT' },
    { key: 'sav_modules', label: 'Modules SAV installés' },
  ],
  accounting: [
    { key: 'overview', label: 'Vue d’ensemble' },
    { key: 'documents', label: 'Pièces & Factures' },
    { key: 'entries', label: 'Écritures comptables' },
    { key: 'bank', label: 'Banque & Rapprochement' },
    { key: 'vat', label: 'TVA CA3' },
    { key: 'pcg', label: 'Plan Comptable' },
    { key: 'inventory', label: 'Inventaire valorisé' },
    { key: 'exports', label: 'Exports EBP & FEC' },
  ],
  ai: [
    { key: 'seo_bulk', label: 'SEO en masse (Produits, Catégories & Audit)' },
    { key: 'seo', label: 'Générateur IA SEO & Traductions' },
    { key: 'hub', label: 'Paramétrage IA, Modèles & Crédits' },
    { key: 'mapping', label: 'Mapping Catégories IA' },
    { key: 'sav', label: 'Réponses Emails & SAV IA' },
    { key: 'help', label: 'Aide IA Back-Office' },
    { key: 'guide', label: 'Guide IA & SEO' },
  ],
  settings: [
    { key: 'general_group', label: 'Général & Entreprise' },
    { key: 'storefront_group', label: 'Boutique & Vitrine' },
    { key: 'catalog_products_group', label: 'Produits & Stocks' },
    { key: 'orders_customers_group', label: 'Commandes & Clients' },
    { key: 'payments_taxes_group', label: 'Paiements, Taxes & Emails' },
    { key: 'shipping_group', label: 'Livraison & Transport' },
    { key: 'compliance_group', label: 'Conformité & RGPD' },
    { key: 'back_office_admin', label: 'Administration & Système' },
  ],
};

export function getTabsForMenu(menuId: AdminMenuId, uiCfg?: AdminUiConfig | null): AdminMenuTabOption[] {
  const menuItem = resolveAdminMenuItems(uiCfg).find((m) => m.id === menuId);
  if (menuItem && (menuItem.customTabs || []).length > 0) {
    return (menuItem.customTabs || [])
      .filter((t) => t.visible !== false)
      .sort((a, b) => a.order - b.order)
      .map((t) => ({ key: t.id, label: t.label }));
  }
  return ADMIN_MENU_TABS[menuId] || [];
}

export function getTabLabelForMenu(
  menuId: AdminMenuId,
  tabKey: string,
  uiCfg?: AdminUiConfig | null
): string | null {
  if (!tabKey) return null;
  const hit = getTabsForMenu(menuId, uiCfg).find((t) => t.key === tabKey);
  return hit ? hit.label : null;
}

export interface RecommendedPlacement {
  isNaturallyBackground: boolean;
  reason: string;
  suggestedTabMenuId: AdminMenuId;
  suggestedGroup: AdminMenuGroup;
  suggestedAnchorMenuId: AdminMenuId;
}

/**
 * Détermine intelligemment le comportement naturel (arrière-plan vs gestion dédiée)
 * et l'emplacement suggéré pour n'importe quel module actuel ou futur.
 */
export function getRecommendedPlacement(mod: ErpModule): RecommendedPlacement {
  const cat = mod.category;
  const code = mod.code;

  if (code === 'site_security_shield') {
    return {
      isNaturallyBackground: false,
      reason: 'Outil système & sécurité : idéal en onglet dans Paramétrage ou en menu dédié dans Configurer.',
      suggestedTabMenuId: 'settings',
      suggestedGroup: 'Configurer',
      suggestedAnchorMenuId: 'settings',
    };
  }

  if (code === 'ai_central_hub') {
    return {
      isNaturallyBackground: false,
      reason: 'Hub IA centralisé : piloté directement depuis « Outils de ventes › IA / SEO ».',
      suggestedTabMenuId: 'sales_tools',
      suggestedGroup: 'Vendre',
      suggestedAnchorMenuId: 'sales_tools',
    };
  }

  if (code === 'manufacturer_code_mpn' || cat === 'ean') {
    return {
      isNaturallyBackground: true,
      reason: 'Fonctionne automatiquement en arrière-plan (enrichit directement vos fiches produits et flux).',
      suggestedTabMenuId: 'catalog',
      suggestedGroup: 'Vendre',
      suggestedAnchorMenuId: 'catalog',
    };
  }

  if (cat.startsWith('payment_') || cat === 'shipping') {
    return {
      isNaturallyBackground: true,
      reason: 'Fonctionne en arrière-plan (tunnel de commande, paiements ou expéditions), mais peut être épinglé si vous le souhaitez.',
      suggestedTabMenuId: cat === 'shipping' ? 'orders' : 'settings',
      suggestedGroup: cat === 'shipping' ? 'Vendre' : 'Configurer',
      suggestedAnchorMenuId: cat === 'shipping' ? 'orders' : 'settings',
    };
  }

  if (cat === 'marketplace_connector' || code.toLowerCase().includes('google')) {
    return {
      isNaturallyBackground: false,
      reason: 'Connecteur Marketplace / Google : placez-le en onglet dans « Section Marketplaces » pour le piloter depuis son cockpit dédié.',
      suggestedTabMenuId: 'marketplaces_google',
      suggestedGroup: 'Vendre',
      suggestedAnchorMenuId: 'marketplaces_google',
    };
  }

  if (cat === 'supplier_connector' || cat === 'warehouse_stock') {
    return {
      isNaturallyBackground: false,
      reason: 'Fournisseur dropshipping / stock : placez-le en onglet dans « Section Fournisseurs » pour centraliser tous ses réglages.',
      suggestedTabMenuId: 'dropship_suppliers',
      suggestedGroup: 'Vendre',
      suggestedAnchorMenuId: 'dropship_suppliers',
    };
  }

  if (cat === 'sav_returns') {
    return {
      isNaturallyBackground: false,
      reason: 'Relation client & SAV : déjà intégré dans le menu SAV, mais vous pouvez aussi lui créer un onglet ou menu propre.',
      suggestedTabMenuId: 'sav',
      suggestedGroup: 'Opérations & Relation Client',
      suggestedAnchorMenuId: 'sav',
    };
  }

  if (cat === 'reviews') {
    return {
      isNaturallyBackground: false,
      reason: 'Avis & Évaluations : idéal en onglet dans « Outils de ventes › Évaluations » ou en menu dédié dans Vendre.',
      suggestedTabMenuId: 'sales_tools',
      suggestedGroup: 'Vendre',
      suggestedAnchorMenuId: 'sales_tools',
    };
  }

  if (cat === 'seo') {
    return {
      isNaturallyBackground: false,
      reason: 'Module SEO & Contenu : affiché automatiquement en onglet dans « Section Marketplaces » dès qu’il est activé.',
      suggestedTabMenuId: 'marketplaces_google',
      suggestedGroup: 'Vendre',
      suggestedAnchorMenuId: 'marketplaces_google',
    };
  }

  if (cat === 'video_ai') {
    return {
      isNaturallyBackground: false,
      reason: 'Vidéos produits IA : intégré directement dans le Catalogue et les fiches produits.',
      suggestedTabMenuId: 'catalog',
      suggestedGroup: 'Vendre',
      suggestedAnchorMenuId: 'catalog',
    };
  }

  if (cat === 'marketing') {
    return {
      isNaturallyBackground: false,
      reason: 'Module Google Ads & Acquisition : affiché automatiquement en onglet dans « Section Marketplaces » dès qu’il est activé.',
      suggestedTabMenuId: 'marketplaces_google',
      suggestedGroup: 'Vendre',
      suggestedAnchorMenuId: 'marketplaces_google',
    };
  }

  if (cat === 'conversion_ux') {
    return {
      isNaturallyBackground: false,
      reason: 'Conversion & UX : idéal en onglet dans « Outils de ventes » ou « Section Marketplaces ».',
      suggestedTabMenuId: 'sales_tools',
      suggestedGroup: 'Vendre',
      suggestedAnchorMenuId: 'sales_tools',
    };
  }

  if (cat === 'accounting') {
    return {
      isNaturallyBackground: false,
      reason: 'Finance & conformité : idéal en onglet dans Comptabilité EBP ou Documents PDF.',
      suggestedTabMenuId: 'accounting',
      suggestedGroup: 'Opérations & Relation Client',
      suggestedAnchorMenuId: 'accounting',
    };
  }

  if (cat === 'analytics') {
    return {
      isNaturallyBackground: false,
      reason: 'Pilotage & statistiques : idéal en onglet dans Tableau de bord ou en menu dédié dans Pilotage.',
      suggestedTabMenuId: 'dashboard',
      suggestedGroup: 'Pilotage',
      suggestedAnchorMenuId: 'dashboard',
    };
  }

  if (cat === 'pricing_margin' || cat === 'catalog_content') {
    return {
      isNaturallyBackground: false,
      reason: 'Catalogue & tarification : idéal en onglet dans Catalogue ou Fournisseurs dropship.',
      suggestedTabMenuId: 'catalog',
      suggestedGroup: 'Vendre',
      suggestedAnchorMenuId: 'catalog',
    };
  }

  return {
    isNaturallyBackground: true,
    reason: 'Fonctionne en arrière-plan par défaut ; vous pouvez l’épingler en onglet ou menu à gauche à tout moment.',
    suggestedTabMenuId: 'catalog',
    suggestedGroup: 'Vendre',
    suggestedAnchorMenuId: 'catalog',
  };
}

function isValidMode(val: unknown): val is ModuleDisplayMode {
  return val === 'background' || val === 'tab' || val === 'sidebar_menu' || val === 'both';
}

export function readModulePlacement(mod: ErpModule, uiCfg?: AdminUiConfig | null): ModulePlacementConfig {
  const rec = getRecommendedPlacement(mod);
  const raw = (mod.config && typeof mod.config === 'object' ? (mod.config as Record<string, any>)._placement : null) as
    | Partial<ModulePlacementConfig>
    | null;

  const groups = getDynamicMenuGroups(uiCfg);
  const allMenus = uiCfg ? getDynamicMenuCatalog(uiCfg) : ADMIN_MENU_CATALOG;

  const rawGroup = typeof raw?.sidebarGroup === 'string' ? raw.sidebarGroup.trim() : '';
  const sidebarGroup: AdminMenuGroup =
    rawGroup && groups.includes(rawGroup) ? rawGroup : groups.includes(rec.suggestedGroup) ? rec.suggestedGroup : groups[0] || 'Pilotage';

  const menusInGroup = getMenusForGroup(sidebarGroup, uiCfg);
  const rawAnchor = typeof raw?.sidebarAnchorMenuId === 'string' ? raw.sidebarAnchorMenuId.trim() : '';
  const sidebarAnchorMenuId: AdminMenuId =
    rawAnchor && menusInGroup.some((m) => m.id === rawAnchor)
      ? rawAnchor
      : menusInGroup[0]?.id || rec.suggestedAnchorMenuId;

  const rawTabMenu = typeof raw?.tabMenuId === 'string' ? raw.tabMenuId.trim() : '';
  const tabMenuId: AdminMenuId =
    rawTabMenu && allMenus.some((m) => m.id === rawTabMenu) ? rawTabMenu : rec.suggestedTabMenuId;

  const menuTabs = getTabsForMenu(tabMenuId, uiCfg);
  const rawParentKey = typeof raw?.tabParentKey === 'string' ? raw.tabParentKey.trim() : '';
  const tabParentKey = rawParentKey && menuTabs.some((t) => t.key === rawParentKey) ? rawParentKey : '';

  const defaultMode: ModuleDisplayMode = isDefaultMarketplacesTabModule(mod) ? 'tab' : 'background';

  return {
    mode: isValidMode(raw?.mode) ? raw!.mode : defaultMode,
    tabMenuId,
    tabParentKey,
    tabLabel: typeof raw?.tabLabel === 'string' && raw.tabLabel.trim() ? raw.tabLabel.trim() : mod.name,
    sidebarGroup,
    sidebarPosition: raw?.sidebarPosition === 'before' ? 'before' : 'after',
    sidebarAnchorMenuId,
    sidebarLabel: typeof raw?.sidebarLabel === 'string' && raw.sidebarLabel.trim() ? raw.sidebarLabel.trim() : mod.name,
  };
}

function isDefaultMarketplacesTabModule(mod: ErpModule): boolean {
  return mod.category === 'seo' || mod.category === 'marketing';
}

export function writePlacementToConfig(
  config: Record<string, any>,
  placement: ModulePlacementConfig
): Record<string, any> {
  return {
    ...config,
    _placement: {
      mode: placement.mode,
      tabMenuId: placement.tabMenuId,
      tabParentKey: placement.tabParentKey || '',
      tabLabel: placement.tabLabel.trim(),
      sidebarGroup: placement.sidebarGroup,
      sidebarPosition: placement.sidebarPosition,
      sidebarAnchorMenuId: placement.sidebarAnchorMenuId,
      sidebarLabel: placement.sidebarLabel.trim(),
    },
  };
}

export function getPlacementSummary(mod: ErpModule, uiCfg?: AdminUiConfig | null): string {
  const p = readModulePlacement(mod, uiCfg);
  if (p.mode === 'background') {
    return 'Arrière-plan uniquement';
  }
  const tabMenuLabel = getMenuLabelById(p.tabMenuId, uiCfg);
  const parentTabLabel = getTabLabelForMenu(p.tabMenuId, p.tabParentKey, uiCfg);
  const tabDesc = parentTabLabel
    ? `Sous-onglet « ${p.tabLabel} » dans ${tabMenuLabel} → ${parentTabLabel}`
    : `Onglet « ${p.tabLabel} » dans ${tabMenuLabel}`;
  const anchorLabel = getMenuLabelById(p.sidebarAnchorMenuId, uiCfg);
  const posWord = p.sidebarPosition === 'before' ? 'au-dessus de' : 'sous';
  if (p.mode === 'tab') {
    return tabDesc;
  }
  if (p.mode === 'sidebar_menu') {
    return `Menu gauche « ${p.sidebarLabel} » (${p.sidebarGroup}, ${posWord} ${anchorLabel})`;
  }
  return `${tabDesc} + Menu gauche « ${p.sidebarLabel} » (${p.sidebarGroup})`;
}

export function isModuleBackgroundOnly(mod: ErpModule, uiCfg?: AdminUiConfig | null): boolean {
  return readModulePlacement(mod, uiCfg).mode === 'background';
}

export function filterVisiblePlacementModules(modules: ErpModule[], uiCfg?: AdminUiConfig | null): ErpModule[] {
  return (modules || []).filter((m) => m.isInstalled && m.isEnabled && !isModuleBackgroundOnly(m, uiCfg));
}

export function getAttachedTabModules(
  modules: ErpModule[],
  sectionId: string,
  uiCfg?: AdminUiConfig | null
): Array<{ module: ErpModule; tabLabel: string; placement: ModulePlacementConfig }> {
  return (modules || [])
    .filter((m) => m.isInstalled && m.isEnabled)
    .map((m) => ({ module: m, placement: readModulePlacement(m, uiCfg) }))
    .filter(
      ({ placement }) =>
        placement.mode !== 'background' &&
        (placement.mode === 'tab' || placement.mode === 'both') &&
        placement.tabMenuId === sectionId &&
        !placement.tabParentKey
    )
    .map(({ module, placement }) => ({
      module,
      tabLabel: placement.tabLabel || module.name,
      placement,
    }));
}

export function getAttachedSubTabModules(
  modules: ErpModule[],
  menuId: AdminMenuId,
  parentTabKey: string,
  uiCfg?: AdminUiConfig | null
): Array<{ module: ErpModule; tabLabel: string; placement: ModulePlacementConfig }> {
  if (!parentTabKey) return [];
  return (modules || [])
    .filter((m) => m.isInstalled && m.isEnabled)
    .map((m) => ({ module: m, placement: readModulePlacement(m, uiCfg) }))
    .filter(
      ({ placement }) =>
        placement.mode !== 'background' &&
        (placement.mode === 'tab' || placement.mode === 'both') &&
        placement.tabMenuId === menuId &&
        placement.tabParentKey === parentTabKey
    )
    .map(({ module, placement }) => ({
      module,
      tabLabel: placement.tabLabel || module.name,
      placement,
    }));
}

export function getStandaloneSidebarModules(
  modules: ErpModule[],
  uiCfg?: AdminUiConfig | null
): Array<{ module: ErpModule; placement: ModulePlacementConfig }> {
  return (modules || [])
    .filter((m) => m.isInstalled && m.isEnabled)
    .map((m) => ({ module: m, placement: readModulePlacement(m, uiCfg) }))
    .filter(({ placement }) => placement.mode !== 'background' && (placement.mode === 'sidebar_menu' || placement.mode === 'both'));
}
