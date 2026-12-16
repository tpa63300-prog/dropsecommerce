/**
 * Configuration complète du module « Personnalisation Colonnes & Liens des Listes Admin »
 * pour les 3 listes principales : Commandes, Clients et Produits.
 */

export type AdminListKey = 'orders' | 'customers' | 'products';

export type ColumnDetailLevel = 'compact' | 'detailed';

export type ColumnClickAction =
  | 'none'
  | 'open_order_detail'
  | 'open_customer_modal'
  | 'open_product_modal'
  | 'open_tracking_url'
  | 'copy_value'
  | 'filter_by_value'
  | 'go_to_orders_for_customer'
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
    defaultClickAction: 'filter_by_value',
    allowedClickActions: [
      { value: 'filter_by_value', label: 'Filtrer la liste sur ce canal' },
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

export const LIST_COLUMNS_CATALOG: Record<AdminListKey, AdminColumnDefinition[]> = {
  orders: ORDER_COLUMNS_CATALOG,
  customers: CUSTOMER_COLUMNS_CATALOG,
  products: PRODUCT_COLUMNS_CATALOG,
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
      return {
        id: def.id,
        visible: hit ? Boolean(hit.visible) : def.defaultVisible,
        order: typeof hit?.order === 'number' ? hit.order : idx + 1,
        detailLevel: (hit?.detailLevel === 'compact' || hit?.detailLevel === 'detailed'
          ? hit.detailLevel
          : def.defaultDetail) as ColumnDetailLevel,
        clickAction: (hit?.clickAction || def.defaultClickAction) as ColumnClickAction,
        customLabel: hit?.customLabel || '',
        def,
      };
    })
    .sort((a, b) => a.order - b.order)
    .map((item, idx) => ({ ...item, order: idx + 1 }));
}
