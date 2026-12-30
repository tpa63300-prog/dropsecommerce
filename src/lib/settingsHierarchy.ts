import type { SettingsTab } from '../components/SettingsView.tsx';

export type SettingsPillarId =
  | 'general_group'
  | 'storefront_group'
  | 'catalog_products_group'
  | 'orders_customers_group'
  | 'payments_taxes_group'
  | 'shipping_group'
  | 'compliance_group'
  | 'back_office_admin';

export type SettingImpactScope = 'admin_and_frontend' | 'frontend' | 'admin' | 'system';

export interface SettingsRelatedLink {
  label: string;
  targetTab?: SettingsTab;
  openStorefront?: boolean;
  workspaceTarget?: 'modules' | 'catalog' | 'sav' | 'dropship_suppliers' | 'marketplaces_google' | 'accounting';
}

export interface SettingsSubTabMeta {
  id: SettingsTab;
  pillarId: SettingsPillarId;
  defaultLabel: string;
  scope: SettingImpactScope;
  impactSummary: string;
  relatedLinks?: SettingsRelatedLink[];
}

export interface SettingsPillarDef {
  id: SettingsPillarId;
  label: string;
  shortDesc: string;
  defaultTab: SettingsTab;
  subTabs: SettingsTab[];
}

/**
 * Architecture pérenne du menu « Paramétrage » en 8 grands pôles fonctionnels
 * (inspirée PrestaShop 8.1 / WooCommerce / Shopify, max 10 onglets principaux).
 * Toute future fonctionnalité doit s'intégrer dans l'un de ces 8 pôles.
 */
export const SETTINGS_PILLARS: SettingsPillarDef[] = [
  {
    id: 'general_group',
    label: 'Général & Entreprise',
    shortDesc: 'Identité société, domaines, URLs, maintenance, sitemap SEO, langues et devises.',
    defaultTab: 'company',
    subTabs: ['company', 'shop_urls', 'languages', 'currencies'],
  },
  {
    id: 'storefront_group',
    label: 'Boutique & Vitrine',
    shortDesc: 'Thèmes, design front-end, pages CMS, menus, filtres SEO, comparateur et contact client.',
    defaultTab: 'storefront_builder',
    subTabs: ['storefront_builder', 'storefront_menus_filters', 'contact_client'],
  },
  {
    id: 'catalog_products_group',
    label: 'Produits & Stocks',
    shortDesc: 'Garanties, états produit, champs requis à la création, codes EAN-13, MPN et stocks marketplaces.',
    defaultTab: 'warranties_settings',
    subTabs: [
      'warranties_settings',
      'conditions_settings',
      'required_product_fields',
      'sku_settings',
      'ean13',
      'mpn',
      'marketplace_stock',
    ],
  },
  {
    id: 'orders_customers_group',
    label: 'Commandes & Clients',
    shortDesc: 'Groupes clients, statuts et emails de commande, mise en page admin, PDF et SAV.',
    defaultTab: 'customers_settings',
    subTabs: ['customers_settings', 'order_statuses', 'order_layout', 'pdf', 'workspaces'],
  },
  {
    id: 'payments_taxes_group',
    label: 'Paiements, Taxes & Emails',
    shortDesc: 'Moyens de paiement, serveur d’emails SMTP et règles de TVA FR / UE / OSS.',
    defaultTab: 'email_payments',
    subTabs: ['email_payments', 'taxes'],
  },
  {
    id: 'shipping_group',
    label: 'Livraison & Transport',
    shortDesc: 'Transporteurs, règles de port, pays livrés, délais de préparation et badges stock vitrine.',
    defaultTab: 'shipping',
    subTabs: ['shipping', 'shipping_rules', 'countries', 'prep_delays', 'delivery_badges'],
  },
  {
    id: 'compliance_group',
    label: 'Conformité & RGPD',
    shortDesc: 'Normes FR/UE, import Chine (RIO), consentements cookies et gestion RGPD.',
    defaultTab: 'standards',
    subTabs: ['standards', 'rgpd'],
  },
  {
    id: 'back_office_admin',
    label: 'Administration & Système',
    shortDesc: 'Visuel et menus admin, employés, droits, logs, IA, CRON, mises à jour, sauvegardes, FTP et serveur.',
    defaultTab: 'admin_visual',
    subTabs: [
      'admin_visual',
      'employees',
      'logs',
      'logs_management',
      'ai',
      'scale_ops',
      'software_updates',
      'system_backup',
      'ftp_manager',
      'server_runtime',
    ],
  },
];

export const SETTINGS_PILLAR_BY_ID: Record<SettingsPillarId, SettingsPillarDef> = SETTINGS_PILLARS.reduce(
  (acc, p) => {
    acc[p.id] = p;
    return acc;
  },
  {} as Record<SettingsPillarId, SettingsPillarDef>
);

export const SETTINGS_SUBTAB_META: Record<SettingsTab, SettingsSubTabMeta> = {
  // 1. Général & Entreprise
  company: {
    id: 'company',
    pillarId: 'general_group',
    defaultLabel: 'Société, Coordonnées & Logos',
    scope: 'admin_and_frontend',
    impactSummary:
      'Utilisé dans l’admin (en-têtes, factures PDF, comptabilité) ET affiché sur la boutique front-end (logo, mentions légales, pied de page).',
    relatedLinks: [
      { label: 'Apparence Boutique (Front-end)', targetTab: 'storefront_builder' },
      { label: 'Documents PDF', targetTab: 'pdf' },
      { label: 'Prévisualiser la vitrine', openStorefront: true },
    ],
  },
  shop_urls: {
    id: 'shop_urls',
    pillarId: 'general_group',
    defaultLabel: 'URLs, Domaines, Maintenance & Sitemap',
    scope: 'admin_and_frontend',
    impactSummary:
      'Pilote le chemin du back-office admin ET le domaine HTTPS, le mode maintenance, robots.txt et le Sitemap XML public de la boutique.',
    relatedLinks: [
      { label: 'Thèmes & Pages CMS Vitrine', targetTab: 'storefront_builder' },
      { label: 'Menus & Filtres SEO', targetTab: 'storefront_menus_filters' },
      { label: 'Prévisualiser la vitrine', openStorefront: true },
    ],
  },
  languages: {
    id: 'languages',
    pillarId: 'general_group',
    defaultLabel: 'Langues',
    scope: 'admin_and_frontend',
    impactSummary:
      'Définit les langues éditables dans vos fiches produits admin ET les langues disponibles pour vos clients sur la vitrine (incluant hreflang SEO).',
    relatedLinks: [
      { label: 'Devises', targetTab: 'currencies' },
      { label: 'URLs & Sitemap SEO', targetTab: 'shop_urls' },
    ],
  },
  currencies: {
    id: 'currencies',
    pillarId: 'general_group',
    defaultLabel: 'Devises & Taux',
    scope: 'admin_and_frontend',
    impactSummary:
      'Gère la devise comptable de référence en admin ET les devises d’affichage/paiement sélectionnables par le client en boutique.',
    relatedLinks: [
      { label: 'Taxes & TVA (UE)', targetTab: 'taxes' },
      { label: 'Langues', targetTab: 'languages' },
    ],
  },

  // 2. Boutique & Vitrine (Front-End)
  storefront_builder: {
    id: 'storefront_builder',
    pillarId: 'storefront_group',
    defaultLabel: 'Thèmes, Apparence & CMS',
    scope: 'frontend',
    impactSummary:
      'Personnalise l’apparence complète de la boutique front-end (thèmes, blocs d’accueil, couleurs, pages CMS et mentions légales).',
    relatedLinks: [
      { label: 'Interface visuelle Admin', targetTab: 'admin_visual' },
      { label: 'URLs & Maintenance', targetTab: 'shop_urls' },
      { label: 'Prévisualiser la vitrine', openStorefront: true },
    ],
  },
  storefront_menus_filters: {
    id: 'storefront_menus_filters',
    pillarId: 'storefront_group',
    defaultLabel: 'Menus, Filtres SEO & Comparateur',
    scope: 'frontend',
    impactSummary:
      'Configure la navigation boutique, les filtres à facettes SEO indexés dans le Sitemap XML et le comparateur produits front-end.',
    relatedLinks: [
      { label: 'Sitemap XML & URLs', targetTab: 'shop_urls' },
      { label: 'Menus du Back-Office Admin', targetTab: 'admin_visual' },
    ],
  },
  contact_client: {
    id: 'contact_client',
    pillarId: 'storefront_group',
    defaultLabel: 'Page Contact Client',
    scope: 'admin_and_frontend',
    impactSummary:
      'Définit le formulaire affiché côté boutique front-end ET route automatiquement les demandes clients vers le SAV en back-office.',
    relatedLinks: [
      { label: 'Paramètres SAV & Planning', targetTab: 'workspaces' },
      { label: 'Emails SMTP', targetTab: 'email_payments' },
    ],
  },

  // 3. Produits & Stocks
  warranties_settings: {
    id: 'warranties_settings',
    pillarId: 'catalog_products_group',
    defaultLabel: 'Garanties Produits',
    scope: 'admin_and_frontend',
    impactSummary:
      'Référentiel assigné sur vos fiches produits admin ET mis en avant sur les fiches boutique et factures clients.',
    relatedLinks: [
      { label: 'États du produit', targetTab: 'conditions_settings' },
      { label: 'Normes FR / UE', targetTab: 'standards' },
    ],
  },
  conditions_settings: {
    id: 'conditions_settings',
    pillarId: 'catalog_products_group',
    defaultLabel: 'États du Produit',
    scope: 'admin_and_frontend',
    impactSummary:
      'Définit les états (Neuf, Reconditionné, Occasion) utilisés en admin, affichés en boutique front-end et transmis à Google Shopping.',
    relatedLinks: [
      { label: 'Garanties Produits', targetTab: 'warranties_settings' },
      { label: 'Requis pour création produit', targetTab: 'required_product_fields' },
      { label: 'Codes EAN-13', targetTab: 'ean13' },
    ],
  },
  required_product_fields: {
    id: 'required_product_fields',
    pillarId: 'catalog_products_group',
    defaultLabel: 'Requis pour création produit',
    scope: 'admin',
    impactSummary:
      'Définit les champs minimums obligatoires avant toute création ou import de produit (manuel, import en masse, fournisseur, CSV ou API).',
    relatedLinks: [
      { label: 'Catalogue Produits', workspaceTarget: 'catalog' },
      { label: 'Références SKU', targetTab: 'sku_settings' },
      { label: 'Codes EAN-13', targetTab: 'ean13' },
      { label: 'Stocks & Marketplaces', targetTab: 'marketplace_stock' },
    ],
  },
  sku_settings: {
    id: 'sku_settings',
    pillarId: 'catalog_products_group',
    defaultLabel: 'Références SKU',
    scope: 'admin',
    impactSummary:
      'Contrôle qui peut modifier les SKU fournisseurs (fournisseurs manuels & dropshipping API / scraper / auto) dans les listes, la fiche produit et les achats.',
    relatedLinks: [
      { label: 'Codes EAN-13', targetTab: 'ean13' },
      { label: 'MPN', targetTab: 'mpn' },
      { label: 'Catalogue Produits', workspaceTarget: 'catalog' },
    ],
  },
  ean13: {
    id: 'ean13',
    pillarId: 'catalog_products_group',
    defaultLabel: 'Codes EAN-13',
    scope: 'admin_and_frontend',
    impactSummary:
      'Règles de génération/validation EAN en admin, utilisées pour l’unicité catalogue, Google Shopping et les marketplaces.',
    relatedLinks: [
      { label: 'Codes Fabricant (MPN)', targetTab: 'mpn' },
      { label: 'Stocks & Marketplaces', targetTab: 'marketplace_stock' },
      { label: 'Ouvrir Marketplaces & Google', workspaceTarget: 'marketplaces_google' },
    ],
  },
  mpn: {
    id: 'mpn',
    pillarId: 'catalog_products_group',
    defaultLabel: 'MPN',
    scope: 'admin_and_frontend',
    impactSummary:
      'Règles de génération et formatage automatique du Code Fabricant (MPN), appliquées à toutes les créations produits (manuel, import fournisseur, CSV) et exports marketplaces/Google Shopping.',
    relatedLinks: [
      { label: 'Codes EAN-13', targetTab: 'ean13' },
      { label: 'Stocks & Marketplaces', targetTab: 'marketplace_stock' },
    ],
  },
  marketplace_stock: {
    id: 'marketplace_stock',
    pillarId: 'catalog_products_group',
    defaultLabel: 'Stocks & Marketplaces',
    scope: 'admin_and_frontend',
    impactSummary:
      'Pilote les tampons et la déduction de stock en admin, la disponibilité réelle affichée en boutique ET la synchro marketplaces.',
    relatedLinks: [
      { label: 'Badges Stock & Délais Vitrine', targetTab: 'delivery_badges' },
      { label: 'Délais & Préparation', targetTab: 'prep_delays' },
    ],
  },

  // 4. Commandes & Clients
  customers_settings: {
    id: 'customers_settings',
    pillarId: 'orders_customers_group',
    defaultLabel: 'Clients & Groupes',
    scope: 'admin_and_frontend',
    impactSummary:
      'Gère les groupes clients/remises en admin ET les règles d’inscription, compte client et affichage TTC/HT en boutique front-end.',
    relatedLinks: [
      { label: 'RGPD & Consentements', targetTab: 'rgpd' },
      { label: 'Taxes & TVA (UE)', targetTab: 'taxes' },
    ],
  },
  order_statuses: {
    id: 'order_statuses',
    pillarId: 'orders_customers_group',
    defaultLabel: 'Statuts Commandes & Emails',
    scope: 'admin_and_frontend',
    impactSummary:
      'Pilote le cycle de traitement en admin ET déclenche les emails automatiques + statuts visibles dans l’espace client front-end.',
    relatedLinks: [
      { label: 'Mise en page Commandes (Admin)', targetTab: 'order_layout' },
      { label: 'Emails SMTP & Paiements', targetTab: 'email_payments' },
    ],
  },
  order_layout: {
    id: 'order_layout',
    pillarId: 'orders_customers_group',
    defaultLabel: 'Mise en page Commandes (Admin)',
    scope: 'admin',
    impactSummary:
      'Réglage exclusivement Back-Office : organise la disposition en grille des blocs de la fiche commande pour votre équipe.',
    relatedLinks: [
      { label: 'Statuts & Emails Clients (Vitrine)', targetTab: 'order_statuses' },
      { label: 'Interface visuelle Admin', targetTab: 'admin_visual' },
    ],
  },
  pdf: {
    id: 'pdf',
    pillarId: 'orders_customers_group',
    defaultLabel: 'Documents PDF (Factures / BL)',
    scope: 'admin_and_frontend',
    impactSummary:
      'Configure les modèles PDF générés en admin (factures, bons de livraison, avoirs) ET téléchargeables par le client depuis sa boutique.',
    relatedLinks: [
      { label: 'Société & Logos', targetTab: 'company' },
      { label: 'Taxes & TVA (UE)', targetTab: 'taxes' },
    ],
  },
  workspaces: {
    id: 'workspaces',
    pillarId: 'orders_customers_group',
    defaultLabel: 'SAV, Retours & Planning',
    scope: 'admin_and_frontend',
    impactSummary:
      'Paramètre les workflows SAV/RMA de votre équipe admin ET les délais/options de retour proposés au client.',
    relatedLinks: [
      { label: 'Page Contact Client', targetTab: 'contact_client' },
      { label: 'Ouvrir le menu SAV', workspaceTarget: 'sav' },
    ],
  },

  // 5. Paiements, Taxes & Emails
  email_payments: {
    id: 'email_payments',
    pillarId: 'payments_taxes_group',
    defaultLabel: 'Paiements & Emails SMTP',
    scope: 'admin_and_frontend',
    impactSummary:
      'Configure l’envoi SMTP du back-office ET les moyens de paiement natifs présentés au client lors du passage en caisse.',
    relatedLinks: [
      { label: 'Modules de paiement (myPOS, etc.)', workspaceTarget: 'modules' },
      { label: 'Taxes & TVA (UE)', targetTab: 'taxes' },
      { label: 'Statuts & Emails', targetTab: 'order_statuses' },
    ],
  },
  taxes: {
    id: 'taxes',
    pillarId: 'payments_taxes_group',
    defaultLabel: 'Taxes & TVA (FR / UE)',
    scope: 'admin_and_frontend',
    impactSummary:
      'Calcule la TVA sur les prix TTC affichés en boutique front-end ET la ventilation fiscale des factures/exports comptables admin.',
    relatedLinks: [
      { label: 'Pays & Livraison', targetTab: 'countries' },
      { label: 'Devises', targetTab: 'currencies' },
    ],
  },

  // 6. Livraison & Transport
  shipping: {
    id: 'shipping',
    pillarId: 'shipping_group',
    defaultLabel: 'Transporteurs & Tarifs',
    scope: 'admin_and_frontend',
    impactSummary:
      'Gère les grilles transporteurs en admin ET les modes de livraison proposés au client dans le panier front-end.',
    relatedLinks: [
      { label: 'Règles de transport', targetTab: 'shipping_rules' },
      { label: 'Badges Stock & Délais Vitrine', targetTab: 'delivery_badges' },
    ],
  },
  shipping_rules: {
    id: 'shipping_rules',
    pillarId: 'shipping_group',
    defaultLabel: 'Règles de Transport & Franco',
    scope: 'admin_and_frontend',
    impactSummary:
      'Applique des règles automatiques par fournisseur/catégorie en admin qui ajustent immédiatement les frais de port côté boutique.',
    relatedLinks: [
      { label: 'Transporteurs & Tarifs', targetTab: 'shipping' },
      { label: 'Pays & Livraison', targetTab: 'countries' },
    ],
  },
  countries: {
    id: 'countries',
    pillarId: 'shipping_group',
    defaultLabel: 'Pays & Zones de Livraison',
    scope: 'admin_and_frontend',
    impactSummary:
      'Définit les pays autorisés à la commande en boutique front-end ainsi que leurs zones tarifaires et fiscales en admin.',
    relatedLinks: [
      { label: 'Taxes & TVA (UE)', targetTab: 'taxes' },
      { label: 'Transporteurs & Tarifs', targetTab: 'shipping' },
    ],
  },
  prep_delays: {
    id: 'prep_delays',
    pillarId: 'shipping_group',
    defaultLabel: 'Délais & Préparation',
    scope: 'admin_and_frontend',
    impactSummary:
      'Définit vos jours ouvrés de préparation interne ET calcule la date estimée de livraison affichée au client en boutique.',
    relatedLinks: [
      { label: 'Badges Stock & Délais Vitrine', targetTab: 'delivery_badges' },
      { label: 'Jours fériés fournisseurs', workspaceTarget: 'dropship_suppliers' },
    ],
  },
  delivery_badges: {
    id: 'delivery_badges',
    pillarId: 'shipping_group',
    defaultLabel: 'Badges Stock & Délais Vitrine',
    scope: 'frontend',
    impactSummary:
      'Personnalise les pastilles de stock et délais de livraison affichées directement sur les fiches produits côté boutique.',
    relatedLinks: [
      { label: 'Délais & Préparation (Admin)', targetTab: 'prep_delays' },
      { label: 'Stocks & Marketplaces', targetTab: 'marketplace_stock' },
      { label: 'Prévisualiser la vitrine', openStorefront: true },
    ],
  },

  // 7. Conformité & RGPD
  standards: {
    id: 'standards',
    pillarId: 'compliance_group',
    defaultLabel: 'Normes FR / UE & Import (RIO)',
    scope: 'admin_and_frontend',
    impactSummary:
      'Catalogue les normes CE/RoHS/REP attribuées en admin sur les produits ET affichées en conformité légale sur la boutique.',
    relatedLinks: [
      { label: 'RGPD & Cookies', targetTab: 'rgpd' },
      { label: 'Garanties Produits', targetTab: 'warranties_settings' },
    ],
  },
  rgpd: {
    id: 'rgpd',
    pillarId: 'compliance_group',
    defaultLabel: 'RGPD, Cookies & Consentements',
    scope: 'admin_and_frontend',
    impactSummary:
      'Pilote le bandeau cookies / Consent Mode côté boutique front-end ET le registre des demandes d’export/effacement en admin.',
    relatedLinks: [
      { label: 'Clients & Groupes', targetTab: 'customers_settings' },
      { label: 'Pages CMS & Mentions légales', targetTab: 'storefront_builder' },
    ],
  },

  // 8. Administration & Système
  admin_visual: {
    id: 'admin_visual',
    pillarId: 'back_office_admin',
    defaultLabel: 'Interface, Menus & Raccourcis Admin',
    scope: 'admin',
    impactSummary:
      'Réglage Back-Office uniquement : thèmes admin, organisation des menus/onglets, barre latérale et raccourcis employés.',
    relatedLinks: [
      { label: 'Apparence Boutique (Front-end)', targetTab: 'storefront_builder' },
      { label: 'Employés & Droits', targetTab: 'employees' },
    ],
  },
  employees: {
    id: 'employees',
    pillarId: 'back_office_admin',
    defaultLabel: 'Employés & Droits (RBAC)',
    scope: 'admin',
    impactSummary:
      'Réglage Back-Office uniquement : comptes équipe, permissions granulaires Lecture/Écriture/Suppression et sécurité session.',
    relatedLinks: [
      { label: 'Logs Employés', targetTab: 'logs' },
      { label: 'Interface & Menus Admin', targetTab: 'admin_visual' },
    ],
  },
  logs: {
    id: 'logs',
    pillarId: 'back_office_admin',
    defaultLabel: 'Journal d’activité Employés',
    scope: 'admin',
    impactSummary:
      'Audit Back-Office uniquement : traçabilité des actions effectuées par les administrateurs et employés.',
    relatedLinks: [
      { label: 'Employés & Droits', targetTab: 'employees' },
      { label: 'Gestion des Logs (Purge globale)', targetTab: 'logs_management' },
    ],
  },
  logs_management: {
    id: 'logs_management',
    pillarId: 'back_office_admin',
    defaultLabel: 'Gestion des Logs',
    scope: 'system',
    impactSummary:
      'Vue centralisée de tous les journaux (natifs logiciel et modules) avec sélection de période et suppression ciblée ou globale.',
    relatedLinks: [
      { label: 'Journal d’activité Employés', targetTab: 'logs' },
      { label: 'Supervision & CRON', targetTab: 'scale_ops' },
    ],
  },
  ai: {
    id: 'ai',
    pillarId: 'back_office_admin',
    defaultLabel: 'Paramétrage IA',
    scope: 'admin_and_frontend',
    impactSummary:
      'Configure les modèles IA utilisés en admin (fiches produits, SAV, compta) qui enrichissent le SEO et les traductions publiés en boutique.',
    relatedLinks: [{ label: 'Langues Boutique', targetTab: 'languages' }],
  },
  scale_ops: {
    id: 'scale_ops',
    pillarId: 'back_office_admin',
    defaultLabel: 'Supervision, CRON & Scalabilité',
    scope: 'system',
    impactSummary:
      'Pilotage technique : files de tâches CRON, synchros catalogues/stocks fournisseurs, webhooks et performances haute volumétrie.',
    relatedLinks: [
      { label: 'Infos Serveur & Runtime', targetTab: 'server_runtime' },
      { label: 'Sauvegarde & Restauration', targetTab: 'system_backup' },
    ],
  },
  software_updates: {
    id: 'software_updates',
    pillarId: 'back_office_admin',
    defaultLabel: 'Mises à jour Logiciel & GitHub',
    scope: 'system',
    impactSummary:
      'Pilotage technique : déploiement des mises à jour du logiciel et suivi des versions pour tous les employés.',
    relatedLinks: [{ label: 'Sauvegarde & Restauration', targetTab: 'system_backup' }],
  },
  system_backup: {
    id: 'system_backup',
    pillarId: 'back_office_admin',
    defaultLabel: 'Sauvegarde & Restauration',
    scope: 'system',
    impactSummary:
      'Pilotage technique : sauvegardes chiffrées base de données + médias, rétention et restauration en un clic.',
    relatedLinks: [{ label: 'Gestionnaire FTP / SFTP', targetTab: 'ftp_manager' }],
  },
  ftp_manager: {
    id: 'ftp_manager',
    pillarId: 'back_office_admin',
    defaultLabel: 'Gestionnaire FTP / SFTP',
    scope: 'system',
    impactSummary:
      'Pilotage technique : accès et transfert de fichiers serveur (exports, médias, catalogues distants).',
    relatedLinks: [{ label: 'Sauvegarde & Restauration', targetTab: 'system_backup' }],
  },
  server_runtime: {
    id: 'server_runtime',
    pillarId: 'back_office_admin',
    defaultLabel: 'Infos Serveur & Runtime',
    scope: 'system',
    impactSummary:
      'Pilotage technique : limites mémoire/upload, compression Gzip, rate-limit API, timeouts et diagnostic runtime.',
    relatedLinks: [{ label: 'Supervision & CRON', targetTab: 'scale_ops' }],
  },
};

export function getPillarForSettingsTab(tab: SettingsTab): SettingsPillarId {
  return SETTINGS_SUBTAB_META[tab]?.pillarId || 'general_group';
}

export function resolveSettingsTabOrGroupDefault(rawId?: string | null): SettingsTab {
  if (!rawId) return 'company';
  if (rawId in SETTINGS_SUBTAB_META) {
    return rawId as SettingsTab;
  }
  if (rawId in SETTINGS_PILLAR_BY_ID) {
    return SETTINGS_PILLAR_BY_ID[rawId as SettingsPillarId].defaultTab;
  }
  // Rétrocompatibilité si un ancien raccourci pointait vers customer_order_group ou active_modules_config
  if (rawId === 'customer_order_group') return 'customers_settings';
  return 'company';
}
