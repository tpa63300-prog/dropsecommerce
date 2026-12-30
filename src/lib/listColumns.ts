/**
 * Configuration complète du module « Personnalisation Colonnes & Liens des Listes Admin »
 * pour Commandes, Clients, Produits, Brouillons, Catégories et Déclinaisons & Caractéristiques.
 */

export type AdminListKey = 'orders' | 'customers' | 'products' | 'drafts' | 'categories' | 'combinations';

export type ColumnDetailLevel = 'compact' | 'detailed';

export type ColumnClickAction =
  | 'none'
  | 'open_order_detail'
  | 'open_customer_modal'
  | 'open_product_modal'
  | 'open_draft_modal'
  | 'open_category_modal'
  | 'open_combination_modal'
  | 'open_tracking_url'
  | 'copy_value'
  | 'filter_by_value'
  | 'go_to_orders_for_customer'
  | 'go_to_products_filtered'
  | 'go_to_storefront_product';

export interface AdminColumnDefinition {
  id: string;
  label: string;
  description: string;
  defaultVisible: boolean;
  defaultDetail: ColumnDetailLevel;
  defaultClickAction: ColumnClickAction;
  allowedClickActions: { value: ColumnClickAction; label: string }[];
  compactPreview: string;
  detailedPreview: string;
}

export interface AdminColumnUserPref {
  id: string;
  visible: boolean;
  order: number;
  detailLevel: ColumnDetailLevel;
  clickAction: ColumnClickAction;
  customLabel?: string;
}

export type AdminListColumnsConfigMap = Partial<Record<AdminListKey, AdminColumnUserPref[]>>;

export const ORDER_COLUMNS_CATALOG: AdminColumnDefinition[] = [
  {
    id: 'reference',
    label: 'Référence',
    description: 'Numéro de commande interne, date/heure et mode invité.',
    defaultVisible: true,
    defaultDetail: 'detailed',
    defaultClickAction: 'open_order_detail',
    allowedClickActions: [
      { value: 'open_order_detail', label: 'Ouvrir la fiche commande' },
      { value: 'copy_value', label: 'Copier la référence' },
      { value: 'none', label: 'Aucun lien' },
    ],
    compactPreview: 'CMD-2026-0042',
    detailedPreview: 'CMD-2026-0042 + heure + réf. marketplace',
  },
  {
    id: 'channel',
    label: 'Canal / Marketplace',
    description: 'Boutique directe ou nom de la marketplace d’origine.',
    defaultVisible: true,
    defaultDetail: 'compact',
    defaultClickAction: 'open_order_detail',
    allowedClickActions: [
      { value: 'open_order_detail', label: 'Ouvrir la fiche commande' },
      { value: 'none', label: 'Aucun lien' },
    ],
    compactPreview: 'Badge Amazon / Boutique',
    detailedPreview: 'Badge + ID commande marketplace',
  },
  {
    id: 'customer',
    label: 'Contact / Client',
    description: 'Nom du client, email, téléphone, société et ville.',
    defaultVisible: true,
    defaultDetail: 'detailed',
    defaultClickAction: 'open_customer_modal',
    allowedClickActions: [
      { value: 'open_customer_modal', label: 'Ouvrir la fiche modale du contact (sans quitter la liste)' },
      { value: 'open_order_detail', label: 'Ouvrir la fiche commande' },
      { value: 'copy_value', label: 'Copier l’email du contact' },
      { value: 'none', label: 'Aucun lien' },
    ],
    compactPreview: 'Jean Dupont',
    detailedPreview: 'Jean Dupont · email · tél · ville/pays',
  },
  {
    id: 'items_summary',
    label: 'Articles & Stock',
    description: 'Nombre d’articles, SKU principaux et source stock (Interne / Dropship / Marketplace).',
    defaultVisible: true,
    defaultDetail: 'compact',
    defaultClickAction: 'open_order_detail',
    allowedClickActions: [
      { value: 'open_order_detail', label: 'Ouvrir la fiche commande' },
      { value: 'none', label: 'Aucun lien' },
    ],
    compactPreview: '2 articles',
    detailedPreview: '2 articles + liste SKU + badges stock interne/fournisseur',
  },
  {
    id: 'status',
    label: 'Statut',
    description: 'Statut coloré actuel de la commande.',
    defaultVisible: true,
    defaultDetail: 'compact',
    defaultClickAction: 'filter_by_value',
    allowedClickActions: [
      { value: 'filter_by_value', label: 'Filtrer sur ce statut' },
      { value: 'open_order_detail', label: 'Ouvrir la fiche commande' },
      { value: 'none', label: 'Aucun lien' },
    ],
    compactPreview: 'Badge statut',
    detailedPreview: 'Badge statut + indicateurs Payé / Expédié / Livré',
  },
  {
    id: 'payment',
    label: 'Paiement & Risque',
    description: 'Moyen de paiement, état et score anti-fraude.',
    defaultVisible: true,
    defaultDetail: 'compact',
    defaultClickAction: 'open_order_detail',
    allowedClickActions: [
      { value: 'open_order_detail', label: 'Ouvrir la fiche commande' },
      { value: 'none', label: 'Aucun lien' },
    ],
    compactPreview: 'CB Payé',
    detailedPreview: 'CB Systempay · Payé · Score risque 14/100 · IP FR',
  },
  {
    id: 'carrier_tracking',
    label: 'Transporteur & Suivi',
    description: 'Transporteur choisi et numéro de suivi colis.',
    defaultVisible: true,
    defaultDetail: 'compact',
    defaultClickAction: 'open_tracking_url',
    allowedClickActions: [
      { value: 'open_tracking_url', label: 'Ouvrir le lien de suivi colis' },
      { value: 'copy_value', label: 'Copier le n° de suivi' },
      { value: 'open_order_detail', label: 'Ouvrir la fiche commande' },
      { value: 'none', label: 'Aucun lien' },
    ],
    compactPreview: 'Colissimo · 6A123...',
    detailedPreview: 'Colissimo + n° suivi + statut commande fournisseur',
  },
  {
    id: 'total_ttc',
    label: 'Total TTC / HT',
    description: 'Montant TTC, HT, port et aperçu devise secondaire.',
    defaultVisible: true,
    defaultDetail: 'detailed',
    defaultClickAction: 'open_order_detail',
    allowedClickActions: [
      { value: 'open_order_detail', label: 'Ouvrir la fiche commande' },
      { value: 'none', label: 'Aucun lien' },
    ],
    compactPreview: '89,90 €',
    detailedPreview: '89,90 € TTC (HT + Port + équivalent USD)',
  },
  {
    id: 'margin',
    label: 'Marge estimée',
    description: 'Marge nette HT estimée et taux de marge.',
    defaultVisible: false,
    defaultDetail: 'compact',
    defaultClickAction: 'none',
    allowedClickActions: [
      { value: 'none', label: 'Aucun lien' },
      { value: 'open_order_detail', label: 'Ouvrir la fiche commande' },
    ],
    compactPreview: '+28,40 €',
    detailedPreview: '+28,40 € HT (Coût achat + % marge)',
  },
  {
    id: 'date',
    label: 'Date',
    description: 'Date de création de la commande.',
    defaultVisible: true,
    defaultDetail: 'compact',
    defaultClickAction: 'none',
    allowedClickActions: [
      { value: 'none', label: 'Aucun lien' },
      { value: 'open_order_detail', label: 'Ouvrir la fiche commande' },
    ],
    compactPreview: '08/12/2026',
    detailedPreview: '08/12/2026 à 14:32',
  },
  {
    id: 'documents',
    label: 'PDF rapides',
    description: 'Boutons directs Facture / BL / Bon de commande / Avoir.',
    defaultVisible: true,
    defaultDetail: 'compact',
    defaultClickAction: 'none',
    allowedClickActions: [{ value: 'none', label: 'Boutons PDF interactifs' }],
    compactPreview: 'Icônes PDF',
    detailedPreview: 'Boutons libellés PDF + n° généré',
  },
];

export const CUSTOMER_COLUMNS_CATALOG: AdminColumnDefinition[] = [
  {
    id: 'name',
    label: 'Client / Contact',
    description: 'Prénom, nom, société et statut actif.',
    defaultVisible: true,
    defaultDetail: 'detailed',
    defaultClickAction: 'open_customer_modal',
    allowedClickActions: [
      { value: 'open_customer_modal', label: 'Ouvrir la fiche modale client' },
      { value: 'copy_value', label: 'Copier le nom complet' },
      { value: 'none', label: 'Aucun lien' },
    ],
    compactPreview: 'Jean Dupont',
    detailedPreview: 'Jean Dupont · Société · ID client · Note',
  },
  {
    id: 'contact',
    label: 'Email & Téléphone',
    description: 'Coordonnées de contact client.',
    defaultVisible: true,
    defaultDetail: 'detailed',
    defaultClickAction: 'copy_value',
    allowedClickActions: [
      { value: 'copy_value', label: 'Copier l’adresse email' },
      { value: 'open_customer_modal', label: 'Ouvrir la fiche modale client' },
      { value: 'none', label: 'Aucun lien' },
    ],
    compactPreview: 'jean@mail.fr',
    detailedPreview: 'jean@mail.fr + téléphone + mot de passe défini',
  },
  {
    id: 'source',
    label: 'Canal / Source',
    description: 'Origine du compte client (Boutique ou Marketplace).',
    defaultVisible: true,
    defaultDetail: 'compact',
    defaultClickAction: 'filter_by_value',
    allowedClickActions: [
      { value: 'filter_by_value', label: 'Filtrer sur ce canal' },
      { value: 'open_customer_modal', label: 'Ouvrir la fiche modale client' },
      { value: 'none', label: 'Aucun lien' },
    ],
    compactPreview: 'Badge canal',
    detailedPreview: 'Badge canal + ID client marketplace',
  },
  {
    id: 'address',
    label: 'Adresse & Pays',
    description: 'Ville, code postal, pays et adresse complète.',
    defaultVisible: true,
    defaultDetail: 'compact',
    defaultClickAction: 'open_customer_modal',
    allowedClickActions: [
      { value: 'open_customer_modal', label: 'Ouvrir la fiche modale client' },
      { value: 'copy_value', label: 'Copier l’adresse complète' },
      { value: 'none', label: 'Aucun lien' },
    ],
    compactPreview: '75011 Paris (FR)',
    detailedPreview: 'Rue complète + CP + Ville + Facturation séparée',
  },
  {
    id: 'orders_stats',
    label: 'Commandes & CA',
    description: 'Nombre de commandes et chiffre d’affaires cumulé.',
    defaultVisible: true,
    defaultDetail: 'detailed',
    defaultClickAction: 'open_customer_modal',
    allowedClickActions: [
      { value: 'open_customer_modal', label: 'Ouvrir la fiche modale client' },
      { value: 'none', label: 'Aucun lien' },
    ],
    compactPreview: '3 cmd · 245 €',
    detailedPreview: '3 cmd · 245,00 € · Panier moyen · Dernière cmd',
  },
  {
    id: 'rib_status',
    label: 'RIB / Compte',
    description: 'RIB enregistrés et état actif/inactif du compte.',
    defaultVisible: false,
    defaultDetail: 'compact',
    defaultClickAction: 'open_customer_modal',
    allowedClickActions: [
      { value: 'open_customer_modal', label: 'Ouvrir la fiche modale client' },
      { value: 'none', label: 'Aucun lien' },
    ],
    compactPreview: 'Actif · 1 RIB',
    detailedPreview: 'Actif · IBAN masqué · Date inscription',
  },
];

export const PRODUCT_COLUMNS_CATALOG: AdminColumnDefinition[] = [
  {
    id: 'product',
    label: 'Produit & Photo',
    description: 'Miniature photo, nom, SKU, EAN-13 et MPN.',
    defaultVisible: true,
    defaultDetail: 'detailed',
    defaultClickAction: 'open_product_modal',
    allowedClickActions: [
      { value: 'open_product_modal', label: 'Ouvrir la fiche produit (éditeur)' },
      { value: 'copy_value', label: 'Copier le SKU' },
      { value: 'none', label: 'Aucun lien' },
    ],
    compactPreview: 'Photo + Nom + SKU',
    detailedPreview: 'Photo + Nom + SKU + EAN-13 + MPN + État/Garantie + Badges',
  },
  {
    id: 'category_brand',
    label: 'Catégorie & Marque',
    description: 'Catégorie principale, sous-catégorie et marque.',
    defaultVisible: true,
    defaultDetail: 'detailed',
    defaultClickAction: 'filter_by_value',
    allowedClickActions: [
      { value: 'filter_by_value', label: 'Filtrer sur cette catégorie' },
      { value: 'open_product_modal', label: 'Ouvrir la fiche produit' },
      { value: 'none', label: 'Aucun lien' },
    ],
    compactPreview: 'Audio & Hi-Fi',
    detailedPreview: 'Audio > Écouteurs · Marque Auralis',
  },
  {
    id: 'supplier',
    label: 'Fournisseur & Origine',
    description: 'Fournisseur principal, référence fournisseur et dépôt.',
    defaultVisible: true,
    defaultDetail: 'compact',
    defaultClickAction: 'open_product_modal',
    allowedClickActions: [
      { value: 'open_product_modal', label: 'Ouvrir la fiche produit' },
      { value: 'none', label: 'Aucun lien' },
    ],
    compactPreview: 'Sunsky Online',
    detailedPreview: 'Sunsky Online + SKU fourn. + Emplacement rayon',
  },
  {
    id: 'pricing',
    label: 'Prix Achat / Vente & Marge',
    description: 'Prix d’achat HT, prix de vente HT/TTC, marge et devise USD.',
    defaultVisible: true,
    defaultDetail: 'detailed',
    defaultClickAction: 'open_product_modal',
    allowedClickActions: [
      { value: 'open_product_modal', label: 'Ouvrir la fiche produit' },
      { value: 'none', label: 'Aucun lien' },
    ],
    compactPreview: '49,90 € TTC',
    detailedPreview: '49,90 € TTC · Achat 18,50 € · Marge +23,08 € (55%)',
  },
  {
    id: 'stock',
    label: 'Stocks (Interne / Virtuel / MP)',
    description: 'Stock interne, stock virtuel fournisseur, stock tampon et marketplaces.',
    defaultVisible: true,
    defaultDetail: 'detailed',
    defaultClickAction: 'open_product_modal',
    allowedClickActions: [
      { value: 'open_product_modal', label: 'Ouvrir la fiche produit' },
      { value: 'none', label: 'Aucun lien' },
    ],
    compactPreview: 'Int: 12 | Virt: 45',
    detailedPreview: 'Interne + Rayon + Virtuel (tampon) + Stocks Marketplaces',
  },
  {
    id: 'condition_warranty',
    label: 'État & Garantie',
    description: 'État du produit (Neuf, Reconditionné…) et période de garantie.',
    defaultVisible: false,
    defaultDetail: 'detailed',
    defaultClickAction: 'open_product_modal',
    allowedClickActions: [
      { value: 'open_product_modal', label: 'Ouvrir la fiche produit' },
      { value: 'none', label: 'Aucun lien' },
    ],
    compactPreview: 'Neuf · 2 ans',
    detailedPreview: 'Badge État + Libellé Garantie complète',
  },
  {
    id: 'docs_manuals',
    label: 'Notices & RoHS',
    description: 'Statut des notices / certificats RoHS (actifs ou hors ligne).',
    defaultVisible: false,
    defaultDetail: 'compact',
    defaultClickAction: 'open_product_modal',
    allowedClickActions: [
      { value: 'open_product_modal', label: 'Ouvrir la fiche produit' },
      { value: 'none', label: 'Aucun lien' },
    ],
    compactPreview: '1 hors ligne',
    detailedPreview: 'Liste des notices/RoHS actifs vs hors ligne',
  },
  {
    id: 'status',
    label: 'Statut en ligne',
    description: 'Actif / Hors ligne / Brouillon.',
    defaultVisible: true,
    defaultDetail: 'compact',
    defaultClickAction: 'none',
    allowedClickActions: [{ value: 'none', label: 'Interrupteur direct Actif/Hors ligne' }],
    compactPreview: 'En ligne',
    detailedPreview: 'En ligne + badges Nouveauté / Sélection / Pack',
  },
];

export const DRAFT_COLUMNS_CATALOG: AdminColumnDefinition[] = [
  {
    id: 'draft_item',
    label: 'Brouillon & Aperçu',
    description: 'Miniature, titre, SKU / EAN et produit associé.',
    defaultVisible: true,
    defaultDetail: 'detailed',
    defaultClickAction: 'open_draft_modal',
    allowedClickActions: [
      { value: 'open_draft_modal', label: 'Ouvrir / Finaliser le brouillon' },
      { value: 'copy_value', label: 'Copier le SKU / titre' },
      { value: 'none', label: 'Aucun lien' },
    ],
    compactPreview: 'Photo + Titre',
    detailedPreview: 'Photo + Titre + SKU + EAN + Produit lié',
  },
  {
    id: 'source_type',
    label: 'Type de brouillon',
    description: 'API Fournisseur, Clipper, Produit Fournisseur, Scraping externe, Manuel, Vidéo ou Notice.',
    defaultVisible: true,
    defaultDetail: 'compact',
    defaultClickAction: 'filter_by_value',
    allowedClickActions: [
      { value: 'filter_by_value', label: 'Filtrer la liste sur ce type' },
      { value: 'open_draft_modal', label: 'Ouvrir le brouillon' },
      { value: 'none', label: 'Aucun lien' },
    ],
    compactPreview: 'Badge Type',
    detailedPreview: 'Badge Type + sous-source exacte',
  },
  {
    id: 'supplier_site',
    label: 'Fournisseur / Site source',
    description: 'Nom du fournisseur dropshipping, domaine externe scrapé ou origine manuelle.',
    defaultVisible: true,
    defaultDetail: 'detailed',
    defaultClickAction: 'filter_by_value',
    allowedClickActions: [
      { value: 'filter_by_value', label: 'Filtrer sur ce fournisseur / site' },
      { value: 'copy_value', label: 'Copier le SKU source' },
      { value: 'none', label: 'Aucun lien' },
    ],
    compactPreview: 'Sunsky Online',
    detailedPreview: 'Sunsky Online + SKU source / URL externe',
  },
  {
    id: 'category_brand',
    label: 'Catégorie & Produit lié',
    description: 'Catégorie cible ou fiche produit associée.',
    defaultVisible: true,
    defaultDetail: 'detailed',
    defaultClickAction: 'open_draft_modal',
    allowedClickActions: [
      { value: 'open_draft_modal', label: 'Ouvrir le brouillon' },
      { value: 'none', label: 'Aucun lien' },
    ],
    compactPreview: 'Audio & Hi-Fi',
    detailedPreview: 'Catégorie + Marque ou Produit associé cliquable',
  },
  {
    id: 'pricing_meta',
    label: 'Prix / Marge & Médias',
    description: 'Prix achat HT, prix de vente TTC, marge, photos, déclinaisons ou durée vidéo.',
    defaultVisible: true,
    defaultDetail: 'detailed',
    defaultClickAction: 'open_draft_modal',
    allowedClickActions: [
      { value: 'open_draft_modal', label: 'Ouvrir le brouillon' },
      { value: 'none', label: 'Aucun lien' },
    ],
    compactPreview: '39,90 € TTC',
    detailedPreview: 'PV TTC · Achat HT · Marge · Nb photos & déclinaisons',
  },
  {
    id: 'completeness',
    label: 'Complétude / Alertes',
    description: 'Indique si la fiche est prête à publier ou s’il manque photo, EAN, prix ou catégorie.',
    defaultVisible: true,
    defaultDetail: 'compact',
    defaultClickAction: 'open_draft_modal',
    allowedClickActions: [
      { value: 'open_draft_modal', label: 'Ouvrir pour compléter' },
      { value: 'none', label: 'Aucun lien' },
    ],
    compactPreview: 'Prêt / À compléter',
    detailedPreview: 'Liste précise des champs manquants (EAN, photo, prix…)',
  },
  {
    id: 'updated_at',
    label: 'Modifié le',
    description: 'Date et heure de dernière modification du brouillon.',
    defaultVisible: true,
    defaultDetail: 'compact',
    defaultClickAction: 'none',
    allowedClickActions: [
      { value: 'none', label: 'Aucun lien' },
      { value: 'open_draft_modal', label: 'Ouvrir le brouillon' },
    ],
    compactPreview: '29/12/2026',
    detailedPreview: '29/12/2026 à 15:40',
  },
];

export const CATEGORY_COLUMNS_CATALOG: AdminColumnDefinition[] = [
  {
    id: 'category_name',
    label: 'Catégorie / Sous-catégorie',
    description: 'Nom hiérarchique, icône et description courte.',
    defaultVisible: true,
    defaultDetail: 'detailed',
    defaultClickAction: 'open_category_modal',
    allowedClickActions: [
      { value: 'open_category_modal', label: 'Éditer la catégorie & SEO' },
      { value: 'go_to_products_filtered', label: 'Voir les produits dans Catalogue' },
      { value: 'copy_value', label: 'Copier le nom' },
      { value: 'none', label: 'Aucun lien' },
    ],
    compactPreview: '↳ Écouteurs Bluetooth',
    detailedPreview: '↳ Écouteurs Bluetooth + extrait description',
  },
  {
    id: 'level_type',
    label: 'Niveau',
    description: 'Catégorie racine ou Sous-catégorie.',
    defaultVisible: true,
    defaultDetail: 'compact',
    defaultClickAction: 'filter_by_value',
    allowedClickActions: [
      { value: 'filter_by_value', label: 'Filtrer sur ce niveau' },
      { value: 'open_category_modal', label: 'Éditer la catégorie' },
      { value: 'none', label: 'Aucun lien' },
    ],
    compactPreview: 'Racine / Sous-cat.',
    detailedPreview: 'Badge Niveau + nombre de sous-catégories',
  },
  {
    id: 'slug',
    label: 'Slug URL',
    description: 'Segment d’URL canonique pour le SEO vitrine.',
    defaultVisible: true,
    defaultDetail: 'detailed',
    defaultClickAction: 'copy_value',
    allowedClickActions: [
      { value: 'copy_value', label: 'Copier le slug' },
      { value: 'open_category_modal', label: 'Éditer la catégorie & SEO' },
      { value: 'none', label: 'Aucun lien' },
    ],
    compactPreview: '/ecouteurs-bluetooth',
    detailedPreview: '/ecouteurs-bluetooth + nb langues traduites',
  },
  {
    id: 'parent',
    label: 'Catégorie parente',
    description: 'Catégorie racine parente (le cas échéant).',
    defaultVisible: true,
    defaultDetail: 'compact',
    defaultClickAction: 'filter_by_value',
    allowedClickActions: [
      { value: 'filter_by_value', label: 'Filtrer sur cette parente' },
      { value: 'open_category_modal', label: 'Éditer la catégorie' },
      { value: 'none', label: 'Aucun lien' },
    ],
    compactPreview: 'Audio & Hi-Fi',
    detailedPreview: 'Audio & Hi-Fi (ou Racine)',
  },
  {
    id: 'products_count',
    label: 'Produits liés',
    description: 'Nombre de produits rattachés à cette catégorie.',
    defaultVisible: true,
    defaultDetail: 'detailed',
    defaultClickAction: 'go_to_products_filtered',
    allowedClickActions: [
      { value: 'go_to_products_filtered', label: 'Afficher ces produits dans Catalogue → Produits' },
      { value: 'open_category_modal', label: 'Éditer la catégorie' },
      { value: 'none', label: 'Aucun lien' },
    ],
    compactPreview: '24',
    detailedPreview: '24 produits (dont 21 actifs)',
  },
  {
    id: 'seo_status',
    label: 'État SEO & Meta',
    description: 'Présence du Meta Title, Meta Description et H1.',
    defaultVisible: true,
    defaultDetail: 'detailed',
    defaultClickAction: 'open_category_modal',
    allowedClickActions: [
      { value: 'open_category_modal', label: 'Ouvrir les réglages SEO' },
      { value: 'none', label: 'Aucun lien' },
    ],
    compactPreview: 'SEO OK',
    detailedPreview: 'SEO OK + extrait Meta Title',
  },
  {
    id: 'status',
    label: 'Statut',
    description: 'Visibilité active ou masquée sur la boutique.',
    defaultVisible: true,
    defaultDetail: 'compact',
    defaultClickAction: 'none',
    allowedClickActions: [{ value: 'none', label: 'Interrupteur direct Actif/Masqué' }],
    compactPreview: 'Active',
    detailedPreview: 'Active / Masquée',
  },
];

export const COMBINATION_COLUMNS_CATALOG: AdminColumnDefinition[] = [
  {
    id: 'item_name',
    label: 'Attribut / Caractéristique / SKU',
    description: 'Nom interne, nom public ou référence produit selon l’onglet actif.',
    defaultVisible: true,
    defaultDetail: 'detailed',
    defaultClickAction: 'open_combination_modal',
    allowedClickActions: [
      { value: 'open_combination_modal', label: 'Ouvrir / Éditer la fiche' },
      { value: 'copy_value', label: 'Copier le nom ou SKU' },
      { value: 'none', label: 'Aucun lien' },
    ],
    compactPreview: 'Couleur',
    detailedPreview: 'Couleur · Public : Choisissez votre couleur',
  },
  {
    id: 'kind_display',
    label: 'Type d’affichage / Portée',
    description: 'Liste déroulante, Nuancier couleur, Boutons radio, Unité ou Fiche/Filtre.',
    defaultVisible: true,
    defaultDetail: 'detailed',
    defaultClickAction: 'filter_by_value',
    allowedClickActions: [
      { value: 'filter_by_value', label: 'Filtrer sur ce type' },
      { value: 'open_combination_modal', label: 'Éditer' },
      { value: 'none', label: 'Aucun lien' },
    ],
    compactPreview: 'Nuancier couleur',
    detailedPreview: 'Nuancier couleur · Fiche technique · Filtre vitrine',
  },
  {
    id: 'values_preview',
    label: 'Valeurs / Combinaisons',
    description: 'Nombre de valeurs prédéfinies avec aperçu couleur/texte ou détail variante.',
    defaultVisible: true,
    defaultDetail: 'detailed',
    defaultClickAction: 'open_combination_modal',
    allowedClickActions: [
      { value: 'open_combination_modal', label: 'Gérer les valeurs' },
      { value: 'none', label: 'Aucun lien' },
    ],
    compactPreview: '8 valeurs',
    detailedPreview: 'Pastilles + liste des premières valeurs',
  },
  {
    id: 'products_usage',
    label: 'Produits / Stock',
    description: 'Nombre de produits utilisant cet attribut/caractéristique ou stock de la variante.',
    defaultVisible: true,
    defaultDetail: 'detailed',
    defaultClickAction: 'go_to_products_filtered',
    allowedClickActions: [
      { value: 'go_to_products_filtered', label: 'Voir les produits concernés' },
      { value: 'none', label: 'Aucun lien' },
    ],
    compactPreview: '14 produits',
    detailedPreview: '14 produits (32 déclinaisons)',
  },
  {
    id: 'translations_info',
    label: 'Traductions',
    description: 'Langues traduites pour ce groupe ou cette caractéristique.',
    defaultVisible: false,
    defaultDetail: 'compact',
    defaultClickAction: 'open_combination_modal',
    allowedClickActions: [
      { value: 'open_combination_modal', label: 'Éditer les traductions' },
      { value: 'none', label: 'Aucun lien' },
    ],
    compactPreview: 'EN, ES, DE',
    detailedPreview: 'EN: Color · ES: Color · DE: Farbe',
  },
  {
    id: 'sort_order',
    label: 'Ordre',
    description: 'Position d’affichage dans la boutique et l’éditeur produit.',
    defaultVisible: true,
    defaultDetail: 'compact',
    defaultClickAction: 'none',
    allowedClickActions: [
      { value: 'none', label: 'Aucun lien' },
      { value: 'open_combination_modal', label: 'Éditer' },
    ],
    compactPreview: '10',
    detailedPreview: 'Position #10',
  },
  {
    id: 'status',
    label: 'Statut',
    description: 'Actif ou désactivé.',
    defaultVisible: true,
    defaultDetail: 'compact',
    defaultClickAction: 'none',
    allowedClickActions: [{ value: 'none', label: 'Interrupteur direct Actif/Inactif' }],
    compactPreview: 'Actif',
    detailedPreview: 'Actif / Désactivé',
  },
];

export const LIST_COLUMNS_CATALOG: Record<AdminListKey, AdminColumnDefinition[]> = {
  orders: ORDER_COLUMNS_CATALOG,
  customers: CUSTOMER_COLUMNS_CATALOG,
  products: PRODUCT_COLUMNS_CATALOG,
  drafts: DRAFT_COLUMNS_CATALOG,
  categories: CATEGORY_COLUMNS_CATALOG,
  combinations: COMBINATION_COLUMNS_CATALOG,
};

export function resolveListColumns(
  listKey: AdminListKey,
  savedMap?: AdminListColumnsConfigMap | null
): Array<AdminColumnUserPref & { def: AdminColumnDefinition }> {
  const catalog = LIST_COLUMNS_CATALOG[listKey];
  const saved = Array.isArray(savedMap?.[listKey]) ? savedMap![listKey]! : [];
  const savedById = new Map(saved.map((c) => [c.id, c]));

  return catalog
    .map((def, idx) => {
      const hit = savedById.get(def.id);
      const allowedSet = new Set(def.allowedClickActions.map((a) => a.value));
      const resolvedClickAction =
        hit?.clickAction && allowedSet.has(hit.clickAction)
          ? hit.clickAction
          : def.defaultClickAction;
      return {
        id: def.id,
        visible: hit ? Boolean(hit.visible) : def.defaultVisible,
        order: typeof hit?.order === 'number' ? hit.order : idx + 1,
        detailLevel: (hit?.detailLevel === 'compact' || hit?.detailLevel === 'detailed'
          ? hit.detailLevel
          : def.defaultDetail) as ColumnDetailLevel,
        clickAction: resolvedClickAction as ColumnClickAction,
        customLabel: hit?.customLabel || '',
        def,
      };
    })
    .sort((a, b) => a.order - b.order)
    .map((item, idx) => ({ ...item, order: idx + 1 }));
}
