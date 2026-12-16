export type MarketplaceThemeStyle =
  | 'aliexpress'
  | 'temu'
  | 'amazon'
  | 'cdiscount'
  | 'rueducommerce'
  | 'ebay'
  | 'shein'
  | 'sunsky'
  | 'banggood'
  | 'lightinthebox';

export interface StorefrontThemePreset {
  id: string;
  name: string;
  category: string;
  canvasBg: string;
  surfaceBg: string;
  headerBg: string;
  headerText: string;
  footerBg: string;
  footerText: string;
  primaryColor: string;
  accentColor: string;
  textColor: string;
  mutedColor: string;
  borderColor: string;
  priceColor: string;
  promoColor: string;
  fontDisplay: string;
  fontBody: string;
  radiusPx: number;
  buttonStyle: 'solid' | 'outline' | 'pill';
  marketplaceStyle?: MarketplaceThemeStyle;
  subHeaderBg?: string;
  subHeaderText?: string;
  searchAccent?: string;
  promoStripBg?: string;
  promoStripText?: string;
  promoStripLabel?: string;
  cardDensity?: 'compact' | 'standard' | 'editorial';
}

export interface StorefrontCustomMenuItem {
  id: string;
  label: string;
  linkType: 'home' | 'all_products' | 'category' | 'promotions' | 'cms' | 'contact' | 'custom_url';
  categoryId?: number | null;
  cmsSlug?: string;
  customUrl?: string;
  iconName:
    | 'none'
    | 'home'
    | 'grid'
    | 'tag'
    | 'sparkles'
    | 'zap'
    | 'star'
    | 'box'
    | 'layers'
    | 'flame'
    | 'truck'
    | 'shield'
    | 'heart'
    | 'phone';
  showProductCount: boolean;
  visible: boolean;
  order: number;
  visibilityPages: Array<'all' | 'home' | 'category' | 'product' | 'promotions' | 'cms'>;
  subItems: Array<{
    id: string;
    label: string;
    linkType: 'category' | 'cms' | 'promotions' | 'all_products' | 'custom_url';
    categoryId?: number | null;
    cmsSlug?: string;
    customUrl?: string;
    showProductCount?: boolean;
  }>;
  megaMenu?: {
    enabled: boolean;
    bannerImageUrl?: string;
    bannerTitle?: string;
    description?: string;
    featuredProductIds?: number[];
  };
}

export interface StorefrontFacetFilterRule {
  key: 'price' | 'category' | 'brand' | 'availability' | 'rating' | 'promo_only';
  label: string;
  enabled: boolean;
  order: number;
  defaultOpen: boolean;
}

export interface SeoFacetLandingPage {
  id: string;
  slug: string;
  title?: string;
  h1Title?: string;
  metaTitle?: string;
  metaDescription: string;
  introText?: string;
  categoryId?: number | null;
  brandId?: number | null;
  onlyInStock?: boolean;
  maxPrice?: number | null;
  includeInSitemap: boolean;
}

export interface StorefrontMenusFiltersConfig {
  enabled: boolean;
  menuPlacement: 'top_horizontal' | 'left_sidebar' | 'both';
  useCustomMenuItems: boolean;
  menuStyle: {
    bgColor: string;
    textColor: string;
    accentColor: string;
    fontSizePx: number;
    fontFamily: string;
  };
  menuItems: StorefrontCustomMenuItem[];
  filtersEnabled: boolean;
  filtersPlacement: 'left_sidebar' | 'top_bar' | 'drawer';
  filtersVisibleOn: Array<'home' | 'category' | 'promotions'>;
  filters: StorefrontFacetFilterRule[];
  // Comparateur produit natif
  comparatorEnabled?: boolean;
  comparatorMaxItems?: number;
  comparatorShowPriceDiff?: boolean;
  comparatorShowSpecs?: boolean;
  comparatorShowRatings?: boolean;
  comparatorShowStock?: boolean;
  // Filtres à facettes avancés en URL indexables (SEO longue traîne)
  seoFacetUrlsEnabled?: boolean;
  seoFacetAutoCanonical?: boolean;
  seoFacetPages?: SeoFacetLandingPage[];
}

export const DEFAULT_MENUS_FILTERS_CONFIG: StorefrontMenusFiltersConfig = {
  enabled: true,
  menuPlacement: 'top_horizontal',
  useCustomMenuItems: false,
  comparatorEnabled: true,
  comparatorMaxItems: 4,
  comparatorShowPriceDiff: true,
  comparatorShowSpecs: true,
  comparatorShowRatings: true,
  comparatorShowStock: true,
  seoFacetUrlsEnabled: true,
  seoFacetAutoCanonical: true,
  seoFacetPages: [],
  menuStyle: {
    bgColor: '',
    textColor: '',
    accentColor: '',
    fontSizePx: 13,
    fontFamily: 'inherit',
  },
  menuItems: [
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
    {
      id: 'menu_all',
      label: 'Catalogue complet',
      linkType: 'all_products',
      iconName: 'grid',
      showProductCount: true,
      visible: true,
      order: 2,
      visibilityPages: ['all'],
      subItems: [],
      megaMenu: { enabled: false },
    },
    {
      id: 'menu_promos',
      label: 'Offres Flash & Promos',
      linkType: 'promotions',
      iconName: 'flame',
      showProductCount: false,
      visible: true,
      order: 3,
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
      order: 4,
      visibilityPages: ['all'],
      subItems: [],
      megaMenu: { enabled: false },
    },
  ],
  filtersEnabled: true,
  filtersPlacement: 'left_sidebar',
  filtersVisibleOn: ['category', 'promotions'],
  filters: [
    { key: 'category', label: 'Catégories', enabled: true, order: 1, defaultOpen: true },
    { key: 'price', label: 'Fourchette de prix (€)', enabled: true, order: 2, defaultOpen: true },
    { key: 'brand', label: 'Marques', enabled: true, order: 3, defaultOpen: true },
    { key: 'availability', label: 'Disponibilité stock', enabled: true, order: 4, defaultOpen: true },
    { key: 'promo_only', label: 'Promotions uniquement', enabled: true, order: 5, defaultOpen: true },
    { key: 'rating', label: 'Note clients minimale', enabled: true, order: 6, defaultOpen: false },
  ],
};

export interface StorefrontPageSection {
  id: string;
  type:
    | 'hero'
    | 'promo_banner'
    | 'featured_products'
    | 'new_products'
    | 'selected_products'
    | 'selected_categories'
    | 'carriers_trust'
    | 'newsletter'
    | 'custom_text';
  title: string;
  subtitle?: string;
  visible: boolean;
  zone: 'top' | 'main' | 'bottom';
  order: number;
  bgColor?: string;
  textColor?: string;
  titleSizePx?: number;
  categoryIds?: number[];
  customHtml?: string;
}

export interface ProductPageBlock {
  key:
    | 'gallery'
    | 'title_brand'
    | 'promo_badge'
    | 'price'
    | 'stock_delay'
    | 'variants'
    | 'add_to_cart'
    | 'carriers_info'
    | 'standards'
    | 'description'
    | 'manuals_info'
    | 'related_products';
  label: string;
  zone: 'left' | 'right' | 'bottom';
  order: number;
  visible: boolean;
  textColor?: string;
  fontSizePx?: number;
}

export interface StorefrontConfig {
  themeId: string;
  overrides: Partial<StorefrontThemePreset> & {
    heroTitleSizePx?: number;
    sectionTitleSizePx?: number;
    bodyFontSizePx?: number;
    priceFontSizePx?: number;
    addToCartLabel?: string;
    addToCartBg?: string;
    addToCartText?: string;
    addToCartIcon?: 'cart' | 'bag' | 'plus' | 'check' | 'none';
    stockIconStyle?: 'check' | 'truck' | 'box' | 'none';
    stockInColor?: string;
    stockOutColor?: string;
    heroImageUrl?: string;
    heroTitle?: string;
    heroSubtitle?: string;
    heroCtaLabel?: string;
  };
  showCarriersOnHome: boolean;
  showCarriersOnProduct: boolean;
  showCarriersOnCart: boolean;
  showShippingCostsInCart: boolean;
  allowGuestCheckout: boolean;
  allowAccountCreation: boolean;
  showAccountLinkNextToCart: boolean;
  homeSections: StorefrontPageSection[];
  productPageBlocks: ProductPageBlock[];
  footerColumns: {
    key: 'informations' | 'service_client' | 'legal' | 'boutique';
    title: string;
    visible: boolean;
  }[];
  headerWidgets?: {
    key: 'logo' | 'search' | 'lang' | 'account' | 'cart';
    label: string;
    order: number;
    visible: boolean;
  }[];
  navItems?: {
    key: 'home' | 'all_products' | 'categories' | 'promotions' | 'cms' | 'contact';
    label: string;
    order: number;
    visible: boolean;
  }[];
  menusFiltersConfig?: StorefrontMenusFiltersConfig;
  homeSeo: {
    metaTitle: string;
    metaDescription: string;
    robotsIndex: boolean;
    robotsFollow: boolean;
  };
}

type RawThemeInput = Omit<StorefrontThemePreset, 'fontDisplay' | 'fontBody' | 'radiusPx' | 'buttonStyle'> & {
  radiusPx?: number;
  buttonStyle?: 'solid' | 'outline' | 'pill';
  fontDisplay?: string;
};

const RAW_THEMES: RawThemeInput[] = [
  // M1-M10 Marketplaces Internationales & Françaises (10 thèmes dédiés haute conversion)
  {
    id: 'mp_aliexpress',
    name: 'M1. AliExpress Style',
    category: 'Marketplaces',
    marketplaceStyle: 'aliexpress',
    canvasBg: '#F5F5F5',
    surfaceBg: '#FFFFFF',
    headerBg: '#FFFFFF',
    headerText: '#191919',
    subHeaderBg: '#FAFAFA',
    subHeaderText: '#222222',
    searchAccent: '#E62E04',
    promoStripBg: '#FFF1EC',
    promoStripText: '#C82300',
    promoStripLabel: 'SuperDeals & Sélection Choice · Livraison suivie rapide · Retours facilités',
    footerBg: '#191919',
    footerText: '#E5E5E5',
    primaryColor: '#E62E04',
    accentColor: '#FF4747',
    textColor: '#191919',
    mutedColor: '#666666',
    borderColor: '#EBEBEB',
    priceColor: '#E62E04',
    promoColor: '#FF4747',
    radiusPx: 14,
    buttonStyle: 'pill',
    cardDensity: 'compact',
  },
  {
    id: 'mp_temu',
    name: 'M2. Temu Style',
    category: 'Marketplaces',
    marketplaceStyle: 'temu',
    canvasBg: '#F8F8F8',
    surfaceBg: '#FFFFFF',
    headerBg: '#FFFFFF',
    headerText: '#111111',
    subHeaderBg: '#FFF7F0',
    subHeaderText: '#222222',
    searchAccent: '#FB7701',
    promoStripBg: '#111111',
    promoStripText: '#FB7701',
    promoStripLabel: 'OFFRES ÉCLAIR TEMPS LIMITÉ · Livraison offerte dès le seuil · Meilleurs prix directs',
    footerBg: '#111111',
    footerText: '#F5F5F5',
    primaryColor: '#FB7701',
    accentColor: '#0A8800',
    textColor: '#111111',
    mutedColor: '#666666',
    borderColor: '#ECECEC',
    priceColor: '#FB7701',
    promoColor: '#E02020',
    radiusPx: 16,
    buttonStyle: 'pill',
    cardDensity: 'compact',
  },
  {
    id: 'mp_amazon',
    name: 'M3. Amazon Style',
    category: 'Marketplaces',
    marketplaceStyle: 'amazon',
    canvasBg: '#EAEDED',
    surfaceBg: '#FFFFFF',
    headerBg: '#131921',
    headerText: '#FFFFFF',
    subHeaderBg: '#232F3E',
    subHeaderText: '#FFFFFF',
    searchAccent: '#FEBD69',
    promoStripBg: '#F3F3F3',
    promoStripText: '#0F1111',
    promoStripLabel: 'Expédition prioritaire suivie · Paiement 100% sécurisé · Service client 7j/7',
    footerBg: '#232F3E',
    footerText: '#DDDDDD',
    primaryColor: '#FF9900',
    accentColor: '#007185',
    textColor: '#0F1111',
    mutedColor: '#565959',
    borderColor: '#D5D9D9',
    priceColor: '#B12704',
    promoColor: '#CC0C39',
    radiusPx: 6,
    buttonStyle: 'pill',
    cardDensity: 'standard',
  },
  {
    id: 'mp_cdiscount',
    name: 'M4. Cdiscount Style',
    category: 'Marketplaces',
    marketplaceStyle: 'cdiscount',
    canvasBg: '#F2F4F8',
    surfaceBg: '#FFFFFF',
    headerBg: '#004C97',
    headerText: '#FFFFFF',
    subHeaderBg: '#003A75',
    subHeaderText: '#FFFFFF',
    searchAccent: '#E30613',
    promoStripBg: '#E30613',
    promoStripText: '#FFFFFF',
    promoStripLabel: 'PROMOS À VOLONTÉ · Paiement en plusieurs fois disponible · Expédition France & UE',
    footerBg: '#0A2540',
    footerText: '#E2E8F0',
    primaryColor: '#E30613',
    accentColor: '#004C97',
    textColor: '#1B2533',
    mutedColor: '#5B6777',
    borderColor: '#DCE2EB',
    priceColor: '#E30613',
    promoColor: '#E30613',
    radiusPx: 6,
    buttonStyle: 'solid',
    cardDensity: 'standard',
  },
  {
    id: 'mp_rueducommerce',
    name: 'M5. Rue du Commerce Style',
    category: 'Marketplaces',
    marketplaceStyle: 'rueducommerce',
    canvasBg: '#F4F7FA',
    surfaceBg: '#FFFFFF',
    headerBg: '#FFFFFF',
    headerText: '#0B2C52',
    subHeaderBg: '#0055A4',
    subHeaderText: '#FFFFFF',
    searchAccent: '#00AEEF',
    promoStripBg: '#E6F6FD',
    promoStripText: '#0055A4',
    promoStripLabel: 'Univers High-Tech, Maison & Multimédia · Fiches techniques vérifiées · Garantie 2 ans',
    footerBg: '#0B2C52',
    footerText: '#DCE9F7',
    primaryColor: '#0055A4',
    accentColor: '#00AEEF',
    textColor: '#0F2238',
    mutedColor: '#5C6F84',
    borderColor: '#D6E2EE',
    priceColor: '#0055A4',
    promoColor: '#E53935',
    radiusPx: 8,
    buttonStyle: 'solid',
    cardDensity: 'standard',
  },
  {
    id: 'mp_ebay',
    name: 'M6. eBay Style',
    category: 'Marketplaces',
    marketplaceStyle: 'ebay',
    canvasBg: '#FFFFFF',
    surfaceBg: '#FFFFFF',
    headerBg: '#FFFFFF',
    headerText: '#191919',
    subHeaderBg: '#F7F7F7',
    subHeaderText: '#333333',
    searchAccent: '#3665F3',
    promoStripBg: '#F7F7F7',
    promoStripText: '#191919',
    promoStripLabel: 'Garantie Client incluse · Livraison suivie transparente · Achat immédiat sécurisé',
    footerBg: '#F7F7F7',
    footerText: '#41413F',
    primaryColor: '#3665F3',
    accentColor: '#E53238',
    textColor: '#191919',
    mutedColor: '#707070',
    borderColor: '#E5E5E5',
    priceColor: '#191919',
    promoColor: '#E53238',
    radiusPx: 10,
    buttonStyle: 'pill',
    cardDensity: 'standard',
  },
  {
    id: 'mp_shein',
    name: 'M7. SHEIN Style',
    category: 'Marketplaces',
    marketplaceStyle: 'shein',
    canvasBg: '#FFFFFF',
    surfaceBg: '#FFFFFF',
    headerBg: '#FFFFFF',
    headerText: '#000000',
    subHeaderBg: '#FFFFFF',
    subHeaderText: '#222222',
    searchAccent: '#000000',
    promoStripBg: '#000000',
    promoStripText: '#FFFFFF',
    promoStripLabel: 'NOUVELLES COLLECTIONS & VENTES FLASH · Tendances mode & lifestyle chaque jour',
    footerBg: '#FAFAFA',
    footerText: '#222222',
    primaryColor: '#000000',
    accentColor: '#FA6338',
    textColor: '#111111',
    mutedColor: '#666666',
    borderColor: '#EAEAEA',
    priceColor: '#FA6338',
    promoColor: '#FA6338',
    radiusPx: 2,
    buttonStyle: 'solid',
    cardDensity: 'editorial',
  },
  {
    id: 'mp_sunsky',
    name: 'M8. Sunsky Online Style',
    category: 'Marketplaces',
    marketplaceStyle: 'sunsky',
    canvasBg: '#F3F6FA',
    surfaceBg: '#FFFFFF',
    headerBg: '#1565C0',
    headerText: '#FFFFFF',
    subHeaderBg: '#0D47A1',
    subHeaderText: '#FFFFFF',
    searchAccent: '#FF6F00',
    promoStripBg: '#FFF3E0',
    promoStripText: '#E65100',
    promoStripLabel: 'Prix Direct Usine & Grossiste · Stock Entrepôt Temps Réel · Références SKU Pro',
    footerBg: '#102A43',
    footerText: '#D9E2EC',
    primaryColor: '#FF6F00',
    accentColor: '#1565C0',
    textColor: '#102A43',
    mutedColor: '#486581',
    borderColor: '#D9E2EC',
    priceColor: '#E65100',
    promoColor: '#D84315',
    radiusPx: 4,
    buttonStyle: 'solid',
    cardDensity: 'compact',
  },
  {
    id: 'mp_banggood',
    name: 'M9. Banggood Style',
    category: 'Marketplaces',
    marketplaceStyle: 'banggood',
    canvasBg: '#F4F4F4',
    surfaceBg: '#FFFFFF',
    headerBg: '#22252A',
    headerText: '#FFFFFF',
    subHeaderBg: '#2D3138',
    subHeaderText: '#F1F5F9',
    searchAccent: '#FF6E26',
    promoStripBg: '#FF6E26',
    promoStripText: '#FFFFFF',
    promoStripLabel: 'FLASH DEALS TECH & GADGETS · Entrepôts Europe · Suivi colis temps réel',
    footerBg: '#1B1E23',
    footerText: '#CBD5E1',
    primaryColor: '#FF6E26',
    accentColor: '#FF9800',
    textColor: '#22252A',
    mutedColor: '#666B73',
    borderColor: '#E2E4E8',
    priceColor: '#FF5722',
    promoColor: '#FF5722',
    radiusPx: 8,
    buttonStyle: 'solid',
    cardDensity: 'compact',
  },
  {
    id: 'mp_lightinthebox',
    name: 'M10. LightInTheBox Style',
    category: 'Marketplaces',
    marketplaceStyle: 'lightinthebox',
    canvasBg: '#F7F7F7',
    surfaceBg: '#FFFFFF',
    headerBg: '#FFFFFF',
    headerText: '#222222',
    subHeaderBg: '#FAFAFA',
    subHeaderText: '#333333',
    searchAccent: '#E52E2D',
    promoStripBg: '#E52E2D',
    promoStripText: '#FFFFFF',
    promoStripLabel: 'SÉLECTION SAISONNIÈRE · Mode, Maison & Accessoires · Expédition Internationale Suivie',
    footerBg: '#262626',
    footerText: '#E5E5E5',
    primaryColor: '#E52E2D',
    accentColor: '#FF6A00',
    textColor: '#222222',
    mutedColor: '#757575',
    borderColor: '#E8E8E8',
    priceColor: '#E52E2D',
    promoColor: '#E52E2D',
    radiusPx: 6,
    buttonStyle: 'solid',
    cardDensity: 'editorial',
  },

  // 1-5 Minimaliste & Architectural
  { id: 'theme_01_atelier_paris', name: '01. Atelier Parisien', category: 'Minimaliste', canvasBg: '#FAF9F6', surfaceBg: '#FFFFFF', headerBg: '#FFFFFF', headerText: '#111827', footerBg: '#111827', footerText: '#F3F4F6', primaryColor: '#111827', accentColor: '#1D4ED8', textColor: '#111827', mutedColor: '#6B7280', borderColor: '#E5E7EB', priceColor: '#111827', promoColor: '#DC2626' },
  { id: 'theme_02_nordic_chalk', name: '02. Craie Nordique', category: 'Minimaliste', canvasBg: '#F8FAFC', surfaceBg: '#FFFFFF', headerBg: '#FFFFFF', headerText: '#0F172A', footerBg: '#0F172A', footerText: '#E2E8F0', primaryColor: '#0F172A', accentColor: '#0284C7', textColor: '#0F172A', mutedColor: '#64748B', borderColor: '#E2E8F0', priceColor: '#0F172A', promoColor: '#E11D48' },
  { id: 'theme_03_swiss_grid', name: '03. Grille Suisse', category: 'Minimaliste', canvasBg: '#FFFFFF', surfaceBg: '#F9FAFB', headerBg: '#FFFFFF', headerText: '#09090B', footerBg: '#18181B', footerText: '#FAFAFA', primaryColor: '#DC2626', accentColor: '#09090B', textColor: '#09090B', mutedColor: '#71717A', borderColor: '#E4E4E7', priceColor: '#09090B', promoColor: '#DC2626' },
  { id: 'theme_04_travertine_light', name: '04. Travertin Clair', category: 'Minimaliste', canvasBg: '#F5F2ED', surfaceBg: '#FFFDF9', headerBg: '#FFFDF9', headerText: '#1C1917', footerBg: '#1C1917', footerText: '#F5F5F4', primaryColor: '#292524', accentColor: '#B45309', textColor: '#1C1917', mutedColor: '#78716C', borderColor: '#E7E5E4', priceColor: '#1C1917', promoColor: '#B91C1C' },
  { id: 'theme_05_monochrome_pro', name: '05. Monochrome Pur', category: 'Minimaliste', canvasBg: '#F4F4F5', surfaceBg: '#FFFFFF', headerBg: '#09090B', headerText: '#FFFFFF', footerBg: '#09090B', footerText: '#E4E4E7', primaryColor: '#18181B', accentColor: '#3F3F46', textColor: '#18181B', mutedColor: '#71717A', borderColor: '#D4D4D8', priceColor: '#09090B', promoColor: '#EF4444' },

  // 6-10 High-Tech & Électronique
  { id: 'theme_06_cobalt_tech', name: '06. Cobalt High-Tech', category: 'High-Tech', canvasBg: '#F4F6F9', surfaceBg: '#FFFFFF', headerBg: '#162032', headerText: '#FFFFFF', footerBg: '#0F172A', footerText: '#CBD5E1', primaryColor: '#1D4ED8', accentColor: '#2563EB', textColor: '#0F172A', mutedColor: '#475569', borderColor: '#CBD5E1', priceColor: '#1E3A8A', promoColor: '#DC2626' },
  { id: 'theme_07_obsidian_audio', name: '07. Obsidienne Audio', category: 'High-Tech', canvasBg: '#0B0F19', surfaceBg: '#131A29', headerBg: '#090D16', headerText: '#F8FAFC', footerBg: '#05080F', footerText: '#94A3B8', primaryColor: '#3B82F6', accentColor: '#38BDF8', textColor: '#F8FAFC', mutedColor: '#94A3B8', borderColor: '#1E293B', priceColor: '#38BDF8', promoColor: '#FB7185' },
  { id: 'theme_08_titanium_lab', name: '08. Titane Labo', category: 'High-Tech', canvasBg: '#EFF2F6', surfaceBg: '#FFFFFF', headerBg: '#1E293B', headerText: '#F8FAFC', footerBg: '#1E293B', footerText: '#CBD5E1', primaryColor: '#0F766E', accentColor: '#0EA5E9', textColor: '#0F172A', mutedColor: '#64748B', borderColor: '#CBD5E1', priceColor: '#0F766E', promoColor: '#E11D48' },
  { id: 'theme_09_carbon_gaming', name: '09. Carbone Esports', category: 'High-Tech', canvasBg: '#111318', surfaceBg: '#1B1F27', headerBg: '#0D0F13', headerText: '#FFFFFF', footerBg: '#090B0E', footerText: '#A1A1AA', primaryColor: '#EF4444', accentColor: '#F59E0B', textColor: '#F4F4F5', mutedColor: '#A1A1AA', borderColor: '#27272A', priceColor: '#F59E0B', promoColor: '#EF4444' },
  { id: 'theme_10_graphite_pro', name: '10. Graphite Studio', category: 'High-Tech', canvasBg: '#F1F5F9', surfaceBg: '#FFFFFF', headerBg: '#FFFFFF', headerText: '#0F172A', footerBg: '#0F172A', footerText: '#E2E8F0', primaryColor: '#334155', accentColor: '#2563EB', textColor: '#0F172A', mutedColor: '#64748B', borderColor: '#E2E8F0', priceColor: '#1D4ED8', promoColor: '#DC2626' },

  // 11-15 Luxe, Horlogerie & Joaillerie
  { id: 'theme_11_place_vendome', name: '11. Place Vendôme', category: 'Luxe', canvasBg: '#0E0D0B', surfaceBg: '#1A1815', headerBg: '#0E0D0B', headerText: '#F5EFE6', footerBg: '#080706', footerText: '#D6CEC2', primaryColor: '#C9A24D', accentColor: '#E5C67E', textColor: '#F5EFE6', mutedColor: '#A89F91', borderColor: '#2E2A23', priceColor: '#E5C67E', promoColor: '#DC2626' },
  { id: 'theme_12_champagne_silk', name: '12. Soie Champagne', category: 'Luxe', canvasBg: '#FAF6F0', surfaceBg: '#FFFFFF', headerBg: '#FFFFFF', headerText: '#2A2118', footerBg: '#2A2118', footerText: '#F5EFE6', primaryColor: '#8B6B3E', accentColor: '#B8925A', textColor: '#2A2118', mutedColor: '#7C6F61', borderColor: '#E6DDD0', priceColor: '#8B6B3E', promoColor: '#B91C1C' },
  { id: 'theme_13_maison_bordeaux', name: '13. Maison Bordeaux', category: 'Luxe', canvasBg: '#FDFBF9', surfaceBg: '#FFFFFF', headerBg: '#4A1219', headerText: '#FDFBF9', footerBg: '#320B10', footerText: '#F3E5E7', primaryColor: '#7F1D1D', accentColor: '#B45309', textColor: '#1F1718', mutedColor: '#6B5C5E', borderColor: '#EADFE1', priceColor: '#7F1D1D', promoColor: '#B91C1C' },
  { id: 'theme_14_velvet_emerald', name: '14. Velours Émeraude', category: 'Luxe', canvasBg: '#F6F8F7', surfaceBg: '#FFFFFF', headerBg: '#063B2C', headerText: '#F0FDF4', footerBg: '#04291E', footerText: '#D1FAE5', primaryColor: '#065F46', accentColor: '#C9A24D', textColor: '#0F241E', mutedColor: '#4B635B', borderColor: '#D5E3DD', priceColor: '#065F46', promoColor: '#DC2626' },
  { id: 'theme_15_midnight_navy', name: '15. Nuit Royale', category: 'Luxe', canvasBg: '#F8FAFC', surfaceBg: '#FFFFFF', headerBg: '#0B1D3A', headerText: '#FFFFFF', footerBg: '#071326', footerText: '#CBD5E1', primaryColor: '#0B1D3A', accentColor: '#C59B27', textColor: '#0B1D3A', mutedColor: '#64748B', borderColor: '#DCE3EC', priceColor: '#0B1D3A', promoColor: '#DC2626' },

  // 16-20 Mode, Prêt-à-Porter & Streetwear
  { id: 'theme_16_street_concrete', name: '16. Béton Streetwear', category: 'Mode', canvasBg: '#E5E7EB', surfaceBg: '#FFFFFF', headerBg: '#111827', headerText: '#FFFFFF', footerBg: '#111827', footerText: '#D1D5DB', primaryColor: '#111827', accentColor: '#F59E0B', textColor: '#111827', mutedColor: '#4B5563', borderColor: '#D1D5DB', priceColor: '#111827', promoColor: '#DC2626' },
  { id: 'theme_17_milano_runway', name: '17. Podium Milan', category: 'Mode', canvasBg: '#FFFFFF', surfaceBg: '#FAFAFA', headerBg: '#FFFFFF', headerText: '#171717', footerBg: '#171717', footerText: '#F5F5F5', primaryColor: '#171717', accentColor: '#BE123C', textColor: '#171717', mutedColor: '#737373', borderColor: '#E5E5E5', priceColor: '#171717', promoColor: '#BE123C' },
  { id: 'theme_18_denim_heritage', name: '18. Denim Héritage', category: 'Mode', canvasBg: '#F3F5F8', surfaceBg: '#FFFFFF', headerBg: '#1E3A5F', headerText: '#FFFFFF', footerBg: '#142740', footerText: '#DBEAFE', primaryColor: '#1E3A5F', accentColor: '#D97706', textColor: '#1E293B', mutedColor: '#64748B', borderColor: '#CBD5E1', priceColor: '#1E3A5F', promoColor: '#DC2626' },
  { id: 'theme_19_blush_boutique', name: '19. Boutique Poudre', category: 'Mode', canvasBg: '#FDF6F7', surfaceBg: '#FFFFFF', headerBg: '#FFFFFF', headerText: '#3B1E26', footerBg: '#3B1E26', footerText: '#FCE7F3', primaryColor: '#9D174D', accentColor: '#DB2777', textColor: '#3B1E26', mutedColor: '#83636C', borderColor: '#F3DCE2', priceColor: '#9D174D', promoColor: '#E11D48' },
  { id: 'theme_20_tokyo_pop', name: '20. Tokyo Pop', category: 'Mode', canvasBg: '#FAFAFA', surfaceBg: '#FFFFFF', headerBg: '#18181B', headerText: '#FFFFFF', footerBg: '#18181B', footerText: '#E4E4E7', primaryColor: '#EA580C', accentColor: '#18181B', textColor: '#18181B', mutedColor: '#71717A', borderColor: '#E4E4E7', priceColor: '#EA580C', promoColor: '#DC2626' },

  // 21-25 Maison, Décoration & Mobilier
  { id: 'theme_21_oak_scandi', name: '21. Chêne Scandinave', category: 'Maison & Déco', canvasBg: '#F7F5F0', surfaceBg: '#FFFFFF', headerBg: '#FFFFFF', headerText: '#2D2926', footerBg: '#2D2926', footerText: '#EFECE6', primaryColor: '#6B4F35', accentColor: '#3F6212', textColor: '#2D2926', mutedColor: '#7A7269', borderColor: '#E6E0D5', priceColor: '#2D2926', promoColor: '#B91C1C' },
  { id: 'theme_22_terracotta_med', name: '22. Méditerranée', category: 'Maison & Déco', canvasBg: '#FBF7F2', surfaceBg: '#FFFFFF', headerBg: '#FFFFFF', headerText: '#3C2317', footerBg: '#3C2317', footerText: '#FDE8D8', primaryColor: '#B45309', accentColor: '#C2410C', textColor: '#3C2317', mutedColor: '#856556', borderColor: '#EEDCC9', priceColor: '#B45309', promoColor: '#DC2626' },
  { id: 'theme_23_sage_linen', name: '23. Lin & Sauge', category: 'Maison & Déco', canvasBg: '#F4F7F4', surfaceBg: '#FFFFFF', headerBg: '#FFFFFF', headerText: '#1E2D24', footerBg: '#1E2D24', footerText: '#E2ECE5', primaryColor: '#3F6B4E', accentColor: '#65A30D', textColor: '#1E2D24', mutedColor: '#5B6E61', borderColor: '#D8E3DA', priceColor: '#3F6B4E', promoColor: '#DC2626' },
  { id: 'theme_24_ceramic_sand', name: '24. Céramique Sable', category: 'Maison & Déco', canvasBg: '#F6F3EE', surfaceBg: '#FFFFFF', headerBg: '#3E362E', headerText: '#FAF7F2', footerBg: '#2B251F', footerText: '#EAE3D9', primaryColor: '#785A3D', accentColor: '#A16207', textColor: '#2B251F', mutedColor: '#7A6F63', borderColor: '#E2D9CC', priceColor: '#785A3D', promoColor: '#B91C1C' },
  { id: 'theme_25_loft_industrial', name: '25. Loft Industriel', category: 'Maison & Déco', canvasBg: '#F3F4F6', surfaceBg: '#FFFFFF', headerBg: '#1F2937', headerText: '#F9FAFB', footerBg: '#111827', footerText: '#D1D5DB', primaryColor: '#374151', accentColor: '#D97706', textColor: '#1F2937', mutedColor: '#6B7280', borderColor: '#D1D5DB', priceColor: '#1F2937', promoColor: '#DC2626' },

  // 26-30 Beauté, Cosmétique & Bien-être
  { id: 'theme_26_botanical_spa', name: '26. Spa Botanique', category: 'Beauté & Santé', canvasBg: '#F5F9F6', surfaceBg: '#FFFFFF', headerBg: '#FFFFFF', headerText: '#143127', footerBg: '#143127', footerText: '#DDF2E7', primaryColor: '#15803D', accentColor: '#0D9488', textColor: '#143127', mutedColor: '#527366', borderColor: '#D5E8DC', priceColor: '#15803D', promoColor: '#E11D48' },
  { id: 'theme_27_pure_derma', name: '27. Derma Clinique', category: 'Beauté & Santé', canvasBg: '#F8FAFC', surfaceBg: '#FFFFFF', headerBg: '#FFFFFF', headerText: '#0C4A6E', footerBg: '#0C4A6E', footerText: '#E0F2FE', primaryColor: '#0284C7', accentColor: '#0EA5E9', textColor: '#0F172A', mutedColor: '#64748B', borderColor: '#DBEAFE', priceColor: '#0369A1', promoColor: '#E11D48' },
  { id: 'theme_28_rose_quartz', name: '28. Quartz Rose', category: 'Beauté & Santé', canvasBg: '#FFF8FA', surfaceBg: '#FFFFFF', headerBg: '#FFFFFF', headerText: '#4A1D2F', footerBg: '#4A1D2F', footerText: '#FFE4EC', primaryColor: '#BE185D', accentColor: '#EC4899', textColor: '#4A1D2F', mutedColor: '#8B5E6F', borderColor: '#F5D5E0', priceColor: '#BE185D', promoColor: '#DC2626' },
  { id: 'theme_29_lavender_calm', name: '29. Lavande Provence', category: 'Beauté & Santé', canvasBg: '#F8F7FC', surfaceBg: '#FFFFFF', headerBg: '#FFFFFF', headerText: '#2E1F47', footerBg: '#2E1F47', footerText: '#EDE9FE', primaryColor: '#6D28D9', accentColor: '#7C3AED', textColor: '#2E1F47', mutedColor: '#6D6282', borderColor: '#E4DDF5', priceColor: '#5B21B6', promoColor: '#DC2626' },
  { id: 'theme_30_amber_apothecary', name: '30. Apothicaire Ambre', category: 'Beauté & Santé', canvasBg: '#FBF8F3', surfaceBg: '#FFFFFF', headerBg: '#2C2218', headerText: '#FAF3E7', footerBg: '#1F1811', footerText: '#E8DEC9', primaryColor: '#92400E', accentColor: '#D97706', textColor: '#2C2218', mutedColor: '#786552', borderColor: '#E8DFD1', priceColor: '#92400E', promoColor: '#B91C1C' },

  // 31-35 Sport, Outdoor & Mobilité
  { id: 'theme_31_alpine_peak', name: '31. Sommet Alpin', category: 'Sport & Outdoor', canvasBg: '#F1F5F9', surfaceBg: '#FFFFFF', headerBg: '#0F172A', headerText: '#FFFFFF', footerBg: '#0F172A', footerText: '#CBD5E1', primaryColor: '#0369A1', accentColor: '#EA580C', textColor: '#0F172A', mutedColor: '#475569', borderColor: '#CBD5E1', priceColor: '#0369A1', promoColor: '#EA580C' },
  { id: 'theme_32_trail_forest', name: '32. Forêt Trail', category: 'Sport & Outdoor', canvasBg: '#F3F6F2', surfaceBg: '#FFFFFF', headerBg: '#1A2E1A', headerText: '#F0FDF4', footerBg: '#112011', footerText: '#DCFCE7', primaryColor: '#166534', accentColor: '#CA8A04', textColor: '#1A2E1A', mutedColor: '#536853', borderColor: '#D4E0D2', priceColor: '#166534', promoColor: '#DC2626' },
  { id: 'theme_33_sprint_volt', name: '33. Sprint Énergie', category: 'Sport & Outdoor', canvasBg: '#FAFAFA', surfaceBg: '#FFFFFF', headerBg: '#09090B', headerText: '#FFFFFF', footerBg: '#09090B', footerText: '#D4D4D8', primaryColor: '#16A34A', accentColor: '#09090B', textColor: '#09090B', mutedColor: '#71717A', borderColor: '#E4E4E7', priceColor: '#15803D', promoColor: '#DC2626' },
  { id: 'theme_34_ocean_surf', name: '34. Atlantique Surf', category: 'Sport & Outdoor', canvasBg: '#F0F9FF', surfaceBg: '#FFFFFF', headerBg: '#0C4A6E', headerText: '#FFFFFF', footerBg: '#082F49', footerText: '#BAE6FD', primaryColor: '#0284C7', accentColor: '#F97316', textColor: '#0C4A6E', mutedColor: '#475569', borderColor: '#BAE6FD', priceColor: '#0369A1', promoColor: '#EA580C' },
  { id: 'theme_35_cycling_pro', name: '35. Peloton Pro', category: 'Sport & Outdoor', canvasBg: '#F8FAFC', surfaceBg: '#FFFFFF', headerBg: '#18181B', headerText: '#FFFFFF', footerBg: '#18181B', footerText: '#E4E4E7', primaryColor: '#EAB308', accentColor: '#18181B', textColor: '#18181B', mutedColor: '#52525B', borderColor: '#E4E4E7', priceColor: '#18181B', promoColor: '#DC2626' },

  // 36-40 B2B, Outillage & Distribution Pro
  { id: 'theme_36_pro_distrib', name: '36. Distribution Pro', category: 'B2B & Pro', canvasBg: '#F3F6FA', surfaceBg: '#FFFFFF', headerBg: '#0F2B46', headerText: '#FFFFFF', footerBg: '#0A1E32', footerText: '#CBD5E1', primaryColor: '#1D4ED8', accentColor: '#F59E0B', textColor: '#0F172A', mutedColor: '#475569', borderColor: '#CBD5E1', priceColor: '#1E40AF', promoColor: '#DC2626' },
  { id: 'theme_37_hardware_steel', name: '37. Acier Outillage', category: 'B2B & Pro', canvasBg: '#ECEFF2', surfaceBg: '#FFFFFF', headerBg: '#1F2937', headerText: '#F9FAFB', footerBg: '#111827', footerText: '#D1D5DB', primaryColor: '#D97706', accentColor: '#1F2937', textColor: '#111827', mutedColor: '#4B5563', borderColor: '#CBD5E1', priceColor: '#B45309', promoColor: '#DC2626' },
  { id: 'theme_38_med_equip', name: '38. Équipement Médical', category: 'B2B & Pro', canvasBg: '#F4F9FA', surfaceBg: '#FFFFFF', headerBg: '#FFFFFF', headerText: '#0F3D4C', footerBg: '#0F3D4C', footerText: '#CCFBF1', primaryColor: '#0F766E', accentColor: '#0284C7', textColor: '#0F172A', mutedColor: '#475569', borderColor: '#CCE3E8', priceColor: '#0F766E', promoColor: '#DC2626' },
  { id: 'theme_39_office_prime', name: '39. Fournitures Bureau', category: 'B2B & Pro', canvasBg: '#F8FAFC', surfaceBg: '#FFFFFF', headerBg: '#1E3A8A', headerText: '#FFFFFF', footerBg: '#172554', footerText: '#DBEAFE', primaryColor: '#2563EB', accentColor: '#10B981', textColor: '#0F172A', mutedColor: '#64748B', borderColor: '#E2E8F0', priceColor: '#1E3A8A', promoColor: '#DC2626' },
  { id: 'theme_40_auto_parts', name: '40. Pièces Auto Racing', category: 'B2B & Pro', canvasBg: '#F4F4F5', surfaceBg: '#FFFFFF', headerBg: '#18181B', headerText: '#FFFFFF', footerBg: '#09090B', footerText: '#D4D4D8', primaryColor: '#B91C1C', accentColor: '#27272A', textColor: '#18181B', mutedColor: '#52525B', borderColor: '#D4D4D8', priceColor: '#B91C1C', promoColor: '#DC2626' },

  // 41-45 Bio, Gastronomie, Enfants & Éditorial
  { id: 'theme_41_bio_terroir', name: '41. Terroir Bio', category: 'Bio & Lifestyle', canvasBg: '#F8F9F4', surfaceBg: '#FFFFFF', headerBg: '#2C4227', headerText: '#F7FEE7', footerBg: '#1D2C1A', footerText: '#ECFCCB', primaryColor: '#3F6212', accentColor: '#A16207', textColor: '#1F291A', mutedColor: '#5C6B54', borderColor: '#DCE3D0', priceColor: '#3F6212', promoColor: '#DC2626' },
  { id: 'theme_42_espresso_roast', name: '42. Torréfacteur Café', category: 'Bio & Lifestyle', canvasBg: '#F9F5F0', surfaceBg: '#FFFFFF', headerBg: '#2B1B12', headerText: '#FDF6EC', footerBg: '#1E120B', footerText: '#E7D8C9', primaryColor: '#7C2D12', accentColor: '#B45309', textColor: '#2B1B12', mutedColor: '#785E4E', borderColor: '#E5D8CB', priceColor: '#7C2D12', promoColor: '#DC2626' },
  { id: 'theme_43_kids_pastel', name: '43. Univers Enfants', category: 'Bio & Lifestyle', canvasBg: '#FFFBF5', surfaceBg: '#FFFFFF', headerBg: '#FFFFFF', headerText: '#1E293B', footerBg: '#1E3A5F', footerText: '#F1F5F9', primaryColor: '#0284C7', accentColor: '#F59E0B', textColor: '#1E293B', mutedColor: '#64748B', borderColor: '#FDE68A', priceColor: '#0284C7', promoColor: '#EC4899' },
  { id: 'theme_44_bookshop_serif', name: '44. Librairie Éditoriale', category: 'Bio & Lifestyle', canvasBg: '#FAF8F4', surfaceBg: '#FFFFFF', headerBg: '#FFFFFF', headerText: '#1C1917', footerBg: '#1C1917', footerText: '#F5F5F4', primaryColor: '#1C1917', accentColor: '#991B1B', textColor: '#1C1917', mutedColor: '#57534E', borderColor: '#E7E5E4', priceColor: '#1C1917', promoColor: '#991B1B' },
  { id: 'theme_45_pet_care', name: '45. Animalerie Douce', category: 'Bio & Lifestyle', canvasBg: '#F5FAF9', surfaceBg: '#FFFFFF', headerBg: '#134E4A', headerText: '#FFFFFF', footerBg: '#0F3D3A', footerText: '#CCFBF1', primaryColor: '#0D9488', accentColor: '#F59E0B', textColor: '#134E4A', mutedColor: '#4B6B68', borderColor: '#CCFBF1', priceColor: '#0F766E', promoColor: '#EA580C' },
];

export const STOREFRONT_THEMES: StorefrontThemePreset[] = RAW_THEMES.map((t, i) => ({
  ...t,
  fontDisplay:
    t.fontDisplay ||
    (t.category === 'Luxe' || t.id.includes('bookshop')
      ? '"Playfair Display", Georgia, serif'
      : t.category === 'High-Tech' || t.category === 'Sport & Outdoor' || t.category === 'Marketplaces'
        ? '"Plus Jakarta Sans", "Public Sans", system-ui, sans-serif'
        : '"Plus Jakarta Sans", system-ui, sans-serif'),
  fontBody: '"Public Sans", "Plus Jakarta Sans", system-ui, sans-serif',
  radiusPx: t.radiusPx ?? (t.category === 'Luxe' ? 2 : t.category === 'Mode' ? 4 : i % 3 === 0 ? 6 : 8),
  buttonStyle: t.buttonStyle ?? (t.category === 'Luxe' ? 'outline' : t.category === 'Beauté & Santé' ? 'pill' : 'solid'),
}));

export const DEFAULT_STOREFRONT_CONFIG: StorefrontConfig = {
  themeId: 'theme_01_atelier_paris',
  overrides: {
    heroTitleSizePx: 40,
    sectionTitleSizePx: 22,
    bodyFontSizePx: 14,
    priceFontSizePx: 26,
    addToCartLabel: 'Ajouter au panier',
    addToCartBg: '#1D4ED8',
    addToCartText: '#FFFFFF',
    addToCartIcon: 'cart',
    stockIconStyle: 'check',
    stockInColor: '#15803D',
    stockOutColor: '#DC2626',
    heroImageUrl: '/src/assets/images/storefront_hero_tech_1796421208967.jpg',
    heroTitle: 'Technologie & Design pour votre quotidien',
    heroSubtitle: 'Sélection rigoureuse, expédition suivie depuis nos entrepôts européens et garantie 2 ans.',
    heroCtaLabel: 'Découvrir les produits phares',
  },
  showCarriersOnHome: true,
  showCarriersOnProduct: true,
  showCarriersOnCart: true,
  showShippingCostsInCart: true,
  allowGuestCheckout: true,
  allowAccountCreation: true,
  showAccountLinkNextToCart: true,
  homeSections: [
    { id: 'sec_promo', type: 'promo_banner', title: 'Bandeau Promotions actives', visible: true, zone: 'top', order: 1 },
    { id: 'sec_hero', type: 'hero', title: 'Bannière principale Hero', visible: true, zone: 'top', order: 2 },
    { id: 'sec_featured', type: 'featured_products', title: 'Produits phares', subtitle: 'Nos meilleures ventes sélectionnées pour vous', visible: true, zone: 'main', order: 1, titleSizePx: 22 },
    { id: 'sec_categories', type: 'selected_categories', title: 'Nos univers & catégories', subtitle: 'Explorez nos gammes principales', visible: true, zone: 'main', order: 2, titleSizePx: 22, categoryIds: [] },
    { id: 'sec_new', type: 'new_products', title: 'Nouveautés', subtitle: 'Dernières références arrivées en stock', visible: true, zone: 'main', order: 3, titleSizePx: 22 },
    { id: 'sec_selected', type: 'selected_products', title: 'Sélection de la boutique', subtitle: 'Coups de cœur de notre équipe', visible: true, zone: 'main', order: 4, titleSizePx: 22 },
    { id: 'sec_carriers', type: 'carriers_trust', title: 'Expédition & Transporteurs partenaires', visible: true, zone: 'bottom', order: 1, titleSizePx: 18 },
    { id: 'sec_newsletter', type: 'newsletter', title: 'Inscrivez-vous à notre newsletter', subtitle: 'Recevez nos offres exclusives et nouveautés en avant-première.', visible: true, zone: 'bottom', order: 2, titleSizePx: 20 },
  ],
  productPageBlocks: [
    { key: 'gallery', label: 'Galerie photos & vidéos', zone: 'left', order: 1, visible: true },
    { key: 'title_brand', label: 'Titre produit, Marque & SKU', zone: 'right', order: 1, visible: true, fontSizePx: 24 },
    { key: 'promo_badge', label: 'Badge promotion & date de fin', zone: 'right', order: 2, visible: true },
    { key: 'price', label: 'Prix avant / après réduction TTC', zone: 'right', order: 3, visible: true, fontSizePx: 28 },
    { key: 'stock_delay', label: 'Disponibilité stock, icône & délai livraison', zone: 'right', order: 4, visible: true },
    { key: 'variants', label: 'Sélecteur de déclinaisons', zone: 'right', order: 5, visible: true },
    { key: 'add_to_cart', label: 'Bouton Ajouter au panier', zone: 'right', order: 6, visible: true },
    { key: 'carriers_info', label: 'Transporteurs, tarifs & délais estimés', zone: 'right', order: 7, visible: true },
    { key: 'standards', label: 'Normes & Certifications FR / UE', zone: 'right', order: 8, visible: true },
    { key: 'description', label: 'Description complète & caractéristiques', zone: 'bottom', order: 1, visible: true },
    { key: 'manuals_info', label: 'Notices & Modes d’emploi disponibles', zone: 'bottom', order: 2, visible: true },
    { key: 'related_products', label: 'Produits complémentaires', zone: 'bottom', order: 3, visible: true },
  ],
  footerColumns: [
    { key: 'informations', title: 'Informations', visible: true },
    { key: 'service_client', title: 'Service client', visible: true },
    { key: 'legal', title: 'Mentions & RGPD', visible: true },
    { key: 'boutique', title: 'Notre boutique', visible: true },
  ],
  headerWidgets: [
    { key: 'logo', label: 'Logo & Nom de la boutique', order: 1, visible: true },
    { key: 'search', label: 'Barre de recherche', order: 2, visible: true },
    { key: 'lang', label: 'Sélecteur de langues', order: 3, visible: true },
    { key: 'account', label: 'Bouton Mon Compte', order: 4, visible: true },
    { key: 'cart', label: 'Bouton Panier', order: 5, visible: true },
  ],
  navItems: [
    { key: 'home', label: 'Accueil', order: 1, visible: true },
    { key: 'all_products', label: 'Tous les produits', order: 2, visible: true },
    { key: 'categories', label: 'Catégories du catalogue', order: 3, visible: true },
    { key: 'promotions', label: 'Promotions', order: 4, visible: true },
    { key: 'cms', label: 'Pages CMS (en-tête)', order: 5, visible: true },
    { key: 'contact', label: 'Contact & SAV', order: 6, visible: true },
  ],
  menusFiltersConfig: DEFAULT_MENUS_FILTERS_CONFIG,
  homeSeo: {
    metaTitle: 'NovaCommerce — Boutique High-Tech & Maison Design',
    metaDescription: 'Découvrez notre catalogue de produits sélectionnés avec livraison suivie rapide et garantie 2 ans.',
    robotsIndex: true,
    robotsFollow: true,
  },
};

export function resolveStorefrontTheme(config?: Partial<StorefrontConfig>): StorefrontThemePreset & NonNullable<StorefrontConfig['overrides']> {
  const base =
    STOREFRONT_THEMES.find((t) => t.id === config?.themeId) ||
    STOREFRONT_THEMES.find((t) => t.id === 'theme_01_atelier_paris') ||
    STOREFRONT_THEMES[0];
  return {
    ...DEFAULT_STOREFRONT_CONFIG.overrides,
    ...base,
    ...(config?.overrides || {}),
  };
}
