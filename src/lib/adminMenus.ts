import type React from 'react';
import type {
  AdminCustomSubTabConfig,
  AdminCustomTabConfig,
  AdminMenuItemConfig,
  AdminMenuSectionConfig,
  AdminUiConfig,
  ErpModule,
} from '../types/erp.ts';

export const DEFAULT_ADMIN_MENU_SECTIONS: AdminMenuSectionConfig[] = [
  { id: 'sec_pilotage', label: 'Pilotage', order: 1, isCustom: false },
  { id: 'sec_vendre', label: 'Vendre', order: 2, isCustom: false },
  { id: 'sec_operations', label: 'Opérations & Relation Client', order: 3, isCustom: false },
  { id: 'sec_configurer', label: 'Configurer', order: 4, isCustom: false },
];

/**
 * Menus qui gèrent déjà leur propre barre d'onglets interne (natifs + personnalisés + modules épinglés sur UNE SEULE LIGNE).
 */
export const TABBED_NATIVE_MENU_IDS = new Set([
  'orders',
  'catalog',
  'dropship_suppliers',
  'marketplaces_google',
  'sales_tools',
  'sav',
  'accounting',
  'settings',
]);

const REMOVED_LEGACY_MENU_IDS = new Set([
  'admin_tools',
  'product_videos',
  'email',
  'planning',
  'module_matching',
  'seo_pro',
  'all_drafts',
  'categories',
  'combinations',
  'supplier_purchases',
  'promotions',
  'newsletter',
  'reviews',
  'ai',
]);

const REMOVED_LEGACY_NATIVE_TABS_BY_MENU: Record<string, Set<string>> = {
  catalog: new Set(['product_videos']),
  settings: new Set([
    'company',
    'email_payments',
    'customer_order_group',
    'warranties_settings',
    'conditions_settings',
    'active_modules_config',
  ]),
};

/**
 * Catalogue exhaustif des onglets et sous-onglets natifs déjà existants
 * dans chaque menu de l'administration, afin qu'ils apparaissent tous
 * dans « Réglages menus Admin » (renommables, masquables, colorables, réordonnables en drag & drop).
 */
export const DEFAULT_NATIVE_TABS_BY_MENU: Record<string, AdminCustomTabConfig[]> = {
  orders: [
    { id: 'orders_list', label: 'Commandes', order: 1, visible: true, isNative: true, subTabs: [] },
  ],
  catalog: [
    { id: 'products', label: 'Produits', order: 1, visible: true, isNative: true, subTabs: [] },
    { id: 'all_drafts', label: 'Tous les brouillons', order: 2, visible: true, isNative: true, subTabs: [] },
    { id: 'categories', label: 'Catégorie & Sous-cat.', order: 3, visible: true, isNative: true, subTabs: [] },
    { id: 'combinations', label: 'Déclinaisons & Caractéristiques', order: 4, visible: true, isNative: true, subTabs: [] },
  ],
  dropship_suppliers: [
    {
      id: 'all_active_suppliers',
      label: 'Tous les fournisseurs actifs & Manuels',
      order: 1,
      visible: true,
      isNative: true,
      subTabs: [],
    },
    {
      id: 'supplier_purchases',
      label: 'Achat chez Fournisseurs',
      order: 2,
      visible: true,
      isNative: true,
      subTabs: [],
    },
    {
      id: 'import_rules_sync',
      label: "Règles et MAJ à l'import",
      order: 3,
      visible: true,
      isNative: true,
      subTabs: [
        { id: 'margin_rules', label: 'Règles de prix & marges', order: 1, visible: true, isNative: true },
        { id: 'external_scraping', label: 'Scraping sites externes', order: 2, visible: true, isNative: true },
      ],
    },
    {
      id: 'dropship_tools',
      label: 'Outils & Contrôles Dropshipping',
      order: 4,
      visible: true,
      isNative: true,
      subTabs: [],
    },
  ],
  marketplaces_google: [
    {
      id: 'export_rules_sync',
      label: "Règles et MAJ à l'export",
      order: 1,
      visible: true,
      isNative: true,
      subTabs: [
        { id: 'marketplace_push', label: 'MAJ / Création Marketplaces', order: 1, visible: true, isNative: true },
        { id: 'google_shopping', label: 'Google Shopping', order: 2, visible: true, isNative: true },
        { id: 'google_ads', label: 'Google Ads', order: 3, visible: true, isNative: true },
      ],
    },
  ],
  sales_tools: [
    { id: 'promotions', label: 'Promotions & Codes', order: 1, visible: true, isNative: true, subTabs: [] },
    { id: 'newsletter', label: 'Newsletter', order: 2, visible: true, isNative: true, subTabs: [] },
    { id: 'reviews', label: 'Évaluations', order: 3, visible: true, isNative: true, subTabs: [] },
    { id: 'ai', label: 'IA / SEO', order: 4, visible: true, isNative: true, subTabs: [] },
    { id: 'abandoned_carts', label: 'Paniers abandonnés', order: 5, visible: true, isNative: true, subTabs: [] },
    { id: 'stock_alerts', label: 'Alertes retour en stock', order: 6, visible: true, isNative: true, subTabs: [] },
    { id: 'wave_picking', label: 'Préparation Chariot (Wave Picking)', order: 7, visible: true, isNative: true, subTabs: [] },
    { id: 'shipping_labels', label: 'Expéditions & Étiquettes', order: 8, visible: true, isNative: true, subTabs: [] },
    { id: 'online_visitors', label: 'Visiteurs en ligne', order: 9, visible: true, isNative: true, subTabs: [] },
    { id: 'consumables', label: 'Consommables', order: 10, visible: true, isNative: true, subTabs: [] },
  ],
  sav: [
    { id: 'inbox', label: 'Boîte SAV unifiée', order: 1, visible: true, isNative: true, subTabs: [] },
    { id: 'emails_gmail', label: 'Boîte Email / Gmail', order: 2, visible: true, isNative: true, subTabs: [] },
    { id: 'marketplaces_sav', label: 'Marketplaces & Admin', order: 3, visible: true, isNative: true, subTabs: [] },
    { id: 'rma', label: 'Retours & Échanges RMA', order: 4, visible: true, isNative: true, subTabs: [] },
    { id: 'templates', label: 'Catégories & Modèles réponses', order: 5, visible: true, isNative: true, subTabs: [] },
    { id: 'warranties', label: 'Garanties & Extensions', order: 6, visible: true, isNative: true, subTabs: [] },
    { id: 'csat', label: 'Satisfaction CSAT', order: 7, visible: true, isNative: true, subTabs: [] },
    { id: 'sav_modules', label: 'Modules SAV installés', order: 8, visible: true, isNative: true, subTabs: [] },
  ],
  ai: [
    { id: 'seo_bulk', label: 'SEO en masse & Audit', order: 1, visible: true, isNative: true, subTabs: [] },
    { id: 'seo', label: 'Générateur IA SEO & Traductions', order: 2, visible: true, isNative: true, subTabs: [] },
    { id: 'hub', label: 'Paramétrage IA, Modèles & Crédits', order: 3, visible: true, isNative: true, subTabs: [] },
    { id: 'mapping', label: 'Mapping Catégories IA', order: 4, visible: true, isNative: true, subTabs: [] },
    { id: 'sav', label: 'Réponses Emails & SAV IA', order: 5, visible: true, isNative: true, subTabs: [] },
    { id: 'help', label: 'Assistant Chat IA', order: 6, visible: true, isNative: true, subTabs: [] },
    { id: 'guide', label: 'Guide IA', order: 7, visible: true, isNative: true, subTabs: [] },
  ],
  accounting: [
    { id: 'overview', label: 'Synthèse', order: 1, visible: true, isNative: true, subTabs: [] },
    { id: 'documents', label: 'Scanner IA & Pièces', order: 2, visible: true, isNative: true, subTabs: [] },
    { id: 'entries', label: 'Écritures & Pointage', order: 3, visible: true, isNative: true, subTabs: [] },
    { id: 'bank', label: 'Relevés bancaires', order: 4, visible: true, isNative: true, subTabs: [] },
    { id: 'vat', label: 'TVA CA3 / OSS UE', order: 5, visible: true, isNative: true, subTabs: [] },
    { id: 'pcg', label: 'Plan comptable', order: 6, visible: true, isNative: true, subTabs: [] },
    { id: 'inventory', label: 'Inventaire Stock PDF', order: 7, visible: true, isNative: true, subTabs: [] },
    { id: 'facturx', label: 'Factur-X & e-Invoicing B2B', order: 8, visible: true, isNative: true, subTabs: [] },
    { id: 'ledger_sepa', label: 'Échéancier 411/401 & SEPA', order: 9, visible: true, isNative: true, subTabs: [] },
    { id: 'expense_reports', label: 'Notes de frais & IK', order: 10, visible: true, isNative: true, subTabs: [] },
    { id: 'fixed_assets', label: 'Immobilisations & Amort.', order: 11, visible: true, isNative: true, subTabs: [] },
    { id: 'corporate_docs', label: 'Gestion Société & Contrats', order: 12, visible: true, isNative: true, subTabs: [] },
    { id: 'exports', label: 'Matching & Exports EBP/FEC', order: 13, visible: true, isNative: true, subTabs: [] },
  ],
  settings: [
    {
      id: 'general_group',
      label: 'Général & Entreprise',
      order: 1,
      visible: true,
      isNative: true,
      subTabs: [
        { id: 'company', label: 'Société, Coordonnées & Logos', order: 1, visible: true, isNative: true },
        { id: 'shop_urls', label: 'URLs, Domaines, Maintenance & Sitemap', order: 2, visible: true, isNative: true },
        { id: 'languages', label: 'Langues', order: 3, visible: true, isNative: true },
        { id: 'currencies', label: 'Devises & Taux', order: 4, visible: true, isNative: true },
      ],
    },
    {
      id: 'storefront_group',
      label: 'Boutique & Vitrine',
      order: 2,
      visible: true,
      isNative: true,
      subTabs: [
        { id: 'storefront_builder', label: 'Thèmes, Apparence & CMS', order: 1, visible: true, isNative: true },
        { id: 'storefront_menus_filters', label: 'Menus, Filtres SEO & Comparateur', order: 2, visible: true, isNative: true },
        { id: 'contact_client', label: 'Page Contact Client', order: 3, visible: true, isNative: true },
      ],
    },
    {
      id: 'catalog_products_group',
      label: 'Produits & Stocks',
      order: 3,
      visible: true,
      isNative: true,
      subTabs: [
        { id: 'warranties_settings', label: 'Garanties Produits', order: 1, visible: true, isNative: true },
        { id: 'conditions_settings', label: 'États du Produit', order: 2, visible: true, isNative: true },
        { id: 'ean13', label: 'Codes EAN-13', order: 3, visible: true, isNative: true },
        { id: 'mpn', label: 'MPN', order: 4, visible: true, isNative: true },
        { id: 'marketplace_stock', label: 'Stocks & Marketplaces', order: 5, visible: true, isNative: true },
      ],
    },
    {
      id: 'orders_customers_group',
      label: 'Commandes & Clients',
      order: 4,
      visible: true,
      isNative: true,
      subTabs: [
        { id: 'customers_settings', label: 'Clients & Groupes', order: 1, visible: true, isNative: true },
        { id: 'order_statuses', label: 'Statuts Commandes & Emails', order: 2, visible: true, isNative: true },
        { id: 'order_layout', label: 'Mise en page Commandes (Admin)', order: 3, visible: true, isNative: true },
        { id: 'pdf', label: 'Documents PDF (Factures / BL)', order: 4, visible: true, isNative: true },
        { id: 'workspaces', label: 'SAV, Retours & Planning', order: 5, visible: true, isNative: true },
      ],
    },
    {
      id: 'payments_taxes_group',
      label: 'Paiements, Taxes & Emails',
      order: 5,
      visible: true,
      isNative: true,
      subTabs: [
        { id: 'email_payments', label: 'Paiements & Emails SMTP', order: 1, visible: true, isNative: true },
        { id: 'taxes', label: 'Taxes & TVA (FR / UE)', order: 2, visible: true, isNative: true },
      ],
    },
    {
      id: 'shipping_group',
      label: 'Livraison & Transport',
      order: 6,
      visible: true,
      isNative: true,
      subTabs: [
        { id: 'shipping', label: 'Transporteurs & Tarifs', order: 1, visible: true, isNative: true },
        { id: 'shipping_rules', label: 'Règles de Transport & Franco', order: 2, visible: true, isNative: true },
        { id: 'countries', label: 'Pays & Zones de Livraison', order: 3, visible: true, isNative: true },
        { id: 'prep_delays', label: 'Délais & Préparation', order: 4, visible: true, isNative: true },
        { id: 'delivery_badges', label: 'Badges Stock & Délais Vitrine', order: 5, visible: true, isNative: true },
      ],
    },
    {
      id: 'compliance_group',
      label: 'Conformité & RGPD',
      order: 7,
      visible: true,
      isNative: true,
      subTabs: [
        { id: 'standards', label: 'Normes FR / UE & Import (RIO)', order: 1, visible: true, isNative: true },
        { id: 'rgpd', label: 'RGPD, Cookies & Consentements', order: 2, visible: true, isNative: true },
      ],
    },
    {
      id: 'back_office_admin',
      label: 'Administration & Système',
      order: 8,
      visible: true,
      isNative: true,
      subTabs: [
        { id: 'admin_visual', label: 'Interface, Menus & Raccourcis Admin', order: 1, visible: true, isNative: true },
        { id: 'employees', label: 'Employés & Droits (RBAC)', order: 2, visible: true, isNative: true },
        { id: 'logs', label: 'Journal d’activité Employés', order: 3, visible: true, isNative: true },
        { id: 'ai', label: 'Paramétrage IA', order: 4, visible: true, isNative: true },
        { id: 'scale_ops', label: 'Supervision, CRON & Scalabilité', order: 5, visible: true, isNative: true },
        { id: 'software_updates', label: 'Mises à jour Logiciel & GitHub', order: 6, visible: true, isNative: true },
        { id: 'system_backup', label: 'Sauvegarde & Restauration', order: 7, visible: true, isNative: true },
        { id: 'ftp_manager', label: 'Gestionnaire FTP / SFTP', order: 8, visible: true, isNative: true },
        { id: 'server_runtime', label: 'Infos Serveur & Runtime', order: 9, visible: true, isNative: true },
      ],
    },
  ],
};

function cloneTabs(tabs?: AdminCustomTabConfig[]): AdminCustomTabConfig[] {
  if (!tabs || tabs.length === 0) return [];
  return tabs.map((t) => ({
    ...t,
    visible: t.visible !== false,
    subTabs: (t.subTabs || []).map((st) => ({ ...st, visible: st.visible !== false })),
  }));
}

export const DEFAULT_ADMIN_MENU_ITEMS: AdminMenuItemConfig[] = [
  { id: 'dashboard', label: 'Tableau de bord', group: 'Pilotage', sectionId: 'sec_pilotage', visible: true, order: 1, allowedRoles: [], customTabs: [] },
  { id: 'orders', label: 'Commandes', group: 'Vendre', sectionId: 'sec_vendre', visible: true, order: 2, allowedRoles: [], customTabs: cloneTabs(DEFAULT_NATIVE_TABS_BY_MENU.orders) },
  { id: 'catalog', label: 'Catalogue', group: 'Vendre', sectionId: 'sec_vendre', visible: true, order: 3, allowedRoles: [], customTabs: cloneTabs(DEFAULT_NATIVE_TABS_BY_MENU.catalog) },
  { id: 'customers', label: 'Clients', group: 'Vendre', sectionId: 'sec_vendre', visible: true, order: 7, allowedRoles: [], customTabs: [] },
  { id: 'documents', label: 'Documents PDF', group: 'Vendre', sectionId: 'sec_vendre', visible: true, order: 9, allowedRoles: [], customTabs: [] },
  { id: 'dropship_suppliers', label: 'Section Fournisseurs', group: 'Vendre', sectionId: 'sec_vendre', visible: true, order: 10, allowedRoles: [], customTabs: cloneTabs(DEFAULT_NATIVE_TABS_BY_MENU.dropship_suppliers) },
  { id: 'marketplaces_google', label: 'Section Marketplaces', group: 'Vendre', sectionId: 'sec_vendre', visible: true, order: 11, allowedRoles: [], customTabs: cloneTabs(DEFAULT_NATIVE_TABS_BY_MENU.marketplaces_google) },
  { id: 'sales_tools', label: 'Outils de ventes', group: 'Vendre', sectionId: 'sec_vendre', visible: true, order: 12, allowedRoles: [], customTabs: cloneTabs(DEFAULT_NATIVE_TABS_BY_MENU.sales_tools) },
  { id: 'sav', label: 'SAV', group: 'Opérations & Relation Client', sectionId: 'sec_operations', visible: true, order: 16, allowedRoles: [], customTabs: cloneTabs(DEFAULT_NATIVE_TABS_BY_MENU.sav) },
  { id: 'accounting', label: 'Compta EBP & Factur-X', group: 'Opérations & Relation Client', sectionId: 'sec_operations', visible: true, order: 18, allowedRoles: [], customTabs: cloneTabs(DEFAULT_NATIVE_TABS_BY_MENU.accounting) },
  { id: 'modules', label: 'Modules', group: 'Configurer', sectionId: 'sec_configurer', visible: true, order: 19, allowedRoles: [], customTabs: [] },
  { id: 'settings', label: 'Paramétrage', group: 'Configurer', sectionId: 'sec_configurer', visible: true, order: 20, allowedRoles: [], customTabs: cloneTabs(DEFAULT_NATIVE_TABS_BY_MENU.settings) },
];

export const NATIVE_MENU_IDS = new Set(DEFAULT_ADMIN_MENU_ITEMS.map((m) => m.id));

const LEGACY_GROUP_TO_SECTION_ID: Record<string, string> = {
  Pilotage: 'sec_pilotage',
  Vendre: 'sec_vendre',
  'Opérations & Relation Client': 'sec_operations',
  Configurer: 'sec_configurer',
};

export function resolveAdminMenuSections(uiCfg?: AdminUiConfig | null): AdminMenuSectionConfig[] {
  const saved = Array.isArray(uiCfg?.menuSections) ? uiCfg!.menuSections : [];
  if (saved.length === 0) {
    return DEFAULT_ADMIN_MENU_SECTIONS.map((s) => ({ ...s }));
  }

  const byId = new Map<string, AdminMenuSectionConfig>();
  for (const s of saved) {
    if (s && typeof s.id === 'string' && s.id.trim()) {
      byId.set(s.id, {
        id: s.id,
        label: typeof s.label === 'string' && s.label.trim() ? s.label : s.id,
        order: typeof s.order === 'number' ? s.order : 99,
        isCustom: Boolean(s.isCustom),
        textColor: typeof s.textColor === 'string' ? s.textColor : '',
      });
    }
  }

  for (const def of DEFAULT_ADMIN_MENU_SECTIONS) {
    if (!byId.has(def.id)) {
      byId.set(def.id, { ...def });
    }
  }

  return Array.from(byId.values())
    .sort((a, b) => a.order - b.order)
    .map((s, idx) => ({ ...s, order: idx + 1 }));
}

export function resolveSectionIdForGroup(
  groupName: string | undefined,
  sectionId: string | undefined,
  sections: AdminMenuSectionConfig[]
): string {
  if (sectionId && sections.some((s) => s.id === sectionId)) {
    return sectionId;
  }
  if (groupName) {
    const byLabel = sections.find((s) => s.label === groupName);
    if (byLabel) return byLabel.id;
    const legacy = LEGACY_GROUP_TO_SECTION_ID[groupName];
    if (legacy && sections.some((s) => s.id === legacy)) return legacy;
  }
  return sections[0]?.id || 'sec_pilotage';
}

function mergeSubTabs(
  nativeDefaults: AdminCustomSubTabConfig[],
  savedSubs?: AdminCustomSubTabConfig[]
): AdminCustomSubTabConfig[] {
  const saved = Array.isArray(savedSubs) ? savedSubs : [];
  const savedById = new Map(saved.filter((s) => s && typeof s.id === 'string' && s.id.trim()).map((s) => [s.id, s]));
  const nativeIds = new Set(nativeDefaults.map((s) => s.id));

  const mergedNative: AdminCustomSubTabConfig[] = nativeDefaults.map((def, idx) => {
    const hit = savedById.get(def.id);
    return {
      id: def.id,
      label: typeof hit?.label === 'string' && hit.label.trim() ? hit.label : def.label,
      order: typeof hit?.order === 'number' ? hit.order : def.order ?? idx + 1,
      visible: hit ? hit.visible !== false : true,
      isNative: true,
      textColor: typeof hit?.textColor === 'string' ? hit.textColor : '',
      bgColor: typeof hit?.bgColor === 'string' ? hit.bgColor : '',
      moduleCode: '',
      content: '',
    };
  });

  const customSubs: AdminCustomSubTabConfig[] = saved
    .filter((s) => s && typeof s.id === 'string' && s.id.trim() && !nativeIds.has(s.id) && s.isNative !== true)
    .map((s, idx) => ({
      id: s.id,
      label: typeof s.label === 'string' && s.label.trim() ? s.label : `Sous-onglet ${idx + 1}`,
      order: typeof s.order === 'number' ? s.order : nativeDefaults.length + idx + 1,
      visible: s.visible !== false,
      isNative: false,
      textColor: typeof s.textColor === 'string' ? s.textColor : '',
      bgColor: typeof s.bgColor === 'string' ? s.bgColor : '',
      moduleCode: s.moduleCode || '',
      content: s.content || '',
    }));

  return [...mergedNative, ...customSubs]
    .sort((a, b) => a.order - b.order)
    .map((s, idx) => ({ ...s, order: idx + 1 }));
}

function mergeMenuTabs(
  menuId: string,
  savedTabs?: AdminCustomTabConfig[]
): AdminCustomTabConfig[] {
  const nativeDefaults = DEFAULT_NATIVE_TABS_BY_MENU[menuId] || [];
  const saved = Array.isArray(savedTabs) ? savedTabs : [];
  const savedById = new Map(saved.filter((t) => t && typeof t.id === 'string' && t.id.trim()).map((t) => [t.id, t]));
  const nativeIds = new Set(nativeDefaults.map((t) => t.id));

  const mergedNative: AdminCustomTabConfig[] = nativeDefaults.map((def, idx) => {
    const hit = savedById.get(def.id);
    return {
      id: def.id,
      label: typeof hit?.label === 'string' && hit.label.trim() ? hit.label : def.label,
      order: typeof hit?.order === 'number' ? hit.order : def.order ?? idx + 1,
      visible: hit ? hit.visible !== false : true,
      isNative: true,
      textColor: typeof hit?.textColor === 'string' ? hit.textColor : '',
      bgColor: typeof hit?.bgColor === 'string' ? hit.bgColor : '',
      moduleCode: '',
      content: '',
      subTabs: mergeSubTabs(def.subTabs || [], hit?.subTabs),
    };
  });

  const removedNativeTabs = REMOVED_LEGACY_NATIVE_TABS_BY_MENU[menuId] || new Set<string>();
  const customTabs: AdminCustomTabConfig[] = saved
    .filter(
      (t) =>
        t &&
        typeof t.id === 'string' &&
        t.id.trim() &&
        !nativeIds.has(t.id) &&
        !removedNativeTabs.has(t.id) &&
        t.isNative !== true
    )
    .map((t, idx) => ({
      id: t.id,
      label: typeof t.label === 'string' && t.label.trim() ? t.label : `Onglet ${idx + 1}`,
      order: typeof t.order === 'number' ? t.order : nativeDefaults.length + idx + 1,
      visible: t.visible !== false,
      isNative: false,
      textColor: typeof t.textColor === 'string' ? t.textColor : '',
      bgColor: typeof t.bgColor === 'string' ? t.bgColor : '',
      moduleCode: t.moduleCode || '',
      content: t.content || '',
      subTabs: mergeSubTabs([], t.subTabs),
    }));

  return [...mergedNative, ...customTabs]
    .sort((a, b) => a.order - b.order)
    .map((t, idx) => ({ ...t, order: idx + 1 }));
}

export function resolveAdminMenuItems(uiCfg?: AdminUiConfig | null): AdminMenuItemConfig[] {
  const sections = resolveAdminMenuSections(uiCfg);
  const sectionById = new Map(sections.map((s) => [s.id, s]));
  const rawSaved = Array.isArray(uiCfg?.menuItems) ? uiCfg!.menuItems : [];
  const saved = rawSaved.filter((m) => m && typeof m.id === 'string' && !REMOVED_LEGACY_MENU_IDS.has(m.id));
  const savedById = new Map(saved.map((m) => [m.id, m]));
  // Si une sauvegarde ancienne ne possède pas encore les nouveaux menus réorganisés, on privilégie l'ordre natif propre
  const hasReorgMenus = savedById.has('dropship_suppliers');

  const mergedNative: AdminMenuItemConfig[] = DEFAULT_ADMIN_MENU_ITEMS.map((def) => {
    const hit = savedById.get(def.id);
    const sid = resolveSectionIdForGroup(hit?.group || def.group, hit?.sectionId || def.sectionId, sections);
    const secLabel = sectionById.get(sid)?.label || def.group;
    const rawLabel = typeof hit?.label === 'string' && hit.label.trim() ? hit.label.trim() : '';
    let upgradedLabel = rawLabel || def.label;
    if (def.id === 'dropship_suppliers' && upgradedLabel === 'Fournisseurs dropship') {
      upgradedLabel = 'Section Fournisseurs';
    }
    if (def.id === 'marketplaces_google' && upgradedLabel === 'Marketplaces & Google') {
      upgradedLabel = 'Section Marketplaces';
    }
    const marketplacesSavedOrder = (savedById.get('marketplaces_google') as any)?.order;
    const isNewSalesTools = def.id === 'sales_tools' && !hit;
    const resolvedOrder = isNewSalesTools
      ? (typeof marketplacesSavedOrder === 'number' ? marketplacesSavedOrder + 0.5 : 12)
      : hasReorgMenus && typeof hit?.order === 'number'
      ? hit.order
      : def.order;
    return {
      ...def,
      ...(hit || {}),
      id: def.id,
      label: upgradedLabel,
      order: resolvedOrder,
      isCustom: false,
      sectionId: sid,
      group: secLabel,
      textColor: typeof hit?.textColor === 'string' ? hit.textColor : '',
      bgColor: typeof hit?.bgColor === 'string' ? hit.bgColor : '',
      allowedRoles: hit?.allowedRoles || [],
      customTabs: mergeMenuTabs(def.id, hit?.customTabs),
    };
  });

  const customMenus: AdminMenuItemConfig[] = saved
    .filter((m) => m && typeof m.id === 'string' && !NATIVE_MENU_IDS.has(m.id) && !REMOVED_LEGACY_MENU_IDS.has(m.id))
    .map((m, idx) => {
      const sid = resolveSectionIdForGroup(m.group, m.sectionId, sections);
      const secLabel = sectionById.get(sid)?.label || sections[0]?.label || 'Pilotage';
      return {
        id: m.id,
        label: typeof m.label === 'string' && m.label.trim() ? m.label : `Menu ${idx + 1}`,
        group: secLabel,
        sectionId: sid,
        order: typeof m.order === 'number' ? m.order : 100 + idx,
        visible: m.visible !== false,
        isCustom: true,
        textColor: typeof m.textColor === 'string' ? m.textColor : '',
        bgColor: typeof m.bgColor === 'string' ? m.bgColor : '',
        allowedRoles: Array.isArray(m.allowedRoles) ? m.allowedRoles : [],
        customTabs: mergeMenuTabs(m.id, m.customTabs),
      };
    });

  return [...mergedNative, ...customMenus]
    .sort((a, b) => a.order - b.order)
    .map((m, idx) => ({ ...m, order: idx + 1 }));
}

export function resolveMenuTabs(menuId: string, uiCfg?: AdminUiConfig | null): AdminCustomTabConfig[] {
  const item = resolveAdminMenuItems(uiCfg).find((m) => m.id === menuId);
  return item?.customTabs || [];
}

export function resolveMenuSubTabs(
  menuId: string,
  tabId: string,
  uiCfg?: AdminUiConfig | null
): AdminCustomSubTabConfig[] {
  const tab = resolveMenuTabs(menuId, uiCfg).find((t) => t.id === tabId);
  return tab?.subTabs || [];
}

export type UnifiedInlineTab<TNative extends { id: string; label: string }> =
  | ({ kind: 'native'; order: number; textColor?: string; bgColor?: string } & TNative)
  | {
      kind: 'custom';
      id: string;
      label: string;
      order: number;
      textColor?: string;
      bgColor?: string;
      customTab: AdminCustomTabConfig;
    }
  | {
      kind: 'pinned_module';
      id: string;
      label: string;
      order: number;
      textColor?: string;
      bgColor?: string;
      module: ErpModule;
    };

/**
 * Construit UNE SEULE LIGNE unifiée combinant les onglets natifs, les onglets personnalisés créés dans
 * « Réglages menus Admin » et les modules épinglés en onglet principal, strictement dans l'ordre défini par l'utilisateur.
 */
export function buildUnifiedMenuTabs<TNative extends { id: string; label: string }>(
  menuId: string,
  nativeItems: TNative[],
  uiCfg?: AdminUiConfig | null,
  pinnedModules?: Array<{ module: ErpModule; tabLabel: string }>,
  options?: { alwaysVisibleIds?: string[] }
): Array<UnifiedInlineTab<TNative>> {
  const configured = resolveMenuTabs(menuId, uiCfg);
  const alwaysVisible = new Set(options?.alwaysVisibleIds || []);
  const cfgById = new Map(configured.map((c) => [c.id, c]));
  const defaults = DEFAULT_NATIVE_TABS_BY_MENU[menuId] || [];

  const list: Array<UnifiedInlineTab<TNative>> = [];

  for (const item of nativeItems) {
    const hit = cfgById.get(item.id);
    if (!alwaysVisible.has(item.id) && hit && hit.visible === false) continue;
    const def = defaults.find((d) => d.id === item.id);
    const wasRenamed = Boolean(hit && def && hit.label.trim() !== def.label.trim());
    list.push({
      ...item,
      kind: 'native',
      label: wasRenamed && hit ? hit.label : item.label,
      order: hit?.order ?? 999,
      textColor: hit?.textColor || '',
      bgColor: hit?.bgColor || '',
    });
  }

  for (const ct of configured) {
    if (ct.isNative || ct.visible === false) continue;
    list.push({
      kind: 'custom',
      id: ct.id,
      label: ct.label,
      order: ct.order,
      textColor: ct.textColor || '',
      bgColor: ct.bgColor || '',
      customTab: ct,
    });
  }

  list.sort((a, b) => a.order - b.order);

  if (pinnedModules && pinnedModules.length > 0) {
    pinnedModules.forEach((pm, idx) => {
      list.push({
        kind: 'pinned_module',
        id: `mod:${pm.module.code}`,
        label: pm.tabLabel,
        order: 10000 + idx,
        module: pm.module,
      });
    });
  }

  return list;
}

export function applyNativeTabConfig<T extends { id: string; label: string }>(
  menuId: string,
  items: T[],
  uiCfg?: AdminUiConfig | null,
  options?: { alwaysVisibleIds?: string[] }
): Array<T & { textColor?: string; bgColor?: string }> {
  const configured = resolveMenuTabs(menuId, uiCfg).filter((t) => t.isNative);
  if (configured.length === 0) return items;

  const alwaysVisible = new Set(options?.alwaysVisibleIds || []);
  const cfgById = new Map(configured.map((c) => [c.id, c]));
  const defaults = DEFAULT_NATIVE_TABS_BY_MENU[menuId] || [];

  return items
    .filter((item) => {
      if (alwaysVisible.has(item.id)) return true;
      const hit = cfgById.get(item.id);
      return hit ? hit.visible !== false : true;
    })
    .map((item) => {
      const hit = cfgById.get(item.id);
      if (!hit) return item;
      const def = defaults.find((d) => d.id === item.id);
      const wasRenamed = def && hit.label.trim() !== def.label.trim();
      return {
        ...item,
        label: wasRenamed ? hit.label : item.label,
        textColor: hit.textColor || '',
        bgColor: hit.bgColor || '',
      };
    })
    .sort((a, b) => {
      const oa = cfgById.get(a.id)?.order ?? 999;
      const ob = cfgById.get(b.id)?.order ?? 999;
      return oa - ob;
    });
}

export function applyNativeSubTabConfig<T extends { id: string; label: string }>(
  menuId: string,
  parentTabId: string,
  items: T[],
  uiCfg?: AdminUiConfig | null,
  options?: { alwaysVisibleIds?: string[] }
): Array<T & { textColor?: string; bgColor?: string }> {
  const configured = resolveMenuSubTabs(menuId, parentTabId, uiCfg).filter((s) => s.isNative);
  if (configured.length === 0) return items;

  const alwaysVisible = new Set(options?.alwaysVisibleIds || []);
  const cfgById = new Map(configured.map((c) => [c.id, c]));
  const defaultSubs =
    (DEFAULT_NATIVE_TABS_BY_MENU[menuId] || []).find((t) => t.id === parentTabId)?.subTabs || [];

  return items
    .filter((item) => {
      if (alwaysVisible.has(item.id)) return true;
      const hit = cfgById.get(item.id);
      return hit ? hit.visible !== false : true;
    })
    .map((item) => {
      const hit = cfgById.get(item.id);
      if (!hit) return item;
      const def = defaultSubs.find((d) => d.id === item.id);
      const wasRenamed = def && hit.label.trim() !== def.label.trim();
      return {
        ...item,
        label: wasRenamed ? hit.label : item.label,
        textColor: hit.textColor || '',
        bgColor: hit.bgColor || '',
      };
    })
    .sort((a, b) => {
      const oa = cfgById.get(a.id)?.order ?? 999;
      const ob = cfgById.get(b.id)?.order ?? 999;
      return oa - ob;
    });
}

/**
 * Calcule la classe Tailwind et les couleurs personnalisées d'un ONGLET PRINCIPAL (niveau 1)
 * pour garantir une distinction immédiate et immanquable de l'onglet actif.
 */
export function getTabButtonPresentation(
  isActive: boolean,
  colors?: { bgColor?: string; textColor?: string }
): { className: string; style?: React.CSSProperties } {
  const hasBg = Boolean(colors?.bgColor && colors.bgColor.trim());
  const hasText = Boolean(colors?.textColor && colors.textColor.trim());

  const style: React.CSSProperties = {};
  if (hasBg) style.backgroundColor = colors!.bgColor;
  if (hasText) style.color = colors!.textColor;

  if (isActive) {
    return {
      className:
        hasBg || hasText
          ? 'px-3 py-1.5 text-xs font-bold rounded-lg border-2 border-blue-900 shadow-md ring-2 ring-blue-500/35 transition-all whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1.5'
          : 'px-3 py-1.5 text-xs font-bold rounded-lg bg-[#1D4ED8] text-white border-2 border-blue-900 shadow-md ring-2 ring-blue-500/35 transition-all whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1.5',
      style: hasBg || hasText ? style : undefined,
    };
  }

  return {
    className:
      'px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-blue-50/70 hover:border-blue-400 hover:text-blue-900 transition-all whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1.5',
    style: hasBg || hasText ? style : undefined,
  };
}

/**
 * Calcule la classe Tailwind et les couleurs personnalisées d'un SOUS-ONGLET (niveau 2)
 * avec une mise en évidence très franche (fond foncé contrasté) distincte du niveau 1.
 */
export function getSubTabButtonPresentation(
  isActive: boolean,
  colors?: { bgColor?: string; textColor?: string }
): { className: string; style?: React.CSSProperties } {
  const hasBg = Boolean(colors?.bgColor && colors.bgColor.trim());
  const hasText = Boolean(colors?.textColor && colors.textColor.trim());

  const style: React.CSSProperties = {};
  if (hasBg) style.backgroundColor = colors!.bgColor;
  if (hasText) style.color = colors!.textColor;

  if (isActive) {
    return {
      className:
        hasBg || hasText
          ? 'px-2.5 py-1.5 text-xs font-bold rounded-md border-2 border-slate-950 shadow-sm ring-2 ring-slate-900/25 transition-all whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1.5'
          : 'px-2.5 py-1.5 text-xs font-bold rounded-md bg-slate-900 text-white border-2 border-slate-950 shadow-sm ring-2 ring-slate-900/25 transition-all whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1.5',
      style: hasBg || hasText ? style : undefined,
    };
  }

  return {
    className:
      'px-2.5 py-1.5 text-xs font-semibold rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 hover:border-slate-400 hover:text-slate-950 transition-all whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1.5',
    style: hasBg || hasText ? style : undefined,
  };
}
