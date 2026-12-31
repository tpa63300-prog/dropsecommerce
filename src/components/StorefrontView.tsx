import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SafeRichHtmlDisplay } from './RichHtmlEditor.tsx';
import { stripHtmlToText } from '../lib/htmlSanitizer.ts';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Box,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Cookie,
  Download,
  ExternalLink,
  FileText,
  Globe,
  Mail,
  MessageSquare,
  Package,
  Plus,
  Search,
  Send,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Tag,
  Trash2,
  Truck,
  User,
  UserX,
  Video,
  X,
  CreditCard,
  Lock,
  AlertTriangle,
  Landmark,
  Info,
  Pencil,
  GripVertical,
  Eye,
  EyeOff,
  Save,
  LayoutGrid,
  Shield,
  KeyRound,
  ArrowUp,
  ArrowDown,
  Star,
  Play,
  Film,
  ChevronDown,
  SlidersHorizontal,
  Sparkles,
  Zap,
  Flame,
  Heart,
  FileCheck,
  BellRing,
  RotateCcw,
  Upload,
  Scale,
  Gift,
} from 'lucide-react';
import {
  StorefrontCookieBanner,
  hasCookieConsent,
  type CmpBannerConfig,
} from './storefront/StorefrontCookieBanner.tsx';
import { StorefrontTrackingPage } from './storefront/StorefrontTrackingPage.tsx';
import {
  StorefrontComparatorPage,
  StorefrontComparatorTray,
  type ComparableProduct,
} from './storefront/StorefrontComparatorView.tsx';
import {
  StorefrontGiftCardsPage,
  StorefrontLoyaltyAccountPanel,
} from './storefront/StorefrontLoyaltyGiftCards.tsx';
import {
  DEFAULT_MENUS_FILTERS_CONFIG,
  DEFAULT_STOREFRONT_CONFIG,
  resolveStorefrontTheme,
  type ProductPageBlock,
  type StorefrontConfig,
  type StorefrontCustomMenuItem,
  type StorefrontMenusFiltersConfig,
  type StorefrontPageSection,
} from '../lib/storefrontThemes.ts';
import { renderMenuIcon } from './StorefrontMenusFiltersConfig.tsx';
import { sanitizeCmsHtml } from '../lib/sanitizeHtml.ts';
import {
  downloadImagesAsMultiPagePdf,
  downloadOfficialOrderDocumentPdf,
  downloadProductManualPdf,
  type OfficialOrderDocumentPdfParams,
} from '../lib/pdfGenerator.ts';
import { VideoPreviewModal, getSafeVideoEmbedUrl, isSafePlayableUrl, type PreviewableVideo } from './VideoPreviewModal.tsx';
import { apiFetch } from '../lib/api.ts';
import {
  formatEur,
  type Brand,
  type Carrier,
  type Category,
  type CmsPage,
  type Country,
  type Currency,
  type CustomerAuthConfig,
  type CustomerBillingAddress,
  type DeliveryBadge,
  type FooterLink,
  type Language,
  type ProductCondition,
  type ProductStandard,
  type ProductWarranty,
  type Promotion,
} from '../types/erp.ts';
import { findCurrency, formatMoney } from '../lib/currency.ts';
import { formatDateFr } from '../lib/dateFormat.ts';

interface StorefrontProduct {
  id: number;
  sku: string;
  ean13: string;
  name: string;
  slug: string;
  shortDescription: string;
  description: string;
  metaTitle: string;
  metaDescription: string;
  translations: Record<
    string,
    {
      name?: string;
      shortDescription?: string;
      description?: string;
      metaTitle?: string;
      metaDescription?: string;
      slug?: string;
    }
  >;
  categoryId: number | null;
  subCategoryId: number | null;
  categoryIds?: number[];
  defaultCategoryId?: number | null;
  brandId: number | null;
  salePriceHt: number;
  salePriceTtc: number;
  internalStock: number;
  virtualStock: number;
  lowStockThreshold: number;
  weightKg: number;
  hasVariants: boolean;
  isPack: boolean;
  isFeatured: boolean;
  isNew: boolean;
  isSelected: boolean;
  standardIds: number[];
  customComplianceNote: string;
  images: { id: number; url: string; metaTitle: string; altText: string; legend: string; isCover: boolean }[];
  videos: {
    id: number;
    title: string;
    url: string;
    sourceType: string;
    posterUrl: string;
    aiProjectId?: number;
    hookText?: string;
    ctaText?: string;
    priceLabel?: string;
    brandColor?: string;
    scenes?: any[];
  }[];
  variants: {
    id: number;
    sku: string;
    ean13: string;
    label: string;
    attributes: Record<string, string>;
    salePriceHt: number;
    salePriceTtc: number;
    internalStock: number;
    virtualStock: number;
    isDefault: boolean;
  }[];
  features?: {
    featureId: number;
    name: string;
    publicName: string;
    unit: string;
    value: string;
    showInProductSheet: boolean;
    showInFilters: boolean;
    translations?: Record<string, { name: string; publicName: string }>;
    valueTranslations?: Record<string, string>;
  }[];
  hasManual: boolean;
  warrantyId?: number | null;
  conditionId?: number | null;
}

interface StorefrontCatalogPayload {
  company: {
    companyName: string;
    tradeName: string;
    address: string;
    postalCode: string;
    city: string;
    countryIso: string;
    email: string;
    phone: string;
    currency: string;
    logoUrl: string;
    storefrontLogoUrl: string;
    prepDelayMin: number;
    prepDelayMax: number;
    prepDelayUnit: string;
    prepDelayLogoUrl: string;
    showPrepLogo: boolean;
    showPrepOnProduct: boolean;
    showPrepOnCart: boolean;
    rgpdSettings: Record<string, any>;
    storefrontConfig: Partial<StorefrontConfig>;
    brandLogoConfig?: {
      widthPx?: number;
      heightPx?: number;
      fit?: 'contain' | 'cover';
    };
    contactConfig: {
      enabled?: boolean;
      introText?: string;
      allowOrderSelection?: boolean;
      allowProductSelection?: boolean;
      templates?: { key: string; label: string; subject: string; body: string }[];
    };
    customerAuthConfig?: CustomerAuthConfig;
  } | null;
  languages: Language[];
  categories: Category[];
  brands: Brand[];
  products: StorefrontProduct[];
  promotions: Promotion[];
  standards: ProductStandard[];
  carriers: Carrier[];
  deliveryBadges: DeliveryBadge[];
  cmsPages: CmsPage[];
  footerLinks: FooterLink[];
  countries: Country[];
  currencies?: Currency[];
  productWarranties?: ProductWarranty[];
  productConditions?: ProductCondition[];
  paymentMethods: PublicPaymentMethod[];
  menusFiltersEnabled?: boolean;
  loyaltyConfig?: {
    enabled?: boolean;
    pointsPerEuro?: number;
    pointValueEur?: number;
    minRedeemPoints?: number;
    maxRedeemPercent?: number;
    referralEnabled?: boolean;
    referrerBonusPoints?: number;
    refereeDiscountEur?: number;
    giftCardsEnabled?: boolean;
    giftCardPresets?: number[];
    giftCardValidityMonths?: number;
  };
  cmpConfig?: CmpBannerConfig;
}

interface PublicPaymentMethod {
  code: string;
  name: string;
  category: string;
  displayLabel: string;
  description: string;
  customerInfoText: string;
  installments: number[];
  minAmount: number;
  maxAmount: number;
  partnerCheckoutUrl: string;
  enablePayIn4?: boolean;
  bankBeneficiary?: string;
  bankName?: string;
  bankIban?: string;
  bankBic?: string;
  chequePayableTo?: string;
  chequeAddress?: string;
}

interface PendingPartnerPayment {
  orderId: number;
  reference: string;
  totalTtc: number;
  discountTtc: number;
  email: string;
  isGuest?: boolean;
  guestUpgradeToken?: string | null;
  accountVerification?: any;
  partnerRedirectUrl: string;
  paymentMethodCode: string;
  paymentMethodName: string;
  paymentCategory: string;
  transactionId: string;
  paymentToken: string;
  installments: number;
  customerInfoText?: string;
  gatewayMode?: 'live_api' | 'partner_standard' | 'offline';
}

interface CartItem {
  productId: number;
  variantId: number | null;
  quantity: number;
}

interface PortalCompanyLegal {
  companyName?: string;
  tradeName?: string;
  address?: string;
  postalCode?: string;
  city?: string;
  country?: string;
  siret?: string;
  vatNumber?: string;
  email?: string;
  phone?: string;
  website?: string;
}

interface PortalOrderDocument {
  id: number | string;
  type: OfficialOrderDocumentPdfParams['docType'];
  number: string;
  status: string;
  totalHt: number;
  taxTotal: number;
  totalTtc: number;
  issueDate: string;
  notes?: string;
}

interface PortalOrderAddress {
  firstName?: string;
  lastName?: string;
  company?: string;
  address1?: string;
  postalCode?: string;
  city?: string;
  countryIso?: string;
  phone?: string;
}

interface PortalData {
  customer: {
    id: number;
    firstName: string;
    lastName: string;
    company?: string;
    email: string;
    phone: string;
    address: string;
    postalCode: string;
    city: string;
    countryIso: string;
    hasSeparateBillingAddress?: boolean;
    billingAddress?: CustomerBillingAddress | null;
    hasPassword?: boolean;
    bankRibs?: { id: string; label: string; accountHolder: string; bankName: string; ibanMasked: string; bic: string; isDefault: boolean }[];
  };
  companyLegal?: PortalCompanyLegal | null;
  newsletterSubscribed: boolean;
  unsubscribeToken: string;
  wishlistProductIds?: number[];
  orders: {
    id: number;
    reference: string;
    createdAt: string;
    subtotalHt?: number;
    shippingHt?: number;
    taxTotal?: number;
    totalTtc: number;
    discountTtc: number;
    promoCode: string;
    paymentMethodName?: string;
    paymentStatus?: string;
    carrierName?: string;
    trackingNumber: string;
    trackingUrl: string;
    shippingAddress?: PortalOrderAddress | null;
    billingAddress?: PortalOrderAddress | null;
    statusName: string;
    statusColor: string;
    statusTextColor: string;
    items: {
      id: number;
      sku: string;
      productName: string;
      variantLabel: string;
      quantity: number;
      unitPriceHt?: number;
      unitPriceTtc: number;
      taxRate?: number;
    }[];
    documents?: PortalOrderDocument[];
    downloads: {
      token: string;
      fileName: string;
      langIso: string;
      sourceType: string;
      expiresAt: string | null;
      isExpired: boolean;
      downloadCount: number;
    }[];
    rmaRequests?: PortalOrderRmaRequest[];
  }[];
}

interface PortalOrderRmaRequest {
  id: number;
  rmaNumber: string;
  status: string;
  reason: string;
  resolutionType: string;
  productSummary: string;
  quantity: number;
  returnCarrier?: string;
  returnTrackingNumber?: string;
  refundAmountEur: number;
  customerNotes?: string;
  createdAt: string;
}

type StoreRoute =
  | { page: 'home' }
  | { page: 'category'; categoryId: number | null }
  | { page: 'brand'; brandId: number }
  | { page: 'facet'; slug: string }
  | { page: 'promotions' }
  | { page: 'product'; productId: number }
  | { page: 'cart' }
  | { page: 'account' }
  | { page: 'contact' }
  | { page: 'tracking'; initialQuery?: string; initialEmail?: string }
  | { page: 'compare' }
  | { page: 'gift_cards' }
  | { page: 'cms'; slug: string }
  | { page: 'unsubscribe'; token?: string };

interface StorefrontViewProps {
  onBackToAdmin?: () => void;
  initialUnsubscribeToken?: string;
  isAdminMode?: boolean;
  adminEmployeeName?: string;
  adminRoleName?: string;
  onEditProductInAdmin?: (productId: number) => void;
  onAdminLayoutSaved?: () => Promise<void>;
}

const DEFAULT_HERO_IMG = '/src/assets/images/storefront_hero_tech_1796421208967.jpg';

export const StorefrontView: React.FC<StorefrontViewProps> = ({
  onBackToAdmin,
  initialUnsubscribeToken,
  isAdminMode = false,
  adminEmployeeName = 'Administrateur',
  adminRoleName = 'Admin',
  onEditProductInAdmin,
  onAdminLayoutSaved,
}) => {
  const [catalog, setCatalog] = useState<StorefrontCatalogPayload | null>(null);
  const [selectedCurrencyIso, setSelectedCurrencyIso] = useState<string>('EUR');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reviewsData, setReviewsData] = useState<{
    enabled: boolean;
    footerSectionTitle: string;
    requireModeration: boolean;
    reviews: Array<{
      id: number;
      productId: number;
      productName: string;
      authorName: string;
      rating: number;
      title: string;
      comment: string;
      verifiedPurchase: boolean;
      showInFooter: boolean;
      adminReply: string;
      helpfulCount: number;
      createdAt: string;
    }>;
    footerReviews: Array<{
      id: number;
      productId: number;
      productName: string;
      authorName: string;
      rating: number;
      title: string;
      comment: string;
      verifiedPurchase: boolean;
      createdAt: string;
    }>;
    statsByProduct: Record<number, { avg: number; count: number }>;
  }>({
    enabled: false,
    footerSectionTitle: 'Ce que pensent nos clients vérifiés',
    requireModeration: true,
    reviews: [],
    footerReviews: [],
    statsByProduct: {},
  });
  const [reviewForm, setReviewForm] = useState({
    authorName: '',
    authorEmail: '',
    rating: 5,
    title: '',
    comment: '',
  });
  const [reviewSubmitting, setReviewSubmitting] = useState(false);
  const [reviewFeedback, setReviewFeedback] = useState<string | null>(null);
  const [route, setRoute] = useState<StoreRoute>(() => {
    if (initialUnsubscribeToken) return { page: 'unsubscribe', token: initialUnsubscribeToken };
    if (typeof window !== 'undefined') {
      const sp = new URLSearchParams(window.location.search);
      const path = window.location.pathname.replace(/\/+$/, '') || '/';
      const p = sp.get('previewProduct');
      if (p && /^\d+$/.test(p)) {
        return { page: 'product', productId: Number(p) };
      }
      if (path === '/suivi-colis' || sp.get('tracking')) {
        return {
          page: 'tracking',
          initialQuery: sp.get('tracking') || sp.get('ref') || '',
          initialEmail: sp.get('email') || '',
        };
      }
      if (path === '/comparateur' || sp.get('compare') === '1') {
        return { page: 'compare' };
      }
      if (path === '/panier') {
        return { page: 'cart' };
      }
      if (path === '/mon-compte') {
        return { page: 'account' };
      }
      if (path === '/contact') {
        return { page: 'contact' };
      }
      if (path === '/cartes-cadeaux') {
        return { page: 'gift_cards' };
      }
      if (path.startsWith('/selection/')) {
        const sl = decodeURIComponent(path.replace('/selection/', '').trim());
        if (sl) return { page: 'facet', slug: sl };
      }
      if (sp.get('facet')) {
        return { page: 'facet', slug: sp.get('facet')!.trim() };
      }
    }
    return { page: 'home' };
  });
  const [lang, setLang] = useState<string>('fr');
  const [storefrontPreviewVideo, setStorefrontPreviewVideo] = useState<PreviewableVideo | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);

  // Consentement CMP RGPD (bloque les statistiques jusqu'à acceptation explicite)
  const [cmpForceOpen, setCmpForceOpen] = useState(false);
  const [cookieConsentTick, setCookieConsentTick] = useState(0);
  const [visitorTrackerEnabled, setVisitorTrackerEnabled] = useState(false);

  const getStorefrontSessionKey = useCallback((): string => {
    try {
      let sessionKey = sessionStorage.getItem('erp_sf_sid') || '';
      if (!sessionKey) {
        sessionKey = `sf_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
        sessionStorage.setItem('erp_sf_sid', sessionKey);
      }
      return sessionKey;
    } catch {
      return `sf_${Date.now().toString(36)}`;
    }
  }, []);

  // Cart persisted in localStorage
  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const raw = localStorage.getItem('erp_store_cart');
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [selectedVariantByProd, setSelectedVariantByProd] = useState<Record<number, number | null>>({});
  const [activeImageIdx, setActiveImageIdx] = useState(0);

  // Checkout state
  const [promoCodeInput, setPromoCodeInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<Promotion | null>(null);
  const [giftCardInput, setGiftCardInput] = useState('');
  const [appliedGiftCard, setAppliedGiftCard] = useState<{ code: string; remainingBalanceEur: number } | null>(null);
  const [referralInput, setReferralInput] = useState('');
  const [appliedReferral, setAppliedReferral] = useState<{ code: string; discountEur: number; referrerFirstName?: string } | null>(null);
  const [redeemPointsInput, setRedeemPointsInput] = useState<number>(0);
  const [accountLoyaltyPoints, setAccountLoyaltyPoints] = useState<number>(0);
  const [guestLoyaltyEmail, setGuestLoyaltyEmail] = useState<string>('');
  const [compareIds, setCompareIds] = useState<number[]>(() => {
    try {
      const raw = localStorage.getItem('storefront_compare_v1');
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter((n): n is number => typeof n === 'number' && n > 0).slice(0, 4) : [];
    } catch {
      return [];
    }
  });
  const [selectedCarrierId, setSelectedCarrierId] = useState<number | null>(null);
  const [checkoutMode, setCheckoutMode] = useState<'guest' | 'account'>('guest');
  const [checkoutForm, setCheckoutForm] = useState({
    firstName: '',
    lastName: '',
    company: '',
    email: '',
    confirmEmail: '',
    phone: '',
    address1: '',
    postalCode: '',
    city: '',
    countryIso: 'FR',
    hasSeparateBillingAddress: false,
    billingFirstName: '',
    billingLastName: '',
    billingCompany: '',
    billingPhone: '',
    billingAddress1: '',
    billingPostalCode: '',
    billingCity: '',
    billingCountryIso: 'FR',
    createAccountPassword: '',
    customerNote: '',
    newsletterOptIn: false,
    rgpdAccepted: false,
    cgvAccepted: false,
  });
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [selectedPaymentCode, setSelectedPaymentCode] = useState<string>('');
  const [selectedInstallments, setSelectedInstallments] = useState<number>(1);
  const [pendingPartnerPayment, setPendingPartnerPayment] = useState<PendingPartnerPayment | null>(null);
  const [partnerActionBusy, setPartnerActionBusy] = useState(false);
  const [orderConfirmation, setOrderConfirmation] = useState<{
    reference: string;
    totalTtc: number;
    discountTtc: number;
    email: string;
    paymentMethodName?: string;
    paymentStatus?: string;
    isGuest?: boolean;
    guestUpgradeToken?: string | null;
    customerInfoText?: string;
    accountVerification?: {
      email: string;
      mode: string;
      deliveredVia: 'smtp' | 'preview';
      previewEmail?: {
        to: string;
        fromName: string;
        fromEmail: string;
        subject: string;
        body: string;
        buttonLabel: string;
        code: string;
        verificationToken: string;
        verificationPath: string;
        verificationUrl: string;
      } | null;
    } | null;
    offlineInstructions?: {
      chequePayableTo?: string;
      chequeAddress?: string;
      bankBeneficiary?: string;
      bankName?: string;
      bankIban?: string;
      bankBic?: string;
    } | null;
  } | null>(null);

  // Password visibility & Email verification state (proofs kept strictly in React memory)
  const [showCheckoutPassword, setShowCheckoutPassword] = useState(false);
  const [showRegisterPassword, setShowRegisterPassword] = useState(false);
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [emailVerifBusy, setEmailVerifBusy] = useState(false);
  const [emailVerifCodeInput, setEmailVerifCodeInput] = useState('');
  const [emailVerifSentFor, setEmailVerifSentFor] = useState<string>('');
  const [emailVerifProofByEmail, setEmailVerifProofByEmail] = useState<Record<string, string>>({});
  const [emailVerifSuccessBanner, setEmailVerifSuccessBanner] = useState<{
    email: string;
    message: string;
  } | null>(null);
  const [previewVerificationEmail, setPreviewVerificationEmail] = useState<{
    to: string;
    fromName: string;
    fromEmail: string;
    subject: string;
    body: string;
    buttonLabel: string;
    code: string;
    verificationToken: string;
    verificationPath: string;
    verificationUrl: string;
  } | null>(null);

  // Customer portal ("Mon Compte"), Forgot Password, Wishlist, Loyalty & Guest Order Tracking
  const [portalAuthTab, setPortalAuthTab] = useState<'login' | 'guest_track' | 'register' | 'favorites' | 'loyalty'>('login');
  const [accountMainTab, setAccountMainTab] = useState<'orders' | 'favorites' | 'loyalty'>('orders');
  const [legalReaderSlug, setLegalReaderSlug] = useState<string | null>(null);
  const [wishlistIds, setWishlistIds] = useState<number[]>(() => {
    try {
      const raw = localStorage.getItem('storefront_wishlist_v1');
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed)
        ? parsed.filter((n): n is number => typeof n === 'number' && Number.isInteger(n) && n > 0)
        : [];
    } catch {
      return [];
    }
  });
  const [portalEmailInput, setPortalEmailInput] = useState('claire.moreau@email.fr');
  const [portalPasswordInput, setPortalPasswordInput] = useState('');
  const [portalData, setPortalData] = useState<PortalData | null>(null);
  const [portalLoading, setPortalLoading] = useState(false);
  const [downloadingToken, setDownloadingToken] = useState<string | null>(null);

  // Forgot / Reset password state
  const [forgotPwdOpen, setForgotPwdOpen] = useState(false);
  const [forgotPwdEmail, setForgotPwdEmail] = useState('');
  const [forgotPwdBusy, setForgotPwdBusy] = useState(false);
  const [forgotPwdSent, setForgotPwdSent] = useState(false);
  const [forgotPwdCode, setForgotPwdCode] = useState('');
  const [forgotPwdToken, setForgotPwdToken] = useState('');
  const [forgotPwdNewPassword, setForgotPwdNewPassword] = useState('');
  const [forgotPwdConfirmPassword, setForgotPwdConfirmPassword] = useState('');
  const [showForgotNewPwd, setShowForgotNewPwd] = useState(false);
  const [forgotPwdPreviewEmail, setForgotPwdPreviewEmail] = useState<{
    to: string;
    subject: string;
    body: string;
    buttonLabel: string;
    code: string;
    resetToken: string;
  } | null>(null);

  // Guest order tracking & 1-click account upgrade state
  const [guestTrackRef, setGuestTrackRef] = useState('');
  const [guestTrackEmail, setGuestTrackEmail] = useState('');
  const [guestTrackBusy, setGuestTrackBusy] = useState(false);
  const [guestTrackResult, setGuestTrackResult] = useState<{
    order: {
      id: number;
      reference: string;
      createdAt: string;
      subtotalHt?: number;
      shippingHt?: number;
      taxTotal?: number;
      totalTtc: number;
      discountTtc: number;
      promoCode: string;
      isGuest: boolean;
      paymentMethodName: string;
      paymentStatus: string;
      carrierName: string;
      trackingNumber: string;
      trackingUrl: string;
      shippingAddress: PortalOrderAddress | string | null;
      billingAddress?: PortalOrderAddress | string | null;
      statusName: string;
      statusColor: string;
      statusTextColor: string;
      items: {
        id: number;
        sku: string;
        productName: string;
        variantLabel: string;
        quantity: number;
        unitPriceHt?: number;
        unitPriceTtc: number;
        taxRate?: number;
      }[];
      documents?: PortalOrderDocument[];
      downloads: {
        token: string;
        fileName: string;
        langIso: string;
        sourceType: string;
        expiresAt: string | null;
        isExpired: boolean;
        downloadCount: number;
      }[];
      rmaRequests?: PortalOrderRmaRequest[];
    };
    companyLegal?: PortalCompanyLegal | null;
    customerSummary: {
      firstName: string;
      lastName: string;
      email: string;
      hasPassword: boolean;
    };
    guestUpgradeToken: string | null;
  } | null>(null);
  const [guestUpgradePassword, setGuestUpgradePassword] = useState('');
  const [showGuestUpgradePwd, setShowGuestUpgradePwd] = useState(false);
  const [guestUpgradeBusy, setGuestUpgradeBusy] = useState(false);

  // [P2-1] Demande de retour / SAV en libre-service (RMA)
  const [rmaModal, setRmaModal] = useState<{
    orderReference: string;
    customerEmail: string;
    source: 'portal' | 'guest';
    items: Array<{ id: number; sku: string; productName: string; variantLabel: string; quantity: number; unitPriceTtc: number }>;
  } | null>(null);
  const [rmaItemQtyMap, setRmaItemQtyMap] = useState<Record<string, number>>({});
  const [rmaReason, setRmaReason] = useState<'retractation' | 'defectueux' | 'erreur_reference' | 'colis_endommage' | 'non_conforme'>('retractation');
  const [rmaResolution, setRmaResolution] = useState<'refund' | 'exchange' | 'credit_slip' | 'repair'>('refund');
  const [rmaNotes, setRmaNotes] = useState('');
  const [rmaPhotoDataUrl, setRmaPhotoDataUrl] = useState('');
  const [rmaBusy, setRmaBusy] = useState(false);

  // [P2-2] Alerte retour en stock (fiche produit en rupture)
  const [stockAlertEmail, setStockAlertEmail] = useState('');
  const [stockAlertBusy, setStockAlertBusy] = useState(false);
  const [stockAlertSubscribedKeys, setStockAlertSubscribedKeys] = useState<Record<string, boolean>>({});
  const [registerForm, setRegisterForm] = useState({
    firstName: '',
    lastName: '',
    company: '',
    email: '',
    confirmEmail: '',
    phone: '',
    password: '',
    address: '',
    postalCode: '',
    city: '',
    countryIso: 'FR',
    hasSeparateBillingAddress: false,
    billingFirstName: '',
    billingLastName: '',
    billingCompany: '',
    billingPhone: '',
    billingAddress1: '',
    billingPostalCode: '',
    billingCity: '',
    billingCountryIso: 'FR',
  });
  const [editingAccountProfile, setEditingAccountProfile] = useState(false);
  const [accountEditForm, setAccountEditForm] = useState({
    firstName: '',
    lastName: '',
    company: '',
    phone: '',
    address: '',
    postalCode: '',
    city: '',
    countryIso: 'FR',
    hasSeparateBillingAddress: false,
    billingFirstName: '',
    billingLastName: '',
    billingCompany: '',
    billingPhone: '',
    billingAddress1: '',
    billingPostalCode: '',
    billingCity: '',
    billingCountryIso: 'FR',
    newPassword: '',
  });
  const [savingAccountProfile, setSavingAccountProfile] = useState(false);

  // Télémétrie complète Visiteurs en ligne (source, lien référant, panier détaillé, inscription, tunnel paiement, page de sortie)
  const buildTrackingSnapshot = useCallback(() => {
    if (!catalog) return null;
    const sessionKey = getStorefrontSessionKey();

    let pageType: 'home' | 'product' | 'category' | 'cms' | 'cart' | 'checkout' | 'contact' | 'account' = 'home';
    let viewPath = '/';
    let pageTitle = catalog.company?.tradeName || catalog.company?.companyName || 'Accueil boutique';
    let productId: number | null = null;
    let categoryId: number | null = null;

    if (route.page === 'product') {
      pageType = 'product';
      productId = route.productId;
      const prod = catalog.products.find((p) => p.id === route.productId);
      viewPath = prod?.slug ? `/produit/${prod.slug}` : `/produit/${route.productId}`;
      pageTitle = prod?.name || `Produit #${route.productId}`;
    } else if (route.page === 'category') {
      pageType = 'category';
      categoryId = route.categoryId;
      const cat = route.categoryId ? catalog.categories.find((c) => c.id === route.categoryId) : null;
      viewPath = cat?.slug ? `/categorie/${cat.slug}` : '/catalogue';
      pageTitle = cat?.name || 'Tout le catalogue';
    } else if (route.page === 'brand') {
      pageType = 'category';
      const br = catalog.brands.find((b) => b.id === route.brandId);
      viewPath = br?.slug ? `/marque/${br.slug}` : `/marque/${route.brandId}`;
      pageTitle = br ? `Marque ${br.name}` : 'Marque';
    } else if (route.page === 'facet') {
      pageType = 'category';
      viewPath = `/selection/${route.slug}`;
      pageTitle = `Sélection ${route.slug}`;
    } else if (route.page === 'promotions') {
      pageType = 'category';
      viewPath = '/promotions';
      pageTitle = 'Promotions & Offres';
    } else if (route.page === 'cms') {
      pageType = 'cms';
      const pg = catalog.cmsPages.find((p) => p.slug === route.slug);
      viewPath = `/page/${route.slug}`;
      pageTitle = pg?.title || route.slug;
    } else if (route.page === 'cart') {
      pageType = pendingPartnerPayment || checkoutBusy || selectedPaymentCode ? 'checkout' : 'cart';
      viewPath = pendingPartnerPayment ? `/paiement/${pendingPartnerPayment.paymentMethodCode}` : '/panier';
      pageTitle = pendingPartnerPayment
        ? `Paiement ${pendingPartnerPayment.paymentMethodName}`
        : 'Panier & Commande';
    } else if (route.page === 'contact') {
      pageType = 'contact';
      viewPath = '/contact';
      pageTitle = 'Contact & SAV';
    } else if (route.page === 'tracking') {
      pageType = 'contact';
      viewPath = '/suivi-colis';
      pageTitle = 'Suivi de colis';
    } else if (route.page === 'compare') {
      pageType = 'category';
      viewPath = '/comparateur';
      pageTitle = 'Comparateur produits';
    } else if (route.page === 'gift_cards') {
      pageType = 'category';
      viewPath = '/cartes-cadeaux';
      pageTitle = 'e-Cartes cadeaux';
    } else if (route.page === 'account') {
      pageType = 'account';
      viewPath = '/mon-compte';
      pageTitle = portalAuthTab === 'register' && !portalData ? 'Inscription client' : 'Espace client';
    }

    const cartItems = cart.map((item) => {
      const prod = catalog.products.find((p) => p.id === item.productId);
      const variant = prod && item.variantId ? prod.variants.find((v) => v.id === item.variantId) : null;
      const unitPriceTtc = Number(variant?.salePriceTtc ?? prod?.salePriceTtc ?? 0);
      return {
        productId: item.productId,
        variantId: item.variantId,
        sku: variant?.sku || prod?.sku || '',
        name: prod?.name || `Produit #${item.productId}`,
        variantLabel: variant?.label || undefined,
        qty: item.quantity,
        unitPriceTtc,
      };
    });
    const cartItemsCount = cartItems.reduce((s, it) => s + it.qty, 0);
    const cartTotalTtc = Number(cartItems.reduce((s, it) => s + it.unitPriceTtc * it.qty, 0).toFixed(2));

    let behaviorStage = 'browsing';
    let behaviorLabel = 'Navigation sur la boutique';
    if (pendingPartnerPayment) {
      behaviorStage = 'payment_module_redirect';
      behaviorLabel = `Module de paiement (${pendingPartnerPayment.paymentMethodName})`;
    } else if (orderConfirmation) {
      behaviorStage = 'order_confirmed';
      behaviorLabel = `Commande confirmée (${orderConfirmation.reference})`;
    } else if (checkoutBusy) {
      behaviorStage = 'paying';
      behaviorLabel = `Paiement en cours (${selectedPaymentCode || 'validation'})`;
    } else if (route.page === 'cart' && cartItemsCount > 0) {
      if (checkoutMode === 'account' || checkoutForm.createAccountPassword.trim().length > 0) {
        behaviorStage = 'registering';
        behaviorLabel = 'Panier : inscription / création compte';
      } else if (selectedPaymentCode) {
        behaviorStage = 'paying';
        behaviorLabel = `Choix paiement (${selectedPaymentCode})`;
      } else if (checkoutForm.email.trim() || checkoutForm.address1.trim()) {
        behaviorStage = 'checkout';
        behaviorLabel = 'Tunnel de commande (coordonnées / livraison)';
      } else {
        behaviorStage = 'cart';
        behaviorLabel = `Consulte le panier (${cartItemsCount} art.)`;
      }
    } else if (route.page === 'account' && !portalData) {
      if (portalAuthTab === 'register') {
        behaviorStage = 'registering';
        behaviorLabel = "En train de s'inscrire (nouveau compte)";
      } else {
        behaviorStage = 'logging_in';
        behaviorLabel = 'Connexion à l’espace client';
      }
    } else if (route.page === 'product') {
      behaviorStage = 'viewing_product';
      behaviorLabel = `Consulte : ${pageTitle}`;
    } else if (route.page === 'category') {
      behaviorLabel = `Explore : ${pageTitle}`;
    }

    const rawReferrer = typeof document !== 'undefined' ? document.referrer || '' : '';
    const refLow = rawReferrer.toLowerCase();
    const searchParams = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : new URLSearchParams();
    const utmSource = searchParams.get('utm_source') || '';
    const utmMedium = searchParams.get('utm_medium') || '';
    const utmCampaign = searchParams.get('utm_campaign') || '';
    const hasGclid = searchParams.has('gclid');
    const hasFbclid = searchParams.has('fbclid');
    const hasTtclid = searchParams.has('ttclid');

    let source = 'direct';
    if (hasGclid || utmMedium.toLowerCase().includes('cpc') || utmMedium.toLowerCase().includes('ads')) {
      source = 'ads';
    } else if (utmMedium.toLowerCase() === 'email' || utmSource.toLowerCase().includes('newsletter')) {
      source = 'newsletter';
    } else if (
      hasFbclid ||
      hasTtclid ||
      refLow.includes('facebook.') ||
      refLow.includes('instagram.') ||
      refLow.includes('tiktok.') ||
      refLow.includes('pinterest.') ||
      refLow.includes('linkedin.') ||
      refLow.includes('t.co') ||
      utmSource.toLowerCase().match(/facebook|instagram|tiktok|social/)
    ) {
      source = 'social';
    } else if (refLow.includes('google.') || refLow.includes('bing.') || refLow.includes('duckduckgo.') || refLow.includes('qwant.') || refLow.includes('yahoo.')) {
      source = 'seo';
    } else if (refLow.includes('amazon.') || refLow.includes('cdiscount.') || refLow.includes('ebay.') || refLow.includes('fnac.')) {
      source = 'marketplace';
    } else if (rawReferrer && typeof window !== 'undefined' && !refLow.startsWith(window.location.origin.toLowerCase())) {
      source = 'referral';
    } else if (utmSource) {
      source = 'other';
    }

    const customerId = portalData?.customer?.id ?? null;
    const customerName = portalData?.customer
      ? `${portalData.customer.firstName} ${portalData.customer.lastName}`.trim()
      : `${checkoutForm.firstName || registerForm.firstName} ${checkoutForm.lastName || registerForm.lastName}`.trim();
    const customerEmail =
      portalData?.customer?.email ||
      checkoutForm.email.trim() ||
      registerForm.email.trim() ||
      '';

    return {
      sessionKey,
      pageType,
      path: viewPath,
      pageTitle,
      productId,
      categoryId,
      languageIso: lang || 'fr',
      source,
      referrer: rawReferrer,
      landingUrl: typeof window !== 'undefined' ? window.location.href : '',
      utmSource,
      utmMedium,
      utmCampaign,
      behaviorStage,
      behaviorLabel,
      customerId,
      customerName,
      customerEmail,
      cartItemsCount,
      cartTotalTtc,
      cartItems,
      exitPath: pendingPartnerPayment?.partnerRedirectUrl || '',
      analyticsConsent: hasCookieConsent('analytics'),
    };
  }, [
    catalog,
    getStorefrontSessionKey,
    route,
    lang,
    cart,
    portalData,
    portalAuthTab,
    checkoutMode,
    checkoutForm.firstName,
    checkoutForm.lastName,
    checkoutForm.email,
    checkoutForm.address1,
    checkoutForm.createAccountPassword,
    registerForm.firstName,
    registerForm.lastName,
    registerForm.email,
    selectedPaymentCode,
    checkoutBusy,
    pendingPartnerPayment,
    orderConfirmation,
  ]);

  const latestTelemetryRef = useRef<ReturnType<typeof buildTrackingSnapshot>>(null);
  latestTelemetryRef.current = buildTrackingSnapshot();

  // 1) Pageview à chaque changement de page/langue (uniquement si le suivi Visiteurs en ligne est activé)
  useEffect(() => {
    if (!catalog || !visitorTrackerEnabled || route.page === 'unsubscribe') return;
    const snap = latestTelemetryRef.current;
    if (!snap) return;
    void fetch('/api/storefront/track-view', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(snap),
    }).catch(() => {});
  }, [route, catalog, visitorTrackerEnabled, lang, cookieConsentTick]);

  // 2) Événement temps réel sur changement de panier, inscription, tunnel paiement ou client connecté
  const cartFingerprint = cart.map((c) => `${c.productId}:${c.variantId ?? 'b'}:${c.quantity}`).join('|');
  const currentStageKey = `${pendingPartnerPayment?.paymentMethodCode || ''}|${checkoutBusy ? 1 : 0}|${selectedPaymentCode}|${checkoutMode}|${portalAuthTab}|${portalData?.customer?.id || ''}|${orderConfirmation?.reference || ''}`;
  const prevCartFpRef = useRef(cartFingerprint);
  const prevStageKeyRef = useRef(currentStageKey);

  useEffect(() => {
    if (!catalog || !visitorTrackerEnabled || route.page === 'unsubscribe') return;
    const cartChanged = prevCartFpRef.current !== cartFingerprint;
    const stageChanged = prevStageKeyRef.current !== currentStageKey;
    prevCartFpRef.current = cartFingerprint;
    prevStageKeyRef.current = currentStageKey;
    if (!cartChanged && !stageChanged) return;

    const snap = latestTelemetryRef.current;
    if (!snap) return;
    const eventType = cartChanged
      ? 'cart_update'
      : snap.behaviorStage === 'registering'
        ? 'registering'
        : snap.behaviorStage === 'paying' || snap.behaviorStage === 'payment_module_redirect'
          ? 'paying'
          : snap.behaviorStage === 'checkout'
            ? 'checkout'
            : 'heartbeat';

    void fetch('/api/storefront/track-heartbeat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...snap,
        eventType,
        details: cartChanged
          ? `Panier mis à jour (${snap.cartItemsCount} article(s), ${snap.cartTotalTtc.toFixed(2)} € TTC)`
          : snap.behaviorLabel,
      }),
    }).catch(() => {});
  }, [catalog, visitorTrackerEnabled, route.page, cartFingerprint, currentStageKey]);

  // 3) Heartbeat continu + enregistrement automatique de la page de sortie (pagehide / beforeunload)
  useEffect(() => {
    if (!catalog || !visitorTrackerEnabled || route.page === 'unsubscribe') return;
    const timer = setInterval(() => {
      const snap = latestTelemetryRef.current;
      if (!snap) return;
      void fetch('/api/storefront/track-heartbeat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...snap, eventType: 'heartbeat' }),
      }).catch(() => {});
    }, 20000);

    const handleExit = () => {
      const snap = latestTelemetryRef.current;
      if (!snap || typeof navigator === 'undefined' || !navigator.sendBeacon) return;
      const exitTarget = snap.exitPath || snap.path;
      const payload = JSON.stringify({
        sessionKey: snap.sessionKey,
        path: snap.path,
        pageTitle: snap.pageTitle,
        pageType: snap.pageType,
        exitPath: exitTarget,
        behaviorStage: snap.behaviorStage,
        behaviorLabel: snap.behaviorLabel,
        customerId: snap.customerId,
        customerEmail: snap.customerEmail,
        cartItemsCount: snap.cartItemsCount,
        cartTotalTtc: snap.cartTotalTtc,
        details: `Sortie du site depuis ${exitTarget}`,
      });
      navigator.sendBeacon('/api/storefront/track-exit', new Blob([payload], { type: 'text/plain' }));
    };

    window.addEventListener('pagehide', handleExit);
    window.addEventListener('beforeunload', handleExit);
    return () => {
      clearInterval(timer);
      window.removeEventListener('pagehide', handleExit);
      window.removeEventListener('beforeunload', handleExit);
    };
  }, [catalog, visitorTrackerEnabled, route.page]);

  // Live Admin Drag & Drop Layout Editor State
  const [liveEditMode, setLiveEditMode] = useState(false);
  const [liveEditTab, setLiveEditTab] = useState<'header' | 'nav' | 'home' | 'product' | 'footer'>('header');
  const [draftSfConfig, setDraftSfConfig] = useState<StorefrontConfig | null>(null);
  const [savingLiveLayout, setSavingLiveLayout] = useState(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);

  // Dedicated Contact Page state
  const [contactForm, setContactForm] = useState({
    customerName: '',
    customerEmail: '',
    orderId: '' as string,
    selectedSkus: [] as string[],
    templateKey: '',
    subject: '',
    message: '',
  });
  const [contactBusy, setContactBusy] = useState(false);
  const [contactSent, setContactSent] = useState(false);

  // Storefront Menus, Mega-Menu & Faceted Filters state (Item U)
  const [openMegaMenuId, setOpenMegaMenuId] = useState<string | null>(null);
  const [facetMinPrice, setFacetMinPrice] = useState<string>('');
  const [facetMaxPrice, setFacetMaxPrice] = useState<string>('');
  const [facetBrandIds, setFacetBrandIds] = useState<number[]>([]);
  const [facetInStockOnly, setFacetInStockOnly] = useState(false);
  const [facetPromoOnly, setFacetPromoOnly] = useState(false);
  const [facetMinRating, setFacetMinRating] = useState<number>(0);
  const [facetSortBy, setFacetSortBy] = useState<'default' | 'price_asc' | 'price_desc' | 'newest'>('default');
  const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);

  // Newsletter state
  const [newsEmail, setNewsEmail] = useState('');
  const [newsFirstName, setNewsFirstName] = useState('');
  const [newsConsent, setNewsConsent] = useState(true);
  const [unsubEmail, setUnsubEmail] = useState('');
  const [unsubDone, setUnsubDone] = useState(false);

  const toggleCompareProduct = (productId: number) => {
    const maxItems = sfConfig.menusFiltersConfig?.comparatorMaxItems || 4;
    setCompareIds((prev) => {
      let next: number[];
      if (prev.includes(productId)) {
        next = prev.filter((id) => id !== productId);
      } else {
        if (prev.length >= maxItems) {
          notify(`Vous pouvez comparer jusqu'à ${maxItems} produits simultanément.`, 'error');
          return prev;
        }
        next = [...prev, productId];
        notify('Produit ajouté au comparateur.');
      }
      try {
        localStorage.setItem('storefront_compare_v1', JSON.stringify(next));
      } catch {
        // ignore storage quota
      }
      return next;
    });
  };

  const notify = (msg: string, type: 'success' | 'error' = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast((c) => (c?.msg === msg ? null : c)), 4000);
  };

  useEffect(() => {
    try {
      localStorage.setItem('erp_store_cart', JSON.stringify(cart));
    } catch {
      // ignore storage quota
    }
  }, [cart]);

  // [P2-4] Capture temps réel des paniers abandonnés (client connecté ou email saisi au checkout)
  useEffect(() => {
    if (!catalog?.products || cart.length === 0) return;
    const candidateEmail = (portalData?.customer?.email || checkoutForm.email || '').trim().toLowerCase();
    if (!candidateEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(candidateEmail)) return;

    const prodMap = new Map(catalog.products.map((p) => [p.id, p]));
    const itemsPayload = cart
      .map((ci) => {
        const prod = prodMap.get(ci.productId);
        if (!prod) return null;
        const variant = ci.variantId ? (prod.variants || []).find((v) => v.id === ci.variantId) : undefined;
        const unitPriceTtc = variant?.salePriceTtc != null ? Number(variant.salePriceTtc) : Number(prod.salePriceTtc || 0);
        return {
          productId: prod.id,
          variantId: variant ? variant.id : null,
          name: prod.name,
          variantLabel: variant?.label || '',
          sku: variant?.sku || prod.sku || '',
          quantity: ci.quantity,
          unitPriceTtc,
          imageUrl: prod.images?.[0]?.url || '',
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    if (itemsPayload.length === 0) return;
    const totalTtc = Number(
      itemsPayload.reduce((sum, i) => sum + i.unitPriceTtc * i.quantity, 0).toFixed(2)
    );
    const customerName =
      portalData?.customer
        ? `${portalData.customer.firstName || ''} ${portalData.customer.lastName || ''}`.trim()
        : `${checkoutForm.firstName || ''} ${checkoutForm.lastName || ''}`.trim();

    const timer = window.setTimeout(() => {
      void fetch('/api/storefront/abandoned-cart/capture', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: candidateEmail,
          customerName,
          currencyIso: selectedCurrencyIso || 'EUR',
          totalTtc,
          items: itemsPayload,
        }),
      }).catch(() => {});
    }, 2200);

    return () => window.clearTimeout(timer);
  }, [
    cart,
    catalog?.products,
    portalData?.customer?.email,
    portalData?.customer?.firstName,
    portalData?.customer?.lastName,
    checkoutForm.email,
    checkoutForm.firstName,
    checkoutForm.lastName,
    selectedCurrencyIso,
  ]);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      try {
        const [res, revRes, trackerCfgRes] = await Promise.all([
          fetch('/api/storefront/catalog'),
          fetch('/api/storefront/reviews').catch(() => null),
          fetch('/api/storefront/tracker-config').catch(() => null),
        ]);
        if (!res.ok) throw new Error('Impossible de charger la boutique.');
        const data: StorefrontCatalogPayload = await res.json();
        if (!active) return;
        if (trackerCfgRes && trackerCfgRes.ok) {
          const trackerCfg = await trackerCfgRes.json().catch(() => null);
          if (trackerCfg && active) {
            setVisitorTrackerEnabled(trackerCfg.enabled !== false);
          }
        } else if (active) {
          setVisitorTrackerEnabled(true);
        }
        setCatalog(data);
        if (revRes && revRes.ok) {
          const revJson = await revRes.json().catch(() => null);
          if (revJson && active) {
            setReviewsData({
              enabled: Boolean(revJson.enabled),
              footerSectionTitle: revJson.footerSectionTitle || 'Ce que pensent nos clients vérifiés',
              requireModeration: revJson.requireModeration !== false,
              reviews: Array.isArray(revJson.reviews) ? revJson.reviews : [],
              footerReviews: Array.isArray(revJson.footerReviews) ? revJson.footerReviews : [],
              statsByProduct: revJson.statsByProduct || {},
            });
          }
        }
        const defLang = data.languages.find((l) => l.isDefault)?.isoCode || data.languages[0]?.isoCode || 'fr';
        setLang(defLang);
        const defCur = (data.currencies || []).find((c) => c.isDefault && c.isActive) || (data.currencies || []).find((c) => c.isActive);
        if (defCur) setSelectedCurrencyIso(defCur.isoCode);
        if (data.carriers.length > 0) setSelectedCarrierId(data.carriers[0].id);
        if (Array.isArray(data.paymentMethods) && data.paymentMethods.length > 0) {
          setSelectedPaymentCode(data.paymentMethods[0].code);
          const first = data.paymentMethods[0];
          if (first.category === 'payment_bnpl' && first.installments.length > 0) {
            setSelectedInstallments(first.installments[0]);
          } else {
            setSelectedInstallments(1);
          }
        }
        // Résolution des liens profonds SEO (/produit/, /categorie/, /marque/, /selection/, ?marque=, ?ref=, etc.)
        if (typeof window !== 'undefined') {
          const path = window.location.pathname.replace(/\/+$/, '') || '/';
          const sp = new URLSearchParams(window.location.search);
          if (sp.get('ref')) {
            const refCode = sp.get('ref')!.trim().toUpperCase();
            setReferralInput(refCode);
          }
          if (path.startsWith('/produit/')) {
            const slug = decodeURIComponent(path.replace('/produit/', '').trim());
            const foundProd = data.products.find((p) => p.slug === slug || String(p.id) === slug);
            if (foundProd) setRoute({ page: 'product', productId: foundProd.id });
          } else if (path.startsWith('/categorie/')) {
            const slug = decodeURIComponent(path.replace('/categorie/', '').trim());
            const foundCat = data.categories.find((c) => c.slug === slug || String(c.id) === slug);
            if (foundCat) setRoute({ page: 'category', categoryId: foundCat.id });
          } else if (path.startsWith('/marque/')) {
            const slug = decodeURIComponent(path.replace('/marque/', '').trim());
            const foundBrand = data.brands.find((b) => b.slug === slug || String(b.id) === slug);
            if (foundBrand) setRoute({ page: 'brand', brandId: foundBrand.id });
          } else if (path.startsWith('/page/')) {
            const slug = decodeURIComponent(path.replace('/page/', '').trim());
            const foundCms = data.cmsPages.find((c) => c.slug === slug);
            if (foundCms) setRoute({ page: 'cms', slug: foundCms.slug });
          }
          // Filtres à facettes en URL indexables (?marque=slug1,slug2&prix_max=200&stock=1&tri=price_asc)
          const qBrands = sp.get('marque');
          if (qBrands) {
            const tokens = qBrands.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
            const matchedIds = data.brands
              .filter((b) => tokens.includes((b.slug || '').toLowerCase()) || tokens.includes(String(b.id)))
              .map((b) => b.id);
            if (matchedIds.length > 0) setFacetBrandIds(matchedIds);
          }
          if (sp.get('prix_min')) setFacetMinPrice(sp.get('prix_min')!);
          if (sp.get('prix_max')) setFacetMaxPrice(sp.get('prix_max')!);
          if (sp.get('stock') === '1') setFacetInStockOnly(true);
          if (sp.get('promo') === '1') setFacetPromoOnly(true);
          const qTri = sp.get('tri');
          if (qTri === 'price_asc' || qTri === 'price_desc' || qTri === 'newest') setFacetSortBy(qTri);
        }
      } catch (e: any) {
        if (active) setError(e?.message || 'Erreur chargement vitrine.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Synchroniser le solde de points fidélité quand le client est connecté
  useEffect(() => {
    const email = (portalData?.customer?.email || '').trim().toLowerCase();
    if (!email || !email.includes('@')) {
      setAccountLoyaltyPoints(0);
      return;
    }
    fetch(`/api/storefront/loyalty/account?email=${encodeURIComponent(email)}`)
      .then((r) => r.json())
      .then((d) => {
        if (typeof d?.pointsBalance === 'number') {
          setAccountLoyaltyPoints(d.pointsBalance);
        }
      })
      .catch(() => {});
  }, [portalData?.customer?.email]);

  const refreshPublicReviews = async () => {
    try {
      const r = await fetch('/api/storefront/reviews');
      if (!r.ok) return;
      const revJson = await r.json();
      setReviewsData({
        enabled: Boolean(revJson.enabled),
        footerSectionTitle: revJson.footerSectionTitle || 'Ce que pensent nos clients vérifiés',
        requireModeration: revJson.requireModeration !== false,
        reviews: Array.isArray(revJson.reviews) ? revJson.reviews : [],
        footerReviews: Array.isArray(revJson.footerReviews) ? revJson.footerReviews : [],
        statsByProduct: revJson.statsByProduct || {},
      });
    } catch {
      // ignore transient error
    }
  };

  const handleSubmitPublicReview = async (e: React.FormEvent, productId: number) => {
    e.preventDefault();
    if (!reviewForm.authorName.trim() || reviewForm.comment.trim().length < 5) {
      notify('Veuillez indiquer votre nom et un commentaire de 5 caractères minimum.', 'error');
      return;
    }
    setReviewSubmitting(true);
    setReviewFeedback(null);
    try {
      const res = await fetch('/api/storefront/reviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productId,
          authorName: reviewForm.authorName.trim(),
          authorEmail: reviewForm.authorEmail.trim(),
          rating: reviewForm.rating,
          title: reviewForm.title.trim(),
          comment: reviewForm.comment.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Impossible d’envoyer votre évaluation.');
      setReviewFeedback(json.message || 'Merci ! Votre évaluation a bien été prise en compte.');
      notify(json.message || 'Évaluation envoyée avec succès.');
      setReviewForm({ authorName: '', authorEmail: '', rating: 5, title: '', comment: '' });
      await refreshPublicReviews();
    } catch (err: any) {
      notify(err.message || 'Erreur lors de l’envoi de votre avis.', 'error');
    } finally {
      setReviewSubmitting(false);
    }
  };

  // Remonter automatiquement en haut de page à chaque changement de produit ou de page vitrine
  useEffect(() => {
    if (route.page === 'product') {
      setActiveImageIdx(0);
    }
    const scrollTopNow = () => {
      if (typeof window === 'undefined') return;
      window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    };
    scrollTopNow();
    const rafId = window.requestAnimationFrame(scrollTopNow);
    return () => window.cancelAnimationFrame(rafId);
  }, [route]);

  // Auto-process ?unsubscribe=<token>
  useEffect(() => {
    if (route.page === 'unsubscribe' && route.token && !unsubDone) {
      fetch('/api/storefront/newsletter/unsubscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: route.token }),
      })
        .then((r) => r.json())
        .then((d) => {
          if (d.unsubscribed) {
            setUnsubDone(true);
            notify('Votre désinscription à la newsletter a bien été prise en compte.');
          }
        })
        .catch(() => {});
    }
  }, [route, unsubDone]);

  const sfConfig: StorefrontConfig = useMemo(() => {
    if (liveEditMode && draftSfConfig) {
      return draftSfConfig;
    }
    const raw = catalog?.company?.storefrontConfig || {};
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
      headerWidgets:
        Array.isArray(raw.headerWidgets) && raw.headerWidgets.length > 0
          ? raw.headerWidgets
          : DEFAULT_STOREFRONT_CONFIG.headerWidgets,
      navItems:
        Array.isArray(raw.navItems) && raw.navItems.length > 0
          ? raw.navItems
          : DEFAULT_STOREFRONT_CONFIG.navItems,
      homeSeo: {
        ...DEFAULT_STOREFRONT_CONFIG.homeSeo,
        ...(raw.homeSeo || {}),
      },
    };
  }, [catalog, liveEditMode, draftSfConfig]);

  const theme = useMemo(
    () => resolveStorefrontTheme(sfConfig),
    [sfConfig]
  );

  const ov = sfConfig.overrides || {};
  const rgpd = catalog?.company?.rgpdSettings || {};
  const contactCfg = catalog?.company?.contactConfig || {};
  const customerAuthCfg: CustomerAuthConfig = {
    requirePasswordOnStorefront: catalog?.company?.customerAuthConfig?.requirePasswordOnStorefront ?? true,
    allowGuestCheckout: catalog?.company?.customerAuthConfig?.allowGuestCheckout ?? sfConfig.allowGuestCheckout ?? true,
    allowSelfRegistration: catalog?.company?.customerAuthConfig?.allowSelfRegistration ?? sfConfig.allowAccountCreation ?? true,
    sendWelcomeEmailWithPassword: catalog?.company?.customerAuthConfig?.sendWelcomeEmailWithPassword ?? true,
    minPasswordLength: catalog?.company?.customerAuthConfig?.minPasswordLength ?? 8,
    emailVerificationMode: catalog?.company?.customerAuthConfig?.emailVerificationMode ?? 'non_blocking',
    requireEmailConfirmationField: catalog?.company?.customerAuthConfig?.requireEmailConfirmationField ?? true,
    enableEmailTypoSuggestions: catalog?.company?.customerAuthConfig?.enableEmailTypoSuggestions ?? true,
    showPasswordVisibilityToggle: catalog?.company?.customerAuthConfig?.showPasswordVisibilityToggle ?? true,
    verificationCodeExpiryMinutes: catalog?.company?.customerAuthConfig?.verificationCodeExpiryMinutes ?? 20,
    verificationRedirectTarget: catalog?.company?.customerAuthConfig?.verificationRedirectTarget ?? 'cart',
  };

  // Auto-synchronisation des coordonnées & adresses du client connecté vers le formulaire de commande (Panier)
  useEffect(() => {
    const c = portalData?.customer;
    if (!c) return;
    const sanitizePhone = (raw?: string | null) => {
      const s = String(raw || '').trim();
      return s && !s.includes('@') ? s : '';
    };
    const cleanPhone = sanitizePhone(c.phone);
    const cleanBillingPhone = sanitizePhone(c.billingAddress?.phone) || cleanPhone;
    setCheckoutMode('account');
    setCheckoutForm((prev) => ({
      ...prev,
      firstName: c.firstName || prev.firstName || '',
      lastName: c.lastName || prev.lastName || '',
      company: c.company || '',
      email: c.email || prev.email || '',
      confirmEmail: c.email || prev.confirmEmail || '',
      phone: cleanPhone,
      address1: c.address || '',
      postalCode: c.postalCode || '',
      city: c.city || '',
      countryIso: c.countryIso || 'FR',
      hasSeparateBillingAddress: Boolean(c.hasSeparateBillingAddress && c.billingAddress?.address),
      billingFirstName: c.billingAddress?.firstName || c.firstName || '',
      billingLastName: c.billingAddress?.lastName || c.lastName || '',
      billingCompany: c.billingAddress?.company || '',
      billingPhone: cleanBillingPhone,
      billingAddress1: c.billingAddress?.address || '',
      billingPostalCode: c.billingAddress?.postalCode || '',
      billingCity: c.billingAddress?.city || '',
      billingCountryIso: c.billingAddress?.countryIso || c.countryIso || 'FR',
    }));
  }, [portalData?.customer]);

  // Respect strict du réglage admin « Commande Invité » désactivée
  useEffect(() => {
    if (!customerAuthCfg.allowGuestCheckout) {
      setCheckoutMode((prev) => (prev === 'guest' ? 'account' : prev));
      setPortalAuthTab((prev) =>
        prev === 'guest_track' || prev === 'favorites' || prev === 'loyalty' ? 'login' : prev
      );
    }
  }, [customerAuthCfg.allowGuestCheckout]);

  const suggestEmailTypoCorrection = (rawEmail: string): string | null => {
    if (!customerAuthCfg.enableEmailTypoSuggestions) return null;
    const trimmed = rawEmail.trim().toLowerCase();
    const atIdx = trimmed.indexOf('@');
    if (atIdx <= 0 || atIdx === trimmed.length - 1) return null;
    const local = trimmed.slice(0, atIdx);
    const domain = trimmed.slice(atIdx + 1);
    const domainFixes: Record<string, string> = {
      'gmial.com': 'gmail.com',
      'gamil.com': 'gmail.com',
      'gmal.com': 'gmail.com',
      'gnail.com': 'gmail.com',
      'gmail.fr': 'gmail.com',
      'gmail.co': 'gmail.com',
      'gmail.con': 'gmail.com',
      'hotmal.fr': 'hotmail.fr',
      'hotmial.fr': 'hotmail.fr',
      'hotmal.com': 'hotmail.com',
      'hotmial.com': 'hotmail.com',
      'outlok.fr': 'outlook.fr',
      'outllok.fr': 'outlook.fr',
      'outlok.com': 'outlook.com',
      'yaho.fr': 'yahoo.fr',
      'yahooo.fr': 'yahoo.fr',
      'yaho.com': 'yahoo.com',
      'wanado.fr': 'wanadoo.fr',
      'oragne.fr': 'orange.fr',
      'ornage.fr': 'orange.fr',
      'orange.f': 'orange.fr',
      'free.f': 'free.fr',
      'sfr.f': 'sfr.fr',
      'laposte.ne': 'laposte.net',
      'iclod.com': 'icloud.com',
      'icoud.com': 'icloud.com',
    };
    const fixed = domainFixes[domain];
    return fixed ? `${local}@${fixed}` : null;
  };

  const handleVerifyEmailToken = async (token: string, explicitRedirect?: 'cart' | 'account') => {
    setEmailVerifBusy(true);
    try {
      const res = await fetch(`/api/storefront/auth/verify-email-link?token=${encodeURIComponent(token)}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Lien de confirmation invalide.');
      const verifiedEmail = String(json.email || '').toLowerCase().trim();
      if (verifiedEmail && json.verificationProof) {
        setEmailVerifProofByEmail((prev) => ({ ...prev, [verifiedEmail]: json.verificationProof }));
      }
      setCheckoutForm((prev) => ({
        ...prev,
        email: verifiedEmail || prev.email,
        confirmEmail: verifiedEmail || prev.confirmEmail,
        firstName: prev.firstName || json.firstName || '',
        lastName: prev.lastName || json.lastName || '',
      }));
      setRegisterForm((prev) => ({
        ...prev,
        email: verifiedEmail || prev.email,
        confirmEmail: verifiedEmail || prev.confirmEmail,
        firstName: prev.firstName || json.firstName || '',
        lastName: prev.lastName || json.lastName || '',
      }));
      setPortalEmailInput(verifiedEmail || portalEmailInput);
      setPreviewVerificationEmail(null);
      const target: 'cart' | 'account' =
        explicitRedirect || (json.redirectTarget === 'account' ? 'account' : 'cart');
      if (target === 'cart') {
        setCheckoutMode('account');
        setRoute({ page: 'cart' });
      } else {
        setRoute({ page: 'account' });
      }
      const msg =
        target === 'cart'
          ? `Adresse ${verifiedEmail} confirmée ! Vous êtes de retour sur votre panier.`
          : `Adresse ${verifiedEmail} confirmée ! Bienvenue dans votre espace client.`;
      setEmailVerifSuccessBanner({ email: verifiedEmail, message: msg });
      notify(msg);
    } catch (err: any) {
      notify(err.message || 'Impossible de valider le lien de confirmation.', 'error');
    } finally {
      setEmailVerifBusy(false);
    }
  };

  // Detect ?verify_email=<token>&redirect=<cart|account> or ?reset_password=<token> on page load
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const verifyToken = params.get('verify_email');
    const resetToken = params.get('reset_password');
    if (verifyToken) {
      const redirParam = params.get('redirect');
      const explicitRedirect = redirParam === 'account' ? 'account' : redirParam === 'cart' ? 'cart' : undefined;
      window.history.replaceState({}, '', window.location.pathname);
      void handleVerifyEmailToken(verifyToken, explicitRedirect);
      return;
    }
    const paymentReturn = params.get('payment_return');
    const providerParam = params.get('provider');
    const orderParam = params.get('order');
    if (
      (paymentReturn === 'success' || paymentReturn === 'cancel') &&
      (providerParam === 'pay_stripe' || providerParam === 'pay_paypal' || providerParam === 'pay_mollie') &&
      orderParam
    ) {
      const sessionId = params.get('session_id') || undefined;
      const paypalToken = params.get('token') || undefined;
      window.history.replaceState({}, '', window.location.pathname);
      setRoute({ page: 'cart' });
      void (async () => {
        try {
          const res = await fetch('/api/storefront/payments/verify-return', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              provider: providerParam,
              orderRef: orderParam,
              sessionId,
              paypalToken,
              outcome: paymentReturn,
            }),
          });
          const json = await res.json();
          if (!res.ok) throw new Error(json.error || 'Vérification du paiement impossible.');
          if (json.verified || json.paymentStatus === 'paye') {
            setPendingPartnerPayment(null);
            setOrderConfirmation({
              reference: json.reference,
              totalTtc: json.totalTtc,
              discountTtc: 0,
              email: '',
              paymentMethodName: json.paymentMethodName,
              paymentStatus: 'paye',
            });
            notify(json.message || `Paiement confirmé pour la commande ${json.reference} !`);
          } else {
            notify(json.message || 'Le paiement n’a pas encore été validé.', paymentReturn === 'cancel' ? 'error' : 'success');
          }
        } catch (err: any) {
          notify(err.message || 'Erreur lors de la vérification du paiement.', 'error');
        }
      })();
      return;
    }
    if (resetToken) {
      window.history.replaceState({}, '', window.location.pathname);
      setForgotPwdToken(resetToken);
      setForgotPwdSent(true);
      setForgotPwdOpen(true);
      setPortalAuthTab('login');
      setRoute({ page: 'account' });
      notify('Choisissez maintenant votre nouveau mot de passe.');
      return;
    }

    // [P2-4] Restauration d'un panier abandonné via ?recoverCart=<token>
    const recoverToken = params.get('recoverCart');
    if (recoverToken) {
      params.delete('recoverCart');
      const nextSearch = params.toString();
      window.history.replaceState({}, '', `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}`);
      void (async () => {
        try {
          const res = await fetch(`/api/storefront/abandoned-cart/recover/${encodeURIComponent(recoverToken)}`);
          const json = await res.json();
          if (!res.ok) throw new Error(json.error || 'Panier introuvable.');
          if (Array.isArray(json.items) && json.items.length > 0) {
            setCart(
              json.items.map((item: any) => ({
                productId: Number(item.productId),
                variantId: item.variantId ? Number(item.variantId) : null,
                quantity: Math.max(1, Number(item.quantity) || 1),
              }))
            );
            if (json.email) {
              setCheckoutForm((prev) => ({
                ...prev,
                email: prev.email || String(json.email),
                confirmEmail: prev.confirmEmail || String(json.email),
              }));
            }
            if (json.promoCode) {
              setPromoCodeInput(String(json.promoCode));
            }
            setRoute({ page: 'cart' });
            notify(
              json.promoCode
                ? `Votre panier a été restauré ! Le code promo ${json.promoCode} est pré-rempli.`
                : 'Votre panier a été restauré ! Vous pouvez finaliser votre commande.'
            );
          } else {
            notify('Les articles de ce panier ne sont plus disponibles.', 'error');
          }
        } catch (err: any) {
          notify(err?.message || 'Ce lien de récupération de panier a expiré.', 'error');
        }
      })();
    }
  }, []);

  const handleRequestPasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    const emailNorm = forgotPwdEmail.trim().toLowerCase();
    if (!emailNorm || !emailNorm.includes('@')) {
      notify('Veuillez saisir une adresse email valide.', 'error');
      return;
    }
    setForgotPwdBusy(true);
    try {
      const res = await fetch('/api/storefront/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: emailNorm }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Envoi impossible.');
      setForgotPwdSent(true);
      setForgotPwdToken('');
      setForgotPwdCode('');
      setForgotPwdPreviewEmail(json.previewEmail || null);
      notify(json.message || 'Un code de réinitialisation vous a été envoyé.');
    } catch (err: any) {
      notify(err.message || 'Erreur lors de la demande.', 'error');
    } finally {
      setForgotPwdBusy(false);
    }
  };

  const handleSubmitPasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    const minLen = customerAuthCfg.minPasswordLength || 8;
    if (forgotPwdNewPassword.trim().length < minLen) {
      notify(`Votre nouveau mot de passe doit contenir au moins ${minLen} caractères.`, 'error');
      return;
    }
    if (forgotPwdNewPassword !== forgotPwdConfirmPassword) {
      notify('Les deux mots de passe saisis ne correspondent pas.', 'error');
      return;
    }
    setForgotPwdBusy(true);
    try {
      const res = await fetch('/api/storefront/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: forgotPwdToken ? undefined : forgotPwdEmail.trim().toLowerCase(),
          code: forgotPwdToken ? undefined : forgotPwdCode.replace(/\D/g, '').slice(0, 6),
          token: forgotPwdToken || undefined,
          newPassword: forgotPwdNewPassword.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Réinitialisation impossible.');
      const resetEmail = json.email || forgotPwdEmail.trim().toLowerCase();
      setPortalEmailInput(resetEmail);
      setPortalPasswordInput(forgotPwdNewPassword.trim());
      setForgotPwdOpen(false);
      setForgotPwdSent(false);
      setForgotPwdCode('');
      setForgotPwdToken('');
      setForgotPwdPreviewEmail(null);
      setForgotPwdNewPassword('');
      setForgotPwdConfirmPassword('');
      notify('Mot de passe mis à jour avec succès ! Connexion en cours...');
      await loadCustomerPortal(resetEmail, forgotPwdNewPassword.trim());
    } catch (err: any) {
      notify(err.message || 'Erreur lors de la réinitialisation.', 'error');
    } finally {
      setForgotPwdBusy(false);
    }
  };

  const handleGuestOrderLookup = async (e?: React.FormEvent, overrideRef?: string, overrideEmail?: string) => {
    if (e) e.preventDefault();
    const refToUse = (overrideRef !== undefined ? overrideRef : guestTrackRef).trim();
    const emailToUse = (overrideEmail !== undefined ? overrideEmail : guestTrackEmail).trim();
    if (!refToUse || !emailToUse) {
      notify('Veuillez renseigner votre numéro de commande et votre email.', 'error');
      return;
    }
    setGuestTrackBusy(true);
    try {
      const res = await fetch('/api/storefront/guest-order-lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reference: refToUse, email: emailToUse }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Commande introuvable.');
      setGuestTrackResult(json);
      setGuestUpgradePassword('');
    } catch (err: any) {
      setGuestTrackResult(null);
      notify(err.message || 'Aucune commande trouvée.', 'error');
    } finally {
      setGuestTrackBusy(false);
    }
  };

  const handleGuestUpgradeAccount = async (upgradeToken: string, email: string) => {
    const minLen = customerAuthCfg.minPasswordLength || 8;
    const pwd = guestUpgradePassword.trim();
    if (pwd.length < minLen) {
      notify(`Veuillez choisir un mot de passe d’au moins ${minLen} caractères.`, 'error');
      return;
    }
    setGuestUpgradeBusy(true);
    try {
      const res = await fetch('/api/storefront/auth/guest-upgrade-account', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ guestUpgradeToken: upgradeToken, password: pwd }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Impossible de créer votre compte.');
      setGuestUpgradePassword('');
      setPortalEmailInput(email);
      setPortalPasswordInput(pwd);
      setOrderConfirmation((prev) => (prev ? { ...prev, isGuest: false, guestUpgradeToken: null } : null));
      setGuestTrackResult((prev) =>
        prev
          ? {
              ...prev,
              customerSummary: { ...prev.customerSummary, hasPassword: true },
              guestUpgradeToken: null,
            }
          : null
      );
      notify('Votre compte client est créé ! Connexion à votre espace...');
      setRoute({ page: 'account' });
      await loadCustomerPortal(email, pwd);
    } catch (err: any) {
      notify(err.message || 'Erreur lors de la création du compte.', 'error');
    } finally {
      setGuestUpgradeBusy(false);
    }
  };

  const handleRequestEmailVerification = async (
    email: string,
    firstName: string,
    lastName: string,
    redirectTarget: 'cart' | 'account'
  ) => {
    const emailNorm = email.trim().toLowerCase();
    if (!emailNorm || !emailNorm.includes('@')) {
      notify('Veuillez d’abord saisir une adresse email valide.', 'error');
      return;
    }
    setEmailVerifBusy(true);
    try {
      const res = await fetch('/api/storefront/auth/request-email-verification', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: emailNorm, firstName, lastName, redirectTarget }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Envoi impossible.');
      setEmailVerifSentFor(emailNorm);
      setEmailVerifCodeInput('');
      if (json.previewEmail) {
        setPreviewVerificationEmail(json.previewEmail);
      }
      notify(
        customerAuthCfg.emailVerificationMode === 'otp_blocking'
          ? `Code à 6 chiffres envoyé à ${emailNorm}.`
          : `Lien de confirmation envoyé à ${emailNorm}.`
      );
    } catch (err: any) {
      notify(err.message || 'Erreur lors de l’envoi.', 'error');
    } finally {
      setEmailVerifBusy(false);
    }
  };

  const handleVerifyEmailCode = async (email: string) => {
    const emailNorm = email.trim().toLowerCase();
    const cleanCode = emailVerifCodeInput.replace(/\D/g, '').slice(0, 6);
    if (cleanCode.length !== 6) {
      notify('Veuillez saisir le code complet à 6 chiffres.', 'error');
      return;
    }
    setEmailVerifBusy(true);
    try {
      const res = await fetch('/api/storefront/auth/verify-email-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: emailNorm, code: cleanCode }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Code incorrect.');
      if (json.verificationProof) {
        setEmailVerifProofByEmail((prev) => ({ ...prev, [emailNorm]: json.verificationProof }));
      }
      setPreviewVerificationEmail(null);
      setEmailVerifCodeInput('');
      setEmailVerifSuccessBanner({
        email: emailNorm,
        message: `Adresse ${emailNorm} vérifiée ! Vous pouvez finaliser votre commande.`,
      });
      notify('Adresse email vérifiée avec succès !');
    } catch (err: any) {
      notify(err.message || 'Code de vérification invalide.', 'error');
    } finally {
      setEmailVerifBusy(false);
    }
  };

  const handleCheckEmailLinkStatus = async (email: string) => {
    const emailNorm = email.trim().toLowerCase();
    if (!emailNorm) return;
    setEmailVerifBusy(true);
    try {
      const res = await fetch('/api/storefront/auth/check-email-status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: emailNorm }),
      });
      const json = await res.json();
      if (json.verified && json.verificationProof) {
        setEmailVerifProofByEmail((prev) => ({ ...prev, [emailNorm]: json.verificationProof }));
        setPreviewVerificationEmail(null);
        notify('Votre adresse email est confirmée !');
      } else {
        notify('Email non encore confirmé. Cliquez sur le lien reçu par email.', 'error');
      }
    } catch {
      notify('Impossible de vérifier le statut pour le moment.', 'error');
    } finally {
      setEmailVerifBusy(false);
    }
  };

  const renderPreviewEmailInboxCard = (
    preview: NonNullable<typeof previewVerificationEmail>,
    explicitRedirect: 'cart' | 'account'
  ) => (
    <div className="rounded-lg border-2 border-indigo-300 bg-indigo-50/70 p-3 space-y-2.5 text-left text-xs">
      <div className="flex items-center justify-between gap-2">
        <span className="font-bold text-indigo-950 flex items-center gap-1.5">
          <Mail className="w-3.5 h-3.5 text-indigo-700" />
          <span>Aperçu de l’email envoyé (mode démonstration sans SMTP)</span>
        </span>
        <button
          type="button"
          onClick={() => setPreviewVerificationEmail(null)}
          className="text-indigo-700 hover:text-indigo-900 cursor-pointer"
          title="Fermer l’aperçu"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
      <div className="rounded border border-indigo-200 bg-white p-3 space-y-2 text-[11px] text-slate-700">
        <div className="font-bold text-slate-900">Objet : {preview.subject}</div>
        <div className="whitespace-pre-line leading-relaxed">{preview.body}</div>
        <div className="pt-1 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-slate-100 font-mono font-extrabold text-slate-900 text-xs">
            Code : {preview.code}
          </span>
          <button
            type="button"
            disabled={emailVerifBusy}
            onClick={() => void handleVerifyEmailToken(preview.verificationToken, explicitRedirect)}
            className="px-3 py-1.5 rounded bg-indigo-700 hover:bg-indigo-800 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
          >
            {preview.buttonLabel}
          </button>
        </div>
      </div>
    </div>
  );

  const renderInlineEmailVerificationBox = (
    email: string,
    firstName: string,
    lastName: string,
    redirectTarget: 'cart' | 'account'
  ) => {
    const emailNorm = email.trim().toLowerCase();
    const mode = customerAuthCfg.emailVerificationMode || 'non_blocking';
    const isVerified = Boolean(emailNorm && emailVerifProofByEmail[emailNorm]);

    if (mode === 'non_blocking') {
      return (
        <div className="col-span-2 p-2.5 rounded-md bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-900 flex items-start gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          <span>
            <strong>Création de compte rapide sans blocage :</strong> vous validez votre commande immédiatement et recevez un email de confirmation pour sécuriser votre adresse et vos suivis de colis.
          </span>
        </div>
      );
    }

    if (isVerified) {
      return (
        <div className="col-span-2 p-2.5 rounded-md bg-emerald-50 border border-emerald-300 text-xs text-emerald-900 flex items-center justify-between gap-2">
          <span className="font-bold flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>Adresse email vérifiée ({emailNorm})</span>
          </span>
          <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-emerald-200 text-emerald-900">
            Validé
          </span>
        </div>
      );
    }

    return (
      <div className="col-span-2 p-3 rounded-lg border border-blue-200 bg-blue-50/70 space-y-2.5 text-xs">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="font-bold text-blue-950 flex items-center gap-1.5">
              <Mail className="w-3.5 h-3.5 text-blue-700" />
              <span>
                {mode === 'otp_blocking'
                  ? 'Vérification rapide par code à 6 chiffres (sans quitter votre panier)'
                  : 'Confirmation de votre adresse email requise avant validation'}
              </span>
            </div>
            <p className="text-[11px] text-blue-900/80 mt-0.5">
              {mode === 'otp_blocking'
                ? 'Recevez un code à 6 chiffres par email et saisissez-le ici pour confirmer votre adresse sans faute de frappe.'
                : 'Cliquez sur le bouton ci-dessous puis sur le lien reçu par email : vous reviendrez automatiquement sur votre panier conservé.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={emailVerifBusy || !emailNorm.includes('@')}
            onClick={() => void handleRequestEmailVerification(emailNorm, firstName, lastName, redirectTarget)}
            className="px-3 py-1.5 rounded bg-blue-700 hover:bg-blue-800 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
          >
            {emailVerifBusy
              ? 'Envoi...'
              : emailVerifSentFor === emailNorm
                ? mode === 'otp_blocking'
                  ? 'Renvoyer un code à 6 chiffres'
                  : 'Renvoyer le lien par email'
                : mode === 'otp_blocking'
                  ? 'Recevoir mon code à 6 chiffres'
                  : 'Envoyer le lien de confirmation'}
          </button>

          {mode === 'link_blocking' && emailVerifSentFor === emailNorm && (
            <button
              type="button"
              disabled={emailVerifBusy}
              onClick={() => void handleCheckEmailLinkStatus(emailNorm)}
              className="px-3 py-1.5 rounded border border-blue-400 bg-white hover:bg-blue-50 text-blue-900 text-[11px] font-bold cursor-pointer"
            >
              J’ai cliqué sur le lien (vérifier)
            </button>
          )}
        </div>

        {mode === 'otp_blocking' && emailVerifSentFor === emailNorm && (
          <div className="flex items-center gap-2 pt-1">
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={emailVerifCodeInput}
              onChange={(e) => setEmailVerifCodeInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="Code à 6 chiffres"
              className="w-40 px-3 py-1.5 border border-blue-300 rounded bg-white text-slate-900 font-mono text-sm tracking-widest text-center"
            />
            <button
              type="button"
              disabled={emailVerifBusy || emailVerifCodeInput.length !== 6}
              onClick={() => void handleVerifyEmailCode(emailNorm)}
              className="px-3.5 py-1.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              Valider le code
            </button>
          </div>
        )}

        {previewVerificationEmail && previewVerificationEmail.to === emailNorm &&
          renderPreviewEmailInboxCard(previewVerificationEmail, redirectTarget)}
      </div>
    );
  };

  const openLiveEditor = () => {
    setDraftSfConfig(JSON.parse(JSON.stringify(sfConfig)));
    if (route.page === 'product') setLiveEditTab('product');
    else if (route.page === 'home') setLiveEditTab('home');
    else setLiveEditTab('header');
    setLiveEditMode(true);
  };

  const saveLiveLayout = async () => {
    if (!draftSfConfig) return;
    setSavingLiveLayout(true);
    try {
      await apiFetch('/api/storefront-admin/layout', {
        method: 'PUT',
        body: JSON.stringify({ storefrontConfig: draftSfConfig }),
      });
      setCatalog((prev) =>
        prev && prev.company
          ? { ...prev, company: { ...prev.company, storefrontConfig: draftSfConfig } }
          : prev
      );
      setLiveEditMode(false);
      setDraftSfConfig(null);
      notify('Mise en page vitrine enregistrée et synchronisée avec le Back-Office.');
      if (onAdminLayoutSaved) await onAdminLayoutSaved();
    } catch (err: any) {
      notify(err.message || 'Erreur lors de la sauvegarde de la mise en page.', 'error');
    } finally {
      setSavingLiveLayout(false);
    }
  };

  const reorderArray = <T,>(arr: T[], from: number, to: number): T[] => {
    if (from === to || from < 0 || to < 0 || from >= arr.length || to >= arr.length) return arr;
    const copy = [...arr];
    const [item] = copy.splice(from, 1);
    copy.splice(to, 0, item);
    return copy;
  };

  // SEO complet : document.title, Canonical dynamique, OpenGraph, Twitter, URLs Facettes indexables & JSON-LD Schema.org
  useEffect(() => {
    if (!catalog) return;
    const brand = catalog.company?.tradeName || catalog.company?.companyName || 'Boutique';
    const siteOrigin = window.location.origin;
    let canonicalPath = '/';
    let pageTitle = sfConfig.homeSeo.metaTitle || brand;
    let pageDesc = sfConfig.homeSeo.metaDescription || `${brand} — Boutique en ligne professionnelle.`;
    let ogImage = catalog.company?.storefrontLogoUrl || catalog.company?.logoUrl || '';
    let ogType = 'website';

    const graph: Record<string, any>[] = [
      {
        '@type': 'Organization',
        name: brand,
        url: siteOrigin,
        ...(catalog.company?.email ? { email: catalog.company.email } : {}),
        ...(catalog.company?.phone ? { telephone: catalog.company.phone } : {}),
        ...(ogImage ? { logo: ogImage } : {}),
      },
      {
        '@type': 'WebSite',
        name: brand,
        url: siteOrigin,
        potentialAction: {
          '@type': 'SearchAction',
          target: `${siteOrigin}/?q={search_term_string}`,
          'query-input': 'required name=search_term_string',
        },
      },
    ];

    if (route.page === 'home') {
      canonicalPath = '/';
      pageTitle = sfConfig.homeSeo.metaTitle || brand;
      pageDesc = sfConfig.homeSeo.metaDescription || pageDesc;
    } else if (route.page === 'category') {
      const cat = route.categoryId ? catalog.categories.find((c) => c.id === route.categoryId) : null;
      const facetParams = new URLSearchParams();
      if (facetBrandIds.length > 0) {
        const bSlugs = facetBrandIds
          .map((bid) => catalog.brands.find((b) => b.id === bid)?.slug || String(bid))
          .filter(Boolean);
        if (bSlugs.length > 0) facetParams.set('marque', bSlugs.join(','));
      }
      if (facetMinPrice) facetParams.set('prix_min', facetMinPrice);
      if (facetMaxPrice) facetParams.set('prix_max', facetMaxPrice);
      if (facetInStockOnly) facetParams.set('stock', '1');
      if (facetPromoOnly) facetParams.set('promo', '1');
      if (facetSortBy !== 'default') facetParams.set('tri', facetSortBy);
      const qSuffix = facetParams.toString() ? `?${facetParams.toString()}` : '';
      if (cat) {
        canonicalPath = `/categorie/${cat.slug || cat.id}${qSuffix}`;
        pageTitle = (cat as any).metaTitle || `${cat.name} — ${brand}`;
        pageDesc = (cat as any).metaDescription || cat.description || pageDesc;
        graph.push({
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Accueil', item: `${siteOrigin}/` },
            { '@type': 'ListItem', position: 2, name: cat.name, item: `${siteOrigin}/categorie/${cat.slug || cat.id}` },
          ],
        });
      } else {
        canonicalPath = `/catalogue${qSuffix}`;
        pageTitle = `Catalogue produits — ${brand}`;
      }
    } else if (route.page === 'brand') {
      const br = catalog.brands.find((b) => b.id === route.brandId);
      if (br) {
        canonicalPath = `/marque/${br.slug || br.id}`;
        pageTitle = `${br.name} — Tous les produits de la marque | ${brand}`;
        pageDesc = br.description || `Découvrez toute notre sélection officielle ${br.name} sur ${brand}. Livraison rapide et garantie incluse.`;
        if (br.logoUrl) ogImage = br.logoUrl;
        const brandProds = catalog.products.filter((p) => p.brandId === br.id).slice(0, 12);
        graph.push({
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Accueil', item: `${siteOrigin}/` },
            { '@type': 'ListItem', position: 2, name: br.name, item: `${siteOrigin}${canonicalPath}` },
          ],
        });
        graph.push({
          '@type': 'ItemList',
          name: `Produits ${br.name}`,
          numberOfItems: brandProds.length,
          itemListElement: brandProds.map((p, idx) => ({
            '@type': 'ListItem',
            position: idx + 1,
            name: p.name,
            url: `${siteOrigin}/produit/${p.slug || p.id}`,
          })),
        });
      }
    } else if (route.page === 'facet') {
      const seoPages = sfConfig.menusFiltersConfig?.seoFacetPages || [];
      const fp = seoPages.find((x) => x.slug === route.slug);
      canonicalPath = `/selection/${route.slug}`;
      pageTitle = fp?.metaTitle || `${fp?.title || route.slug} — ${brand}`;
      pageDesc = fp?.metaDescription || fp?.introText || `Sélection filtrée ${fp?.title || route.slug} sur ${brand}.`;
      graph.push({
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Accueil', item: `${siteOrigin}/` },
          { '@type': 'ListItem', position: 2, name: fp?.title || route.slug, item: `${siteOrigin}${canonicalPath}` },
        ],
      });
    } else if (route.page === 'product') {
      const p = catalog.products.find((x) => x.id === route.productId);
      if (p) {
        canonicalPath = `/produit/${p.slug || p.id}`;
        ogType = 'product';
        pageTitle = p.translations?.[lang]?.metaTitle || p.metaTitle || `${p.name} — ${brand}`;
        pageDesc =
          p.translations?.[lang]?.metaDescription ||
          p.metaDescription ||
          p.shortDescription ||
          pageDesc;
        const pBrand = catalog.brands.find((b) => b.id === p.brandId);
        const pCat = catalog.categories.find((c) => c.id === p.categoryId);
        const stats = reviewsData.statsByProduct[p.id];
        const inStock = p.internalStock > 0 || p.virtualStock > 0;
        if (p.images[0]?.url) ogImage = p.images[0].url;
        graph.push({
          '@type': 'Product',
          name: p.translations?.[lang]?.name || p.name,
          sku: p.sku,
          ...(p.ean13 ? { gtin13: p.ean13 } : {}),
          description: pageDesc,
          image: p.images.map((im) => im.url).filter(Boolean),
          ...(pBrand ? { brand: { '@type': 'Brand', name: pBrand.name } } : {}),
          offers: {
            '@type': 'Offer',
            price: p.salePriceTtc.toFixed(2),
            priceCurrency: selectedCurrencyIso || catalog.company?.currency || 'EUR',
            availability: inStock
              ? 'https://schema.org/InStock'
              : 'https://schema.org/OutOfStock',
            url: `${siteOrigin}${canonicalPath}`,
          },
          ...(stats && stats.count > 0
            ? {
                aggregateRating: {
                  '@type': 'AggregateRating',
                  ratingValue: stats.avg.toFixed(1),
                  reviewCount: stats.count,
                },
              }
            : {}),
        });
        graph.push({
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Accueil', item: `${siteOrigin}/` },
            ...(pCat
              ? [{ '@type': 'ListItem', position: 2, name: pCat.name, item: `${siteOrigin}/categorie/${pCat.slug || pCat.id}` }]
              : []),
            {
              '@type': 'ListItem',
              position: pCat ? 3 : 2,
              name: p.name,
              item: `${siteOrigin}${canonicalPath}`,
            },
          ],
        });
      }
    } else if (route.page === 'cms') {
      const pg = catalog.cmsPages.find((c) => c.slug === route.slug);
      canonicalPath = `/page/${route.slug}`;
      if (pg) {
        pageTitle = pg.metaTitle || `${pg.title} — ${brand}`;
        pageDesc = pg.metaDescription || pageDesc;
      }
    } else if (route.page === 'promotions') {
      canonicalPath = '/promotions';
      pageTitle = `Promotions & Offres spéciales — ${brand}`;
    } else if (route.page === 'tracking') {
      canonicalPath = '/suivi-colis';
      pageTitle = `Suivi de colis en temps réel — ${brand}`;
      pageDesc = `Suivez votre livraison et l'acheminement de votre commande ${brand} en temps réel.`;
    } else if (route.page === 'compare') {
      const compSeo = (sfConfig.menusFiltersConfig as any)?.comparatorSeo;
      canonicalPath = '/comparateur';
      pageTitle = compSeo?.metaTitle || `Comparateur produits — ${brand}`;
      pageDesc =
        compSeo?.metaDescription ||
        `Comparez les caractéristiques techniques, prix, stocks et avis clients côte à côte sur ${brand}.`;
    } else if (route.page === 'gift_cards') {
      canonicalPath = '/cartes-cadeaux';
      pageTitle = `e-Cartes Cadeaux & Fidélité — ${brand}`;
      pageDesc = `Offrez une carte cadeau électronique valable sur toute la boutique ${brand}.`;
    } else if (route.page === 'contact') {
      canonicalPath = '/contact';
      pageTitle = `Contact Client & SAV — ${brand}`;
    } else if (route.page === 'cart') {
      canonicalPath = '/panier';
      pageTitle = `Mon Panier — ${brand}`;
    } else if (route.page === 'account') {
      canonicalPath = '/mon-compte';
      pageTitle = `Mon Compte Client — ${brand}`;
    }

    const canonicalFullUrl = `${siteOrigin}${canonicalPath}`;
    document.title = pageTitle;

    // Synchronisation d'URL dynamique dans la barre d'adresse du navigateur (Vitrine)
    if (
      sfConfig.menusFiltersConfig?.seoFacetUrlsEnabled !== false &&
      typeof window !== 'undefined' &&
      route.page !== 'unsubscribe'
    ) {
      try {
        const targetBrowserUrl =
          route.page === 'home'
            ? '/?view=store'
            : canonicalPath;
        const curFull = window.location.pathname + window.location.search;
        if (curFull !== targetBrowserUrl) {
          window.history.pushState({ storefrontRoute: route }, '', targetBrowserUrl);
        }
      } catch {
        // ignore history error in restricted iframe
      }
    }

    const setMeta = (selector: string, attr: 'name' | 'property', key: string, content: string) => {
      let el = document.head.querySelector(selector) as HTMLMetaElement | null;
      if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attr, key);
        document.head.appendChild(el);
      }
      el.setAttribute('content', content);
    };
    setMeta('meta[name="description"]', 'name', 'description', pageDesc);
    setMeta('meta[property="og:type"]', 'property', 'og:type', ogType);
    setMeta('meta[property="og:url"]', 'property', 'og:url', canonicalFullUrl);
    setMeta('meta[property="og:title"]', 'property', 'og:title', pageTitle);
    setMeta('meta[property="og:description"]', 'property', 'og:description', pageDesc);
    if (ogImage) setMeta('meta[property="og:image"]', 'property', 'og:image', ogImage);
    setMeta('meta[name="twitter:card"]', 'name', 'twitter:card', ogImage ? 'summary_large_image' : 'summary');
    setMeta('meta[name="twitter:title"]', 'name', 'twitter:title', pageTitle);
    setMeta('meta[name="twitter:description"]', 'name', 'twitter:description', pageDesc);

    if (sfConfig.menusFiltersConfig?.seoFacetAutoCanonical !== false) {
      let canonLink = document.head.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
      if (!canonLink) {
        canonLink = document.createElement('link');
        canonLink.rel = 'canonical';
        document.head.appendChild(canonLink);
      }
      canonLink.href = canonicalFullUrl;
    }

    let ldScript = document.getElementById('storefront-jsonld') as HTMLScriptElement | null;
    if (!ldScript) {
      ldScript = document.createElement('script');
      ldScript.id = 'storefront-jsonld';
      ldScript.type = 'application/ld+json';
      document.head.appendChild(ldScript);
    }
    ldScript.textContent = JSON.stringify({ '@context': 'https://schema.org', '@graph': graph });

    return () => {
      const existing = document.getElementById('storefront-jsonld');
      if (existing) existing.remove();
    };
  }, [
    route,
    catalog,
    lang,
    sfConfig,
    reviewsData.statsByProduct,
    selectedCurrencyIso,
    facetBrandIds,
    facetMinPrice,
    facetMaxPrice,
    facetInStockOnly,
    facetPromoOnly,
    facetSortBy,
    isAdminMode,
  ]);

  const getLocalizedProduct = (p: StorefrontProduct) => {
    const tr = p.translations?.[lang];
    return {
      name: tr?.name || p.name,
      shortDescription: tr?.shortDescription || p.shortDescription,
      description: tr?.description || p.description,
    };
  };

  const getAutoPromoForProduct = (p: StorefrontProduct): Promotion | null => {
    if (!catalog) return null;
    const now = Date.now();
    return (
      catalog.promotions.find((pr) => {
        if (!pr.isActive || pr.code) return false;
        if (pr.startDate && new Date(pr.startDate).getTime() > now) return false;
        if (pr.endDate && new Date(pr.endDate).getTime() < now) return false;
        if (pr.scopeType === 'all') return true;
        if (pr.scopeType === 'products') return pr.productIds.includes(p.id);
        if (pr.scopeType === 'categories') {
          return Boolean(
            (p.categoryId && pr.categoryIds.includes(p.categoryId)) ||
              (p.subCategoryId && pr.categoryIds.includes(p.subCategoryId)) ||
              (p.defaultCategoryId && pr.categoryIds.includes(p.defaultCategoryId)) ||
              (p.categoryIds || []).some((cid) => pr.categoryIds.includes(cid))
          );
        }
        return false;
      }) || null
    );
  };

  const computeDiscountedTtc = (priceTtc: number, promo: Promotion | null): number => {
    if (!promo) return priceTtc;
    if (promo.discountType === 'percentage') {
      return Number(Math.max(0, priceTtc * (1 - promo.discountValue / 100)).toFixed(2));
    }
    return Number(Math.max(0, priceTtc - promo.discountValue).toFixed(2));
  };

  const getStockBadge = (p: StorefrontProduct) => {
    if (!catalog) return null;
    let state = 'out_of_stock';
    if (p.internalStock > p.lowStockThreshold) state = 'in_stock_internal';
    else if (p.internalStock > 0) state = 'low_stock';
    else if (p.virtualStock > 0) state = 'supplier_virtual';
    return catalog.deliveryBadges.find((b) => b.stockState === state) || null;
  };

  const addToCart = (productId: number, variantId: number | null = null, qty = 1) => {
    setCart((prev) => {
      const idx = prev.findIndex((x) => x.productId === productId && x.variantId === variantId);
      if (idx >= 0) {
        return prev.map((x, i) => (i === idx ? { ...x, quantity: x.quantity + qty } : x));
      }
      return [...prev, { productId, variantId, quantity: qty }];
    });
    notify('Produit ajouté au panier.');
  };

  const updateCartQty = (productId: number, variantId: number | null, qty: number) => {
    if (qty <= 0) {
      setCart((prev) => prev.filter((x) => !(x.productId === productId && x.variantId === variantId)));
    } else {
      setCart((prev) =>
        prev.map((x) => (x.productId === productId && x.variantId === variantId ? { ...x, quantity: qty } : x))
      );
    }
  };

  const cartCount = cart.reduce((sum, i) => sum + i.quantity, 0);

  const cartDetailed = useMemo(() => {
    if (!catalog) {
      return {
        lines: [],
        subtotalTtc: 0,
        originalTotalTtc: 0,
        couponDiscountTtc: 0,
        referralDiscountTtc: 0,
        loyaltyDiscountTtc: 0,
        giftCardDiscountTtc: 0,
        shippingTtc: 0,
        grandTotalTtc: 0,
      };
    }
    const lines = cart
      .map((item) => {
        const prod = catalog.products.find((p) => p.id === item.productId);
        if (!prod) return null;
        const variant = item.variantId ? prod.variants.find((v) => v.id === item.variantId) || null : null;
        const originalUnitTtc = variant ? variant.salePriceTtc : prod.salePriceTtc;
        const promo = getAutoPromoForProduct(prod);
        const finalUnitTtc = computeDiscountedTtc(originalUnitTtc, promo);
        return {
          ...item,
          prod,
          variant,
          promo,
          originalUnitTtc,
          finalUnitTtc,
          lineTotalTtc: Number((finalUnitTtc * item.quantity).toFixed(2)),
        };
      })
      .filter(Boolean) as {
      productId: number;
      variantId: number | null;
      quantity: number;
      prod: StorefrontProduct;
      variant: StorefrontProduct['variants'][0] | null;
      promo: Promotion | null;
      originalUnitTtc: number;
      finalUnitTtc: number;
      lineTotalTtc: number;
    }[];

    const subtotalTtc = Number(lines.reduce((s, l) => s + l.lineTotalTtc, 0).toFixed(2));
    const originalTotalTtc = Number(lines.reduce((s, l) => s + l.originalUnitTtc * l.quantity, 0).toFixed(2));

    let couponDiscountTtc = 0;
    if (appliedCoupon && subtotalTtc >= appliedCoupon.minOrderTtc) {
      couponDiscountTtc =
        appliedCoupon.discountType === 'percentage'
          ? Number((subtotalTtc * (appliedCoupon.discountValue / 100)).toFixed(2))
          : Math.min(subtotalTtc, appliedCoupon.discountValue);
    }

    let shippingTtc = 0;
    const carrier = catalog.carriers.find((c) => c.id === selectedCarrierId);
    if (carrier && lines.length > 0) {
      if (carrier.freeShippingThreshold > 0 && subtotalTtc >= carrier.freeShippingThreshold) {
        shippingTtc = 0;
      } else {
        const baseHt = (carrier.ranges?.[0]?.priceHt ?? 5.9) + carrier.handlingFeeHt;
        shippingTtc = Number((baseHt * 1.2).toFixed(2));
      }
    }

    const loyaltyVal = Number(catalog.loyaltyConfig?.pointValueEur ?? 0.05);
    const maxRedeemPct = Number(catalog.loyaltyConfig?.maxRedeemPercent ?? 50);
    const afterCoupon = Math.max(0, subtotalTtc - couponDiscountTtc);
    const referralDiscountTtc = appliedReferral ? Math.min(afterCoupon, appliedReferral.discountEur) : 0;
    const loyaltyDiscountTtc =
      redeemPointsInput > 0
        ? Math.min(
            Number((afterCoupon * (maxRedeemPct / 100)).toFixed(2)),
            Number((redeemPointsInput * loyaltyVal).toFixed(2))
          )
        : 0;
    const beforeGiftCard = Math.max(0, subtotalTtc - couponDiscountTtc - referralDiscountTtc - loyaltyDiscountTtc + shippingTtc);
    const giftCardDiscountTtc = appliedGiftCard
      ? Number(Math.min(beforeGiftCard, appliedGiftCard.remainingBalanceEur).toFixed(2))
      : 0;
    const grandTotalTtc = Number(Math.max(0, beforeGiftCard - giftCardDiscountTtc).toFixed(2));
    return {
      lines,
      subtotalTtc,
      originalTotalTtc,
      couponDiscountTtc,
      referralDiscountTtc,
      loyaltyDiscountTtc,
      giftCardDiscountTtc,
      shippingTtc,
      grandTotalTtc,
    };
  }, [cart, catalog, appliedCoupon, appliedGiftCard, appliedReferral, redeemPointsInput, selectedCarrierId]);

  const comparableProducts: ComparableProduct[] = useMemo(() => {
    if (!catalog) return [];
    return compareIds
      .map((id) => catalog.products.find((p) => p.id === id))
      .filter((p): p is StorefrontProduct => Boolean(p))
      .map((p) => {
        const promo = getAutoPromoForProduct(p);
        const promoPrice = promo ? computeDiscountedTtc(p.salePriceTtc, promo) : undefined;
        const cover = p.images.find((i) => i.isCover) || p.images[0];
        const stats = reviewsData.statsByProduct[p.id];
        return {
          id: p.id,
          sku: p.sku,
          ean13: p.ean13,
          name: getLocalizedProduct(p).name,
          slug: p.slug,
          shortDescription: getLocalizedProduct(p).shortDescription,
          brandName: catalog.brands.find((b) => b.id === p.brandId)?.name,
          categoryName: catalog.categories.find((c) => c.id === p.categoryId)?.name,
          salePriceTtc: p.salePriceTtc,
          promoPriceTtc: promoPrice && promoPrice < p.salePriceTtc ? promoPrice : undefined,
          stockQty: (p.internalStock || 0) + (p.virtualStock || 0),
          weightKg: p.weightKg,
          warrantyName: (catalog.productWarranties || []).find((w) => w.id === p.warrantyId)?.name,
          conditionName: (catalog.productConditions || []).find((c) => c.id === p.conditionId)?.name,
          ratingAvg: stats?.avg,
          reviewCount: stats?.count,
          imageUrl: cover?.url,
        };
      });
  }, [catalog, compareIds, lang, reviewsData.statsByProduct]);

  const handleValidateGiftCard = async () => {
    const code = giftCardInput.trim().toUpperCase();
    if (!code) return;
    try {
      const r = await fetch('/api/storefront/gift-cards/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      });
      const j = await r.json();
      if (!r.ok) {
        notify(j.error || 'Carte cadeau invalide.', 'error');
        return;
      }
      setAppliedGiftCard({ code: j.code, remainingBalanceEur: Number(j.remainingBalanceEur || 0) });
      notify(`Carte cadeau ${j.code} appliquée (solde ${formatEur(Number(j.remainingBalanceEur || 0))}).`);
    } catch {
      notify('Impossible de vérifier la carte cadeau.', 'error');
    }
  };

  const handleValidateReferral = async () => {
    const code = referralInput.trim().toUpperCase();
    if (!code) return;
    try {
      const r = await fetch('/api/storefront/referral/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, email: checkoutForm.email || portalData?.customer?.email || '' }),
      });
      const j = await r.json();
      if (!r.ok) {
        notify(j.error || 'Code parrainage invalide.', 'error');
        return;
      }
      setAppliedReferral({
        code: j.code,
        discountEur: Number(j.discountEur || 0),
        referrerFirstName: j.referrerFirstName,
      });
      notify(`Code parrainage ${j.code} appliqué (-${formatEur(Number(j.discountEur || 0))}).`);
    } catch {
      notify('Impossible de vérifier le code parrainage.', 'error');
    }
  };

  const handleApplyCoupon = () => {
    if (!catalog || !promoCodeInput.trim()) return;
    const codeUpper = promoCodeInput.trim().toUpperCase();
    const now = Date.now();
    const found = catalog.promotions.find(
      (pr) =>
        pr.isActive &&
        pr.code.toUpperCase() === codeUpper &&
        (!pr.startDate || new Date(pr.startDate).getTime() <= now) &&
        (!pr.endDate || new Date(pr.endDate).getTime() >= now) &&
        (pr.maxUses === 0 || pr.usedCount < pr.maxUses)
    );
    if (!found) {
      notify('Code de réduction invalide ou expiré.', 'error');
      return;
    }
    if (cartDetailed.subtotalTtc < found.minOrderTtc) {
      notify(`Minimum de commande requis : ${formatEur(found.minOrderTtc)}.`, 'error');
      return;
    }
    setAppliedCoupon(found);
    notify(`Code promo ${found.code} appliqué !`);
  };

  const selectedPaymentMethod = useMemo(
    () => (catalog?.paymentMethods || []).find((m) => m.code === selectedPaymentCode) || null,
    [catalog, selectedPaymentCode]
  );

  const handleSelectPaymentMethod = (method: PublicPaymentMethod) => {
    setSelectedPaymentCode(method.code);
    if (method.category === 'payment_bnpl' && method.installments.length > 0) {
      setSelectedInstallments(method.installments[0]);
    } else {
      setSelectedInstallments(1);
    }
  };

  const handleCheckoutSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cart.length === 0) return;
    if (!selectedPaymentMethod) {
      notify('Veuillez sélectionner un moyen de paiement actif.', 'error');
      return;
    }
    if (
      cartDetailed.grandTotalTtc < (selectedPaymentMethod.minAmount || 0) ||
      cartDetailed.grandTotalTtc > (selectedPaymentMethod.maxAmount || 100000)
    ) {
      notify(
        `Ce moyen de paiement est disponible pour un montant compris entre ${formatEur(selectedPaymentMethod.minAmount || 0)} et ${formatEur(selectedPaymentMethod.maxAmount || 100000)}.`,
        'error'
      );
      return;
    }
    const isLoggedInCustomer = Boolean(portalData?.customer);
    const effectiveIsGuest = !isLoggedInCustomer && customerAuthCfg.allowGuestCheckout && checkoutMode === 'guest';
    if (!isLoggedInCustomer && checkoutMode === 'account') {
      const emailNorm = checkoutForm.email.trim().toLowerCase();
      if (
        (customerAuthCfg.emailVerificationMode === 'otp_blocking' ||
          customerAuthCfg.emailVerificationMode === 'link_blocking') &&
        !emailVerifProofByEmail[emailNorm]
      ) {
        notify(
          customerAuthCfg.emailVerificationMode === 'otp_blocking'
            ? 'Veuillez confirmer votre adresse email avec le code à 6 chiffres avant de valider votre commande.'
            : 'Veuillez confirmer votre adresse email via le lien envoyé avant de valider votre commande.',
          'error'
        );
        return;
      }
    }
    if (!checkoutForm.cgvAccepted) {
      notify('Vous devez accepter les Conditions Générales de Vente (CGV) avant de valider votre commande.', 'error');
      return;
    }
    if (rgpd.requireCheckoutConsent !== false && !checkoutForm.rgpdAccepted) {
      notify('Veuillez accepter la politique RGPD avant de valider votre commande.', 'error');
      return;
    }
    setCheckoutBusy(true);
    try {
      const emailNorm = checkoutForm.email.trim().toLowerCase();
      const res = await fetch('/api/storefront/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          isGuest: effectiveIsGuest,
          firstName: checkoutForm.firstName,
          lastName: checkoutForm.lastName,
          company: checkoutForm.company,
          email: checkoutForm.email,
          phone: checkoutForm.phone,
          address1: checkoutForm.address1,
          postalCode: checkoutForm.postalCode,
          city: checkoutForm.city,
          countryIso: checkoutForm.countryIso,
          hasSeparateBillingAddress: checkoutForm.hasSeparateBillingAddress,
          billingAddress: checkoutForm.hasSeparateBillingAddress
            ? {
                firstName: checkoutForm.billingFirstName || checkoutForm.firstName,
                lastName: checkoutForm.billingLastName || checkoutForm.lastName,
                company: checkoutForm.billingCompany,
                phone: checkoutForm.billingPhone || checkoutForm.phone,
                address: checkoutForm.billingAddress1,
                postalCode: checkoutForm.billingPostalCode,
                city: checkoutForm.billingCity,
                countryIso: checkoutForm.billingCountryIso || checkoutForm.countryIso,
              }
            : null,
          createAccountPassword:
            !isLoggedInCustomer && checkoutMode === 'account' ? checkoutForm.createAccountPassword : '',
          emailVerificationProof:
            !isLoggedInCustomer && checkoutMode === 'account' ? emailVerifProofByEmail[emailNorm] : undefined,
          carrierId: selectedCarrierId,
          promoCode: appliedCoupon?.code || '',
          giftCardCode: appliedGiftCard?.code || '',
          referralCode: appliedReferral?.code || referralInput.trim().toUpperCase(),
          redeemLoyaltyPoints: Number(redeemPointsInput) || 0,
          customerNote: checkoutForm.customerNote,
          langIso: lang,
          newsletterOptIn: checkoutForm.newsletterOptIn,
          cgvAccepted: checkoutForm.cgvAccepted,
          paymentMethodCode: selectedPaymentMethod.code,
          installments: selectedInstallments,
          items: cart,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Erreur commande.');

      setPortalEmailInput(checkoutForm.email);
      setCart([]);
      setAppliedCoupon(null);
      setPromoCodeInput('');
      setAppliedGiftCard(null);
      setGiftCardInput('');
      setAppliedReferral(null);
      setReferralInput('');
      setRedeemPointsInput(0);
      setCheckoutForm((prev) => ({ ...prev, cgvAccepted: false }));
      if (json.accountVerification?.previewEmail) {
        setPreviewVerificationEmail(json.accountVerification.previewEmail);
      }

      if (json.requiresPartnerRedirect) {
        setPendingPartnerPayment({
          orderId: json.orderId,
          reference: json.reference,
          totalTtc: json.totalTtc,
          discountTtc: json.discountTtc || 0,
          email: checkoutForm.email,
          isGuest: Boolean(json.isGuest),
          guestUpgradeToken: json.guestUpgradeToken || null,
          accountVerification: json.accountVerification || null,
          partnerRedirectUrl: json.partnerRedirectUrl || '',
          paymentMethodCode: json.paymentMethodCode,
          paymentMethodName: json.paymentMethodName,
          paymentCategory: json.paymentCategory,
          transactionId: json.transactionId,
          paymentToken: json.paymentToken,
          installments: json.installments || 1,
          customerInfoText: json.customerInfoText || '',
          gatewayMode: json.gatewayMode || 'partner_standard',
        });
        notify(`Session sécurisée initialisée auprès de ${json.paymentMethodName}...`);
      } else {
        setOrderConfirmation({
          reference: json.reference,
          totalTtc: json.totalTtc,
          discountTtc: json.discountTtc || 0,
          email: checkoutForm.email,
          isGuest: Boolean(json.isGuest),
          guestUpgradeToken: json.guestUpgradeToken || null,
          paymentMethodName: json.paymentMethodName,
          paymentStatus:
            json.paymentMethodCode === 'pay_cheque' ? 'en_attente_cheque' : 'en_attente_virement',
          customerInfoText: json.customerInfoText || selectedPaymentMethod.customerInfoText || '',
          accountVerification: json.accountVerification || null,
          offlineInstructions: json.offlineInstructions || null,
        });
        notify(`Commande ${json.reference} enregistrée !`);
      }
    } catch (err: any) {
      notify(err.message || 'Erreur validation commande.', 'error');
    } finally {
      setCheckoutBusy(false);
    }
  };

  const handlePartnerPaymentConfirm = async (outcome: 'paid' | 'cancelled') => {
    if (!pendingPartnerPayment) return;
    setPartnerActionBusy(true);
    try {
      const res = await fetch('/api/storefront/payments/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId: pendingPartnerPayment.orderId,
          transactionId: pendingPartnerPayment.transactionId,
          paymentToken: pendingPartnerPayment.paymentToken,
          outcome,
          langIso: lang,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Erreur confirmation paiement.');

      if (outcome === 'paid') {
        setOrderConfirmation({
          reference: pendingPartnerPayment.reference,
          totalTtc: pendingPartnerPayment.totalTtc,
          discountTtc: pendingPartnerPayment.discountTtc,
          email: pendingPartnerPayment.email,
          isGuest: pendingPartnerPayment.isGuest,
          guestUpgradeToken: pendingPartnerPayment.guestUpgradeToken || null,
          accountVerification: pendingPartnerPayment.accountVerification || null,
          paymentMethodName: pendingPartnerPayment.paymentMethodName,
          paymentStatus: 'paye',
          customerInfoText: pendingPartnerPayment.customerInfoText || '',
          offlineInstructions: null,
        });
        setPendingPartnerPayment(null);
        notify(`Paiement validé ! Commande ${pendingPartnerPayment.reference} confirmée.`);
      } else {
        setPendingPartnerPayment(null);
        notify('Paiement annulé sur la passerelle partenaire.', 'error');
      }
    } catch (err: any) {
      notify(err.message || 'Erreur lors de la validation du paiement.', 'error');
    } finally {
      setPartnerActionBusy(false);
    }
  };

  const toggleWishlist = async (productId: number) => {
    const exists = wishlistIds.includes(productId);
    const nextIds = exists
      ? wishlistIds.filter((id) => id !== productId)
      : [...wishlistIds, productId];
    setWishlistIds(nextIds);
    try {
      localStorage.setItem('storefront_wishlist_v1', JSON.stringify(nextIds));
    } catch {
      // ignore storage quota errors
    }
    notify(exists ? 'Produit retiré de vos favoris.' : 'Produit ajouté à vos favoris !');
    if (portalData?.customer?.email) {
      try {
        await fetch('/api/storefront/wishlist/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: portalData.customer.email,
            password: portalPasswordInput || undefined,
            productIds: nextIds,
          }),
        });
      } catch {
        // local state already updated
      }
    }
  };

  const handleDownloadOfficialOrderDoc = (
    order: {
      reference: string;
      createdAt: string;
      subtotalHt?: number;
      shippingHt?: number;
      taxTotal?: number;
      totalTtc: number;
      discountTtc: number;
      promoCode: string;
      paymentMethodName?: string;
      paymentStatus?: string;
      carrierName?: string;
      trackingNumber?: string;
      shippingAddress?: PortalOrderAddress | string | null;
      billingAddress?: PortalOrderAddress | string | null;
      items: {
        sku: string;
        productName: string;
        variantLabel?: string;
        quantity: number;
        unitPriceHt?: number;
        unitPriceTtc: number;
        taxRate?: number;
      }[];
    },
    docItem: PortalOrderDocument,
    companyLegal?: PortalCompanyLegal | null
  ) => {
    const normalizeAddr = (raw?: PortalOrderAddress | string | null): PortalOrderAddress | null => {
      if (!raw) return null;
      if (typeof raw === 'string') return { address1: raw };
      return raw;
    };
    const totalTtc = Number(order.totalTtc || 0);
    const subtotalHt =
      typeof order.subtotalHt === 'number' ? order.subtotalHt : Number((totalTtc / 1.2).toFixed(2));
    const shippingHt = typeof order.shippingHt === 'number' ? order.shippingHt : 0;
    const taxTotal =
      typeof order.taxTotal === 'number'
        ? order.taxTotal
        : Number(Math.max(0, totalTtc - subtotalHt - shippingHt).toFixed(2));

    const fileName = downloadOfficialOrderDocumentPdf({
      docType: docItem.type,
      docNumber: docItem.number,
      issueDate: docItem.issueDate || order.createdAt,
      notes: docItem.notes || '',
      company: {
        companyName: companyLegal?.companyName || catalog?.company?.companyName || 'Boutique',
        tradeName: companyLegal?.tradeName || catalog?.company?.tradeName || '',
        address: companyLegal?.address || '',
        postalCode: companyLegal?.postalCode || '',
        city: companyLegal?.city || '',
        country: companyLegal?.country || 'France',
        siret: companyLegal?.siret || '',
        vatNumber: companyLegal?.vatNumber || '',
        email: companyLegal?.email || catalog?.company?.email || '',
        phone: companyLegal?.phone || catalog?.company?.phone || '',
        website: companyLegal?.website || '',
      },
      order: {
        reference: order.reference,
        createdAt: order.createdAt,
        subtotalHt,
        shippingHt,
        taxTotal,
        totalTtc,
        discountTtc: Number(order.discountTtc || 0),
        promoCode: order.promoCode || '',
        paymentMethodName: order.paymentMethodName || '',
        paymentStatus: order.paymentStatus || '',
        carrierName: order.carrierName || '',
        trackingNumber: order.trackingNumber || '',
        shippingAddress: normalizeAddr(order.shippingAddress),
        billingAddress: normalizeAddr(order.billingAddress),
        items: order.items,
      },
      docTotalHt: docItem.totalHt,
      docTaxTotal: docItem.taxTotal,
      docTotalTtc: docItem.totalTtc,
    });
    notify(`Document PDF téléchargé : ${fileName}`);
  };

  const getOrderOfficialDocuments = (order: {
    reference: string;
    createdAt: string;
    subtotalHt?: number;
    shippingHt?: number;
    taxTotal?: number;
    totalTtc: number;
    paymentStatus?: string;
    documents?: PortalOrderDocument[];
  }): PortalOrderDocument[] => {
    const existing = Array.isArray(order.documents) ? [...order.documents] : [];
    const totalTtc = Number(order.totalTtc || 0);
    const totalHt =
      typeof order.subtotalHt === 'number'
        ? Number((order.subtotalHt + (order.shippingHt || 0)).toFixed(2))
        : Number((totalTtc / 1.2).toFixed(2));
    const taxTotal =
      typeof order.taxTotal === 'number'
        ? order.taxTotal
        : Number(Math.max(0, totalTtc - totalHt).toFixed(2));

    if (order.paymentStatus === 'paye' && !existing.some((d) => d.type === 'invoice')) {
      existing.unshift({
        id: `auto-inv-${order.reference}`,
        type: 'invoice',
        number: `FAC-${order.reference}`,
        status: 'valide',
        totalHt,
        taxTotal,
        totalTtc,
        issueDate: order.createdAt,
      });
    }
    if (!existing.some((d) => d.type === 'purchase_order')) {
      existing.push({
        id: `auto-po-${order.reference}`,
        type: 'purchase_order',
        number: `BDC-${order.reference}`,
        status: 'valide',
        totalHt,
        taxTotal,
        totalTtc,
        issueDate: order.createdAt,
      });
    }
    const orderRank: Record<string, number> = {
      invoice: 1,
      purchase_order: 2,
      delivery_slip: 3,
      credit_slip: 4,
    };
    return existing.sort((a, b) => (orderRank[a.type] || 9) - (orderRank[b.type] || 9));
  };

  const renderOfficialDocsSection = (
    order: Parameters<typeof handleDownloadOfficialOrderDoc>[0] & { documents?: PortalOrderDocument[] },
    companyLegal?: PortalCompanyLegal | null
  ) => {
    const officialDocs = getOrderOfficialDocuments(order);
    if (officialDocs.length === 0) return null;
    const typeStyle: Record<
      PortalOrderDocument['type'],
      { label: string; cls: string }
    > = {
      invoice: { label: 'Facture PDF', cls: 'bg-blue-700 hover:bg-blue-800 text-white' },
      purchase_order: { label: 'Bon de commande PDF', cls: 'bg-slate-800 hover:bg-slate-900 text-white' },
      delivery_slip: { label: 'Bon de livraison PDF', cls: 'bg-emerald-700 hover:bg-emerald-800 text-white' },
      credit_slip: { label: 'Avoir PDF', cls: 'bg-red-700 hover:bg-red-800 text-white' },
    };
    return (
      <div className="pt-3 border-t space-y-2" style={{ borderColor: theme.borderColor }}>
        <div className="text-xs font-bold flex items-center gap-1.5 text-slate-800">
          <FileCheck className="w-4 h-4 text-blue-700" />
          <span>Documents officiels PDF (Facture, Bon de commande, Livraison, Avoir)</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {officialDocs.map((d) => {
            const meta = typeStyle[d.type] || typeStyle.invoice;
            return (
              <button
                key={String(d.id)}
                type="button"
                onClick={() => handleDownloadOfficialOrderDoc(order, d, companyLegal)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-[11px] font-semibold cursor-pointer shadow-xs transition-colors ${meta.cls}`}
                title={`Télécharger ${meta.label} (${d.number})`}
              >
                <Download className="w-3.5 h-3.5" />
                <span>{meta.label}</span>
                <span className="font-mono opacity-85 text-[10px]">({d.number})</span>
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  const openRmaModalForOrder = (
    order: {
      reference: string;
      items: Array<{ id: number; sku: string; productName: string; variantLabel: string; quantity: number; unitPriceTtc: number }>;
    },
    customerEmail: string,
    source: 'portal' | 'guest'
  ) => {
    const initialMap: Record<string, number> = {};
    for (const it of order.items) {
      initialMap[String(it.id)] = it.quantity;
    }
    setRmaItemQtyMap(initialMap);
    setRmaReason('retractation');
    setRmaResolution('refund');
    setRmaNotes('');
    setRmaPhotoDataUrl('');
    setRmaModal({
      orderReference: order.reference,
      customerEmail,
      source,
      items: order.items,
    });
  };

  const handleRmaPhotoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      notify('Format photo non pris en charge (utilisez JPG, PNG ou WebP).', 'error');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      notify('La photo ne doit pas dépasser 2 Mo.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setRmaPhotoDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmitRmaRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rmaModal) return;
    const selectedItems = rmaModal.items
      .filter((it) => (rmaItemQtyMap[String(it.id)] || 0) > 0)
      .map((it) => ({
        sku: it.sku,
        productName: it.variantLabel ? `${it.productName} (${it.variantLabel})` : it.productName,
        quantity: Math.min(it.quantity, Math.max(1, rmaItemQtyMap[String(it.id)] || 1)),
      }));
    if (selectedItems.length === 0) {
      notify('Veuillez sélectionner au moins un article à retourner ou déclarer en SAV.', 'error');
      return;
    }
    if (rmaNotes.trim().length < 5) {
      notify('Veuillez expliquer brièvement le motif de votre demande (min. 5 caractères).', 'error');
      return;
    }
    setRmaBusy(true);
    try {
      const res = await fetch('/api/storefront/rma-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderReference: rmaModal.orderReference,
          email: rmaModal.customerEmail,
          items: selectedItems,
          reason: rmaReason,
          resolutionType: rmaResolution,
          customerNotes: rmaNotes.trim(),
          proofPhotoUrl: rmaPhotoDataUrl || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Erreur lors de la création de la demande RMA.');

      const createdRma: PortalOrderRmaRequest = json.rma;
      if (rmaModal.source === 'portal') {
        setPortalData((prev) =>
          prev
            ? {
                ...prev,
                orders: prev.orders.map((o) =>
                  o.reference === rmaModal.orderReference
                    ? { ...o, rmaRequests: [createdRma, ...(o.rmaRequests || [])] }
                    : o
                ),
              }
            : prev
        );
      } else {
        setGuestTrackResult((prev) =>
          prev && prev.order.reference === rmaModal.orderReference
            ? {
                ...prev,
                order: {
                  ...prev.order,
                  rmaRequests: [createdRma, ...(prev.order.rmaRequests || [])],
                },
              }
            : prev
        );
      }

      setRmaModal(null);
      notify(
        `Demande ${createdRma.rmaNumber} enregistrée (Ticket ${json.ticketNumber}). Notre service SAV revient vers vous rapidement.`
      );
    } catch (err: any) {
      notify(err?.message || 'Impossible d’enregistrer votre demande de retour.', 'error');
    } finally {
      setRmaBusy(false);
    }
  };

  const renderOrderRmaSection = (
    order: {
      reference: string;
      items: Array<{ id: number; sku: string; productName: string; variantLabel: string; quantity: number; unitPriceTtc: number }>;
      rmaRequests?: PortalOrderRmaRequest[];
    },
    customerEmail: string,
    source: 'portal' | 'guest'
  ) => {
    const rmas = order.rmaRequests || [];
    const statusMap: Record<string, { label: string; cls: string }> = {
      requested: { label: 'Demandé (en étude)', cls: 'bg-amber-100 text-amber-900 border-amber-200' },
      approved: { label: 'Approuvé', cls: 'bg-blue-100 text-blue-900 border-blue-200' },
      label_sent: { label: 'Étiquette retour envoyée', cls: 'bg-indigo-100 text-indigo-900 border-indigo-200' },
      in_transit: { label: 'Retour en transit', cls: 'bg-sky-100 text-sky-900 border-sky-200' },
      received: { label: 'Colis reçu en atelier', cls: 'bg-purple-100 text-purple-900 border-purple-200' },
      refunded: { label: 'Remboursé', cls: 'bg-emerald-100 text-emerald-900 border-emerald-200' },
      exchanged: { label: 'Échangé / Expédié', cls: 'bg-emerald-100 text-emerald-900 border-emerald-200' },
      rejected: { label: 'Refusé', cls: 'bg-red-100 text-red-900 border-red-200' },
    };
    const reasonMap: Record<string, string> = {
      retractation: 'Rétractation',
      defectueux: 'Produit défectueux',
      erreur_reference: 'Erreur de référence',
      colis_endommage: 'Colis endommagé',
      non_conforme: 'Non conforme',
    };
    const resolutionMap: Record<string, string> = {
      refund: 'Remboursement',
      exchange: 'Échange',
      credit_slip: 'Avoir boutique',
      repair: 'Réparation / Garantie',
    };

    return (
      <div className="pt-3 border-t space-y-2.5" style={{ borderColor: theme.borderColor }}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-bold flex items-center gap-1.5 text-slate-800">
            <RotateCcw className="w-4 h-4 text-amber-700" />
            <span>Retours &amp; SAV (RMA libre-service)</span>
          </div>
          <button
            type="button"
            onClick={() => openRmaModalForOrder(order, customerEmail, source)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-950 text-[11px] font-bold cursor-pointer transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Demander un retour / SAV</span>
          </button>
        </div>

        {rmas.length > 0 && (
          <div className="space-y-2">
            {rmas.map((r) => {
              const st = statusMap[r.status] || { label: r.status, cls: 'bg-slate-100 text-slate-800 border-slate-200' };
              return (
                <div
                  key={r.id}
                  className="p-3 rounded-lg border border-slate-200 bg-slate-50/80 text-xs space-y-1"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-mono font-bold text-slate-900">
                      {r.rmaNumber}{' '}
                      <span className="font-sans font-normal text-[11px] text-slate-500">
                        · {formatDateFr(r.createdAt)}
                      </span>
                    </div>
                    <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${st.cls}`}>
                      {st.label}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-700">
                    <strong>{reasonMap[r.reason] || r.reason}</strong> · Solution :{' '}
                    <strong>{resolutionMap[r.resolutionType] || r.resolutionType}</strong>
                    {r.productSummary ? ` · ${r.productSummary}` : ''}
                  </div>
                  {r.returnTrackingNumber && (
                    <div className="text-[11px] text-indigo-800 font-medium">
                      Suivi retour{r.returnCarrier ? ` (${r.returnCarrier})` : ''} :{' '}
                      <span className="font-mono font-bold">{r.returnTrackingNumber}</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  const handleSubscribeStockAlert = async (productId: number, variantId: number | null) => {
    const email = (stockAlertEmail || portalData?.customer?.email || '').trim();
    if (!email || !email.includes('@')) {
      notify('Veuillez saisir une adresse email valide pour recevoir l’alerte.', 'error');
      return;
    }
    const key = `${productId}:${variantId ?? 0}`;
    setStockAlertBusy(true);
    try {
      const res = await fetch('/api/storefront/stock-alerts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productId,
          variantId,
          email,
          customerName: portalData?.customer
            ? `${portalData.customer.firstName} ${portalData.customer.lastName}`.trim()
            : undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Inscription impossible.');
      setStockAlertSubscribedKeys((prev) => ({ ...prev, [key]: true }));
      notify(
        json.alreadySubscribed
          ? 'Vous êtes déjà inscrit(e) à l’alerte retour en stock pour cet article.'
          : 'Alerte activée ! Vous recevrez un email dès que ce produit sera de retour en stock.'
      );
    } catch (err: any) {
      notify(err?.message || 'Erreur lors de l’inscription à l’alerte stock.', 'error');
    } finally {
      setStockAlertBusy(false);
    }
  };

  const loadCustomerPortal = async (emailToLoad?: string, passwordToUse?: string) => {
    const email = (emailToLoad || portalEmailInput).trim();
    const password = passwordToUse !== undefined ? passwordToUse : portalPasswordInput;
    if (!email) return;
    setPortalLoading(true);
    try {
      const res = await fetch('/api/storefront/customer-portal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, mergeWishlistIds: wishlistIds }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Connexion impossible.');
      setPortalData(json);
      if (Array.isArray(json.wishlistProductIds)) {
        setWishlistIds(json.wishlistProductIds);
        try {
          localStorage.setItem('storefront_wishlist_v1', JSON.stringify(json.wishlistProductIds));
        } catch {
          // ignore
        }
      }
      setAccountEditForm({
        firstName: json.customer.firstName && !String(json.customer.firstName).includes('@') ? json.customer.firstName : '',
        lastName: json.customer.lastName && !String(json.customer.lastName).includes('@') ? json.customer.lastName : '',
        company: json.customer.company || '',
        phone: json.customer.phone && !String(json.customer.phone).includes('@') ? json.customer.phone : '',
        address: json.customer.address || '',
        postalCode: json.customer.postalCode || '',
        city: json.customer.city || '',
        countryIso: json.customer.countryIso || 'FR',
        hasSeparateBillingAddress: Boolean(json.customer.hasSeparateBillingAddress),
        billingFirstName:
          json.customer.billingAddress?.firstName && !String(json.customer.billingAddress.firstName).includes('@')
            ? json.customer.billingAddress.firstName
            : '',
        billingLastName:
          json.customer.billingAddress?.lastName && !String(json.customer.billingAddress.lastName).includes('@')
            ? json.customer.billingAddress.lastName
            : '',
        billingCompany: json.customer.billingAddress?.company || '',
        billingPhone:
          json.customer.billingAddress?.phone && !String(json.customer.billingAddress.phone).includes('@')
            ? json.customer.billingAddress.phone
            : '',
        billingAddress1: json.customer.billingAddress?.address || '',
        billingPostalCode: json.customer.billingAddress?.postalCode || '',
        billingCity: json.customer.billingAddress?.city || '',
        billingCountryIso: json.customer.billingAddress?.countryIso || 'FR',
        newPassword: '',
      });
      setContactForm((prev) => ({
        ...prev,
        customerName: `${json.customer.firstName} ${json.customer.lastName}`.trim(),
        customerEmail: json.customer.email,
      }));
    } catch (err: any) {
      notify(err.message, 'error');
    } finally {
      setPortalLoading(false);
    }
  };

  const handleCustomerRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    const emailNorm = registerForm.email.trim().toLowerCase();
    if (
      customerAuthCfg.requireEmailConfirmationField &&
      registerForm.confirmEmail.trim().toLowerCase() !== emailNorm
    ) {
      notify('Les deux adresses email saisies ne correspondent pas.', 'error');
      return;
    }
    if (
      (customerAuthCfg.emailVerificationMode === 'otp_blocking' ||
        customerAuthCfg.emailVerificationMode === 'link_blocking') &&
      !emailVerifProofByEmail[emailNorm]
    ) {
      notify(
        customerAuthCfg.emailVerificationMode === 'otp_blocking'
          ? 'Veuillez saisir le code à 6 chiffres envoyé par email avant de créer votre compte.'
          : 'Veuillez confirmer votre email via le lien reçu avant de créer votre compte.',
        'error'
      );
      return;
    }
    setPortalLoading(true);
    try {
      const res = await fetch('/api/storefront/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          firstName: registerForm.firstName,
          lastName: registerForm.lastName,
          company: registerForm.company,
          email: registerForm.email,
          phone: registerForm.phone,
          password: registerForm.password,
          emailVerificationProof: emailVerifProofByEmail[emailNorm],
          address: registerForm.address,
          postalCode: registerForm.postalCode,
          city: registerForm.city,
          countryIso: registerForm.countryIso,
          hasSeparateBillingAddress: registerForm.hasSeparateBillingAddress,
          billingAddress: registerForm.hasSeparateBillingAddress
            ? {
                firstName: registerForm.billingFirstName || registerForm.firstName,
                lastName: registerForm.billingLastName || registerForm.lastName,
                company: registerForm.billingCompany,
                phone: registerForm.billingPhone || registerForm.phone,
                address: registerForm.billingAddress1,
                postalCode: registerForm.billingPostalCode,
                city: registerForm.billingCity,
                countryIso: registerForm.billingCountryIso || registerForm.countryIso,
              }
            : null,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Erreur création compte.');
      setPortalEmailInput(registerForm.email);
      setPortalPasswordInput(registerForm.password);
      if (json.accountVerification?.previewEmail) {
        setPreviewVerificationEmail(json.accountVerification.previewEmail);
      }
      notify(
        json.accountVerification
          ? 'Compte créé ! Un email de confirmation vient de vous être envoyé.'
          : 'Compte client créé avec succès !'
      );
      await loadCustomerPortal(registerForm.email, registerForm.password);
      setPortalAuthTab('login');
    } catch (err: any) {
      notify(err.message, 'error');
    } finally {
      setPortalLoading(false);
    }
  };

  const handleSaveAccountProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!portalData) return;
    setSavingAccountProfile(true);
    try {
      const res = await fetch('/api/storefront/customer-profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: portalData.customer.email,
          currentPassword: portalPasswordInput,
          firstName: accountEditForm.firstName,
          lastName: accountEditForm.lastName,
          company: accountEditForm.company,
          phone: accountEditForm.phone,
          address: accountEditForm.address,
          postalCode: accountEditForm.postalCode,
          city: accountEditForm.city,
          countryIso: accountEditForm.countryIso,
          hasSeparateBillingAddress: accountEditForm.hasSeparateBillingAddress,
          billingAddress: accountEditForm.hasSeparateBillingAddress
            ? {
                firstName: accountEditForm.billingFirstName || accountEditForm.firstName,
                lastName: accountEditForm.billingLastName || accountEditForm.lastName,
                company: accountEditForm.billingCompany,
                phone: accountEditForm.billingPhone || accountEditForm.phone,
                address: accountEditForm.billingAddress1,
                postalCode: accountEditForm.billingPostalCode,
                city: accountEditForm.billingCity,
                countryIso: accountEditForm.billingCountryIso || accountEditForm.countryIso,
              }
            : null,
          newPassword: accountEditForm.newPassword.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Erreur mise à jour profil.');
      if (accountEditForm.newPassword.trim()) {
        setPortalPasswordInput(accountEditForm.newPassword.trim());
      }
      setEditingAccountProfile(false);
      notify('Vos coordonnées et adresses ont été mises à jour.');
      await loadCustomerPortal(
        portalData.customer.email,
        accountEditForm.newPassword.trim() || portalPasswordInput
      );
    } catch (err: any) {
      notify(err.message, 'error');
    } finally {
      setSavingAccountProfile(false);
    }
  };

  const handleDownloadToken = async (token: string) => {
    setDownloadingToken(token);
    try {
      const res = await fetch(`/api/storefront/download/${encodeURIComponent(token)}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Téléchargement impossible.');
      if (json.sourceType === 'manual' && json.manual) {
        await downloadProductManualPdf({
          manual: json.manual,
          langIso: json.langIso || lang,
          companyName: catalog?.company?.tradeName || catalog?.company?.companyName,
          customFileName: json.fileName,
        });
        notify(`Téléchargement de ${json.fileName} lancé.`);
      } else if (json.filePayload?.images?.length > 0) {
        await downloadImagesAsMultiPagePdf(json.filePayload.images, json.fileName || 'document.pdf', json.filePayload.title);
        notify(`Téléchargement de ${json.fileName} lancé.`);
      } else if (json.filePayload?.textContent) {
        await downloadProductManualPdf({
          manual: {
            title: json.fileName,
            schematized: false,
            pdfFileNames: { [json.langIso || 'fr']: json.fileName },
            sourceImages: [],
            translations: {
              [json.langIso || 'fr']: {
                title: json.fileName,
                summary: '',
                sections: [{ heading: json.fileName, body: json.filePayload.textContent }],
              },
            },
          },
          langIso: json.langIso || 'fr',
          companyName: catalog?.company?.tradeName || catalog?.company?.companyName,
          customFileName: json.fileName,
        });
        notify(`Téléchargement de ${json.fileName} lancé.`);
      } else {
        notify('Document prêt.', 'success');
      }
    } catch (err: any) {
      notify(err.message, 'error');
    } finally {
      setDownloadingToken(null);
    }
  };

  const handleRgpdAction = async (type: 'export' | 'erasure') => {
    if (!portalData) return;
    try {
      const res = await fetch('/api/storefront/rgpd-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: portalData.customer.email,
          requestType: type,
          notes:
            type === 'export'
              ? 'Export personnel déclenché depuis Mon Compte.'
              : 'Demande de droit à l’effacement RGPD depuis Mon Compte.',
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      if (type === 'export' && json.exportPayload) {
        const blob = new Blob([JSON.stringify(json.exportPayload, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `mes-donnees-rgpd-${portalData.customer.id}.json`;
        a.click();
        URL.revokeObjectURL(url);
        notify('Export JSON de vos données personnelles téléchargé.');
      } else {
        notify('Votre demande d’effacement RGPD a été transmise au DPO.');
      }
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const handleNewsletterSubscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newsEmail.trim()) return;
    try {
      const res = await fetch('/api/storefront/newsletter/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: newsEmail.trim(),
          firstName: newsFirstName.trim(),
          langIso: lang,
          consentRgpd: newsConsent,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      setNewsEmail('');
      setNewsFirstName('');
      notify('Inscription à la newsletter confirmée !');
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setContactBusy(true);
    try {
      const selOrder = portalData?.orders.find((o) => String(o.id) === contactForm.orderId);
      const res = await fetch('/api/storefront/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: contactForm.customerName,
          customerEmail: contactForm.customerEmail,
          orderId: selOrder ? selOrder.id : null,
          orderReference: selOrder ? selOrder.reference : '',
          selectedProductSkus: contactForm.selectedSkus,
          templateKey: contactForm.templateKey,
          subject: contactForm.subject,
          message: contactForm.message,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      setContactSent(true);
      notify('Votre message a bien été transmis à notre service client.');
    } catch (err: any) {
      notify(err.message, 'error');
    } finally {
      setContactBusy(false);
    }
  };

  const renderAddToCartIcon = () => {
    const icon = ov.addToCartIcon || 'cart';
    if (icon === 'none') return null;
    if (icon === 'bag') return <ShoppingBag className="w-4 h-4" />;
    if (icon === 'plus') return <Plus className="w-4 h-4" />;
    if (icon === 'check') return <Check className="w-4 h-4" />;
    return <ShoppingCart className="w-4 h-4" />;
  };

  const renderStockIcon = (inStock: boolean) => {
    const style = ov.stockIconStyle || 'check';
    if (style === 'none') return null;
    const color = inStock ? ov.stockInColor || '#059669' : ov.stockOutColor || '#DC2626';
    if (style === 'truck') return <Truck className="w-3.5 h-3.5 shrink-0" style={{ color }} />;
    if (style === 'box') return <Box className="w-3.5 h-3.5 shrink-0" style={{ color }} />;
    return <CheckCircle2 className="w-3.5 h-3.5 shrink-0" style={{ color }} />;
  };

  const renderProductCard = (p: StorefrontProduct) => {
    const loc = getLocalizedProduct(p);
    const cover = p.images.find((i) => i.isCover) || p.images[0];
    const promo = getAutoPromoForProduct(p);
    const showPromoOnCard = promo && (promo.displayZones || []).includes('product_card');
    const finalPrice = computeDiscountedTtc(p.salePriceTtc, promo);
    const badge = getStockBadge(p);
    const inStock = p.internalStock > 0 || p.virtualStock > 0;
    const btnRadius =
      theme.buttonStyle === 'pill' ? '9999px' : `${Math.max(4, theme.radiusPx - 2)}px`;

    return (
      <div
        key={p.id}
        className="flex flex-col overflow-hidden transition-shadow hover:shadow-md"
        style={{
          backgroundColor: theme.surfaceBg,
          border: `1px solid ${theme.borderColor}`,
          borderRadius: `${theme.radiusPx}px`,
        }}
      >
        <div
          onClick={() => {
            setActiveImageIdx(0);
            setRoute({ page: 'product', productId: p.id });
          }}
          className="relative aspect-[4/3] overflow-hidden cursor-pointer bg-slate-100"
        >
          {cover ? (
            <img
              src={cover.url}
              alt={cover.altText || loc.name}
              title={cover.metaTitle || loc.name}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover hover:scale-105 transition-transform duration-300"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-slate-400">
              <Package className="w-10 h-10" />
            </div>
          )}
          <div className="absolute top-2 left-2 flex flex-wrap gap-1">
            {showPromoOnCard && promo && (
              <span
                className="px-2 py-0.5 text-[11px] font-bold rounded flex items-center gap-1"
                style={{ backgroundColor: promo.badgeBgColor || theme.promoColor, color: promo.badgeTextColor || '#FFFFFF' }}
              >
                {promo.showLogo && promo.badgeLogoUrl && (
                  <img src={promo.badgeLogoUrl} alt="" className="w-3.5 h-3.5 object-contain" />
                )}
                <span>
                  {promo.badgeText || `-${promo.discountValue}${promo.discountType === 'percentage' ? '%' : '€'}`}
                </span>
              </span>
            )}
            {p.isNew && (
              <span
                className="px-2 py-0.5 text-[10px] font-bold rounded text-white"
                style={{ backgroundColor: theme.accentColor }}
              >
                Nouveauté
              </span>
            )}
            {p.isPack && (
              <span className="px-2 py-0.5 text-[10px] font-bold rounded bg-slate-900 text-white">
                Multipack
              </span>
            )}
            {theme.marketplaceStyle === 'aliexpress' && (
              <span className="px-2 py-0.5 text-[10px] font-extrabold rounded-full bg-amber-300 text-slate-950">
                Choice
              </span>
            )}
            {theme.marketplaceStyle === 'temu' && (
              <span className="px-2 py-0.5 text-[10px] font-extrabold rounded-full bg-orange-500 text-white">
                Offre Éclair
              </span>
            )}
            {theme.marketplaceStyle === 'amazon' && inStock && (
              <span className="px-2 py-0.5 text-[10px] font-bold rounded bg-sky-600 text-white">
                Expédition Rapide
              </span>
            )}
            {theme.marketplaceStyle === 'cdiscount' && (
              <span className="px-2 py-0.5 text-[10px] font-extrabold rounded bg-blue-800 text-white">
                Paiement 4×
              </span>
            )}
            {theme.marketplaceStyle === 'sunsky' && (
              <span className="px-2 py-0.5 text-[10px] font-mono font-bold rounded bg-slate-900/85 text-amber-300">
                {p.sku}
              </span>
            )}
          </div>
          {p.videos.length > 0 && (
            <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-violet-700/95 text-white text-[10px] font-bold shadow-sm">
              <Play className="w-2.5 h-2.5 fill-white" />
              <span>Vidéo</span>
            </span>
          )}
          {isAdminMode && onEditProductInAdmin && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onEditProductInAdmin(p.id);
              }}
              className="absolute top-2 right-2 px-2 py-1 rounded bg-indigo-700 hover:bg-indigo-800 text-white text-[10px] font-bold shadow-md inline-flex items-center gap-1 cursor-pointer"
              title="Modifier ce produit dans le Back-Office"
            >
              <Pencil className="w-3 h-3" />
              <span>Éditer Admin</span>
            </button>
          )}
          <div className="absolute bottom-2 right-2 flex items-center gap-1.5">
            {sfConfig.menusFiltersConfig?.comparatorEnabled !== false && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleCompareProduct(p.id);
                }}
                aria-label={compareIds.includes(p.id) ? 'Retirer du comparateur' : 'Comparer ce produit'}
                title={compareIds.includes(p.id) ? 'Retirer du comparateur' : 'Comparer ce produit'}
                className={`w-8 h-8 rounded-full shadow-md flex items-center justify-center transition-transform hover:scale-105 cursor-pointer ${
                  compareIds.includes(p.id)
                    ? 'bg-indigo-600 text-white'
                    : 'bg-white/95 text-slate-600 hover:text-indigo-600'
                }`}
              >
                <Scale className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                void toggleWishlist(p.id);
              }}
              aria-label={wishlistIds.includes(p.id) ? 'Retirer des favoris' : 'Ajouter aux favoris'}
              title={wishlistIds.includes(p.id) ? 'Retirer des favoris' : 'Ajouter aux favoris'}
              className={`w-8 h-8 rounded-full shadow-md flex items-center justify-center transition-transform hover:scale-105 cursor-pointer ${
                wishlistIds.includes(p.id)
                  ? 'bg-rose-600 text-white'
                  : 'bg-white/95 text-slate-600 hover:text-rose-600'
              }`}
            >
              <Heart className={`w-4 h-4 ${wishlistIds.includes(p.id) ? 'fill-white' : ''}`} />
            </button>
          </div>
        </div>

        <div className="p-4 flex-1 flex flex-col justify-between gap-3">
          <div>
            {(() => {
              const pBrand = p.brandId ? catalog?.brands.find((b) => b.id === p.brandId) : null;
              if (!pBrand) return null;
              return (
                <button
                  type="button"
                  onClick={() => setRoute({ page: 'brand', brandId: pBrand.id })}
                  className="text-[10px] font-bold uppercase tracking-wider hover:underline mb-0.5 block cursor-pointer"
                  style={{ color: theme.accentColor }}
                >
                  {pBrand.name}
                </button>
              );
            })()}
            <button
              type="button"
              onClick={() => {
                setActiveImageIdx(0);
                setRoute({ page: 'product', productId: p.id });
              }}
              className="text-left font-semibold leading-snug hover:underline cursor-pointer line-clamp-2"
              style={{ color: theme.textColor, fontFamily: theme.fontDisplay }}
            >
              {loc.name}
            </button>
            {loc.shortDescription && (
              <p className="text-xs mt-1 line-clamp-2" style={{ color: theme.mutedColor }}>
                {stripHtmlToText(loc.shortDescription)}
              </p>
            )}
            {reviewsData.enabled && reviewsData.statsByProduct[p.id] && (
              <div className="flex items-center gap-1.5 mt-1.5 text-[11px]">
                <div className="inline-flex items-center gap-0.5">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <Star
                      key={n}
                      className={`w-3 h-3 ${
                        n <= Math.round(reviewsData.statsByProduct[p.id].avg)
                          ? 'fill-amber-400 text-amber-400'
                          : 'text-slate-300'
                      }`}
                    />
                  ))}
                </div>
                <span className="font-mono font-bold" style={{ color: theme.textColor }}>
                  {reviewsData.statsByProduct[p.id].avg.toFixed(1)}
                </span>
                <span style={{ color: theme.mutedColor }}>
                  ({reviewsData.statsByProduct[p.id].count} avis)
                </span>
              </div>
            )}
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center gap-1.5 text-[11px]">
              {badge?.showLogo && badge.logoUrl ? (
                <img src={badge.logoUrl} alt="" className="w-4 h-4 object-contain" />
              ) : (
                renderStockIcon(inStock)
              )}
              <span
                className="font-medium truncate"
                style={{ color: inStock ? badge?.color || ov.stockInColor || '#059669' : ov.stockOutColor || '#DC2626' }}
              >
                {badge?.label || (inStock ? 'En stock' : 'Rupture temporaire')}
              </span>
            </div>

            <div className="flex items-baseline justify-between gap-2">
              <div className="flex items-baseline gap-2 flex-wrap">
                <span
                  className="font-bold font-mono tabular-nums"
                  style={{
                    color: promo ? theme.promoColor : theme.priceColor,
                    fontSize: `${Math.min(26, Math.max(16, (ov.priceFontSizePx || 24) - 4))}px`,
                  }}
                >
                  {formatMoney(finalPrice, findCurrency(catalog?.currencies, selectedCurrencyIso), { convertFromEur: true })}
                </span>
                {promo && promo.showBeforeAfterPrice && (
                  <span className="text-xs line-through font-mono" style={{ color: theme.mutedColor }}>
                    {formatMoney(p.salePriceTtc, findCurrency(catalog?.currencies, selectedCurrencyIso), { convertFromEur: true })}
                  </span>
                )}
              </div>
              {promo && promo.showEndDate && promo.endDate && (
                <span className="text-[10px]" style={{ color: theme.promoColor }}>
                  Jusqu’au {formatDateFr(promo.endDate)}
                </span>
              )}
            </div>

            <button
              type="button"
              disabled={!inStock}
              onClick={() => addToCart(p.id, p.variants.find((v) => v.isDefault)?.id ?? p.variants[0]?.id ?? null, 1)}
              className="w-full py-2 px-3 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 transition-opacity hover:opacity-90"
              style={{
                backgroundColor: ov.addToCartBg || theme.primaryColor,
                color: ov.addToCartText || '#FFFFFF',
                borderRadius: btnRadius,
              }}
            >
              {renderAddToCartIcon()}
              <span>{ov.addToCartLabel || 'Ajouter au panier'}</span>
            </button>
          </div>
        </div>
      </div>
    );
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-600 text-sm">
        Chargement du Site Vitrine...
      </div>
    );
  }

  if (error || !catalog) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 p-6 text-center gap-3">
        <p className="text-sm text-red-700 font-medium">{error || 'Boutique indisponible.'}</p>
        {onBackToAdmin && (
          <button
            type="button"
            onClick={onBackToAdmin}
            className="px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-md cursor-pointer"
          >
            Retour au Back-Office
          </button>
        )}
      </div>
    );
  }

  const rootCategories = catalog.categories.filter((c) => !c.parentId);
  const headerCmsPages = catalog.cmsPages.filter((c) => c.showInHeader);
  const promoBanner = catalog.promotions.find(
    (pr) => pr.isActive && (pr.displayZones || []).includes('homepage_banner')
  );

  // Ordered homepage sections (Drag & Drop config)
  const orderedHomeSections: StorefrontPageSection[] = [...sfConfig.homeSections]
    .filter((s) => s.visible)
    .sort((a, b) => {
      const zoneWeight = { top: 0, main: 1, bottom: 2 };
      return zoneWeight[a.zone] - zoneWeight[b.zone] || a.order - b.order;
    });

  // Search filter
  const searchedProducts = searchQuery.trim()
    ? catalog.products.filter((p) => {
        const loc = getLocalizedProduct(p);
        const q = searchQuery.toLowerCase();
        return (
          loc.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          loc.shortDescription.toLowerCase().includes(q)
        );
      })
    : catalog.products;

  const navigateFooterLink = (lnk: FooterLink) => {
    if (lnk.linkType === 'cms') {
      setRoute({ page: 'cms', slug: lnk.targetValue });
    } else if (lnk.linkType === 'store_route') {
      if (lnk.targetValue === 'promotions') setRoute({ page: 'promotions' });
      else if (lnk.targetValue === 'contact') setRoute({ page: 'contact' });
      else if (lnk.targetValue === 'account') setRoute({ page: 'account' });
      else if (lnk.targetValue === 'cart') setRoute({ page: 'cart' });
      else if (lnk.targetValue === 'unsubscribe') setRoute({ page: 'unsubscribe' });
      else setRoute({ page: 'home' });
    } else if (lnk.linkType === 'url' && /^https?:\/\//i.test(lnk.targetValue)) {
      window.location.href = lnk.targetValue;
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Render a single PDP block by key (Drag & Drop configured)
  const renderPdpBlock = (block: ProductPageBlock, prod: StorefrontProduct) => {
    const loc = getLocalizedProduct(prod);
    const brand = catalog.brands.find((b) => b.id === prod.brandId);
    const selVarId = selectedVariantByProd[prod.id] ?? prod.variants.find((v) => v.isDefault)?.id ?? prod.variants[0]?.id ?? null;
    const selVar = selVarId ? prod.variants.find((v) => v.id === selVarId) || null : null;
    const baseTtc = selVar ? selVar.salePriceTtc : prod.salePriceTtc;
    const promo = getAutoPromoForProduct(prod);
    const finalTtc = computeDiscountedTtc(baseTtc, promo);
    const badge = getStockBadge(prod);
    const inStock = selVar ? selVar.internalStock > 0 || selVar.virtualStock > 0 : prod.internalStock > 0 || prod.virtualStock > 0;
    const prodStandards = catalog.standards.filter((st) => (prod.standardIds || []).includes(st.id));
    const btnRadius = theme.buttonStyle === 'pill' ? '9999px' : `${Math.max(4, theme.radiusPx - 2)}px`;

    switch (block.key) {
      case 'gallery': {
        const currentImg = prod.images[activeImageIdx] || prod.images[0];
        const hasVideos = prod.videos.length > 0;
        const primaryVideo = prod.videos[0];
        const primaryVideoPoster = primaryVideo?.posterUrl || currentImg?.url || '';
        return (
          <div key={block.key} className="space-y-3.5">
            <div
              className="relative aspect-square overflow-hidden bg-slate-100 flex items-center justify-center"
              style={{ borderRadius: `${theme.radiusPx}px`, border: `1px solid ${theme.borderColor}` }}
            >
              {currentImg ? (
                <img
                  src={currentImg.url}
                  alt={currentImg.altText || loc.name}
                  title={currentImg.metaTitle || loc.name}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <Package className="w-16 h-16 text-slate-300" />
              )}
              {hasVideos && primaryVideo && (
                <button
                  type="button"
                  onClick={() => setStorefrontPreviewVideo(primaryVideo)}
                  className="absolute bottom-3 right-3 z-10 inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-violet-700/95 hover:bg-violet-600 text-white text-xs font-bold shadow-lg ring-2 ring-white/90 transition-transform hover:scale-105 cursor-pointer"
                >
                  <span className="w-5 h-5 rounded-full bg-white text-violet-700 flex items-center justify-center shrink-0">
                    <Play className="w-3 h-3 fill-violet-700 ml-0.5" />
                  </span>
                  <span>
                    {prod.videos.length > 1
                      ? `Voir les ${prod.videos.length} vidéos`
                      : 'Vidéo disponible · Voir'}
                  </span>
                </button>
              )}
            </div>
            {(prod.images.length > 1 || hasVideos) && (
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {prod.images.map((im, i) => (
                  <button
                    key={im.id || i}
                    type="button"
                    onClick={() => setActiveImageIdx(i)}
                    className={`w-16 h-16 rounded-lg overflow-hidden border-2 shrink-0 cursor-pointer transition ${
                      i === activeImageIdx ? 'border-blue-600 ring-2 ring-blue-200' : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <img src={im.url} alt={im.altText} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                  </button>
                ))}
                {hasVideos && primaryVideo && (
                  <button
                    type="button"
                    onClick={() => setStorefrontPreviewVideo(primaryVideo)}
                    title="Visualiser la vidéo de présentation du produit"
                    className="relative w-20 h-16 rounded-lg overflow-hidden border-2 border-violet-600 bg-slate-900 shrink-0 cursor-pointer group shadow-sm"
                  >
                    {primaryVideoPoster ? (
                      <img
                        src={primaryVideoPoster}
                        alt={primaryVideo.title || 'Vidéo produit'}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover opacity-65 group-hover:opacity-85 transition-opacity"
                      />
                    ) : (
                      <div className="w-full h-full bg-gradient-to-br from-violet-900 to-slate-900" />
                    )}
                    <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/35 group-hover:bg-slate-950/20 transition">
                      <span className="w-7 h-7 rounded-full bg-violet-600 text-white flex items-center justify-center shadow-md group-hover:scale-110 transition-transform">
                        <Play className="w-3.5 h-3.5 fill-white ml-0.5" />
                      </span>
                      <span className="mt-0.5 text-[9px] font-extrabold uppercase tracking-wider text-white drop-shadow">
                        Vidéo{prod.videos.length > 1 ? ` (${prod.videos.length})` : ''}
                      </span>
                    </div>
                  </button>
                )}
              </div>
            )}
            {hasVideos && primaryVideo && (
              <div className="rounded-xl border-2 border-violet-500 bg-gradient-to-br from-violet-50 via-white to-indigo-50 shadow-md overflow-hidden">
                <div className="bg-gradient-to-r from-violet-700 via-indigo-700 to-violet-600 text-white px-4 py-3 flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-white/20 flex items-center justify-center shrink-0">
                      <Video className="w-5 h-5 text-white" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-extrabold leading-tight">
                        {prod.videos.length > 1
                          ? `Ce produit possède ${prod.videos.length} vidéos de présentation !`
                          : 'Ce produit possède une vidéo de présentation !'}
                      </div>
                      <p className="text-[11px] text-violet-100 mt-0.5">
                        Découvrez ce produit en action et sous tous ses angles avant de commander.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setStorefrontPreviewVideo(primaryVideo)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white hover:bg-violet-50 text-violet-800 text-xs font-extrabold shadow-sm cursor-pointer shrink-0 transition"
                  >
                    <Play className="w-3.5 h-3.5 fill-violet-700 text-violet-700" />
                    <span>Visualiser la vidéo</span>
                  </button>
                </div>

                <div className="p-3.5 space-y-3">
                  {prod.videos.map((v) => {
                    const embedUrl = getSafeVideoEmbedUrl(v.url);
                    const playable = isSafePlayableUrl(v.url);
                    const isNativeVideo =
                      playable &&
                      (v.sourceType === 'server_file' ||
                        v.url.startsWith('data:video/') ||
                        /\.(mp4|webm|ogg|mov)(\?|$)/i.test(v.url));
                    const cardPoster = v.posterUrl || currentImg?.url || '';
                    return (
                      <div key={v.id} className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5 min-w-0">
                            <Film className="w-3.5 h-3.5 text-violet-600 shrink-0" />
                            <span className="truncate">{v.title || 'Vidéo de démonstration'}</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => setStorefrontPreviewVideo(v)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-violet-600 hover:bg-violet-700 text-white text-[11px] font-bold cursor-pointer shrink-0 shadow-xs"
                          >
                            <Play className="w-3 h-3 fill-white" />
                            <span>Plein écran</span>
                          </button>
                        </div>
                        {embedUrl ? (
                          <div className="aspect-video w-full rounded-lg overflow-hidden bg-black border border-violet-200 shadow-sm">
                            <iframe
                              src={embedUrl}
                              title={v.title}
                              className="w-full h-full border-0"
                              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                              allowFullScreen
                            />
                          </div>
                        ) : isNativeVideo ? (
                          <video
                            src={v.url}
                            poster={cardPoster || undefined}
                            controls
                            className="w-full rounded-lg max-h-60 bg-black border border-violet-200 shadow-sm"
                          />
                        ) : (
                          <button
                            type="button"
                            onClick={() => setStorefrontPreviewVideo(v)}
                            className="w-full relative rounded-lg overflow-hidden border border-violet-300 bg-slate-900 text-white text-left group cursor-pointer shadow-sm"
                          >
                            {cardPoster ? (
                              <img
                                src={cardPoster}
                                alt={v.title}
                                referrerPolicy="no-referrer"
                                className="w-full h-44 object-cover opacity-75 group-hover:opacity-90 group-hover:scale-[1.02] transition-all duration-300"
                              />
                            ) : (
                              <div className="w-full h-36 flex items-center justify-center bg-gradient-to-br from-violet-950 via-slate-900 to-indigo-950">
                                <Film className="w-10 h-10 text-violet-300" />
                              </div>
                            )}
                            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-950/35 group-hover:bg-slate-950/20 transition">
                              <span className="w-12 h-12 rounded-full bg-violet-600 group-hover:bg-violet-500 text-white flex items-center justify-center shadow-xl ring-4 ring-white/30 group-hover:scale-110 transition-transform">
                                <Play className="w-6 h-6 fill-white ml-0.5" />
                              </span>
                              <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white/95 text-slate-900 text-xs font-extrabold shadow">
                                Lancer la vidéo produit
                              </span>
                            </div>
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        );
      }

      case 'title_brand':
        return (
          <div key={block.key} className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs" style={{ color: theme.mutedColor }}>
              {brand && (
                <button
                  type="button"
                  onClick={() => setRoute({ page: 'brand', brandId: brand.id })}
                  className="font-semibold uppercase tracking-wide hover:underline cursor-pointer"
                  style={{ color: theme.primaryColor }}
                >
                  {brand.name}
                </button>
              )}
              <span className="font-mono">SKU : {selVar ? selVar.sku : prod.sku}</span>
              {(selVar?.ean13 || prod.ean13) && <span className="font-mono">EAN : {selVar?.ean13 || prod.ean13}</span>}
            </div>
            <h1
              className="font-bold leading-tight"
              style={{
                color: block.textColor || theme.textColor,
                fontSize: `${block.fontSizePx || 28}px`,
                fontFamily: theme.fontDisplay,
              }}
            >
              {loc.name}
            </h1>
            {loc.shortDescription && (
              <SafeRichHtmlDisplay
                html={loc.shortDescription}
                className="text-sm pt-1 [&_p]:mb-1.5 [&_p:last-child]:mb-0"
                style={{ color: theme.mutedColor }}
              />
            )}
          </div>
        );

      case 'promo_badge':
        if (!promo || !(promo.displayZones || []).includes('product_page')) return null;
        return (
          <div
            key={block.key}
            className="inline-flex flex-wrap items-center gap-2 px-3 py-1.5 rounded text-xs font-bold"
            style={{
              backgroundColor: promo.badgeBgColor || theme.promoColor,
              color: promo.badgeTextColor || '#FFFFFF',
            }}
          >
            {promo.showLogo && promo.badgeLogoUrl && (
              <img src={promo.badgeLogoUrl} alt="" className="w-4 h-4 object-contain" />
            )}
            <Tag className="w-3.5 h-3.5" />
            <span>
              {promo.badgeText || promo.name} (-{promo.discountValue}
              {promo.discountType === 'percentage' ? '%' : '€'})
            </span>
            {promo.showEndDate && promo.endDate && (
              <span className="font-normal opacity-90">
                · Fin le {formatDateFr(promo.endDate)}
              </span>
            )}
          </div>
        );

      case 'price':
        return (
          <div key={block.key} className="flex items-baseline gap-3 flex-wrap pt-1">
            <span
              className="font-bold font-mono tabular-nums"
              style={{
                color: promo ? theme.promoColor : block.textColor || theme.priceColor,
                fontSize: `${block.fontSizePx || ov.priceFontSizePx || 28}px`,
              }}
            >
              {formatMoney(finalTtc, findCurrency(catalog.currencies, selectedCurrencyIso), { convertFromEur: true })}
            </span>
            {promo && promo.showBeforeAfterPrice && (
              <span className="text-base line-through font-mono" style={{ color: theme.mutedColor }}>
                {formatMoney(baseTtc, findCurrency(catalog.currencies, selectedCurrencyIso), { convertFromEur: true })}
              </span>
            )}
            <span className="text-xs" style={{ color: theme.mutedColor }}>
              TTC (TVA incluse)
            </span>
          </div>
        );

      case 'stock_delay': {
        const prodCondition = (catalog.productConditions || []).find(
          (c) => c.id === prod.conditionId && c.isActive && c.showOnStorefront
        );
        const prodWarranty = (catalog.productWarranties || []).find(
          (w) => w.id === prod.warrantyId && w.isActive && w.showOnStorefront
        );
        return (
          <div
            key={block.key}
            className="p-3 rounded-md border space-y-1.5 text-xs"
            style={{ borderColor: theme.borderColor, backgroundColor: theme.surfaceBg }}
          >
            <div className="flex items-center gap-2 font-semibold">
              {badge?.showLogo && badge.logoUrl ? (
                <img src={badge.logoUrl} alt="" className="w-5 h-5 object-contain" />
              ) : (
                renderStockIcon(inStock)
              )}
              <span style={{ color: inStock ? badge?.color || ov.stockInColor || '#059669' : ov.stockOutColor || '#DC2626' }}>
                {badge?.label || (inStock ? 'En stock — Expédition rapide' : 'Temporairement en rupture')}
              </span>
            </div>
            {badge?.subLabel && <div style={{ color: theme.mutedColor }}>{badge.subLabel}</div>}
            {(prodCondition || prodWarranty) && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {prodCondition && (
                  <span
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-semibold"
                    style={{
                      borderColor: prodCondition.badgeColor || '#10B981',
                      color: prodCondition.badgeColor || '#065F46',
                      backgroundColor: '#FFFFFF',
                    }}
                    title={prodCondition.description || prodCondition.name}
                  >
                    <CheckCircle2 className="w-3 h-3" />
                    <span>État : {prodCondition.name}</span>
                  </span>
                )}
                {prodWarranty && (
                  <span
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-blue-200 bg-blue-50 text-blue-800 text-[11px] font-semibold"
                    title={prodWarranty.description || prodWarranty.name}
                  >
                    <ShieldCheck className="w-3 h-3" />
                    <span>Garantie : {prodWarranty.name}</span>
                  </span>
                )}
              </div>
            )}
            {catalog.company?.showPrepOnProduct && (
              <div className="flex items-center gap-1.5 pt-1 text-[11px]" style={{ color: theme.mutedColor }}>
                {catalog.company.showPrepLogo && catalog.company.prepDelayLogoUrl ? (
                  <img src={catalog.company.prepDelayLogoUrl} alt="" className="w-4 h-4 object-contain" />
                ) : (
                  <Clock className="w-3.5 h-3.5" />
                )}
                <span>
                  Délai de préparation : {catalog.company.prepDelayMin} à {catalog.company.prepDelayMax}{' '}
                  {catalog.company.prepDelayUnit}
                </span>
              </div>
            )}
          </div>
        );
      }

      case 'variants':
        if (prod.variants.length === 0) return null;
        return (
          <div key={block.key} className="space-y-2">
            <div className="text-xs font-semibold" style={{ color: theme.textColor }}>
              Choisissez votre déclinaison :
            </div>
            <div className="flex flex-wrap gap-2">
              {prod.variants.map((v) => {
                const active = selVarId === v.id;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setSelectedVariantByProd((prev) => ({ ...prev, [prod.id]: v.id }))}
                    className="px-3 py-1.5 text-xs font-medium rounded border cursor-pointer transition-colors"
                    style={{
                      borderColor: active ? theme.primaryColor : theme.borderColor,
                      backgroundColor: active ? theme.primaryColor : theme.surfaceBg,
                      color: active ? '#FFFFFF' : theme.textColor,
                    }}
                  >
                    {v.label} · {formatMoney(v.salePriceTtc, findCurrency(catalog.currencies, selectedCurrencyIso), { convertFromEur: true })}
                  </button>
                );
              })}
            </div>
          </div>
        );

      case 'add_to_cart': {
        const isFav = wishlistIds.includes(prod.id);
        const alertKey = `${prod.id}:${selVarId ?? 0}`;
        const isAlertSubscribed = Boolean(stockAlertSubscribedKeys[alertKey]);
        return (
          <div key={block.key} className="pt-1 space-y-3">
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                disabled={!inStock}
                onClick={() => addToCart(prod.id, selVarId, 1)}
                className="flex-1 min-w-[200px] py-3 px-6 text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40 hover:opacity-90"
                style={{
                  backgroundColor: ov.addToCartBg || theme.primaryColor,
                  color: ov.addToCartText || '#FFFFFF',
                  borderRadius: btnRadius,
                }}
              >
                {renderAddToCartIcon()}
                <span>{inStock ? ov.addToCartLabel || 'Ajouter au panier' : 'Actuellement en rupture de stock'}</span>
              </button>
              <button
                type="button"
                onClick={() => void toggleWishlist(prod.id)}
                className={`py-3 px-4 text-xs font-bold flex items-center justify-center gap-1.5 border cursor-pointer transition-colors ${
                  isFav
                    ? 'bg-rose-50 border-rose-300 text-rose-700 hover:bg-rose-100'
                    : 'bg-white border-slate-300 text-slate-700 hover:border-rose-300 hover:text-rose-600'
                }`}
                style={{ borderRadius: btnRadius }}
                title={isFav ? 'Retirer de mes favoris' : 'Ajouter à mes favoris'}
              >
                <Heart className={`w-4 h-4 ${isFav ? 'fill-rose-600 text-rose-600' : ''}`} />
                <span>{isFav ? 'Dans vos favoris' : 'Favoris'}</span>
              </button>
            </div>

            {/* [P2-2] Alerte retour en stock en libre-service */}
            {!inStock && (
              <div className="p-3.5 rounded-lg border border-amber-300 bg-amber-50/90 space-y-2.5 text-xs">
                <div className="flex items-center gap-2 font-bold text-amber-950">
                  <BellRing className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>Prévenez-moi dès le retour en stock</span>
                </div>
                {isAlertSubscribed ? (
                  <div className="flex items-center gap-2 text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md px-3 py-2 font-semibold">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>Inscription confirmée ! Vous recevrez un email automatiquement dès la remise en stock.</span>
                  </div>
                ) : (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleSubscribeStockAlert(prod.id, selVarId);
                    }}
                    className="flex flex-wrap items-center gap-2"
                  >
                    <input
                      type="email"
                      required
                      value={stockAlertEmail || portalData?.customer?.email || ''}
                      onChange={(e) => setStockAlertEmail(e.target.value)}
                      placeholder="Votre adresse email..."
                      className="flex-1 min-w-[200px] px-3 py-2 rounded-md border border-amber-300 bg-white text-slate-900 text-xs"
                    />
                    <button
                      type="submit"
                      disabled={stockAlertBusy}
                      className="px-4 py-2 rounded-md bg-amber-700 hover:bg-amber-800 text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <BellRing className="w-3.5 h-3.5" />
                      <span>{stockAlertBusy ? 'Enregistrement...' : 'M’avertir par email'}</span>
                    </button>
                  </form>
                )}
              </div>
            )}
          </div>
        );
      }

      case 'carriers_info':
        if (!sfConfig.showCarriersOnProduct || catalog.carriers.length === 0) return null;
        return (
          <div
            key={block.key}
            className="p-3.5 rounded-md border space-y-2 text-xs"
            style={{ borderColor: theme.borderColor, backgroundColor: theme.surfaceBg }}
          >
            <div className="font-semibold flex items-center gap-1.5" style={{ color: theme.textColor }}>
              <Truck className="w-4 h-4" style={{ color: theme.accentColor }} />
              <span>Modes de livraison & délais estimés</span>
            </div>
            <div className="space-y-1.5">
              {catalog.carriers.map((cr) => (
                <div key={cr.id} className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {cr.logoUrl && <img src={cr.logoUrl} alt={cr.name} className="w-6 h-4 object-contain" />}
                    <span className="font-medium" style={{ color: theme.textColor }}>
                      {cr.name}
                    </span>
                    <span style={{ color: theme.mutedColor }}>({cr.delayText})</span>
                  </div>
                  <span className="font-mono font-semibold" style={{ color: theme.textColor }}>
                    {cr.freeShippingThreshold > 0 && finalTtc >= cr.freeShippingThreshold
                      ? 'Offert'
                      : formatEur(((cr.ranges?.[0]?.priceHt ?? 5.9) + cr.handlingFeeHt) * 1.2)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        );

      case 'standards':
        if (prodStandards.length === 0 && !prod.customComplianceNote) return null;
        return (
          <div
            key={block.key}
            className="p-3.5 rounded-md border space-y-2 text-xs"
            style={{ borderColor: theme.borderColor, backgroundColor: theme.surfaceBg }}
          >
            <div className="font-semibold flex items-center gap-1.5" style={{ color: theme.textColor }}>
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <span>Normes & Conformité FR / UE</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {prodStandards.map((st) => (
                <span
                  key={st.id}
                  title={st.mandatoryText || st.description}
                  className="px-2 py-0.5 rounded border text-[11px] font-bold bg-emerald-50 border-emerald-200 text-emerald-800"
                >
                  {st.code} ({st.region}) — {st.name}
                </span>
              ))}
            </div>
            {prod.customComplianceNote && (
              <p className="text-[11px]" style={{ color: theme.mutedColor }}>
                {prod.customComplianceNote}
              </p>
            )}
          </div>
        );

      case 'manuals_info':
        if (!prod.hasManual) return null;
        return (
          <div
            key={block.key}
            className="p-3 rounded-md border border-indigo-200 bg-indigo-50/70 text-xs text-indigo-900 flex items-center gap-2"
          >
            <BookOpen className="w-4 h-4 text-indigo-700 shrink-0" />
            <span>
              <strong>Notice / Mode d’emploi PDF multilingue inclus</strong> — téléchargeable automatiquement dans votre espace <strong>Mon Compte</strong> après validation de commande.
            </span>
          </div>
        );

      case 'description': {
        const sheetFeatures = (prod.features || []).filter((f) => f.showInProductSheet !== false);
        return (
          <div key={block.key} className="space-y-4">
            <div
              className="p-5 rounded-md border space-y-2"
              style={{ borderColor: theme.borderColor, backgroundColor: theme.surfaceBg }}
            >
              <h2 className="text-base font-bold" style={{ color: theme.textColor, fontFamily: theme.fontDisplay }}>
                Description détaillée
              </h2>
              <SafeRichHtmlDisplay
                html={loc.description || loc.shortDescription || 'Fiche technique complète disponible.'}
                className="text-sm leading-relaxed"
                style={{ color: theme.textColor }}
              />
            </div>
            {sheetFeatures.length > 0 && (
              <div
                className="p-5 rounded-md border space-y-3"
                style={{ borderColor: theme.borderColor, backgroundColor: theme.surfaceBg }}
              >
                <h2 className="text-base font-bold" style={{ color: theme.textColor, fontFamily: theme.fontDisplay }}>
                  Fiche technique &amp; Caractéristiques
                </h2>
                <div className="overflow-hidden rounded border" style={{ borderColor: theme.borderColor }}>
                  <table className="w-full text-sm">
                    <tbody>
                      {sheetFeatures.map((feat, fIdx) => {
                        const featLabel =
                          (lang !== 'fr' && (feat.translations?.[lang]?.publicName || feat.translations?.[lang]?.name)) ||
                          feat.publicName ||
                          feat.name;
                        const featVal =
                          (lang !== 'fr' && feat.valueTranslations?.[lang]) || feat.value;
                        return (
                          <tr
                            key={`${feat.featureId}-${fIdx}`}
                            style={{
                              backgroundColor: fIdx % 2 === 0 ? 'transparent' : 'rgba(148, 163, 184, 0.08)',
                              borderTop: fIdx > 0 ? `1px solid ${theme.borderColor}` : undefined,
                            }}
                          >
                            <td className="px-4 py-2.5 font-semibold w-2/5 opacity-80">{featLabel}</td>
                            <td className="px-4 py-2.5">
                              {featVal}
                              {feat.unit ? ` ${feat.unit}` : ''}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        );
      }

      case 'related_products': {
        const related = catalog.products.filter((x) => x.id !== prod.id).slice(0, 4);
        if (related.length === 0) return null;
        return (
          <div key={block.key} className="space-y-4 pt-4">
            <h3 className="text-lg font-bold" style={{ color: theme.textColor, fontFamily: theme.fontDisplay }}>
              Vous aimerez aussi
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {related.map(renderProductCard)}
            </div>
          </div>
        );
      }

      default:
        return null;
    }
  };

  return (
    <div
      className="min-h-screen flex flex-col"
      style={{
        backgroundColor: theme.canvasBg,
        color: theme.textColor,
        fontFamily: theme.fontBody,
        fontSize: `${ov.bodyFontSizePx || 15}px`,
      }}
    >
      {/* Top Admin Browsing Mode Bar + Live Drag & Drop Editor */}
      {(isAdminMode || onBackToAdmin) && (
        <div className="sticky top-0 z-40 bg-indigo-950 text-white border-b border-indigo-800 shadow-md">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2 text-xs flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="px-2.5 py-0.5 rounded bg-amber-400 text-slate-950 text-[11px] font-extrabold inline-flex items-center gap-1">
                <Shield className="w-3.5 h-3.5" />
                Vous naviguez en mode Admin
              </span>
              <span className="text-indigo-200">
                Connecté : <strong className="text-white">{adminEmployeeName}</strong> ({adminRoleName}) · Thème :{' '}
                <strong className="text-white">{theme.name}</strong>
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {!liveEditMode ? (
                <button
                  type="button"
                  onClick={openLiveEditor}
                  className="px-3 py-1 bg-indigo-700 hover:bg-indigo-600 text-white rounded font-semibold inline-flex items-center gap-1.5 cursor-pointer border border-indigo-500"
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span>Éditeur Drag &amp; Drop en direct</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={savingLiveLayout}
                    onClick={saveLiveLayout}
                    className="px-3 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{savingLiveLayout ? 'Enregistrement...' : 'Enregistrer les réglages'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLiveEditMode(false);
                      setDraftSfConfig(null);
                    }}
                    className="px-2.5 py-1 bg-indigo-900 hover:bg-indigo-800 text-indigo-100 rounded font-medium cursor-pointer border border-indigo-700"
                  >
                    Annuler
                  </button>
                </>
              )}
              {onBackToAdmin && (
                <button
                  type="button"
                  onClick={onBackToAdmin}
                  className="px-3 py-1 bg-white text-slate-900 hover:bg-slate-100 rounded font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Retour Administration</span>
                </button>
              )}
            </div>
          </div>

          {/* Interactive Contextual Drag & Drop Drawer */}
          {liveEditMode && draftSfConfig && (
            <div className="bg-slate-900 border-t border-indigo-800/80 text-slate-100">
              <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="font-bold text-amber-300 mr-1">Zone à organiser (Glisser-déposer) :</span>
                    {(
                      [
                        { id: 'header', label: 'En-tête (Logo, Recherche, Compte, Panier)' },
                        { id: 'nav', label: 'Menu supérieur (Liens du haut)' },
                        { id: 'home', label: 'Sections Accueil' },
                        { id: 'product', label: 'Blocs Fiche Produit' },
                        { id: 'footer', label: 'Colonnes Pied de page (Bas)' },
                      ] as const
                    ).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setLiveEditTab(t.id)}
                        className={`px-2.5 py-1 rounded font-semibold cursor-pointer ${
                          liveEditTab === t.id
                            ? 'bg-indigo-600 text-white'
                            : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                  <span className="text-[11px] text-slate-400">
                    Glissez les blocs pour réorganiser ou cliquez sur l’œil pour masquer/afficher, puis cliquez « Enregistrer les réglages ».
                  </span>
                </div>

                {/* Header widgets list */}
                {liveEditTab === 'header' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
                    {(draftSfConfig.headerWidgets || DEFAULT_STOREFRONT_CONFIG.headerWidgets || []).map((w, idx, arr) => (
                      <div
                        key={w.key}
                        draggable
                        onDragStart={() => setDragIndex(idx)}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={() => {
                          if (dragIndex === null) return;
                          const next = reorderArray(arr, dragIndex, idx).map((item, i) => ({ ...item, order: i + 1 }));
                          setDraftSfConfig({ ...draftSfConfig, headerWidgets: next });
                          setDragIndex(null);
                        }}
                        className={`p-2 rounded border text-xs flex items-center justify-between gap-2 cursor-move ${
                          w.visible ? 'bg-slate-800 border-indigo-500/60' : 'bg-slate-800/40 border-slate-700 opacity-60'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 truncate">
                          <GripVertical className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                          <span className="truncate font-medium">{w.label}</span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              const next = arr.map((item, i) => (i === idx ? { ...item, visible: !item.visible } : item));
                              setDraftSfConfig({
                                ...draftSfConfig,
                                headerWidgets: next,
                                showAccountLinkNextToCart:
                                  w.key === 'account' ? !w.visible : draftSfConfig.showAccountLinkNextToCart,
                              });
                            }}
                            className="p-1 rounded hover:bg-slate-700 cursor-pointer"
                            title={w.visible ? 'Masquer' : 'Afficher'}
                          >
                            {w.visible ? <Eye className="w-3.5 h-3.5 text-emerald-400" /> : <EyeOff className="w-3.5 h-3.5 text-slate-400" />}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Nav links list */}
                {liveEditTab === 'nav' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2">
                    {(draftSfConfig.navItems || DEFAULT_STOREFRONT_CONFIG.navItems || []).map((n, idx, arr) => (
                      <div
                        key={n.key}
                        draggable
                        onDragStart={() => setDragIndex(idx)}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={() => {
                          if (dragIndex === null) return;
                          const next = reorderArray(arr, dragIndex, idx).map((item, i) => ({ ...item, order: i + 1 }));
                          setDraftSfConfig({ ...draftSfConfig, navItems: next });
                          setDragIndex(null);
                        }}
                        className={`p-2 rounded border text-xs flex items-center justify-between gap-2 cursor-move ${
                          n.visible ? 'bg-slate-800 border-indigo-500/60' : 'bg-slate-800/40 border-slate-700 opacity-60'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 truncate">
                          <GripVertical className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                          <span className="truncate font-medium">{n.label}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const next = arr.map((item, i) => (i === idx ? { ...item, visible: !item.visible } : item));
                            setDraftSfConfig({ ...draftSfConfig, navItems: next });
                          }}
                          className="p-1 rounded hover:bg-slate-700 cursor-pointer"
                        >
                          {n.visible ? <Eye className="w-3.5 h-3.5 text-emerald-400" /> : <EyeOff className="w-3.5 h-3.5 text-slate-400" />}
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {/* Home sections list */}
                {liveEditTab === 'home' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                    {draftSfConfig.homeSections.map((sec, idx, arr) => (
                      <div
                        key={sec.id}
                        draggable
                        onDragStart={() => setDragIndex(idx)}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={() => {
                          if (dragIndex === null) return;
                          const next = reorderArray(arr, dragIndex, idx).map((item, i) => ({ ...item, order: i + 1 }));
                          setDraftSfConfig({ ...draftSfConfig, homeSections: next });
                          setDragIndex(null);
                        }}
                        className={`p-2 rounded border text-xs flex items-center justify-between gap-2 cursor-move ${
                          sec.visible ? 'bg-slate-800 border-indigo-500/60' : 'bg-slate-800/40 border-slate-700 opacity-60'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 truncate">
                          <GripVertical className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                          <span className="truncate font-medium">{sec.title}</span>
                        </div>
                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              const next = reorderArray(arr, idx, Math.max(0, idx - 1)).map((item, i) => ({ ...item, order: i + 1 }));
                              setDraftSfConfig({ ...draftSfConfig, homeSections: next });
                            }}
                            className="p-1 hover:bg-slate-700 rounded cursor-pointer"
                            title="Monter"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const next = reorderArray(arr, idx, Math.min(arr.length - 1, idx + 1)).map((item, i) => ({ ...item, order: i + 1 }));
                              setDraftSfConfig({ ...draftSfConfig, homeSections: next });
                            }}
                            className="p-1 hover:bg-slate-700 rounded cursor-pointer"
                            title="Descendre"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const next = arr.map((item, i) => (i === idx ? { ...item, visible: !item.visible } : item));
                              setDraftSfConfig({ ...draftSfConfig, homeSections: next });
                            }}
                            className="p-1 hover:bg-slate-700 rounded cursor-pointer"
                          >
                            {sec.visible ? <Eye className="w-3.5 h-3.5 text-emerald-400" /> : <EyeOff className="w-3.5 h-3.5 text-slate-400" />}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Product Detail Page blocks */}
                {liveEditTab === 'product' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                    {draftSfConfig.productPageBlocks.map((blk, idx, arr) => (
                      <div
                        key={blk.key}
                        draggable
                        onDragStart={() => setDragIndex(idx)}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={() => {
                          if (dragIndex === null) return;
                          const next = reorderArray(arr, dragIndex, idx).map((item, i) => ({ ...item, order: i + 1 }));
                          setDraftSfConfig({ ...draftSfConfig, productPageBlocks: next });
                          setDragIndex(null);
                        }}
                        className={`p-2 rounded border text-xs flex items-center justify-between gap-2 cursor-move ${
                          blk.visible ? 'bg-slate-800 border-indigo-500/60' : 'bg-slate-800/40 border-slate-700 opacity-60'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 truncate">
                          <GripVertical className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                          <span className="truncate font-medium">{blk.label}</span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <select
                            value={blk.zone}
                            onChange={(e) => {
                              const zone = e.target.value as 'left' | 'right' | 'bottom';
                              const next = arr.map((item, i) => (i === idx ? { ...item, zone } : item));
                              setDraftSfConfig({ ...draftSfConfig, productPageBlocks: next });
                            }}
                            className="bg-slate-900 border border-slate-700 rounded px-1 py-0.5 text-[10px]"
                          >
                            <option value="left">Gauche</option>
                            <option value="right">Droite</option>
                            <option value="bottom">Bas</option>
                          </select>
                          <button
                            type="button"
                            onClick={() => {
                              const next = arr.map((item, i) => (i === idx ? { ...item, visible: !item.visible } : item));
                              setDraftSfConfig({ ...draftSfConfig, productPageBlocks: next });
                            }}
                            className="p-1 hover:bg-slate-700 rounded cursor-pointer"
                          >
                            {blk.visible ? <Eye className="w-3.5 h-3.5 text-emerald-400" /> : <EyeOff className="w-3.5 h-3.5 text-slate-400" />}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Footer columns */}
                {liveEditTab === 'footer' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                    {draftSfConfig.footerColumns.map((col, idx, arr) => (
                      <div
                        key={col.key}
                        draggable
                        onDragStart={() => setDragIndex(idx)}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={() => {
                          if (dragIndex === null) return;
                          const next = reorderArray(arr, dragIndex, idx);
                          setDraftSfConfig({ ...draftSfConfig, footerColumns: next });
                          setDragIndex(null);
                        }}
                        className={`p-2 rounded border text-xs flex items-center justify-between gap-2 cursor-move ${
                          col.visible ? 'bg-slate-800 border-indigo-500/60' : 'bg-slate-800/40 border-slate-700 opacity-60'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 truncate">
                          <GripVertical className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                          <span className="truncate font-medium">{col.title}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const next = arr.map((item, i) => (i === idx ? { ...item, visible: !item.visible } : item));
                            setDraftSfConfig({ ...draftSfConfig, footerColumns: next });
                          }}
                          className="p-1 hover:bg-slate-700 rounded cursor-pointer"
                        >
                          {col.visible ? <Eye className="w-3.5 h-3.5 text-emerald-400" /> : <EyeOff className="w-3.5 h-3.5 text-slate-400" />}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Marketplace Signature Promo Strip (Item T) */}
      {theme.promoStripLabel && (
        <div
          className="w-full px-4 py-1.5 text-center text-[11px] font-bold tracking-wide flex items-center justify-center gap-2"
          style={{
            backgroundColor: theme.promoStripBg || theme.primaryColor,
            color: theme.promoStripText || '#FFFFFF',
          }}
        >
          {theme.marketplaceStyle === 'temu' || theme.marketplaceStyle === 'banggood' ? (
            <Zap className="w-3.5 h-3.5 shrink-0" />
          ) : theme.marketplaceStyle === 'aliexpress' || theme.marketplaceStyle === 'cdiscount' ? (
            <Flame className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
          )}
          <span>{theme.promoStripLabel}</span>
        </div>
      )}

      {/* Storefront Header (Dynamically ordered by Drag & Drop config + Marketplace Styles) */}
      {(() => {
        const mfCfg: StorefrontMenusFiltersConfig = {
          ...DEFAULT_MENUS_FILTERS_CONFIG,
          ...(sfConfig.menusFiltersConfig || {}),
          menuStyle: {
            ...DEFAULT_MENUS_FILTERS_CONFIG.menuStyle,
            ...(sfConfig.menusFiltersConfig?.menuStyle || {}),
          },
          menuItems:
            Array.isArray(sfConfig.menusFiltersConfig?.menuItems) &&
            sfConfig.menusFiltersConfig!.menuItems.length > 0
              ? sfConfig.menusFiltersConfig!.menuItems
              : DEFAULT_MENUS_FILTERS_CONFIG.menuItems,
          filters:
            Array.isArray(sfConfig.menusFiltersConfig?.filters) &&
            sfConfig.menusFiltersConfig!.filters.length > 0
              ? sfConfig.menusFiltersConfig!.filters
              : DEFAULT_MENUS_FILTERS_CONFIG.filters,
        };
        const mfActive = catalog.menusFiltersEnabled !== false && mfCfg.enabled;
        const useCustomMenu = mfActive && mfCfg.useCustomMenuItems;
        const showTopNav = !useCustomMenu || mfCfg.menuPlacement === 'top_horizontal' || mfCfg.menuPlacement === 'both';

        const countForMenuItem = (m: StorefrontCustomMenuItem): number | null => {
          if (!m.showProductCount) return null;
          if (m.linkType === 'all_products') return catalog.products.length;
          if (m.linkType === 'promotions') return catalog.products.filter((p) => getAutoPromoForProduct(p) !== null).length;
          if (m.linkType === 'category' && m.categoryId) {
            return catalog.products.filter(
              (p) =>
                p.categoryId === m.categoryId ||
                p.subCategoryId === m.categoryId ||
                p.defaultCategoryId === m.categoryId ||
                (p.categoryIds || []).includes(m.categoryId!)
            ).length;
          }
          return null;
        };

        const navigateCustomMenu = (
          linkType: string,
          opts?: { categoryId?: number | null; cmsSlug?: string; customUrl?: string }
        ) => {
          setOpenMegaMenuId(null);
          if (linkType === 'home') {
            setSearchQuery('');
            setRoute({ page: 'home' });
          } else if (linkType === 'all_products') {
            setRoute({ page: 'category', categoryId: null });
          } else if (linkType === 'category') {
            setRoute({ page: 'category', categoryId: opts?.categoryId ?? null });
          } else if (linkType === 'promotions') {
            setRoute({ page: 'promotions' });
          } else if (linkType === 'cms' && opts?.cmsSlug) {
            setRoute({ page: 'cms', slug: opts.cmsSlug });
          } else if (linkType === 'contact') {
            setContactSent(false);
            setRoute({ page: 'contact' });
          } else if (linkType === 'custom_url' && opts?.customUrl && /^https?:\/\//i.test(opts.customUrl)) {
            window.location.href = opts.customUrl;
          }
        };

        const visibleCustomMenuItems = mfCfg.menuItems
          .filter((m) => {
            if (!m.visible) return false;
            const pages = m.visibilityPages || ['all'];
            if (pages.includes('all')) return true;
            return pages.includes(route.page as any);
          })
          .sort((a, b) => a.order - b.order);

        const navBg = mfActive && mfCfg.menuStyle.bgColor ? mfCfg.menuStyle.bgColor : theme.subHeaderBg || theme.headerBg;
        const navText = mfActive && mfCfg.menuStyle.textColor ? mfCfg.menuStyle.textColor : theme.subHeaderText || theme.headerText;
        const navAccent = mfActive && mfCfg.menuStyle.accentColor ? mfCfg.menuStyle.accentColor : theme.accentColor;

        return (
          <header
            className={`sticky ${isAdminMode || onBackToAdmin ? 'top-10' : 'top-0'} z-30 border-b ${liveEditMode ? 'ring-2 ring-indigo-500/50' : ''}`}
            style={{
              backgroundColor: theme.headerBg,
              color: theme.headerText,
              borderColor: theme.borderColor,
            }}
            onMouseLeave={() => setOpenMegaMenuId(null)}
          >
            <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-4">
              {[...(sfConfig.headerWidgets || DEFAULT_STOREFRONT_CONFIG.headerWidgets || [])]
                .filter((w) => w.visible)
                .sort((a, b) => a.order - b.order)
                .map((w) => {
                  if (w.key === 'logo') {
                    return (
                      <button
                        key="logo"
                        type="button"
                        onClick={() => setRoute({ page: 'home' })}
                        className="flex items-center gap-2.5 cursor-pointer text-left"
                      >
                        {catalog.company?.storefrontLogoUrl || catalog.company?.logoUrl ? (
                          <img
                            src={catalog.company.storefrontLogoUrl || catalog.company.logoUrl}
                            alt="Logo boutique"
                            className="h-9 max-w-[140px] object-contain"
                          />
                        ) : (
                          <div
                            className="w-9 h-9 rounded flex items-center justify-center font-bold text-white"
                            style={{ backgroundColor: theme.primaryColor }}
                          >
                            {(catalog.company?.tradeName || 'B')[0]}
                          </div>
                        )}
                        <span
                          className={`font-bold text-base tracking-tight ${theme.marketplaceStyle === 'shein' ? 'uppercase tracking-widest' : ''}`}
                          style={{ fontFamily: theme.fontDisplay }}
                        >
                          {catalog.company?.tradeName || catalog.company?.companyName || 'Ma Boutique'}
                        </span>
                      </button>
                    );
                  }
                  if (w.key === 'search') {
                    const isPillSearch =
                      theme.marketplaceStyle === 'aliexpress' ||
                      theme.marketplaceStyle === 'temu' ||
                      theme.marketplaceStyle === 'ebay';
                    return (
                      <div key="search" className="flex-1 max-w-xl min-w-[210px] relative flex items-center">
                        <input
                          type="text"
                          value={searchQuery}
                          onChange={(e) => {
                            setSearchQuery(e.target.value);
                            if (e.target.value.trim() && route.page !== 'category') {
                              setRoute({ page: 'category', categoryId: null });
                            }
                          }}
                          placeholder="Rechercher un produit, une marque, un SKU..."
                          className={`w-full pl-4 pr-11 py-2 text-xs bg-white text-slate-900 focus:outline-none ${
                            isPillSearch ? 'rounded-full border-2' : 'rounded-md border'
                          }`}
                          style={{
                            borderColor: theme.searchAccent || theme.borderColor,
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => setRoute({ page: 'category', categoryId: null })}
                          aria-label="Rechercher"
                          className={`absolute right-0.5 top-0.5 bottom-0.5 px-3.5 flex items-center justify-center cursor-pointer ${
                            isPillSearch ? 'rounded-full' : 'rounded-r'
                          }`}
                          style={{
                            backgroundColor: theme.searchAccent || theme.primaryColor,
                            color: theme.marketplaceStyle === 'amazon' ? '#111111' : '#FFFFFF',
                          }}
                        >
                          <Search className="w-4 h-4" />
                        </button>
                      </div>
                    );
                  }
                  if (w.key === 'lang' && (catalog.languages.length > 1 || (catalog.currencies || []).filter((c) => c.isActive).length > 1)) {
                    const activeCurs = (catalog.currencies || []).filter((c) => c.isActive);
                    return (
                      <div key="lang" className="flex items-center gap-2">
                        {catalog.languages.length > 1 && (
                          <div className="flex items-center gap-1 border rounded px-2 py-1 text-xs" style={{ borderColor: theme.borderColor }}>
                            <Globe className="w-3.5 h-3.5 opacity-70" />
                            <select
                              value={lang}
                              onChange={(e) => setLang(e.target.value)}
                              className="bg-transparent text-xs font-semibold uppercase focus:outline-none cursor-pointer"
                              style={{ color: theme.headerText }}
                            >
                              {catalog.languages.map((l) => (
                                <option key={l.id} value={l.isoCode} className="text-slate-900">
                                  {l.isoCode.toUpperCase()}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                        {activeCurs.length > 1 && (
                          <div className="flex items-center gap-1 border rounded px-2 py-1 text-xs" style={{ borderColor: theme.borderColor }}>
                            <select
                              aria-label="Devise boutique"
                              value={selectedCurrencyIso}
                              onChange={(e) => setSelectedCurrencyIso(e.target.value)}
                              className="bg-transparent text-xs font-semibold focus:outline-none cursor-pointer"
                              style={{ color: theme.headerText }}
                            >
                              {activeCurs.map((c) => (
                                <option key={c.isoCode} value={c.isoCode} className="text-slate-900">
                                  {c.symbol} {c.isoCode}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                      </div>
                    );
                  }
                  if (w.key === 'account' && sfConfig.showAccountLinkNextToCart !== false) {
                    return (
                      <div key="account" className="inline-flex items-center gap-1.5">
                        {(portalData || customerAuthCfg.allowGuestCheckout) && (
                          <button
                            type="button"
                            onClick={() => {
                              if (portalData) {
                                setAccountMainTab('favorites');
                              } else {
                                setPortalAuthTab('favorites');
                              }
                              setForgotPwdOpen(false);
                              setRoute({ page: 'account' });
                            }}
                            className="px-2.5 py-2 rounded-md border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:opacity-80"
                            style={{ borderColor: theme.borderColor, color: theme.headerText }}
                            title="Mes produits favoris"
                          >
                            <Heart
                              className={`w-3.5 h-3.5 ${wishlistIds.length > 0 ? 'fill-rose-500 text-rose-500' : ''}`}
                            />
                            <span className="hidden md:inline">Favoris</span>
                            {wishlistIds.length > 0 && (
                              <span className="px-1.5 py-0.2 rounded-full bg-rose-600 text-white font-mono text-[10px]">
                                {wishlistIds.length}
                              </span>
                            )}
                          </button>
                        )}
                        {!portalData && customerAuthCfg.allowGuestCheckout && (
                          <button
                            type="button"
                            onClick={() => {
                              setPortalAuthTab('guest_track');
                              setForgotPwdOpen(false);
                              setRoute({ page: 'account' });
                            }}
                            className="hidden sm:inline-flex px-2.5 py-2 rounded-md border text-xs font-semibold items-center gap-1.5 cursor-pointer hover:opacity-80"
                            style={{ borderColor: theme.borderColor, color: theme.headerText }}
                            title="Suivre une commande passée en mode Invité"
                          >
                            <Truck className="w-3.5 h-3.5" />
                            <span>Suivre ma commande</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setPortalAuthTab('login');
                            setAccountMainTab('orders');
                            setForgotPwdOpen(false);
                            setRoute({ page: 'account' });
                          }}
                          className="px-3 py-2 rounded-md border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:opacity-80"
                          style={{ borderColor: theme.borderColor, color: theme.headerText }}
                        >
                          <User className="w-4 h-4" />
                          <span>{portalData ? portalData.customer.firstName : 'Mon Compte'}</span>
                        </button>
                      </div>
                    );
                  }
                  if (w.key === 'cart') {
                    return (
                      <button
                        key="cart"
                        type="button"
                        onClick={() => setRoute({ page: 'cart' })}
                        className="px-3.5 py-2 text-xs font-semibold inline-flex items-center gap-2 cursor-pointer hover:opacity-90"
                        style={{
                          backgroundColor: theme.primaryColor,
                          color: theme.marketplaceStyle === 'amazon' ? '#111111' : '#FFFFFF',
                          borderRadius: theme.buttonStyle === 'pill' ? '9999px' : '6px',
                        }}
                      >
                        <ShoppingCart className="w-4 h-4" />
                        <span>Panier</span>
                        <span className="px-1.5 py-0.5 rounded-full bg-black/15 font-mono text-[11px]">{cartCount}</span>
                      </button>
                    );
                  }
                  return null;
                })}
            </div>

            {/* Navigation bar (Custom Mega-Menu Builder OR Native Nav) */}
            {showTopNav && (
              <nav
                className="border-t relative"
                style={{
                  borderColor: theme.borderColor,
                  backgroundColor: navBg,
                  color: navText,
                  fontSize: mfActive ? `${mfCfg.menuStyle.fontSizePx || 13}px` : undefined,
                  fontFamily: mfActive && mfCfg.menuStyle.fontFamily ? mfCfg.menuStyle.fontFamily : undefined,
                }}
              >
                <div className="max-w-7xl mx-auto px-4 sm:px-6 flex items-center gap-5 overflow-x-auto py-2.5 text-xs font-medium">
                  {useCustomMenu ? (
                    visibleCustomMenuItems.map((m) => {
                      const hasDropdown = m.subItems.length > 0 || Boolean(m.megaMenu?.enabled);
                      const cnt = countForMenuItem(m);
                      return (
                        <div
                          key={m.id}
                          className="relative shrink-0"
                          onMouseEnter={() => (hasDropdown ? setOpenMegaMenuId(m.id) : setOpenMegaMenuId(null))}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              navigateCustomMenu(m.linkType, {
                                categoryId: m.categoryId,
                                cmsSlug: m.cmsSlug,
                                customUrl: m.customUrl,
                              })
                            }
                            className="whitespace-nowrap cursor-pointer inline-flex items-center gap-1.5 font-semibold hover:opacity-80"
                            style={{
                              color:
                                openMegaMenuId === m.id
                                  ? navAccent
                                  : m.linkType === 'promotions'
                                    ? theme.promoColor
                                    : navText,
                            }}
                          >
                            {renderMenuIcon(m.iconName, 'w-3.5 h-3.5')}
                            <span>{m.label}</span>
                            {cnt !== null && (
                              <span className="px-1.5 py-0.2 rounded-full bg-black/10 text-[10px] font-mono">
                                {cnt}
                              </span>
                            )}
                            {hasDropdown && <ChevronDown className="w-3 h-3 opacity-70" />}
                          </button>
                        </div>
                      );
                    })
                  ) : (
                    [...(sfConfig.navItems || DEFAULT_STOREFRONT_CONFIG.navItems || [])]
                      .filter((n) => n.visible)
                      .sort((a, b) => a.order - b.order)
                      .map((n) => {
                        if (n.key === 'home') {
                          return (
                            <button
                              key="home"
                              type="button"
                              onClick={() => {
                                setSearchQuery('');
                                setRoute({ page: 'home' });
                              }}
                              className={`whitespace-nowrap cursor-pointer hover:underline ${route.page === 'home' ? 'font-bold underline' : ''}`}
                            >
                              Accueil
                            </button>
                          );
                        }
                        if (n.key === 'all_products') {
                          return (
                            <button
                              key="all_products"
                              type="button"
                              onClick={() => setRoute({ page: 'category', categoryId: null })}
                              className={`whitespace-nowrap cursor-pointer hover:underline ${
                                route.page === 'category' && route.categoryId === null ? 'font-bold underline' : ''
                              }`}
                            >
                              Tous les produits
                            </button>
                          );
                        }
                        if (n.key === 'categories') {
                          return (
                            <React.Fragment key="categories">
                              {rootCategories.map((c) => (
                                <button
                                  key={c.id}
                                  type="button"
                                  onClick={() => setRoute({ page: 'category', categoryId: c.id })}
                                  className={`whitespace-nowrap cursor-pointer hover:underline ${
                                    route.page === 'category' && route.categoryId === c.id ? 'font-bold underline' : ''
                                  }`}
                                >
                                  {c.name}
                                </button>
                              ))}
                            </React.Fragment>
                          );
                        }
                        if (n.key === 'promotions') {
                          return (
                            <button
                              key="promotions"
                              type="button"
                              onClick={() => setRoute({ page: 'promotions' })}
                              className="whitespace-nowrap cursor-pointer font-bold inline-flex items-center gap-1"
                              style={{ color: theme.promoColor }}
                            >
                              <Tag className="w-3.5 h-3.5" />
                              <span>Promotions</span>
                            </button>
                          );
                        }
                        if (n.key === 'cms') {
                          return (
                            <React.Fragment key="cms">
                              {headerCmsPages.map((pg) => (
                                <button
                                  key={pg.id}
                                  type="button"
                                  onClick={() => setRoute({ page: 'cms', slug: pg.slug })}
                                  className="whitespace-nowrap cursor-pointer hover:underline"
                                >
                                  {pg.title}
                                </button>
                              ))}
                            </React.Fragment>
                          );
                        }
                        if (n.key === 'contact' && contactCfg.enabled !== false) {
                          return (
                            <button
                              key="contact"
                              type="button"
                              onClick={() => {
                                setContactSent(false);
                                setRoute({ page: 'contact' });
                              }}
                              className="whitespace-nowrap cursor-pointer hover:underline inline-flex items-center gap-1 ml-auto"
                            >
                              <MessageSquare className="w-3.5 h-3.5" />
                              <span>Contact & SAV</span>
                            </button>
                          );
                        }
                        return null;
                      })
                  )}
                </div>

                {/* Rich Mega-Menu / Sub-Menu Dropdown Panel */}
                {useCustomMenu &&
                  openMegaMenuId &&
                  (() => {
                    const activeM = visibleCustomMenuItems.find((x) => x.id === openMegaMenuId);
                    if (!activeM || (activeM.subItems.length === 0 && !activeM.megaMenu?.enabled)) return null;
                    const featuredProds = (activeM.megaMenu?.featuredProductIds || [])
                      .map((pid) => catalog.products.find((p) => p.id === pid))
                      .filter(Boolean) as StorefrontProduct[];
                    return (
                      <div
                        className="absolute left-0 right-0 top-full z-40 shadow-2xl border-b"
                        style={{
                          backgroundColor: theme.surfaceBg,
                          color: theme.textColor,
                          borderColor: theme.borderColor,
                        }}
                      >
                        <div className="max-w-7xl mx-auto px-6 py-5 grid grid-cols-1 md:grid-cols-12 gap-6">
                          {activeM.subItems.length > 0 && (
                            <div className="md:col-span-4 space-y-2">
                              <div className="text-[11px] font-bold uppercase tracking-wider" style={{ color: theme.mutedColor }}>
                                {activeM.label}
                              </div>
                              <div className="grid grid-cols-1 gap-1.5">
                                {activeM.subItems.map((sub) => {
                                  const subCount =
                                    sub.showProductCount && sub.linkType === 'category' && sub.categoryId
                                      ? catalog.products.filter(
                                          (p) =>
                                            p.categoryId === sub.categoryId ||
                                            p.subCategoryId === sub.categoryId ||
                                            p.defaultCategoryId === sub.categoryId ||
                                            (p.categoryIds || []).includes(sub.categoryId!)
                                        ).length
                                      : null;
                                  return (
                                    <button
                                      key={sub.id}
                                      type="button"
                                      onClick={() =>
                                        navigateCustomMenu(sub.linkType, {
                                          categoryId: sub.categoryId,
                                          cmsSlug: sub.cmsSlug,
                                          customUrl: sub.customUrl,
                                        })
                                      }
                                      className="text-left text-xs font-semibold py-1 px-2 rounded hover:bg-slate-100 flex items-center justify-between cursor-pointer"
                                    >
                                      <span>{sub.label}</span>
                                      {subCount !== null && (
                                        <span className="text-[10px] font-mono opacity-60">({subCount})</span>
                                      )}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          {activeM.megaMenu?.enabled && (
                            <div className={`${activeM.subItems.length > 0 ? 'md:col-span-8' : 'md:col-span-12'} grid grid-cols-1 md:grid-cols-3 gap-4`}>
                              {(activeM.megaMenu.bannerTitle || activeM.megaMenu.description || activeM.megaMenu.bannerImageUrl) && (
                                <div
                                  className="p-4 rounded-lg border flex flex-col justify-between gap-2"
                                  style={{ borderColor: theme.borderColor, backgroundColor: theme.canvasBg }}
                                >
                                  {activeM.megaMenu.bannerImageUrl && (
                                    <img
                                      src={activeM.megaMenu.bannerImageUrl}
                                      alt={activeM.megaMenu.bannerTitle || activeM.label}
                                      referrerPolicy="no-referrer"
                                      className="w-full h-24 object-cover rounded"
                                    />
                                  )}
                                  <div>
                                    <div className="font-bold text-sm">{activeM.megaMenu.bannerTitle || activeM.label}</div>
                                    {activeM.megaMenu.description && (
                                      <p className="text-[11px] mt-1" style={{ color: theme.mutedColor }}>
                                        {activeM.megaMenu.description}
                                      </p>
                                    )}
                                  </div>
                                </div>
                              )}
                              {featuredProds.map((fp) => (
                                <button
                                  key={fp.id}
                                  type="button"
                                  onClick={() => {
                                    setOpenMegaMenuId(null);
                                    setActiveImageIdx(0);
                                    setRoute({ page: 'product', productId: fp.id });
                                  }}
                                  className="p-3 rounded-lg border text-left hover:shadow-md transition flex flex-col gap-2 cursor-pointer"
                                  style={{ borderColor: theme.borderColor }}
                                >
                                  {fp.images[0] && (
                                    <img
                                      src={fp.images[0].url}
                                      alt={fp.name}
                                      referrerPolicy="no-referrer"
                                      className="w-full h-24 object-cover rounded"
                                    />
                                  )}
                                  <div className="text-xs font-bold line-clamp-2">{fp.name}</div>
                                  <div className="text-xs font-mono font-bold" style={{ color: theme.priceColor }}>
                                    {formatMoney(fp.salePriceTtc, findCurrency(catalog.currencies, selectedCurrencyIso), {
                                      convertFromEur: true,
                                    })}
                                  </div>
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })()}
              </nav>
            )}
          </header>
        );
      })()}

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-8 space-y-10">
        {/* ==================== 1. HOMEPAGE (DRAG & DROP SECTIONS) ==================== */}
        {route.page === 'home' && (
          <div className="space-y-10">
            {orderedHomeSections.map((sec) => {
              if (sec.type === 'hero') {
                return (
                  <section
                    key={sec.id}
                    className="relative overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-center"
                    style={{
                      backgroundColor: sec.bgColor || theme.surfaceBg,
                      border: `1px solid ${theme.borderColor}`,
                      borderRadius: `${theme.radiusPx}px`,
                    }}
                  >
                    <div className="lg:col-span-6 p-8 sm:p-10 space-y-4">
                      <h1
                        className="font-bold leading-tight"
                        style={{
                          fontFamily: theme.fontDisplay,
                          fontSize: `${sec.titleSizePx || ov.heroTitleSizePx || 38}px`,
                          color: sec.textColor || theme.textColor,
                        }}
                      >
                        {ov.heroTitle || sec.title}
                      </h1>
                      <p className="text-sm sm:text-base leading-relaxed" style={{ color: theme.mutedColor }}>
                        {ov.heroSubtitle || sec.subtitle}
                      </p>
                      <div className="flex flex-wrap gap-3 pt-2">
                        <button
                          type="button"
                          onClick={() => setRoute({ page: 'category', categoryId: null })}
                          className="px-6 py-3 text-sm font-semibold inline-flex items-center gap-2 cursor-pointer hover:opacity-90"
                          style={{
                            backgroundColor: theme.primaryColor,
                            color: '#FFFFFF',
                            borderRadius: theme.buttonStyle === 'pill' ? '9999px' : `${theme.radiusPx}px`,
                          }}
                        >
                          <span>{ov.heroCtaLabel || 'Découvrir la boutique'}</span>
                          <ArrowRight className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setRoute({ page: 'promotions' })}
                          className="px-5 py-3 text-sm font-semibold border cursor-pointer"
                          style={{
                            borderColor: theme.borderColor,
                            color: theme.textColor,
                            borderRadius: theme.buttonStyle === 'pill' ? '9999px' : `${theme.radiusPx}px`,
                          }}
                        >
                          Voir les offres promo
                        </button>
                      </div>
                    </div>
                    <div className="lg:col-span-6 h-64 sm:h-80 lg:h-full">
                      <img
                        src={ov.heroImageUrl || DEFAULT_HERO_IMG}
                        alt={ov.heroTitle || sec.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </div>
                  </section>
                );
              }

              if (sec.type === 'promo_banner') {
                if (!promoBanner) return null;
                return (
                  <section
                    key={sec.id}
                    className="p-5 flex flex-wrap items-center justify-between gap-4"
                    style={{
                      backgroundColor: sec.bgColor || promoBanner.badgeBgColor || theme.promoColor,
                      color: sec.textColor || promoBanner.badgeTextColor || '#FFFFFF',
                      borderRadius: `${theme.radiusPx}px`,
                    }}
                  >
                    <div className="flex items-center gap-3">
                      {promoBanner.showLogo && promoBanner.badgeLogoUrl ? (
                        <img src={promoBanner.badgeLogoUrl} alt="" className="w-10 h-10 object-contain rounded bg-white/10 p-1" />
                      ) : (
                        <Tag className="w-6 h-6 shrink-0" />
                      )}
                      <div>
                        <div className="font-bold text-base">
                          {promoBanner.name} — -{promoBanner.discountValue}
                          {promoBanner.discountType === 'percentage' ? '%' : '€'}
                          {promoBanner.code ? ` · Code : ${promoBanner.code}` : ''}
                        </div>
                        <div className="text-xs opacity-90">
                          {promoBanner.badgeText}
                          {promoBanner.showEndDate && promoBanner.endDate
                            ? ` · Valable jusqu’au ${formatDateFr(promoBanner.endDate)}`
                            : ''}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setRoute({ page: 'promotions' })}
                      className="px-4 py-2 bg-white text-slate-900 text-xs font-bold rounded cursor-pointer"
                    >
                      Profiter des promotions
                    </button>
                  </section>
                );
              }

              if (sec.type === 'featured_products') {
                const items = catalog.products.filter((p) => p.isFeatured);
                const list = items.length > 0 ? items : catalog.products.slice(0, 4);
                return (
                  <section key={sec.id} className="space-y-4">
                    <div className="flex items-end justify-between gap-4">
                      <div>
                        <h2
                          className="font-bold"
                          style={{
                            fontFamily: theme.fontDisplay,
                            fontSize: `${sec.titleSizePx || ov.sectionTitleSizePx || 24}px`,
                            color: sec.textColor || theme.textColor,
                          }}
                        >
                          {sec.title}
                        </h2>
                        {sec.subtitle && <p className="text-xs mt-0.5" style={{ color: theme.mutedColor }}>{sec.subtitle}</p>}
                      </div>
                      <button
                        type="button"
                        onClick={() => setRoute({ page: 'category', categoryId: null })}
                        className="text-xs font-semibold inline-flex items-center gap-1 cursor-pointer hover:underline"
                        style={{ color: theme.accentColor }}
                      >
                        Tout voir <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                      {list.slice(0, 8).map(renderProductCard)}
                    </div>
                  </section>
                );
              }

              if (sec.type === 'new_products') {
                const items = catalog.products.filter((p) => p.isNew);
                const list = items.length > 0 ? items : catalog.products.slice(0, 4);
                return (
                  <section key={sec.id} className="space-y-4">
                    <h2
                      className="font-bold"
                      style={{
                        fontFamily: theme.fontDisplay,
                        fontSize: `${sec.titleSizePx || ov.sectionTitleSizePx || 24}px`,
                        color: sec.textColor || theme.textColor,
                      }}
                    >
                      {sec.title}
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                      {list.slice(0, 4).map(renderProductCard)}
                    </div>
                  </section>
                );
              }

              if (sec.type === 'selected_products') {
                const items = catalog.products.filter((p) => p.isSelected);
                const list = items.length > 0 ? items : catalog.products.slice(0, 4);
                return (
                  <section key={sec.id} className="space-y-4">
                    <h2
                      className="font-bold"
                      style={{
                        fontFamily: theme.fontDisplay,
                        fontSize: `${sec.titleSizePx || ov.sectionTitleSizePx || 24}px`,
                        color: sec.textColor || theme.textColor,
                      }}
                    >
                      {sec.title}
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                      {list.slice(0, 4).map(renderProductCard)}
                    </div>
                  </section>
                );
              }

              if (sec.type === 'selected_categories') {
                const chosen =
                  sec.categoryIds && sec.categoryIds.length > 0
                    ? catalog.categories.filter((c) => sec.categoryIds!.includes(c.id))
                    : rootCategories;
                if (chosen.length === 0) return null;
                return (
                  <section key={sec.id} className="space-y-4">
                    <h2
                      className="font-bold"
                      style={{
                        fontFamily: theme.fontDisplay,
                        fontSize: `${sec.titleSizePx || ov.sectionTitleSizePx || 24}px`,
                        color: sec.textColor || theme.textColor,
                      }}
                    >
                      {sec.title}
                    </h2>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                      {chosen.map((c) => {
                        const subCount = catalog.categories.filter((s) => s.parentId === c.id).length;
                        const prodCount = catalog.products.filter(
                          (p) =>
                            p.categoryId === c.id ||
                            p.subCategoryId === c.id ||
                            p.defaultCategoryId === c.id ||
                            (p.categoryIds || []).includes(c.id)
                        ).length;
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => setRoute({ page: 'category', categoryId: c.id })}
                            className="p-5 text-left transition-shadow hover:shadow-md cursor-pointer"
                            style={{
                              backgroundColor: theme.surfaceBg,
                              border: `1px solid ${theme.borderColor}`,
                              borderRadius: `${theme.radiusPx}px`,
                            }}
                          >
                            <div className="font-bold text-sm" style={{ color: theme.textColor }}>
                              {c.name}
                            </div>
                            <div className="text-xs mt-1" style={{ color: theme.mutedColor }}>
                              {prodCount} produit(s){subCount > 0 ? ` · ${subCount} sous-cat.` : ''}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </section>
                );
              }

              if (sec.type === 'carriers_trust') {
                if (!sfConfig.showCarriersOnHome) return null;
                return (
                  <section
                    key={sec.id}
                    className="p-6 space-y-3"
                    style={{
                      backgroundColor: sec.bgColor || theme.surfaceBg,
                      border: `1px solid ${theme.borderColor}`,
                      borderRadius: `${theme.radiusPx}px`,
                    }}
                  >
                    <h3 className="font-bold text-base" style={{ color: theme.textColor }}>
                      {sec.title}
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      {catalog.carriers.map((cr) => (
                        <div key={cr.id} className="p-3 rounded border flex items-center gap-3" style={{ borderColor: theme.borderColor }}>
                          {cr.logoUrl ? (
                            <img src={cr.logoUrl} alt={cr.name} className="w-8 h-8 object-contain" />
                          ) : (
                            <Truck className="w-5 h-5 shrink-0" style={{ color: theme.accentColor }} />
                          )}
                          <div className="text-xs">
                            <div className="font-bold">{cr.name}</div>
                            <div style={{ color: theme.mutedColor }}>{cr.delayText}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                );
              }

              if (sec.type === 'newsletter') {
                return (
                  <section
                    key={sec.id}
                    className="p-6 sm:p-8 flex flex-col md:flex-row items-center justify-between gap-6"
                    style={{
                      backgroundColor: sec.bgColor || theme.surfaceBg,
                      border: `1px solid ${theme.borderColor}`,
                      borderRadius: `${theme.radiusPx}px`,
                    }}
                  >
                    <div className="space-y-1 max-w-lg">
                      <h3 className="font-bold text-lg" style={{ fontFamily: theme.fontDisplay }}>
                        {sec.title || 'Inscrivez-vous à notre Newsletter'}
                      </h3>
                      <p className="text-xs" style={{ color: theme.mutedColor }}>
                        {sec.subtitle || 'Recevez nos offres privées et nouveautés. Désinscription en 1 clic à tout moment.'}
                      </p>
                    </div>
                    <form onSubmit={handleNewsletterSubscribe} className="w-full md:w-auto flex flex-col gap-2 min-w-[280px]">
                      <div className="flex gap-2">
                        <input
                          type="email"
                          required
                          value={newsEmail}
                          onChange={(e) => setNewsEmail(e.target.value)}
                          placeholder="votre@email.fr"
                          className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded bg-white text-slate-900"
                        />
                        <button
                          type="submit"
                          className="px-4 py-2 text-xs font-bold rounded text-white cursor-pointer"
                          style={{ backgroundColor: theme.primaryColor }}
                        >
                          S’inscrire
                        </button>
                      </div>
                      <label className="flex items-center gap-1.5 text-[11px] cursor-pointer" style={{ color: theme.mutedColor }}>
                        <input
                          type="checkbox"
                          required
                          checked={newsConsent}
                          onChange={(e) => setNewsConsent(e.target.checked)}
                        />
                        <span>J’accepte de recevoir les emails promotionnels (RGPD — désinscription libre).</span>
                      </label>
                    </form>
                  </section>
                );
              }

              if (sec.type === 'custom_text' && sec.customHtml) {
                return (
                  <section
                    key={sec.id}
                    className="p-6"
                    style={{
                      backgroundColor: sec.bgColor || theme.surfaceBg,
                      border: `1px solid ${theme.borderColor}`,
                      borderRadius: `${theme.radiusPx}px`,
                    }}
                  >
                    {sec.title && <h3 className="font-bold text-lg mb-2">{sec.title}</h3>}
                    <div
                      className="prose prose-sm max-w-none"
                      dangerouslySetInnerHTML={{ __html: sanitizeCmsHtml(sec.customHtml) }}
                    />
                  </section>
                );
              }

              return null;
            })}
          </div>
        )}

        {/* ==================== 2. CATEGORY & SUBCATEGORIES VIEW (WITH FACETED FILTERS & SIDEBAR MENU) ==================== */}
        {route.page === 'category' && (() => {
          const mfCfg: StorefrontMenusFiltersConfig = {
            ...DEFAULT_MENUS_FILTERS_CONFIG,
            ...(sfConfig.menusFiltersConfig || {}),
            filters:
              Array.isArray(sfConfig.menusFiltersConfig?.filters) &&
              sfConfig.menusFiltersConfig!.filters.length > 0
                ? sfConfig.menusFiltersConfig!.filters
                : DEFAULT_MENUS_FILTERS_CONFIG.filters,
            filtersVisibleOn:
              Array.isArray(sfConfig.menusFiltersConfig?.filtersVisibleOn) &&
              sfConfig.menusFiltersConfig!.filtersVisibleOn.length > 0
                ? sfConfig.menusFiltersConfig!.filtersVisibleOn
                : DEFAULT_MENUS_FILTERS_CONFIG.filtersVisibleOn,
          };
          const mfActive = catalog.menusFiltersEnabled !== false && mfCfg.enabled;
          const showLeftSidebarMenu =
            mfActive &&
            mfCfg.useCustomMenuItems &&
            (mfCfg.menuPlacement === 'left_sidebar' || mfCfg.menuPlacement === 'both');
          const showFacetFilters =
            mfActive && mfCfg.filtersEnabled && mfCfg.filtersVisibleOn.includes('category');

          const activeCat = route.categoryId ? catalog.categories.find((c) => c.id === route.categoryId) : null;
          const subCats = route.categoryId ? catalog.categories.filter((c) => c.parentId === route.categoryId) : [];

          const baseList = searchedProducts.filter((p) => {
            if (!route.categoryId) return true;
            return (
              p.categoryId === route.categoryId ||
              p.subCategoryId === route.categoryId ||
              p.defaultCategoryId === route.categoryId ||
              (p.categoryIds || []).includes(route.categoryId)
            );
          });

          const filteredList = baseList
            .filter((p) => {
              if (!showFacetFilters) return true;
              const promo = getAutoPromoForProduct(p);
              const price = computeDiscountedTtc(p.salePriceTtc, promo);
              if (facetMinPrice !== '' && price < Number(facetMinPrice)) return false;
              if (facetMaxPrice !== '' && price > Number(facetMaxPrice)) return false;
              if (facetBrandIds.length > 0 && (!p.brandId || !facetBrandIds.includes(p.brandId))) return false;
              if (facetInStockOnly && p.internalStock <= 0 && p.virtualStock <= 0) return false;
              if (facetPromoOnly && !promo) return false;
              if (facetMinRating > 0) {
                const avg = reviewsData.statsByProduct[p.id]?.avg || 0;
                if (avg < facetMinRating) return false;
              }
              return true;
            })
            .sort((a, b) => {
              if (facetSortBy === 'price_asc') return a.salePriceTtc - b.salePriceTtc;
              if (facetSortBy === 'price_desc') return b.salePriceTtc - a.salePriceTtc;
              if (facetSortBy === 'newest') return Number(b.isNew) - Number(a.isNew) || b.id - a.id;
              return 0;
            });

          const hasActiveFacets =
            facetMinPrice !== '' ||
            facetMaxPrice !== '' ||
            facetBrandIds.length > 0 ||
            facetInStockOnly ||
            facetPromoOnly ||
            facetMinRating > 0;

          const resetFacets = () => {
            setFacetMinPrice('');
            setFacetMaxPrice('');
            setFacetBrandIds([]);
            setFacetInStockOnly(false);
            setFacetPromoOnly(false);
            setFacetMinRating(0);
          };

          const enabledFilters = [...mfCfg.filters]
            .filter((f) => f.enabled)
            .sort((a, b) => a.order - b.order);

          const renderFacetControls = () => (
            <div className="space-y-4 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold flex items-center gap-1.5">
                  <SlidersHorizontal className="w-3.5 h-3.5" style={{ color: theme.primaryColor }} />
                  Filtres produits
                </span>
                {hasActiveFacets && (
                  <button
                    type="button"
                    onClick={resetFacets}
                    className="text-[11px] font-semibold underline cursor-pointer"
                    style={{ color: theme.accentColor }}
                  >
                    Réinitialiser
                  </button>
                )}
              </div>

              {enabledFilters.map((f) => {
                if (f.key === 'category') {
                  return (
                    <div key={f.key} className="pt-2 border-t space-y-1.5" style={{ borderColor: theme.borderColor }}>
                      <div className="font-bold text-[11px] uppercase tracking-wide" style={{ color: theme.mutedColor }}>
                        {f.label}
                      </div>
                      <button
                        type="button"
                        onClick={() => setRoute({ page: 'category', categoryId: null })}
                        className={`block w-full text-left px-2 py-1 rounded cursor-pointer ${
                          route.categoryId === null ? 'font-bold bg-black/5' : 'hover:bg-black/5'
                        }`}
                      >
                        Toutes les catégories ({catalog.products.length})
                      </button>
                      {rootCategories.map((c) => {
                        const cnt = catalog.products.filter(
                          (p) =>
                            p.categoryId === c.id ||
                            p.subCategoryId === c.id ||
                            p.defaultCategoryId === c.id ||
                            (p.categoryIds || []).includes(c.id)
                        ).length;
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => setRoute({ page: 'category', categoryId: c.id })}
                            className={`flex items-center justify-between w-full text-left px-2 py-1 rounded cursor-pointer ${
                              route.categoryId === c.id ? 'font-bold bg-black/5' : 'hover:bg-black/5'
                            }`}
                          >
                            <span className="truncate">{c.name}</span>
                            <span className="font-mono text-[10px] opacity-65">{cnt}</span>
                          </button>
                        );
                      })}
                    </div>
                  );
                }
                if (f.key === 'price') {
                  return (
                    <div key={f.key} className="pt-2 border-t space-y-2" style={{ borderColor: theme.borderColor }}>
                      <div className="font-bold text-[11px] uppercase tracking-wide" style={{ color: theme.mutedColor }}>
                        {f.label}
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="number"
                          min={0}
                          placeholder="Min €"
                          value={facetMinPrice}
                          onChange={(e) => setFacetMinPrice(e.target.value)}
                          className="w-full px-2 py-1.5 border rounded bg-white text-slate-900 text-xs"
                          style={{ borderColor: theme.borderColor }}
                        />
                        <input
                          type="number"
                          min={0}
                          placeholder="Max €"
                          value={facetMaxPrice}
                          onChange={(e) => setFacetMaxPrice(e.target.value)}
                          className="w-full px-2 py-1.5 border rounded bg-white text-slate-900 text-xs"
                          style={{ borderColor: theme.borderColor }}
                        />
                      </div>
                    </div>
                  );
                }
                if (f.key === 'brand' && catalog.brands.length > 0) {
                  return (
                    <div key={f.key} className="pt-2 border-t space-y-1.5" style={{ borderColor: theme.borderColor }}>
                      <div className="font-bold text-[11px] uppercase tracking-wide" style={{ color: theme.mutedColor }}>
                        {f.label}
                      </div>
                      <div className="space-y-1 max-h-36 overflow-y-auto">
                        {catalog.brands.map((b) => {
                          const checked = facetBrandIds.includes(b.id);
                          return (
                            <label key={b.id} className="flex items-center gap-2 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  setFacetBrandIds((prev) =>
                                    checked ? prev.filter((x) => x !== b.id) : [...prev, b.id]
                                  )
                                }
                              />
                              <span className="truncate">{b.name}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  );
                }
                if (f.key === 'availability') {
                  return (
                    <div key={f.key} className="pt-2 border-t" style={{ borderColor: theme.borderColor }}>
                      <label className="flex items-center gap-2 font-semibold cursor-pointer">
                        <input
                          type="checkbox"
                          checked={facetInStockOnly}
                          onChange={(e) => setFacetInStockOnly(e.target.checked)}
                        />
                        <span>{f.label} (en stock uniquement)</span>
                      </label>
                    </div>
                  );
                }
                if (f.key === 'promo_only') {
                  return (
                    <div key={f.key} className="pt-2 border-t" style={{ borderColor: theme.borderColor }}>
                      <label className="flex items-center gap-2 font-semibold cursor-pointer">
                        <input
                          type="checkbox"
                          checked={facetPromoOnly}
                          onChange={(e) => setFacetPromoOnly(e.target.checked)}
                        />
                        <span>{f.label}</span>
                      </label>
                    </div>
                  );
                }
                if (f.key === 'rating') {
                  return (
                    <div key={f.key} className="pt-2 border-t space-y-1.5" style={{ borderColor: theme.borderColor }}>
                      <div className="font-bold text-[11px] uppercase tracking-wide" style={{ color: theme.mutedColor }}>
                        {f.label}
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {[0, 3, 4, 4.5].map((r) => (
                          <button
                            key={r}
                            type="button"
                            onClick={() => setFacetMinRating(r)}
                            className="px-2 py-1 rounded border text-[11px] font-semibold cursor-pointer"
                            style={{
                              borderColor: facetMinRating === r ? theme.primaryColor : theme.borderColor,
                              backgroundColor: facetMinRating === r ? theme.primaryColor : 'transparent',
                              color: facetMinRating === r ? '#FFFFFF' : theme.textColor,
                            }}
                          >
                            {r === 0 ? 'Toutes' : `${r}★+`}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                }
                return null;
              })}
            </div>
          );

          const hasLeftCol =
            showLeftSidebarMenu || (showFacetFilters && mfCfg.filtersPlacement === 'left_sidebar');

          return (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 className="text-2xl font-bold" style={{ fontFamily: theme.fontDisplay }}>
                    {activeCat ? activeCat.name : searchQuery ? `Résultats pour « ${searchQuery} »` : 'Catalogue complet'}
                  </h1>
                  {activeCat?.description && (
                    <p className="text-xs mt-1" style={{ color: theme.mutedColor }}>{activeCat.description}</p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {showFacetFilters && mfCfg.filtersPlacement === 'drawer' && (
                    <button
                      type="button"
                      onClick={() => setFilterDrawerOpen(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border text-xs font-semibold cursor-pointer"
                      style={{ borderColor: theme.borderColor, backgroundColor: theme.surfaceBg }}
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                      <span>Filtrer</span>
                    </button>
                  )}
                  <select
                    value={facetSortBy}
                    onChange={(e) => setFacetSortBy(e.target.value as any)}
                    className="px-2.5 py-1.5 text-xs rounded border bg-white text-slate-900"
                    style={{ borderColor: theme.borderColor }}
                  >
                    <option value="default">Tri : Pertinence</option>
                    <option value="price_asc">Prix croissant</option>
                    <option value="price_desc">Prix décroissant</option>
                    <option value="newest">Nouveautés d’abord</option>
                  </select>
                  <span className="text-xs font-mono" style={{ color: theme.mutedColor }}>
                    {filteredList.length} produit(s)
                  </span>
                </div>
              </div>

              {subCats.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {subCats.map((sc) => (
                    <button
                      key={sc.id}
                      type="button"
                      onClick={() => setRoute({ page: 'category', categoryId: sc.id })}
                      className="px-3 py-1.5 text-xs font-semibold rounded border cursor-pointer"
                      style={{ borderColor: theme.borderColor, backgroundColor: theme.surfaceBg }}
                    >
                      ↳ {sc.name}
                    </button>
                  ))}
                </div>
              )}

              {/* Top horizontal filters bar if configured */}
              {showFacetFilters && mfCfg.filtersPlacement === 'top_bar' && (
                <div
                  className="p-4 rounded-lg border"
                  style={{ borderColor: theme.borderColor, backgroundColor: theme.surfaceBg }}
                >
                  {renderFacetControls()}
                </div>
              )}

              {/* Drawer filters if configured */}
              {showFacetFilters && mfCfg.filtersPlacement === 'drawer' && filterDrawerOpen && (
                <div className="fixed inset-0 z-50 bg-black/50 flex justify-end">
                  <div
                    className="w-full max-w-sm h-full overflow-y-auto p-5 space-y-4"
                    style={{ backgroundColor: theme.surfaceBg, color: theme.textColor }}
                  >
                    <div className="flex items-center justify-between pb-2 border-b" style={{ borderColor: theme.borderColor }}>
                      <span className="font-bold text-sm">Filtres & Tri</span>
                      <button
                        type="button"
                        onClick={() => setFilterDrawerOpen(false)}
                        className="p-1 rounded hover:bg-black/10 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    {renderFacetControls()}
                    <button
                      type="button"
                      onClick={() => setFilterDrawerOpen(false)}
                      className="w-full py-2.5 rounded text-xs font-bold text-white cursor-pointer"
                      style={{ backgroundColor: theme.primaryColor }}
                    >
                      Voir les {filteredList.length} produit(s)
                    </button>
                  </div>
                </div>
              )}

              <div className={hasLeftCol ? 'grid grid-cols-1 lg:grid-cols-12 gap-6 items-start' : ''}>
                {hasLeftCol && (
                  <aside className="lg:col-span-3 space-y-4">
                    {showLeftSidebarMenu && (
                      <div
                        className="p-4 rounded-lg border space-y-2"
                        style={{
                          backgroundColor: mfCfg.menuStyle.bgColor || theme.surfaceBg,
                          color: mfCfg.menuStyle.textColor || theme.textColor,
                          borderColor: theme.borderColor,
                        }}
                      >
                        <div className="text-[11px] font-bold uppercase tracking-wider opacity-70">
                          Navigation Boutique
                        </div>
                        <div className="space-y-1">
                          {mfCfg.menuItems
                            .filter((m) => m.visible)
                            .sort((a, b) => a.order - b.order)
                            .map((m) => (
                              <button
                                key={m.id}
                                type="button"
                                onClick={() => {
                                  if (m.linkType === 'home') setRoute({ page: 'home' });
                                  else if (m.linkType === 'all_products') setRoute({ page: 'category', categoryId: null });
                                  else if (m.linkType === 'category') setRoute({ page: 'category', categoryId: m.categoryId ?? null });
                                  else if (m.linkType === 'promotions') setRoute({ page: 'promotions' });
                                  else if (m.linkType === 'cms' && m.cmsSlug) setRoute({ page: 'cms', slug: m.cmsSlug });
                                  else if (m.linkType === 'contact') setRoute({ page: 'contact' });
                                }}
                                className="w-full text-left px-2.5 py-1.5 rounded text-xs font-semibold flex items-center gap-2 hover:bg-black/5 cursor-pointer"
                              >
                                {renderMenuIcon(m.iconName, 'w-3.5 h-3.5')}
                                <span className="truncate">{m.label}</span>
                              </button>
                            ))}
                        </div>
                      </div>
                    )}

                    {showFacetFilters && mfCfg.filtersPlacement === 'left_sidebar' && (
                      <div
                        className="p-4 rounded-lg border"
                        style={{ borderColor: theme.borderColor, backgroundColor: theme.surfaceBg }}
                      >
                        {renderFacetControls()}
                      </div>
                    )}
                  </aside>
                )}

                <div className={hasLeftCol ? 'lg:col-span-9' : ''}>
                  {filteredList.length === 0 ? (
                    <div
                      className="p-10 text-center text-sm rounded border space-y-3"
                      style={{ borderColor: theme.borderColor, backgroundColor: theme.surfaceBg }}
                    >
                      <div>Aucun produit ne correspond à vos filtres actuels.</div>
                      {hasActiveFacets && (
                        <button
                          type="button"
                          onClick={resetFacets}
                          className="px-4 py-1.5 rounded text-xs font-bold text-white cursor-pointer"
                          style={{ backgroundColor: theme.primaryColor }}
                        >
                          Effacer les filtres
                        </button>
                      )}
                    </div>
                  ) : (
                    <div
                      className={`grid gap-4 ${
                        hasLeftCol
                          ? theme.cardDensity === 'compact'
                            ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4'
                            : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
                          : theme.cardDensity === 'compact'
                            ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-5'
                            : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
                      }`}
                    >
                      {filteredList.map(renderProductCard)}
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })()}

        {/* ==================== 3. DEDICATED PROMOTIONS PAGE ==================== */}
        {route.page === 'promotions' && (() => {
          const activePromos = catalog.promotions.filter(
            (pr) => pr.isActive && (pr.displayZones || []).includes('dedicated_promo_page')
          );
          const promoProducts = catalog.products.filter((p) => getAutoPromoForProduct(p) !== null);
          return (
            <div className="space-y-8">
              <div className="space-y-1">
                <h1 className="text-2xl font-bold flex items-center gap-2" style={{ fontFamily: theme.fontDisplay }}>
                  <Tag className="w-6 h-6" style={{ color: theme.promoColor }} />
                  <span>Promotions & Codes de réduction</span>
                </h1>
                <p className="text-sm" style={{ color: theme.mutedColor }}>
                  Toutes nos réductions actives, remises automatiques et codes promo à utiliser dans votre panier.
                </p>
              </div>

              {activePromos.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {activePromos.map((pr) => (
                    <div
                      key={pr.id}
                      className="p-5 rounded-lg border flex items-start justify-between gap-4"
                      style={{ borderColor: theme.borderColor, backgroundColor: theme.surfaceBg }}
                    >
                      <div className="space-y-1.5">
                        <span
                          className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded text-xs font-bold"
                          style={{ backgroundColor: pr.badgeBgColor || theme.promoColor, color: pr.badgeTextColor || '#FFFFFF' }}
                        >
                          {pr.showLogo && pr.badgeLogoUrl && (
                            <img src={pr.badgeLogoUrl} alt="" className="w-4 h-4 object-contain" />
                          )}
                          <span>{pr.badgeText || pr.name}</span>
                        </span>
                        <h3 className="font-bold text-base">{pr.name}</h3>
                        <div className="text-xs" style={{ color: theme.mutedColor }}>
                          Réduction : <strong>-{pr.discountValue}{pr.discountType === 'percentage' ? '%' : '€'}</strong>
                          {pr.minOrderTtc > 0 ? ` · Dès ${formatEur(pr.minOrderTtc)}` : ''}
                          {pr.showEndDate && pr.endDate ? ` · Fin le ${formatDateFr(pr.endDate)}` : ''}
                        </div>
                      </div>
                      {pr.code ? (
                        <button
                          type="button"
                          onClick={() => {
                            setPromoCodeInput(pr.code);
                            setRoute({ page: 'cart' });
                            notify(`Code ${pr.code} pré-rempli dans le panier.`);
                          }}
                          className="px-3 py-2 border-2 border-dashed rounded font-mono text-xs font-bold cursor-pointer shrink-0"
                          style={{ borderColor: theme.promoColor, color: theme.promoColor }}
                        >
                          {pr.code}
                        </button>
                      ) : (
                        <span className="text-[11px] font-semibold text-emerald-700 shrink-0">Automatique</span>
                      )}
                    </div>
                  ))}
                </div>
              )}

              <div className="space-y-4">
                <h2 className="text-lg font-bold" style={{ fontFamily: theme.fontDisplay }}>
                  Produits en promotion immédiate ({promoProducts.length})
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                  {(promoProducts.length > 0 ? promoProducts : catalog.products).map(renderProductCard)}
                </div>
              </div>
            </div>
          );
        })()}

        {/* ==================== 4. PRODUCT DETAIL PAGE (DRAG & DROP BLOCKS) ==================== */}
        {route.page === 'product' && (() => {
          const prod = catalog.products.find((p) => p.id === route.productId);
          if (!prod) {
            return <div className="p-8 text-center text-sm">Produit introuvable.</div>;
          }
          const visibleBlocks = sfConfig.productPageBlocks.filter((b) => b.visible);
          const leftBlocks = visibleBlocks.filter((b) => b.zone === 'left').sort((a, b) => a.order - b.order);
          const rightBlocks = visibleBlocks.filter((b) => b.zone === 'right').sort((a, b) => a.order - b.order);
          const bottomBlocks = visibleBlocks.filter((b) => b.zone === 'bottom').sort((a, b) => a.order - b.order);

          return (
            <div className="space-y-8">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setRoute({ page: 'home' })}
                  className="text-xs font-semibold inline-flex items-center gap-1 cursor-pointer hover:underline"
                  style={{ color: theme.mutedColor }}
                >
                  <ArrowLeft className="w-3.5 h-3.5" /> Retour à la boutique
                </button>
                {isAdminMode && onEditProductInAdmin && (
                  <button
                    type="button"
                    onClick={() => onEditProductInAdmin(prod.id)}
                    className="px-3.5 py-2 rounded-md bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>Éditer ce produit en Admin</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
                <div className="lg:col-span-6 space-y-4">
                  {leftBlocks.map((b) => renderPdpBlock(b, prod))}
                </div>
                <div className="lg:col-span-6 space-y-4">
                  {rightBlocks.map((b) => renderPdpBlock(b, prod))}
                </div>
              </div>

              {bottomBlocks.length > 0 && (
                <div className="space-y-6">
                  {bottomBlocks.map((b) => renderPdpBlock(b, prod))}
                </div>
              )}

              {/* MODULE ÉVALUATIONS & NOTES SATISFACTION PRODUIT */}
              {reviewsData.enabled && (() => {
                const prodReviews = reviewsData.reviews.filter((r) => r.productId === prod.id);
                const prodStats = reviewsData.statsByProduct[prod.id];
                const avg = prodStats?.avg || 0;
                const count = prodStats?.count || 0;
                return (
                  <section
                    className="p-6 rounded-lg border space-y-6"
                    style={{ borderColor: theme.borderColor, backgroundColor: theme.surfaceBg }}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-4 border-b pb-4" style={{ borderColor: theme.borderColor }}>
                      <div>
                        <h2
                          className="text-lg font-bold flex items-center gap-2"
                          style={{ color: theme.textColor, fontFamily: theme.fontDisplay }}
                        >
                          <Star className="w-5 h-5 fill-amber-400 text-amber-400" />
                          <span>Évaluations & Avis clients</span>
                        </h2>
                        <p className="text-xs mt-0.5" style={{ color: theme.mutedColor }}>
                          Retours vérifiés et notes de satisfaction attribuées par nos acheteurs
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="text-3xl font-bold font-mono" style={{ color: theme.textColor }}>
                          {count > 0 ? avg.toFixed(1) : '—'}
                          <span className="text-sm font-normal" style={{ color: theme.mutedColor }}>/5</span>
                        </div>
                        <div>
                          <div className="flex items-center gap-0.5">
                            {[1, 2, 3, 4, 5].map((n) => (
                              <Star
                                key={n}
                                className={`w-4 h-4 ${
                                  n <= Math.round(avg) ? 'fill-amber-400 text-amber-400' : 'text-slate-300'
                                }`}
                              />
                            ))}
                          </div>
                          <div className="text-[11px]" style={{ color: theme.mutedColor }}>
                            {count} {count > 1 ? 'évaluations publiées' : 'évaluation publiée'}
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                      {/* Reviews list + distribution */}
                      <div className="lg:col-span-7 space-y-4">
                        {count > 0 && (
                          <div className="space-y-1.5 p-3.5 rounded-md border" style={{ borderColor: theme.borderColor }}>
                            {[5, 4, 3, 2, 1].map((starVal) => {
                              const c = prodReviews.filter((r) => r.rating === starVal).length;
                              const pct = count > 0 ? Math.round((c / count) * 100) : 0;
                              return (
                                <div key={starVal} className="flex items-center gap-2 text-xs">
                                  <span className="w-10 font-mono font-semibold">{starVal} ★</span>
                                  <div className="flex-1 h-2 rounded-full bg-slate-200 overflow-hidden">
                                    <div
                                      className="h-full bg-amber-400 rounded-full"
                                      style={{ width: `${pct}%` }}
                                    />
                                  </div>
                                  <span className="w-8 text-right font-mono text-[11px]" style={{ color: theme.mutedColor }}>
                                    {c}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {prodReviews.length === 0 ? (
                          <div className="p-6 rounded-md border text-center text-xs" style={{ borderColor: theme.borderColor, color: theme.mutedColor }}>
                            Aucun avis publié pour le moment sur cet article. Soyez le premier à partager votre expérience !
                          </div>
                        ) : (
                          <div className="space-y-3">
                            {prodReviews.map((rev) => (
                              <div
                                key={rev.id}
                                className="p-4 rounded-md border space-y-2"
                                style={{ borderColor: theme.borderColor }}
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex items-center gap-2">
                                    <div className="inline-flex items-center gap-0.5">
                                      {[1, 2, 3, 4, 5].map((n) => (
                                        <Star
                                          key={n}
                                          className={`w-3.5 h-3.5 ${
                                            n <= rev.rating ? 'fill-amber-400 text-amber-400' : 'text-slate-300'
                                          }`}
                                        />
                                      ))}
                                    </div>
                                    <span className="text-xs font-bold" style={{ color: theme.textColor }}>
                                      {rev.authorName}
                                    </span>
                                    {rev.verifiedPurchase && (
                                      <span className="px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-semibold inline-flex items-center gap-0.5">
                                        <CheckCircle2 className="w-3 h-3" /> Achat vérifié
                                      </span>
                                    )}
                                  </div>
                                  <span className="text-[11px]" style={{ color: theme.mutedColor }}>
                                    {formatDateFr(rev.createdAt)}
                                  </span>
                                </div>
                                {rev.title && (
                                  <div className="text-sm font-bold" style={{ color: theme.textColor }}>
                                    {rev.title}
                                  </div>
                                )}
                                <p className="text-xs leading-relaxed whitespace-pre-line" style={{ color: theme.textColor }}>
                                  {rev.comment}
                                </p>
                                {rev.adminReply && (
                                  <div className="mt-2 p-2.5 rounded bg-blue-50/80 border border-blue-200 text-xs text-slate-800">
                                    <div className="text-[10px] font-bold uppercase text-blue-800 mb-0.5">
                                      Réponse de {catalog.company?.tradeName || catalog.company?.companyName || 'la boutique'}
                                    </div>
                                    <p className="whitespace-pre-line">{rev.adminReply}</p>
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Submit review form */}
                      <div className="lg:col-span-5">
                        <form
                          onSubmit={(e) => handleSubmitPublicReview(e, prod.id)}
                          className="p-4 rounded-md border space-y-3 text-xs"
                          style={{ borderColor: theme.borderColor }}
                        >
                          <div className="font-bold text-sm" style={{ color: theme.textColor }}>
                            Donner mon avis sur ce produit
                          </div>
                          {reviewFeedback && (
                            <div className="p-2.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-start gap-2">
                              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                              <span>{reviewFeedback}</span>
                            </div>
                          )}
                          <div>
                            <label className="block font-semibold mb-1" style={{ color: theme.textColor }}>
                              Votre note *
                            </label>
                            <div className="flex items-center gap-1">
                              {[1, 2, 3, 4, 5].map((n) => (
                                <button
                                  key={n}
                                  type="button"
                                  onClick={() => setReviewForm({ ...reviewForm, rating: n })}
                                  className="p-0.5 cursor-pointer"
                                  aria-label={`Noter ${n} étoiles`}
                                >
                                  <Star
                                    className={`w-5 h-5 ${
                                      n <= reviewForm.rating
                                        ? 'fill-amber-400 text-amber-400'
                                        : 'text-slate-300 hover:text-amber-300'
                                    }`}
                                  />
                                </button>
                              ))}
                              <span className="ml-1.5 font-mono font-bold">{reviewForm.rating}/5</span>
                            </div>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <div>
                              <label className="block font-semibold mb-1">Votre nom / prénom *</label>
                              <input
                                type="text"
                                required
                                value={reviewForm.authorName}
                                onChange={(e) => setReviewForm({ ...reviewForm, authorName: e.target.value })}
                                placeholder="Ex: Julien M."
                                className="w-full px-2.5 py-1.5 rounded border text-xs bg-white text-slate-900"
                                style={{ borderColor: theme.borderColor }}
                              />
                            </div>
                            <div>
                              <label className="block font-semibold mb-1">Email (non publié)</label>
                              <input
                                type="email"
                                value={reviewForm.authorEmail}
                                onChange={(e) => setReviewForm({ ...reviewForm, authorEmail: e.target.value })}
                                placeholder="julien@exemple.fr"
                                className="w-full px-2.5 py-1.5 rounded border text-xs bg-white text-slate-900"
                                style={{ borderColor: theme.borderColor }}
                              />
                            </div>
                          </div>
                          <div>
                            <label className="block font-semibold mb-1">Titre de votre avis</label>
                            <input
                              type="text"
                              value={reviewForm.title}
                              onChange={(e) => setReviewForm({ ...reviewForm, title: e.target.value })}
                              placeholder="Ex: Très satisfait de cet achat"
                              className="w-full px-2.5 py-1.5 rounded border text-xs bg-white text-slate-900"
                              style={{ borderColor: theme.borderColor }}
                            />
                          </div>
                          <div>
                            <label className="block font-semibold mb-1">Votre commentaire *</label>
                            <textarea
                              required
                              rows={3}
                              value={reviewForm.comment}
                              onChange={(e) => setReviewForm({ ...reviewForm, comment: e.target.value })}
                              placeholder="Partagez votre ressenti sur la qualité, la livraison, l’utilisation..."
                              className="w-full px-2.5 py-1.5 rounded border text-xs bg-white text-slate-900"
                              style={{ borderColor: theme.borderColor }}
                            />
                          </div>
                          <button
                            type="submit"
                            disabled={reviewSubmitting}
                            className="w-full py-2 px-4 rounded font-semibold text-white text-xs cursor-pointer disabled:opacity-50"
                            style={{ backgroundColor: theme.primaryColor }}
                          >
                            {reviewSubmitting ? 'Envoi en cours...' : 'Publier mon évaluation'}
                          </button>
                          {reviewsData.requireModeration && (
                            <p className="text-[10px]" style={{ color: theme.mutedColor }}>
                              Chaque évaluation est vérifiée par notre équipe avant publication.
                            </p>
                          )}
                        </form>
                      </div>
                    </div>
                  </section>
                );
              })()}
            </div>
          );
        })()}

        {/* ==================== 5. CART & CHECKOUT (GUEST / ACCOUNT + RGPD) ==================== */}
        {route.page === 'cart' && (
          <div className="space-y-6">
            <h1 className="text-2xl font-bold" style={{ fontFamily: theme.fontDisplay }}>
              Mon Panier & Commande
            </h1>

            {pendingPartnerPayment ? (
              <div
                className="p-6 sm:p-8 rounded-lg border space-y-5 max-w-xl mx-auto shadow-sm"
                style={{ borderColor: theme.borderColor, backgroundColor: theme.surfaceBg }}
              >
                <div className="flex items-center justify-between border-b pb-4" style={{ borderColor: theme.borderColor }}>
                  <div className="flex items-center gap-2.5">
                    <div className="w-10 h-10 rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center">
                      <Lock className="w-5 h-5 text-emerald-700" />
                    </div>
                    <div>
                      <div className="text-[11px] uppercase tracking-wider font-bold text-emerald-700">
                        Passerelle de paiement partenaire sécurisée (3D-Secure v2)
                      </div>
                      <h2 className="text-lg font-bold">{pendingPartnerPayment.paymentMethodName}</h2>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[11px]" style={{ color: theme.mutedColor }}>Total TTC</div>
                    <div className="text-xl font-bold font-mono">{formatEur(pendingPartnerPayment.totalTtc)}</div>
                  </div>
                </div>

                <div className="p-3.5 rounded bg-slate-50 border border-slate-200 text-xs text-slate-700 space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Commande :</span>
                    <span className="font-mono font-semibold text-slate-900">{pendingPartnerPayment.reference}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Transaction ID :</span>
                    <span className="font-mono font-semibold text-slate-900">{pendingPartnerPayment.transactionId}</span>
                  </div>
                  {pendingPartnerPayment.installments > 1 && (
                    <div className="flex justify-between text-blue-800 font-semibold">
                      <span>Échéancier choisi :</span>
                      <span>
                        {pendingPartnerPayment.installments}× {formatEur(pendingPartnerPayment.totalTtc / pendingPartnerPayment.installments)}
                      </span>
                    </div>
                  )}
                  {pendingPartnerPayment.partnerRedirectUrl && (
                    <div className="pt-1.5 border-t border-slate-200 text-[11px] text-slate-500 break-all">
                      URL partenaire : <span className="font-mono text-slate-700">{pendingPartnerPayment.partnerRedirectUrl}</span>
                    </div>
                  )}
                </div>

                {pendingPartnerPayment.customerInfoText && (
                  <div className="p-3 rounded bg-blue-50 border border-blue-200 text-xs text-blue-950 flex items-start gap-2">
                    <Info className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
                    <p className="whitespace-pre-line">{pendingPartnerPayment.customerInfoText}</p>
                  </div>
                )}

                {pendingPartnerPayment.gatewayMode === 'live_api' &&
                /^https:\/\//i.test(pendingPartnerPayment.partnerRedirectUrl) ? (
                  <>
                    <p className="text-xs leading-relaxed" style={{ color: theme.mutedColor }}>
                      Votre session de paiement sécurisée a été créée en temps réel auprès de{' '}
                      <strong>{pendingPartnerPayment.paymentMethodName}</strong>. Cliquez sur le bouton ci-dessous pour
                      procéder au règlement sur le serveur bancaire officiel. La validation de votre commande s’effectuera
                      automatiquement dès confirmation cryptographique par la banque.
                    </p>
                    <div className="flex flex-col sm:flex-row gap-3 pt-2">
                      <a
                        href={pendingPartnerPayment.partnerRedirectUrl}
                        target="_top"
                        rel="noopener noreferrer"
                        onClick={() => {
                          const snap = latestTelemetryRef.current;
                          if (snap) {
                            const payload = JSON.stringify({
                              sessionKey: snap.sessionKey,
                              path: snap.path,
                              pageTitle: `Sortie vers ${pendingPartnerPayment.paymentMethodName}`,
                              pageType: 'checkout',
                              exitPath: pendingPartnerPayment.partnerRedirectUrl,
                              behaviorStage: 'payment_module_redirect',
                              behaviorLabel: `Redirection paiement : ${pendingPartnerPayment.paymentMethodName}`,
                              customerId: snap.customerId,
                              customerEmail: snap.customerEmail || pendingPartnerPayment.email,
                              cartItemsCount: snap.cartItemsCount,
                              cartTotalTtc: snap.cartTotalTtc,
                              details: `Sortie vers module de paiement ${pendingPartnerPayment.paymentMethodName} (${pendingPartnerPayment.partnerRedirectUrl})`,
                            });
                            if (typeof navigator !== 'undefined' && navigator.sendBeacon) {
                              navigator.sendBeacon('/api/storefront/track-exit', new Blob([payload], { type: 'text/plain' }));
                            }
                          }
                        }}
                        className="flex-1 py-3 px-4 text-xs font-bold rounded text-white flex items-center justify-center gap-2 text-center"
                        style={{ backgroundColor: '#059669' }}
                      >
                        <ShieldCheck className="w-4 h-4" />
                        Payer de manière sécurisée ({formatEur(pendingPartnerPayment.totalTtc)})
                      </a>
                      <button
                        type="button"
                        disabled={partnerActionBusy}
                        onClick={() => handlePartnerPaymentConfirm('cancelled')}
                        className="py-3 px-4 text-xs font-semibold rounded border border-red-200 text-red-700 hover:bg-red-50 cursor-pointer disabled:opacity-50"
                      >
                        Annuler
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <p className="text-xs leading-relaxed" style={{ color: theme.mutedColor }}>
                      Vous êtes redirigé vers l’interface sécurisée de notre partenaire bancaire. Cliquez ci-dessous pour finaliser l’authentification 3D-Secure et confirmer votre règlement. Votre IP de paiement et la conformité anti-fraude seront vérifiées automatiquement.
                    </p>

                    <div className="flex flex-col sm:flex-row gap-3 pt-2">
                      <button
                        type="button"
                        disabled={partnerActionBusy}
                        onClick={() => handlePartnerPaymentConfirm('paid')}
                        className="flex-1 py-3 px-4 text-xs font-bold rounded text-white cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2"
                        style={{ backgroundColor: '#059669' }}
                      >
                        <ShieldCheck className="w-4 h-4" />
                        {partnerActionBusy
                          ? 'Validation auprès du partenaire...'
                          : `Valider et confirmer le paiement (${formatEur(pendingPartnerPayment.totalTtc)})`}
                      </button>
                      <button
                        type="button"
                        disabled={partnerActionBusy}
                        onClick={() => handlePartnerPaymentConfirm('cancelled')}
                        className="py-3 px-4 text-xs font-semibold rounded border border-red-200 text-red-700 hover:bg-red-50 cursor-pointer disabled:opacity-50"
                      >
                        Annuler le paiement
                      </button>
                    </div>
                  </>
                )}
              </div>
            ) : orderConfirmation ? (
              <div
                className="p-8 rounded-lg border text-center space-y-4 max-w-xl mx-auto"
                style={{ borderColor: theme.borderColor, backgroundColor: theme.surfaceBg }}
              >
                <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
                <h2 className="text-xl font-bold">
                  Merci ! Commande {orderConfirmation.reference}{' '}
                  {orderConfirmation.paymentStatus === 'paye' ? 'confirmée et payée' : 'enregistrée'}
                </h2>
                {orderConfirmation.paymentMethodName && (
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 text-slate-800 text-xs font-semibold">
                    <CreditCard className="w-3.5 h-3.5" />
                    <span>Moyen de paiement : {orderConfirmation.paymentMethodName}</span>
                  </div>
                )}
                <p className="text-sm" style={{ color: theme.mutedColor }}>
                  Montant total : <strong>{formatEur(orderConfirmation.totalTtc)}</strong>
                  {orderConfirmation.discountTtc > 0 ? ` (dont -${formatEur(orderConfirmation.discountTtc)} de réduction)` : ''}.
                  Vos documents et notices PDF sont disponibles dans <strong>Mon Compte</strong>.
                </p>

                {orderConfirmation.accountVerification && (
                  <div className="p-4 rounded-lg bg-indigo-50 border border-indigo-200 text-left text-xs text-indigo-950 space-y-2.5">
                    <div className="font-bold flex items-center gap-1.5 text-indigo-900">
                      <Mail className="w-4 h-4 shrink-0" />
                      <span>Email de confirmation de compte envoyé à {orderConfirmation.accountVerification.email}</span>
                    </div>
                    <p className="text-[11px] text-indigo-900/80">
                      Votre commande est déjà bien enregistrée ! Cliquez simplement sur le lien reçu par email pour confirmer votre adresse et garantir la réception de vos factures et suivis de livraison.
                    </p>
                    {orderConfirmation.accountVerification.previewEmail &&
                      renderPreviewEmailInboxCard(
                        orderConfirmation.accountVerification.previewEmail,
                        customerAuthCfg.verificationRedirectTarget || 'account'
                      )}
                  </div>
                )}

                {orderConfirmation.customerInfoText && (
                  <div className="p-4 rounded-md bg-amber-50 border border-amber-200 text-left text-xs text-amber-950 space-y-1">
                    <div className="font-bold flex items-center gap-1.5 text-amber-900">
                      <Info className="w-4 h-4 shrink-0" />
                      Informations importantes concernant votre règlement
                    </div>
                    <p className="whitespace-pre-line">{orderConfirmation.customerInfoText}</p>
                  </div>
                )}

                {orderConfirmation.offlineInstructions && (
                  <div className="p-4 rounded-md bg-slate-50 border border-slate-200 text-left text-xs text-slate-800 space-y-1.5">
                    {orderConfirmation.offlineInstructions.bankIban ? (
                      <>
                        <div className="font-bold text-slate-900 flex items-center gap-1.5">
                          <Landmark className="w-4 h-4 text-blue-700" />
                          Coordonnées bancaires pour votre virement
                        </div>
                        {orderConfirmation.offlineInstructions.bankBeneficiary && (
                          <div><strong>Bénéficiaire :</strong> {orderConfirmation.offlineInstructions.bankBeneficiary}</div>
                        )}
                        {orderConfirmation.offlineInstructions.bankName && (
                          <div><strong>Banque :</strong> {orderConfirmation.offlineInstructions.bankName}</div>
                        )}
                        <div><strong>IBAN :</strong> <span className="font-mono">{orderConfirmation.offlineInstructions.bankIban}</span></div>
                        {orderConfirmation.offlineInstructions.bankBic && (
                          <div><strong>BIC :</strong> <span className="font-mono">{orderConfirmation.offlineInstructions.bankBic}</span></div>
                        )}
                        <div><strong>Référence à indiquer :</strong> <span className="font-mono font-bold">{orderConfirmation.reference}</span></div>
                      </>
                    ) : (
                      <>
                        <div className="font-bold text-slate-900 flex items-center gap-1.5">
                          <Mail className="w-4 h-4 text-blue-700" />
                          Instructions pour l’envoi de votre chèque
                        </div>
                        {orderConfirmation.offlineInstructions.chequePayableTo && (
                          <div><strong>À l’ordre de :</strong> {orderConfirmation.offlineInstructions.chequePayableTo}</div>
                        )}
                        {orderConfirmation.offlineInstructions.chequeAddress && (
                          <div><strong>Adresse d’envoi :</strong> {orderConfirmation.offlineInstructions.chequeAddress}</div>
                        )}
                        <div><strong>Référence à noter au dos du chèque :</strong> <span className="font-mono font-bold">{orderConfirmation.reference}</span></div>
                      </>
                    )}
                  </div>
                )}

                {orderConfirmation.isGuest && (
                  <div className="p-4 rounded-lg bg-blue-50 border border-blue-200 text-left text-xs text-blue-950 space-y-2.5">
                    <div className="font-bold flex items-center gap-1.5 text-blue-900">
                      <Truck className="w-4 h-4 shrink-0" />
                      <span>Comment suivre votre commande Invité plus tard ?</span>
                    </div>
                    <p className="text-[11px] text-blue-900/90 leading-relaxed">
                      Conservez votre numéro de commande{' '}
                      <strong className="font-mono bg-white px-1.5 py-0.5 rounded border border-blue-200">
                        {orderConfirmation.reference}
                      </strong>{' '}
                      et votre adresse email <strong>{orderConfirmation.email}</strong>. À tout moment, cliquez sur{' '}
                      <strong>« Suivre ma commande »</strong> en haut du site (ou dans Mon Compte → onglet Suivre une commande) pour voir votre suivi colis, factures et notices PDF.
                    </p>
                    {orderConfirmation.guestUpgradeToken && (
                      <div className="pt-2 border-t border-blue-200 space-y-2">
                        <div className="font-bold text-blue-950">
                          Option rapide : créer un mot de passe maintenant pour transformer cette commande en compte client
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <div className="relative flex-1 min-w-[180px]">
                            <input
                              type={showGuestUpgradePwd ? 'text' : 'password'}
                              value={guestUpgradePassword}
                              onChange={(e) => setGuestUpgradePassword(e.target.value)}
                              placeholder={`Choisir un mot de passe (min ${customerAuthCfg.minPasswordLength || 8} car.)`}
                              className="w-full px-3 py-1.5 pr-8 border border-blue-300 rounded bg-white text-slate-900 text-xs"
                            />
                            <button
                              type="button"
                              onClick={() => setShowGuestUpgradePwd((v) => !v)}
                              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 cursor-pointer"
                            >
                              {showGuestUpgradePwd ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                            </button>
                          </div>
                          <button
                            type="button"
                            disabled={guestUpgradeBusy}
                            onClick={() =>
                              void handleGuestUpgradeAccount(
                                orderConfirmation.guestUpgradeToken!,
                                orderConfirmation.email
                              )
                            }
                            className="px-3.5 py-1.5 rounded bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                          >
                            {guestUpgradeBusy ? 'Création...' : 'Créer mon compte'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap justify-center gap-3 pt-2">
                  {orderConfirmation.isGuest ? (
                    <button
                      type="button"
                      onClick={() => {
                        const refVal = orderConfirmation.reference;
                        const emailVal = orderConfirmation.email;
                        setGuestTrackRef(refVal);
                        setGuestTrackEmail(emailVal);
                        setPortalAuthTab('guest_track');
                        setOrderConfirmation(null);
                        setRoute({ page: 'account' });
                        void handleGuestOrderLookup(undefined, refVal, emailVal);
                      }}
                      className="px-5 py-2.5 text-xs font-bold rounded text-white cursor-pointer inline-flex items-center gap-1.5"
                      style={{ backgroundColor: theme.primaryColor }}
                    >
                      <Truck className="w-3.5 h-3.5" />
                      <span>Suivre ma commande maintenant</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setRoute({ page: 'account' });
                        loadCustomerPortal(orderConfirmation.email);
                        setOrderConfirmation(null);
                      }}
                      className="px-5 py-2.5 text-xs font-bold rounded text-white cursor-pointer"
                      style={{ backgroundColor: theme.primaryColor }}
                    >
                      Accéder à Mon Compte &amp; Notices PDF
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setOrderConfirmation(null);
                      setRoute({ page: 'home' });
                    }}
                    className="px-4 py-2.5 text-xs font-semibold rounded border cursor-pointer"
                    style={{ borderColor: theme.borderColor }}
                  >
                    Continuer mes achats
                  </button>
                </div>
              </div>
            ) : cartDetailed.lines.length === 0 ? (
              <div
                className="p-10 text-center rounded-lg border space-y-3"
                style={{ borderColor: theme.borderColor, backgroundColor: theme.surfaceBg }}
              >
                <ShoppingCart className="w-10 h-10 mx-auto opacity-30" />
                <p className="text-sm" style={{ color: theme.mutedColor }}>Votre panier est vide.</p>
                <button
                  type="button"
                  onClick={() => setRoute({ page: 'home' })}
                  className="px-5 py-2 text-xs font-bold rounded text-white cursor-pointer"
                  style={{ backgroundColor: theme.primaryColor }}
                >
                  Découvrir les produits
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
                {/* Left: Cart Lines + Promo Code + Carriers */}
                <div className="lg:col-span-7 space-y-5">
                  <div
                    className="rounded-lg border divide-y"
                    style={{ borderColor: theme.borderColor, backgroundColor: theme.surfaceBg }}
                  >
                    {cartDetailed.lines.map((l) => {
                      const cover = l.prod.images.find((i) => i.isCover) || l.prod.images[0];
                      return (
                        <div key={`${l.productId}-${l.variantId}`} className="p-4 flex items-center gap-4">
                          {cover ? (
                            <img src={cover.url} alt="" referrerPolicy="no-referrer" className="w-16 h-16 rounded object-cover border shrink-0" />
                          ) : (
                            <div className="w-16 h-16 rounded bg-slate-100 flex items-center justify-center shrink-0">
                              <Package className="w-6 h-6 text-slate-400" />
                            </div>
                          )}
                          <div className="flex-1 min-w-0">
                            <div className="font-semibold text-sm truncate">{getLocalizedProduct(l.prod).name}</div>
                            {l.variant && <div className="text-xs" style={{ color: theme.mutedColor }}>{l.variant.label}</div>}
                            <div className="text-xs font-mono mt-1 flex items-center gap-2">
                              <span className="font-bold" style={{ color: l.promo ? theme.promoColor : theme.priceColor }}>
                                {formatEur(l.finalUnitTtc)}
                              </span>
                              {l.promo && (
                                <span className="line-through opacity-60">{formatEur(l.originalUnitTtc)}</span>
                              )}
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <input
                              type="number"
                              min={1}
                              max={99}
                              value={l.quantity}
                              onChange={(e) => updateCartQty(l.productId, l.variantId, Number(e.target.value))}
                              className="w-14 px-2 py-1 text-xs border border-slate-300 rounded text-center font-mono bg-white text-slate-900"
                            />
                            <button
                              type="button"
                              onClick={() => updateCartQty(l.productId, l.variantId, 0)}
                              className="p-1.5 text-red-600 hover:bg-red-50 rounded cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                    {/* Ligne récapitulative en direct sous les produits (mise à jour immédiate selon quantités/port/promos) */}
                    <div className="px-4 py-3 bg-slate-50/90 flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs text-slate-600">
                        <span className="font-bold text-slate-900">Total à payer TTC</span>
                        <span className="ml-2 text-[11px] text-slate-500">
                          ({cartCount} article{cartCount > 1 ? 's' : ''}
                          {sfConfig.showShippingCostsInCart
                            ? ` · Port : ${cartDetailed.shippingTtc === 0 ? 'Gratuit' : formatEur(cartDetailed.shippingTtc)}`
                            : ''}
                          )
                        </span>
                      </div>
                      <span
                        className="text-base font-extrabold font-mono"
                        style={{ color: theme.primaryColor }}
                      >
                        {formatEur(cartDetailed.grandTotalTtc)}
                      </span>
                    </div>
                  </div>

                  {/* Promo Code Box */}
                  <div
                    className="p-4 rounded-lg border space-y-2"
                    style={{ borderColor: theme.borderColor, backgroundColor: theme.surfaceBg }}
                  >
                    <label className="block text-xs font-semibold">Code de réduction / Promo</label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={promoCodeInput}
                        onChange={(e) => setPromoCodeInput(e.target.value.toUpperCase())}
                        placeholder="Ex: BIENVENUE10"
                        className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded font-mono bg-white text-slate-900"
                      />
                      <button
                        type="button"
                        onClick={handleApplyCoupon}
                        className="px-4 py-2 text-xs font-bold rounded text-white cursor-pointer"
                        style={{ backgroundColor: theme.primaryColor }}
                      >
                        Appliquer
                      </button>
                    </div>
                    {appliedCoupon && (
                      <div className="text-xs text-emerald-700 font-semibold flex items-center justify-between">
                        <span>
                          Code {appliedCoupon.code} appliqué (-{formatEur(cartDetailed.couponDiscountTtc)})
                        </span>
                        <button type="button" onClick={() => setAppliedCoupon(null)} className="text-red-600 underline cursor-pointer">
                          Retirer
                        </button>
                      </div>
                    )}

                    {/* e-Carte cadeau, Parrainage & Points Fidélité (Natif) */}
                    {catalog.loyaltyConfig?.giftCardsEnabled !== false && (
                      <div className="pt-2 border-t border-slate-200/70 space-y-1.5">
                        <label className="block text-xs font-semibold flex items-center gap-1.5">
                          <Gift className="w-3.5 h-3.5 text-indigo-600" />
                          <span>e-Carte cadeau</span>
                        </label>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={giftCardInput}
                            onChange={(e) => setGiftCardInput(e.target.value.toUpperCase())}
                            placeholder="GIFT-XXXX-XXXX"
                            className="flex-1 px-3 py-1.5 text-xs border border-slate-300 rounded font-mono bg-white text-slate-900"
                          />
                          <button
                            type="button"
                            onClick={() => void handleValidateGiftCard()}
                            className="px-3.5 py-1.5 text-xs font-bold rounded bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer"
                          >
                            Utiliser
                          </button>
                        </div>
                        {appliedGiftCard && (
                          <div className="text-xs text-indigo-700 font-semibold flex items-center justify-between">
                            <span>
                              Carte {appliedGiftCard.code} (-{formatEur(cartDetailed.giftCardDiscountTtc)})
                            </span>
                            <button type="button" onClick={() => setAppliedGiftCard(null)} className="text-red-600 underline cursor-pointer">
                              Retirer
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {catalog.loyaltyConfig?.referralEnabled !== false && (
                      <div className="pt-2 border-t border-slate-200/70 space-y-1.5">
                        <label className="block text-xs font-semibold">Code de parrainage</label>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={referralInput}
                            onChange={(e) => setReferralInput(e.target.value.toUpperCase())}
                            placeholder="Ex: PARRAIN-XXXXXX"
                            className="flex-1 px-3 py-1.5 text-xs border border-slate-300 rounded font-mono bg-white text-slate-900"
                          />
                          <button
                            type="button"
                            onClick={() => void handleValidateReferral()}
                            className="px-3.5 py-1.5 text-xs font-bold rounded border border-slate-300 hover:bg-slate-50 text-slate-800 cursor-pointer"
                          >
                            Valider
                          </button>
                        </div>
                        {appliedReferral && (
                          <div className="text-xs text-emerald-700 font-semibold flex items-center justify-between">
                            <span>
                              Parrainage {appliedReferral.code} (-{formatEur(cartDetailed.referralDiscountTtc)})
                            </span>
                            <button type="button" onClick={() => setAppliedReferral(null)} className="text-red-600 underline cursor-pointer">
                              Retirer
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {catalog.loyaltyConfig?.enabled !== false && accountLoyaltyPoints >= (catalog.loyaltyConfig?.minRedeemPoints ?? 50) && (
                      <div className="pt-2 border-t border-slate-200/70 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-amber-800">
                          Vos points fidélité : <strong>{accountLoyaltyPoints} pts</strong>
                        </span>
                        <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold text-amber-900">
                          <input
                            type="checkbox"
                            checked={redeemPointsInput > 0}
                            onChange={(e) => setRedeemPointsInput(e.target.checked ? accountLoyaltyPoints : 0)}
                          />
                          <span>Utiliser mes points (-{formatEur(Number((accountLoyaltyPoints * Number(catalog.loyaltyConfig?.pointValueEur ?? 0.05)).toFixed(2)))})</span>
                        </label>
                      </div>
                    )}
                  </div>

                  {/* Carriers & Preparation delay in Cart */}
                  {sfConfig.showCarriersOnCart && catalog.carriers.length > 0 && (
                    <div
                      className="p-4 rounded-lg border space-y-3"
                      style={{ borderColor: theme.borderColor, backgroundColor: theme.surfaceBg }}
                    >
                      <div className="text-xs font-bold flex items-center gap-1.5">
                        <Truck className="w-4 h-4" style={{ color: theme.accentColor }} />
                        <span>Choix du transporteur & délai de livraison</span>
                      </div>
                      {catalog.company?.showPrepOnCart && (
                        <div className="text-[11px] flex items-center gap-1.5" style={{ color: theme.mutedColor }}>
                          {catalog.company.showPrepLogo && catalog.company.prepDelayLogoUrl ? (
                            <img src={catalog.company.prepDelayLogoUrl} alt="" className="w-4 h-4 object-contain" />
                          ) : (
                            <Clock className="w-3.5 h-3.5" />
                          )}
                          <span>
                            Délai de préparation : {catalog.company.prepDelayMin}–{catalog.company.prepDelayMax}{' '}
                            {catalog.company.prepDelayUnit}
                          </span>
                        </div>
                      )}
                      <div className="space-y-2">
                        {catalog.carriers.map((cr) => {
                          const price =
                            cr.freeShippingThreshold > 0 && cartDetailed.subtotalTtc >= cr.freeShippingThreshold
                              ? 0
                              : Number((((cr.ranges?.[0]?.priceHt ?? 5.9) + cr.handlingFeeHt) * 1.2).toFixed(2));
                          return (
                            <label
                              key={cr.id}
                              className="flex items-center justify-between gap-3 p-2.5 rounded border cursor-pointer text-xs"
                              style={{
                                borderColor: selectedCarrierId === cr.id ? theme.primaryColor : theme.borderColor,
                              }}
                            >
                              <div className="flex items-center gap-2.5">
                                <input
                                  type="radio"
                                  checked={selectedCarrierId === cr.id}
                                  onChange={() => setSelectedCarrierId(cr.id)}
                                />
                                {cr.logoUrl && <img src={cr.logoUrl} alt="" className="w-7 h-5 object-contain" />}
                                <div>
                                  <div className="font-semibold">{cr.name}</div>
                                  <div className="text-[11px]" style={{ color: theme.mutedColor }}>{cr.delayText}</div>
                                </div>
                              </div>
                              {sfConfig.showShippingCostsInCart && (
                                <span className="font-mono font-bold">
                                  {price === 0 ? 'Gratuit' : formatEur(price)}
                                </span>
                              )}
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {/* Right: Totals + Guest / Full Account Checkout Form */}
                <form
                  onSubmit={handleCheckoutSubmit}
                  className="lg:col-span-5 p-5 rounded-lg border space-y-4 h-fit"
                  style={{ borderColor: theme.borderColor, backgroundColor: theme.surfaceBg }}
                >
                  <h2 className="font-bold text-base">Finaliser la commande</h2>

                  {/* Client connecté OU Sélecteur Invité / Création de compte */}
                  {portalData?.customer ? (
                    <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-950 flex items-start justify-between gap-2">
                      <div className="space-y-0.5 min-w-0">
                        <div className="font-bold flex items-center gap-1.5 text-emerald-900">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                          <span className="truncate">
                            Connecté : {portalData.customer.firstName} {portalData.customer.lastName}
                          </span>
                        </div>
                        <div className="text-[11px] text-emerald-800">
                          Vos coordonnées et adresses enregistrées ont été renseignées automatiquement.
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setAccountMainTab('orders');
                          setRoute({ page: 'account' });
                        }}
                        className="text-[11px] font-semibold underline text-emerald-800 hover:text-emerald-950 shrink-0 cursor-pointer"
                      >
                        Mon compte
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="flex gap-2">
                        {customerAuthCfg.allowGuestCheckout && (
                          <button
                            type="button"
                            onClick={() => setCheckoutMode('guest')}
                            className="flex-1 py-2 text-xs font-semibold rounded border cursor-pointer"
                            style={{
                              borderColor: checkoutMode === 'guest' ? theme.primaryColor : theme.borderColor,
                              backgroundColor: checkoutMode === 'guest' ? theme.primaryColor : 'transparent',
                              color: checkoutMode === 'guest' ? '#FFFFFF' : theme.textColor,
                            }}
                          >
                            Commande Invité
                          </button>
                        )}
                        {customerAuthCfg.allowSelfRegistration && (
                          <button
                            type="button"
                            onClick={() => setCheckoutMode('account')}
                            className="flex-1 py-2 text-xs font-semibold rounded border cursor-pointer"
                            style={{
                              borderColor: checkoutMode === 'account' ? theme.primaryColor : theme.borderColor,
                              backgroundColor: checkoutMode === 'account' ? theme.primaryColor : 'transparent',
                              color: checkoutMode === 'account' ? '#FFFFFF' : theme.textColor,
                            }}
                          >
                            Créer un compte client
                          </button>
                        )}
                      </div>

                      {checkoutMode === 'guest' && customerAuthCfg.allowGuestCheckout && (
                        <div className="p-2.5 rounded-md bg-slate-50 border border-slate-200 text-[11px] text-slate-700 flex items-start gap-2">
                          <Truck className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                          <span>
                            <strong>Commande rapide sans mot de passe :</strong> après validation, vous pourrez suivre votre colis et télécharger vos factures/notices à tout moment depuis{' '}
                            <strong>« Suivre ma commande »</strong> avec simplement votre <strong>n° de commande</strong> et votre <strong>email</strong>.
                          </span>
                        </div>
                      )}
                    </>
                  )}

                  <div className="space-y-2.5 text-xs">
                    <div className="font-bold text-[11px] uppercase tracking-wider opacity-75">
                      Coordonnées &amp; Adresse de livraison
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold opacity-75 mb-1">Prénom *</label>
                        <input
                          required
                          name="firstName"
                          autoComplete="given-name"
                          placeholder="Prénom *"
                          value={checkoutForm.firstName}
                          onChange={(e) => setCheckoutForm({ ...checkoutForm, firstName: e.target.value })}
                          className="w-full px-2.5 py-2 border border-slate-300 rounded bg-white text-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold opacity-75 mb-1">Nom *</label>
                        <input
                          required
                          name="lastName"
                          autoComplete="family-name"
                          placeholder="Nom *"
                          value={checkoutForm.lastName}
                          onChange={(e) => setCheckoutForm({ ...checkoutForm, lastName: e.target.value })}
                          className="w-full px-2.5 py-2 border border-slate-300 rounded bg-white text-slate-900"
                        />
                      </div>
                      <div className="col-span-2">
                        <label className="block text-[11px] font-semibold opacity-75 mb-1">Société (optionnel)</label>
                        <input
                          name="organization"
                          autoComplete="organization"
                          placeholder="Société (optionnel)"
                          value={checkoutForm.company}
                          onChange={(e) => setCheckoutForm({ ...checkoutForm, company: e.target.value })}
                          className="w-full px-2.5 py-2 border border-slate-300 rounded bg-white text-slate-900"
                        />
                      </div>
                      <div className="col-span-2">
                        <label className="block text-[11px] font-semibold opacity-75 mb-1">Adresse email *</label>
                        <input
                          required
                          type="email"
                          name="email"
                          autoComplete="email"
                          placeholder="Email *"
                          value={checkoutForm.email}
                          onChange={(e) => setCheckoutForm({ ...checkoutForm, email: e.target.value })}
                          className="w-full px-2.5 py-2 border border-slate-300 rounded bg-white text-slate-900"
                        />
                      </div>
                      {(() => {
                        const suggested = suggestEmailTypoCorrection(checkoutForm.email);
                        if (!suggested) return null;
                        return (
                          <div className="col-span-2 px-2.5 py-1.5 rounded bg-amber-50 border border-amber-300 text-[11px] text-amber-900 flex items-center justify-between gap-2">
                            <span>
                              Faute de frappe détectée ? Vouliez-vous dire <strong>{suggested}</strong> ?
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setCheckoutForm((prev) => ({
                                  ...prev,
                                  email: suggested,
                                  confirmEmail: prev.confirmEmail ? suggested : prev.confirmEmail,
                                }))
                              }
                              className="px-2 py-0.5 rounded bg-amber-600 hover:bg-amber-700 text-white font-bold cursor-pointer shrink-0"
                            >
                              Corriger
                            </button>
                          </div>
                        );
                      })()}
                      {!portalData?.customer && checkoutMode === 'account' && (
                        <div className="col-span-2 relative">
                          <input
                            type={showCheckoutPassword && customerAuthCfg.showPasswordVisibilityToggle ? 'text' : 'password'}
                            required={customerAuthCfg.requirePasswordOnStorefront}
                            minLength={customerAuthCfg.minPasswordLength || 8}
                            autoComplete="new-password"
                            placeholder={
                              customerAuthCfg.requirePasswordOnStorefront
                                ? `Mot de passe du compte * (min ${customerAuthCfg.minPasswordLength || 8} car.)`
                                : 'Mot de passe (optionnel)'
                            }
                            value={checkoutForm.createAccountPassword}
                            onChange={(e) => setCheckoutForm({ ...checkoutForm, createAccountPassword: e.target.value })}
                            className="w-full px-2.5 py-2 pr-9 border border-slate-300 rounded bg-white text-slate-900"
                          />
                          {customerAuthCfg.showPasswordVisibilityToggle && (
                            <button
                              type="button"
                              onClick={() => setShowCheckoutPassword((v) => !v)}
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800 cursor-pointer"
                              title={showCheckoutPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                            >
                              {showCheckoutPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                            </button>
                          )}
                        </div>
                      )}
                      {!portalData?.customer &&
                        checkoutMode === 'account' &&
                        renderInlineEmailVerificationBox(
                          checkoutForm.email,
                          checkoutForm.firstName,
                          checkoutForm.lastName,
                          'cart'
                        )}
                      {emailVerifSuccessBanner && (
                        <div className="col-span-2 px-3 py-2 rounded-md bg-emerald-50 border border-emerald-300 text-[11px] text-emerald-900 flex items-center justify-between gap-2">
                          <span className="font-semibold flex items-center gap-1.5">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            <span>{emailVerifSuccessBanner.message}</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => setEmailVerifSuccessBanner(null)}
                            className="text-emerald-700 hover:text-emerald-900 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                      <div className="col-span-2">
                        <label className="block text-[11px] font-semibold opacity-75 mb-1">Téléphone (pour le suivi transporteur)</label>
                        <input
                          type="tel"
                          name="phone"
                          autoComplete="tel"
                          inputMode="tel"
                          placeholder="Ex : 06 12 34 56 78"
                          value={checkoutForm.phone && !checkoutForm.phone.includes('@') ? checkoutForm.phone : ''}
                          onChange={(e) => setCheckoutForm({ ...checkoutForm, phone: e.target.value })}
                          className="w-full px-2.5 py-2 border border-slate-300 rounded bg-white text-slate-900"
                        />
                      </div>
                      <div className="col-span-2">
                        <label className="block text-[11px] font-semibold opacity-75 mb-1">Adresse de livraison *</label>
                        <input
                          required
                          name="street-address"
                          autoComplete="street-address"
                          placeholder="Adresse de livraison *"
                          value={checkoutForm.address1}
                          onChange={(e) => setCheckoutForm({ ...checkoutForm, address1: e.target.value })}
                          className="w-full px-2.5 py-2 border border-slate-300 rounded bg-white text-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold opacity-75 mb-1">Code postal *</label>
                        <input
                          required
                          name="postal-code"
                          autoComplete="postal-code"
                          placeholder="Code postal *"
                          value={checkoutForm.postalCode}
                          onChange={(e) => setCheckoutForm({ ...checkoutForm, postalCode: e.target.value })}
                          className="w-full px-2.5 py-2 border border-slate-300 rounded bg-white text-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold opacity-75 mb-1">Ville *</label>
                        <input
                          required
                          name="city"
                          autoComplete="address-level2"
                          placeholder="Ville *"
                          value={checkoutForm.city}
                          onChange={(e) => setCheckoutForm({ ...checkoutForm, city: e.target.value })}
                          className="w-full px-2.5 py-2 border border-slate-300 rounded bg-white text-slate-900"
                        />
                      </div>
                      <div className="col-span-2">
                        <label className="block text-[11px] font-semibold opacity-75 mb-1">Pays</label>
                        <select
                          name="country"
                          autoComplete="country"
                          value={checkoutForm.countryIso}
                          onChange={(e) => setCheckoutForm({ ...checkoutForm, countryIso: e.target.value })}
                          className="w-full px-2.5 py-2 border border-slate-300 rounded bg-white text-slate-900"
                        >
                          {(catalog.countries.length > 0 ? catalog.countries : [{ id: 1, isoCode: 'FR', name: 'France' }]).map((co) => (
                            <option key={co.id} value={co.isoCode}>{co.name}</option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* Separate Billing Address Button & Form */}
                    <div className="pt-2">
                      {!checkoutForm.hasSeparateBillingAddress ? (
                        <button
                          type="button"
                          onClick={() =>
                            setCheckoutForm((prev) => ({
                              ...prev,
                              hasSeparateBillingAddress: true,
                              billingFirstName: prev.billingFirstName || prev.firstName,
                              billingLastName: prev.billingLastName || prev.lastName,
                              billingCountryIso: prev.billingCountryIso || prev.countryIso,
                            }))
                          }
                          className="w-full py-2 px-3 rounded border border-dashed text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer hover:opacity-80"
                          style={{ borderColor: theme.primaryColor, color: theme.primaryColor }}
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Ajouter une adresse de facturation (si différente)</span>
                        </button>
                      ) : (
                        <div className="p-3 rounded border space-y-2.5 bg-slate-50/70" style={{ borderColor: theme.borderColor }}>
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-[11px] uppercase tracking-wider text-slate-700">
                              Adresse de facturation distincte
                            </span>
                            <button
                              type="button"
                              onClick={() => setCheckoutForm({ ...checkoutForm, hasSeparateBillingAddress: false })}
                              className="text-[11px] text-red-600 hover:underline cursor-pointer"
                            >
                              Utiliser l’adresse de livraison
                            </button>
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="block text-[11px] font-semibold opacity-75 mb-1">Prénom facturation *</label>
                              <input
                                required
                                name="billing-given-name"
                                autoComplete="billing given-name"
                                placeholder="Prénom facturation *"
                                value={checkoutForm.billingFirstName}
                                onChange={(e) => setCheckoutForm({ ...checkoutForm, billingFirstName: e.target.value })}
                                className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white text-slate-900"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold opacity-75 mb-1">Nom facturation *</label>
                              <input
                                required
                                name="billing-family-name"
                                autoComplete="billing family-name"
                                placeholder="Nom facturation *"
                                value={checkoutForm.billingLastName}
                                onChange={(e) => setCheckoutForm({ ...checkoutForm, billingLastName: e.target.value })}
                                className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white text-slate-900"
                              />
                            </div>
                            <div className="col-span-2">
                              <label className="block text-[11px] font-semibold opacity-75 mb-1">Société facturation (optionnel)</label>
                              <input
                                name="billing-organization"
                                autoComplete="billing organization"
                                placeholder="Société facturation (optionnel)"
                                value={checkoutForm.billingCompany}
                                onChange={(e) => setCheckoutForm({ ...checkoutForm, billingCompany: e.target.value })}
                                className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white text-slate-900"
                              />
                            </div>
                            <div className="col-span-2">
                              <label className="block text-[11px] font-semibold opacity-75 mb-1">Téléphone facturation</label>
                              <input
                                type="tel"
                                inputMode="tel"
                                name="billing-tel"
                                autoComplete="billing tel"
                                placeholder="Ex : 06 12 34 56 78"
                                value={checkoutForm.billingPhone && !checkoutForm.billingPhone.includes('@') ? checkoutForm.billingPhone : ''}
                                onChange={(e) => setCheckoutForm({ ...checkoutForm, billingPhone: e.target.value })}
                                className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white text-slate-900"
                              />
                            </div>
                            <div className="col-span-2">
                              <label className="block text-[11px] font-semibold opacity-75 mb-1">Adresse de facturation *</label>
                              <input
                                required
                                name="billing-street-address"
                                autoComplete="billing street-address"
                                placeholder="Adresse de facturation *"
                                value={checkoutForm.billingAddress1}
                                onChange={(e) => setCheckoutForm({ ...checkoutForm, billingAddress1: e.target.value })}
                                className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white text-slate-900"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold opacity-75 mb-1">Code postal *</label>
                              <input
                                required
                                name="billing-postal-code"
                                autoComplete="billing postal-code"
                                placeholder="Code postal *"
                                value={checkoutForm.billingPostalCode}
                                onChange={(e) => setCheckoutForm({ ...checkoutForm, billingPostalCode: e.target.value })}
                                className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white text-slate-900"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold opacity-75 mb-1">Ville *</label>
                              <input
                                required
                                name="billing-city"
                                autoComplete="billing address-level2"
                                placeholder="Ville *"
                                value={checkoutForm.billingCity}
                                onChange={(e) => setCheckoutForm({ ...checkoutForm, billingCity: e.target.value })}
                                className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white text-slate-900"
                              />
                            </div>
                            <div className="col-span-2">
                              <label className="block text-[11px] font-semibold opacity-75 mb-1">Pays</label>
                              <select
                                name="billing-country"
                                autoComplete="billing country"
                                value={checkoutForm.billingCountryIso}
                                onChange={(e) => setCheckoutForm({ ...checkoutForm, billingCountryIso: e.target.value })}
                                className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white text-slate-900"
                              >
                                {(catalog.countries.length > 0 ? catalog.countries : [{ id: 1, isoCode: 'FR', name: 'France' }]).map((co) => (
                                  <option key={co.id} value={co.isoCode}>{co.name}</option>
                                ))}
                              </select>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Payment Method Selector */}
                  <div className="pt-3 border-t space-y-2.5" style={{ borderColor: theme.borderColor }}>
                    <div className="text-xs font-bold flex items-center gap-1.5">
                      <CreditCard className="w-4 h-4" style={{ color: theme.accentColor }} />
                      <span>Choix du moyen de paiement</span>
                    </div>

                    {(!catalog.paymentMethods || catalog.paymentMethods.length === 0) ? (
                      <div className="p-3 rounded border border-amber-200 bg-amber-50 text-amber-900 text-xs flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                        <div>
                          <div className="font-semibold">Aucun moyen de paiement activé</div>
                          <p className="text-[11px] mt-0.5">
                            Activez au moins un module de paiement dans le back-office : <strong>Paramétrage &gt; Modules, Paiements &amp; API</strong>.
                          </p>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {catalog.paymentMethods.map((pm) => {
                          const isSelected = selectedPaymentCode === pm.code;
                          const outOfBounds =
                            cartDetailed.grandTotalTtc < (pm.minAmount || 0) ||
                            cartDetailed.grandTotalTtc > (pm.maxAmount || 100000);
                          const catBadge =
                            pm.category === 'payment_bank'
                              ? 'Banque / CB'
                              : pm.category === 'payment_wallet'
                                ? 'PayPal'
                                : pm.category === 'payment_bnpl'
                                  ? 'Paiement en X×'
                                  : null;

                          return (
                            <div
                              key={pm.code}
                              className={`rounded-md border p-2.5 transition-colors ${outOfBounds ? 'opacity-60' : ''}`}
                              style={{
                                borderColor: isSelected ? theme.primaryColor : theme.borderColor,
                                backgroundColor: isSelected ? 'rgba(37, 99, 235, 0.04)' : 'transparent',
                              }}
                            >
                              <label className="flex items-start gap-2.5 cursor-pointer text-xs">
                                <input
                                  type="radio"
                                  name="paymentMethod"
                                  checked={isSelected}
                                  disabled={outOfBounds}
                                  onChange={() => handleSelectPaymentMethod(pm)}
                                  className="mt-0.5"
                                />
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-semibold">{pm.displayLabel}</span>
                                    {catBadge && (
                                      <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 shrink-0">
                                        {catBadge}
                                      </span>
                                    )}
                                  </div>
                                  {outOfBounds && (
                                    <div className="text-[10px] text-amber-700 mt-0.5">
                                      Disponible entre {formatEur(pm.minAmount || 0)} et {formatEur(pm.maxAmount || 100000)}
                                    </div>
                                  )}
                                </div>
                              </label>

                              {/* Installment choices for BNPL or PayPal 4x */}
                              {isSelected && pm.category === 'payment_bnpl' && pm.installments.length > 0 && (
                                <div className="mt-2.5 pl-6 space-y-1.5">
                                  <div className="text-[11px] font-medium" style={{ color: theme.mutedColor }}>
                                    Choisissez votre nombre d’échéances :
                                  </div>
                                  <div className="flex flex-wrap gap-1.5">
                                    {pm.installments.map((n) => (
                                      <button
                                        key={n}
                                        type="button"
                                        onClick={() => setSelectedInstallments(n)}
                                        className="px-2.5 py-1 text-[11px] font-semibold rounded border cursor-pointer"
                                        style={{
                                          borderColor: selectedInstallments === n ? theme.primaryColor : theme.borderColor,
                                          backgroundColor: selectedInstallments === n ? theme.primaryColor : '#FFFFFF',
                                          color: selectedInstallments === n ? '#FFFFFF' : '#1E293B',
                                        }}
                                      >
                                        {n}× ({formatEur(cartDetailed.grandTotalTtc / n)})
                                      </button>
                                    ))}
                                  </div>
                                </div>
                              )}

                              {isSelected && pm.code === 'pay_paypal' && pm.enablePayIn4 && (
                                <div className="mt-2.5 pl-6 flex flex-wrap gap-1.5">
                                  {[1, 4].map((n) => (
                                    <button
                                      key={n}
                                      type="button"
                                      onClick={() => setSelectedInstallments(n)}
                                      className="px-2.5 py-1 text-[11px] font-semibold rounded border cursor-pointer"
                                      style={{
                                        borderColor: selectedInstallments === n ? theme.primaryColor : theme.borderColor,
                                        backgroundColor: selectedInstallments === n ? theme.primaryColor : '#FFFFFF',
                                        color: selectedInstallments === n ? '#FFFFFF' : '#1E293B',
                                      }}
                                    >
                                      {n === 1 ? 'Comptant (1×)' : `PayPal 4× (${formatEur(cartDetailed.grandTotalTtc / 4)}/mois)`}
                                    </button>
                                  ))}
                                </div>
                              )}

                              {/* Texte d'information détaillé Chèque/Virement affiché après confirmation de commande pour alléger le panier */}
                              {isSelected &&
                                pm.customerInfoText &&
                                pm.category !== 'payment_offline' &&
                                pm.code !== 'pay_cheque' &&
                                pm.code !== 'pay_virement' && (
                                  <div className="mt-2.5 ml-6 p-2.5 rounded bg-amber-50 border border-amber-200 text-[11px] text-amber-950 whitespace-pre-line">
                                    <div className="font-semibold text-amber-900 mb-0.5 flex items-center gap-1">
                                      <Info className="w-3.5 h-3.5" />
                                      Information importante
                                    </div>
                                    {pm.customerInfoText}
                                  </div>
                                )}

                              {isSelected && pm.code === 'pay_virement' && pm.bankIban && (
                                <div className="mt-2 ml-6 p-2 rounded bg-slate-50 border border-slate-200 text-[11px] text-slate-700 space-y-0.5">
                                  <div><strong>Bénéficiaire :</strong> {pm.bankBeneficiary}</div>
                                  <div><strong>IBAN :</strong> <span className="font-mono">{pm.bankIban}</span></div>
                                  {pm.bankBic && <div><strong>BIC :</strong> <span className="font-mono">{pm.bankBic}</span></div>}
                                </div>
                              )}

                              {isSelected && pm.code === 'pay_cheque' && (pm.chequePayableTo || pm.chequeAddress) && (
                                <div className="mt-2 ml-6 p-2 rounded bg-slate-50 border border-slate-200 text-[11px] text-slate-700 space-y-0.5">
                                  {pm.chequePayableTo && <div><strong>Ordre :</strong> {pm.chequePayableTo}</div>}
                                  {pm.chequeAddress && <div><strong>Envoi :</strong> {pm.chequeAddress}</div>}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Summary */}
                  <div className="pt-3 border-t space-y-1.5 text-xs" style={{ borderColor: theme.borderColor }}>
                    <div className="flex justify-between">
                      <span style={{ color: theme.mutedColor }}>Sous-total TTC</span>
                      <span className="font-mono font-semibold">{formatEur(cartDetailed.subtotalTtc)}</span>
                    </div>
                    {cartDetailed.couponDiscountTtc > 0 && (
                      <div className="flex justify-between text-rose-600 font-semibold">
                        <span>Réduction ({appliedCoupon?.code})</span>
                        <span className="font-mono">-{formatEur(cartDetailed.couponDiscountTtc)}</span>
                      </div>
                    )}
                    {cartDetailed.referralDiscountTtc > 0 && (
                      <div className="flex justify-between text-emerald-700 font-semibold">
                        <span>Remise parrainage ({appliedReferral?.code})</span>
                        <span className="font-mono">-{formatEur(cartDetailed.referralDiscountTtc)}</span>
                      </div>
                    )}
                    {cartDetailed.loyaltyDiscountTtc > 0 && (
                      <div className="flex justify-between text-amber-700 font-semibold">
                        <span>Points fidélité utilisés ({redeemPointsInput} pts)</span>
                        <span className="font-mono">-{formatEur(cartDetailed.loyaltyDiscountTtc)}</span>
                      </div>
                    )}
                    {cartDetailed.giftCardDiscountTtc > 0 && (
                      <div className="flex justify-between text-indigo-700 font-semibold">
                        <span>e-Carte cadeau ({appliedGiftCard?.code})</span>
                        <span className="font-mono">-{formatEur(cartDetailed.giftCardDiscountTtc)}</span>
                      </div>
                    )}
                    {sfConfig.showShippingCostsInCart && (
                      <div className="flex justify-between">
                        <span style={{ color: theme.mutedColor }}>Frais de livraison TTC</span>
                        <span className="font-mono">{cartDetailed.shippingTtc === 0 ? 'Gratuit' : formatEur(cartDetailed.shippingTtc)}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-base font-bold pt-2 border-t" style={{ borderColor: theme.borderColor }}>
                      <span>Total à payer TTC</span>
                      <span className="font-mono">{formatEur(cartDetailed.grandTotalTtc)}</span>
                    </div>
                  </div>

                  <div className="space-y-2.5 text-[11px]">
                    <label className="flex items-start gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checkoutForm.newsletterOptIn}
                        onChange={(e) => setCheckoutForm({ ...checkoutForm, newsletterOptIn: e.target.checked })}
                      />
                      <span>Je souhaite m’inscrire à la newsletter (désinscription en 1 clic).</span>
                    </label>
                    <label className="flex items-start gap-2 p-2.5 rounded-md border border-blue-200 bg-blue-50/60 text-slate-900 cursor-pointer">
                      <input
                        type="checkbox"
                        required
                        checked={checkoutForm.cgvAccepted}
                        onChange={(e) => setCheckoutForm({ ...checkoutForm, cgvAccepted: e.target.checked })}
                        className="mt-0.5"
                      />
                      <span>
                        <strong>J’ai lu et j’accepte les Conditions Générales de Vente (CGV) *</strong>{' '}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            setLegalReaderSlug('cgv');
                          }}
                          className="underline font-semibold text-blue-700 hover:text-blue-900 cursor-pointer"
                        >
                          Lire les CGV
                        </button>
                        {' · '}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            setLegalReaderSlug('droit-de-retractation');
                          }}
                          className="underline font-semibold text-blue-700 hover:text-blue-900 cursor-pointer"
                        >
                          Droit de rétractation (14 jours)
                        </button>
                      </span>
                    </label>
                    <label className="flex items-start gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        required={rgpd.requireCheckoutConsent !== false}
                        checked={checkoutForm.rgpdAccepted}
                        onChange={(e) => setCheckoutForm({ ...checkoutForm, rgpdAccepted: e.target.checked })}
                      />
                      <span>
                        {rgpd.checkoutConsentText ||
                          'J’accepte la politique de confidentialité RGPD et le traitement de mes données pour le suivi de ma commande.'}{' '}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            setLegalReaderSlug('politique-confidentialite-rgpd');
                          }}
                          className="underline font-semibold text-blue-700 hover:text-blue-900 cursor-pointer"
                        >
                          Politique RGPD
                        </button>
                      </span>
                    </label>
                  </div>

                  <button
                    type="submit"
                    disabled={checkoutBusy || !selectedPaymentMethod}
                    className="w-full py-3 text-sm font-bold rounded text-white cursor-pointer disabled:opacity-50"
                    style={{ backgroundColor: theme.primaryColor }}
                  >
                    {checkoutBusy
                      ? 'Validation en cours...'
                      : !selectedPaymentMethod
                        ? 'Aucun moyen de paiement activé'
                        : selectedPaymentMethod.category === 'payment_offline'
                          ? `Confirmer ma commande (${formatEur(cartDetailed.grandTotalTtc)})`
                          : `Payer via ${selectedPaymentMethod.displayLabel} (${formatEur(cartDetailed.grandTotalTtc)})`}
                  </button>
                </form>
              </div>
            )}
          </div>
        )}

        {/* ==================== 6. MON COMPTE (ORDERS, TRACKING, EXPIRING PDF DOWNLOADS, RGPD) ==================== */}
        {route.page === 'account' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold" style={{ fontFamily: theme.fontDisplay }}>
                  Mon Compte Client
                </h1>
                <p className="text-xs" style={{ color: theme.mutedColor }}>
                  Consultez vos commandes, votre suivi colis, gérez vos adresses livraison / facturation, vos notices PDF et vos droits RGPD.
                </p>
              </div>
              {portalData && (
                <button
                  type="button"
                  onClick={() => {
                    setPortalData(null);
                    setPortalPasswordInput('');
                    setEditingAccountProfile(false);
                  }}
                  className="px-3.5 py-2 text-xs font-semibold rounded border cursor-pointer hover:opacity-80"
                  style={{ borderColor: theme.borderColor }}
                >
                  Se déconnecter
                </button>
              )}
            </div>

            {emailVerifSuccessBanner && (
              <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-300 text-xs text-emerald-900 flex items-center justify-between gap-3">
                <span className="font-bold flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{emailVerifSuccessBanner.message}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setEmailVerifSuccessBanner(null)}
                  className="text-emerald-700 hover:text-emerald-900 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {previewVerificationEmail && portalData &&
              renderPreviewEmailInboxCard(
                previewVerificationEmail,
                customerAuthCfg.verificationRedirectTarget || 'account'
              )}

            {!portalData ? (
              <div
                className="max-w-xl mx-auto p-6 rounded-lg border space-y-5"
                style={{ borderColor: theme.borderColor, backgroundColor: theme.surfaceBg }}
              >
                <div className="flex flex-wrap border-b" style={{ borderColor: theme.borderColor }}>
                  <button
                    type="button"
                    onClick={() => {
                      setPortalAuthTab('login');
                      setForgotPwdOpen(false);
                    }}
                    className={`flex-1 min-w-[95px] py-2.5 text-xs font-bold border-b-2 cursor-pointer ${
                      portalAuthTab === 'login' ? '' : 'border-transparent opacity-60'
                    }`}
                    style={portalAuthTab === 'login' ? { borderColor: theme.primaryColor, color: theme.primaryColor } : undefined}
                  >
                    Connexion
                  </button>
                  {customerAuthCfg.allowGuestCheckout && (
                    <button
                      type="button"
                      onClick={() => {
                        setPortalAuthTab('guest_track');
                        setForgotPwdOpen(false);
                      }}
                      className={`flex-1 min-w-[135px] py-2.5 text-xs font-bold border-b-2 cursor-pointer inline-flex items-center justify-center gap-1 ${
                        portalAuthTab === 'guest_track' ? '' : 'border-transparent opacity-60'
                      }`}
                      style={portalAuthTab === 'guest_track' ? { borderColor: theme.primaryColor, color: theme.primaryColor } : undefined}
                    >
                      <Truck className="w-3.5 h-3.5" />
                      <span>Suivi Invité &amp; PDF</span>
                    </button>
                  )}
                  {customerAuthCfg.allowGuestCheckout && (
                    <button
                      type="button"
                      onClick={() => {
                        setPortalAuthTab('favorites');
                        setForgotPwdOpen(false);
                      }}
                      className={`flex-1 min-w-[110px] py-2.5 text-xs font-bold border-b-2 cursor-pointer inline-flex items-center justify-center gap-1 ${
                        portalAuthTab === 'favorites' ? '' : 'border-transparent opacity-60'
                      }`}
                      style={portalAuthTab === 'favorites' ? { borderColor: theme.primaryColor, color: theme.primaryColor } : undefined}
                    >
                      <Heart className={`w-3.5 h-3.5 ${wishlistIds.length > 0 ? 'fill-rose-500 text-rose-500' : ''}`} />
                      <span>Favoris ({wishlistIds.length})</span>
                    </button>
                  )}
                  {customerAuthCfg.allowGuestCheckout && (
                    <button
                      type="button"
                      onClick={() => {
                        setPortalAuthTab('loyalty');
                        setForgotPwdOpen(false);
                      }}
                      className={`flex-1 min-w-[135px] py-2.5 text-xs font-bold border-b-2 cursor-pointer inline-flex items-center justify-center gap-1 ${
                        portalAuthTab === 'loyalty' ? '' : 'border-transparent opacity-60'
                      }`}
                      style={portalAuthTab === 'loyalty' ? { borderColor: theme.primaryColor, color: theme.primaryColor } : undefined}
                    >
                      <Gift className="w-3.5 h-3.5 text-indigo-600" />
                      <span>Fidélité &amp; Cadeaux</span>
                    </button>
                  )}
                  {customerAuthCfg.allowSelfRegistration && (
                    <button
                      type="button"
                      onClick={() => {
                        setPortalAuthTab('register');
                        setForgotPwdOpen(false);
                      }}
                      className={`flex-1 min-w-[115px] py-2.5 text-xs font-bold border-b-2 cursor-pointer ${
                        portalAuthTab === 'register' ? '' : 'border-transparent opacity-60'
                      }`}
                      style={portalAuthTab === 'register' ? { borderColor: theme.primaryColor, color: theme.primaryColor } : undefined}
                    >
                      Créer un compte
                    </button>
                  )}
                </div>

                {portalAuthTab === 'login' ? (
                  forgotPwdOpen ? (
                    <div className="space-y-4 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="font-bold text-sm flex items-center gap-1.5">
                          <KeyRound className="w-4 h-4 text-blue-600" />
                          <span>Réinitialiser mon mot de passe</span>
                        </h3>
                        <button
                          type="button"
                          onClick={() => {
                            setForgotPwdOpen(false);
                            setForgotPwdSent(false);
                            setForgotPwdToken('');
                            setForgotPwdPreviewEmail(null);
                          }}
                          className="text-[11px] font-semibold underline opacity-75 hover:opacity-100 cursor-pointer"
                        >
                          Retour à la connexion
                        </button>
                      </div>

                      {!forgotPwdSent ? (
                        <form onSubmit={handleRequestPasswordReset} className="space-y-3">
                          <p className="text-[11px]" style={{ color: theme.mutedColor }}>
                            Indiquez l’adresse email de votre compte client : vous recevrez aussitôt un code à 6 chiffres et un lien sécurisé pour choisir un nouveau mot de passe.
                          </p>
                          <div>
                            <label className="block font-semibold mb-1">Adresse email de votre compte *</label>
                            <input
                              type="email"
                              required
                              value={forgotPwdEmail}
                              onChange={(e) => setForgotPwdEmail(e.target.value)}
                              placeholder="votre@email.fr"
                              className="w-full px-3 py-2 border border-slate-300 rounded bg-white text-slate-900"
                            />
                          </div>
                          <button
                            type="submit"
                            disabled={forgotPwdBusy}
                            className="w-full py-2.5 text-xs font-bold rounded text-white cursor-pointer disabled:opacity-50"
                            style={{ backgroundColor: theme.primaryColor }}
                          >
                            {forgotPwdBusy ? 'Envoi en cours...' : 'Envoyer le code de réinitialisation'}
                          </button>
                        </form>
                      ) : (
                        <form onSubmit={handleSubmitPasswordReset} className="space-y-3">
                          {forgotPwdPreviewEmail && (
                            <div className="rounded-lg border-2 border-indigo-300 bg-indigo-50/80 p-3 space-y-2 text-[11px] text-slate-800">
                              <div className="font-bold text-indigo-950 flex items-center gap-1.5">
                                <Mail className="w-3.5 h-3.5 text-indigo-700" />
                                <span>Aperçu de l’email de réinitialisation (mode démonstration sans SMTP)</span>
                              </div>
                              <div className="rounded border border-indigo-200 bg-white p-2.5 space-y-1.5">
                                <div className="font-bold text-slate-900">Objet : {forgotPwdPreviewEmail.subject}</div>
                                <div className="whitespace-pre-line">{forgotPwdPreviewEmail.body}</div>
                                <div className="pt-1 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100">
                                  <span className="font-mono font-extrabold bg-slate-100 px-2 py-0.5 rounded text-slate-900">
                                    Code : {forgotPwdPreviewEmail.code}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setForgotPwdCode(forgotPwdPreviewEmail.code);
                                      setForgotPwdToken(forgotPwdPreviewEmail.resetToken);
                                      notify('Lien de réinitialisation appliqué — choisissez votre nouveau mot de passe.');
                                    }}
                                    className="px-2.5 py-1 rounded bg-indigo-700 hover:bg-indigo-800 text-white font-bold cursor-pointer"
                                  >
                                    {forgotPwdPreviewEmail.buttonLabel}
                                  </button>
                                </div>
                              </div>
                            </div>
                          )}

                          {!forgotPwdToken ? (
                            <div>
                              <label className="block font-semibold mb-1">Code à 6 chiffres reçu par email *</label>
                              <input
                                type="text"
                                required
                                inputMode="numeric"
                                maxLength={6}
                                value={forgotPwdCode}
                                onChange={(e) => setForgotPwdCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                                placeholder="000000"
                                className="w-full px-3 py-2 border border-slate-300 rounded bg-white text-slate-900 font-mono text-sm tracking-widest text-center"
                              />
                            </div>
                          ) : (
                            <div className="p-2.5 rounded bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-900 font-semibold flex items-center gap-1.5">
                              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                              <span>Lien sécurisé validé — saisissez votre nouveau mot de passe ci-dessous.</span>
                            </div>
                          )}

                          <div>
                            <label className="block font-semibold mb-1">
                              Nouveau mot de passe * (min {customerAuthCfg.minPasswordLength || 8} caractères)
                            </label>
                            <div className="relative">
                              <input
                                type={showForgotNewPwd ? 'text' : 'password'}
                                required
                                minLength={customerAuthCfg.minPasswordLength || 8}
                                value={forgotPwdNewPassword}
                                onChange={(e) => setForgotPwdNewPassword(e.target.value)}
                                placeholder="Votre nouveau mot de passe"
                                className="w-full px-3 py-2 pr-9 border border-slate-300 rounded bg-white text-slate-900"
                              />
                              <button
                                type="button"
                                onClick={() => setShowForgotNewPwd((v) => !v)}
                                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800 cursor-pointer"
                              >
                                {showForgotNewPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                              </button>
                            </div>
                          </div>

                          <div>
                            <label className="block font-semibold mb-1">Confirmer le nouveau mot de passe *</label>
                            <input
                              type={showForgotNewPwd ? 'text' : 'password'}
                              required
                              minLength={customerAuthCfg.minPasswordLength || 8}
                              value={forgotPwdConfirmPassword}
                              onChange={(e) => setForgotPwdConfirmPassword(e.target.value)}
                              placeholder="Confirmez votre nouveau mot de passe"
                              className="w-full px-3 py-2 border border-slate-300 rounded bg-white text-slate-900"
                            />
                          </div>

                          <button
                            type="submit"
                            disabled={forgotPwdBusy}
                            className="w-full py-2.5 text-xs font-bold rounded text-white cursor-pointer disabled:opacity-50"
                            style={{ backgroundColor: theme.primaryColor }}
                          >
                            {forgotPwdBusy ? 'Mise à jour...' : 'Enregistrer mon nouveau mot de passe'}
                          </button>
                        </form>
                      )}
                    </div>
                  ) : (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        loadCustomerPortal();
                      }}
                      className="space-y-3 text-xs"
                    >
                      <div>
                        <label className="block font-semibold mb-1">Adresse email *</label>
                        <input
                          type="email"
                          required
                          value={portalEmailInput}
                          onChange={(e) => setPortalEmailInput(e.target.value)}
                          placeholder="votre@email.fr"
                          className="w-full px-3 py-2 border border-slate-300 rounded bg-white text-slate-900"
                        />
                      </div>
                      {customerAuthCfg.requirePasswordOnStorefront ? (
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label className="font-semibold flex items-center gap-1">
                              <KeyRound className="w-3.5 h-3.5" />
                              <span>Mot de passe</span>
                            </label>
                            <button
                              type="button"
                              onClick={() => {
                                setForgotPwdEmail(portalEmailInput);
                                setForgotPwdSent(false);
                                setForgotPwdToken('');
                                setForgotPwdPreviewEmail(null);
                                setForgotPwdOpen(true);
                              }}
                              className="text-[11px] font-semibold underline cursor-pointer hover:opacity-80"
                              style={{ color: theme.primaryColor }}
                            >
                              Mot de passe oublié ?
                            </button>
                          </div>
                          <div className="relative">
                            <input
                              type={showLoginPassword && customerAuthCfg.showPasswordVisibilityToggle ? 'text' : 'password'}
                              value={portalPasswordInput}
                              onChange={(e) => setPortalPasswordInput(e.target.value)}
                              placeholder="Votre mot de passe client"
                              className="w-full px-3 py-2 pr-9 border border-slate-300 rounded bg-white text-slate-900"
                            />
                            {customerAuthCfg.showPasswordVisibilityToggle && (
                              <button
                                type="button"
                                onClick={() => setShowLoginPassword((v) => !v)}
                                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800 cursor-pointer"
                              >
                                {showLoginPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                              </button>
                            )}
                          </div>
                        </div>
                      ) : (
                        <div className="p-2.5 rounded bg-slate-50 border border-slate-200 text-[11px] text-slate-600">
                          Connexion rapide par email activée (sans mot de passe obligatoire).
                        </div>
                      )}
                      <button
                        type="submit"
                        disabled={portalLoading}
                        className="w-full py-2.5 text-xs font-bold rounded text-white cursor-pointer disabled:opacity-50"
                        style={{ backgroundColor: theme.primaryColor }}
                      >
                        {portalLoading ? 'Connexion...' : 'Accéder à mon espace client'}
                      </button>
                      {customerAuthCfg.allowGuestCheckout && (
                        <div className="pt-2 border-t text-center text-[11px]" style={{ borderColor: theme.borderColor, color: theme.mutedColor }}>
                          Vous avez commandé en <strong>mode Invité</strong> (sans mot de passe) ?{' '}
                          <button
                            type="button"
                            onClick={() => setPortalAuthTab('guest_track')}
                            className="font-bold underline cursor-pointer"
                            style={{ color: theme.primaryColor }}
                          >
                            Suivre ma commande ici
                          </button>
                        </div>
                      )}
                    </form>
                  )
                ) : portalAuthTab === 'guest_track' && customerAuthCfg.allowGuestCheckout ? (
                  <div className="space-y-4 text-xs">
                    <div className="p-3 rounded-md bg-blue-50 border border-blue-200 text-[11px] text-blue-950 flex items-start gap-2">
                      <Truck className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
                      <span>
                        <strong>Suivi de commande Invité (sans mot de passe) :</strong> saisissez simplement le{' '}
                        <strong>numéro de commande</strong> reçu lors de votre achat et votre{' '}
                        <strong>adresse email</strong> pour consulter l’état d’expédition, le numéro de suivi colis et vos notices PDF.
                      </span>
                    </div>

                    <form onSubmit={(e) => void handleGuestOrderLookup(e)} className="space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block font-semibold mb-1">Numéro de commande *</label>
                          <input
                            type="text"
                            required
                            value={guestTrackRef}
                            onChange={(e) => setGuestTrackRef(e.target.value)}
                            placeholder="ex : CMD-2026-0001"
                            className="w-full px-3 py-2 border border-slate-300 rounded bg-white text-slate-900 font-mono"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold mb-1">Email de la commande *</label>
                          <input
                            type="email"
                            required
                            value={guestTrackEmail}
                            onChange={(e) => setGuestTrackEmail(e.target.value)}
                            placeholder="votre@email.fr"
                            className="w-full px-3 py-2 border border-slate-300 rounded bg-white text-slate-900"
                          />
                        </div>
                      </div>
                      <button
                        type="submit"
                        disabled={guestTrackBusy}
                        className="w-full py-2.5 text-xs font-bold rounded text-white cursor-pointer disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
                        style={{ backgroundColor: theme.primaryColor }}
                      >
                        <Search className="w-3.5 h-3.5" />
                        <span>{guestTrackBusy ? 'Recherche en cours...' : 'Rechercher & suivre ma commande'}</span>
                      </button>
                    </form>

                    {guestTrackResult && (
                      <div className="rounded-lg border-2 border-slate-200 bg-slate-50/70 p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
                          <div>
                            <div className="font-mono font-extrabold text-sm text-slate-900">
                              Commande {guestTrackResult.order.reference}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              Passée le {formatDateFr(guestTrackResult.order.createdAt)} · Client :{' '}
                              {guestTrackResult.customerSummary.firstName} {guestTrackResult.customerSummary.lastName}
                            </div>
                          </div>
                          <span
                            className="px-2.5 py-1 rounded-full text-[11px] font-bold"
                            style={{
                              backgroundColor: guestTrackResult.order.statusColor,
                              color: guestTrackResult.order.statusTextColor,
                            }}
                          >
                            {guestTrackResult.order.statusName}
                          </span>
                        </div>

                        {guestTrackResult.order.trackingNumber ? (
                          <div className="p-3 rounded-md bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <div className="text-[11px] font-bold text-emerald-900 flex items-center gap-1.5">
                                <Truck className="w-3.5 h-3.5" />
                                <span>
                                  Suivi colis{guestTrackResult.order.carrierName ? ` (${guestTrackResult.order.carrierName})` : ''}
                                </span>
                              </div>
                              <div className="font-mono text-xs font-bold text-emerald-950 mt-0.5">
                                {guestTrackResult.order.trackingNumber}
                              </div>
                            </div>
                            {guestTrackResult.order.trackingUrl &&
                              /^https?:\/\//i.test(guestTrackResult.order.trackingUrl) && (
                              <a
                                href={guestTrackResult.order.trackingUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-bold"
                              >
                                <span>Suivre sur le transporteur</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                          </div>
                        ) : (
                          <div className="p-2.5 rounded bg-white border border-slate-200 text-[11px] text-slate-600">
                            Numéro de suivi colis pas encore attribué — il apparaîtra ici dès l’expédition de votre colis.
                          </div>
                        )}

                        <div className="space-y-1.5">
                          <div className="font-bold text-[11px] uppercase tracking-wider text-slate-500">
                            Articles commandés
                          </div>
                          <div className="divide-y divide-slate-200 rounded border border-slate-200 bg-white">
                            {guestTrackResult.order.items.map((it) => (
                              <div key={it.id} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                                <div className="min-w-0">
                                  <div className="font-semibold text-slate-900 truncate">{it.productName}</div>
                                  {it.variantLabel && <div className="text-[10px] text-slate-500">{it.variantLabel}</div>}
                                </div>
                                <div className="shrink-0 font-mono font-semibold text-slate-800">
                                  {it.quantity} × {formatEur(it.unitPriceTtc)}
                                </div>
                              </div>
                            ))}
                          </div>
                          <div className="flex justify-between items-center text-xs font-bold text-slate-900 pt-1">
                            <span>Total TTC payé / enregistré</span>
                            <span className="font-mono">{formatEur(guestTrackResult.order.totalTtc)}</span>
                          </div>
                        </div>

                        {renderOfficialDocsSection(guestTrackResult.order, guestTrackResult.companyLegal)}

                        {renderOrderRmaSection(
                          guestTrackResult.order,
                          guestTrackResult.customerSummary.email,
                          'guest'
                        )}

                        {guestTrackResult.order.downloads.length > 0 && (
                          <div className="space-y-1.5 pt-1 border-t border-slate-200">
                            <div className="font-bold text-[11px] uppercase tracking-wider text-slate-500">
                              Notices &amp; Modes d’emploi PDF
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {guestTrackResult.order.downloads.map((dl) => (
                                <button
                                  key={dl.token}
                                  type="button"
                                  disabled={dl.isExpired || downloadingToken === dl.token}
                                  onClick={() => handleDownloadToken(dl.token)}
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                  <span>{dl.fileName}</span>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        {guestTrackResult.guestUpgradeToken && !guestTrackResult.customerSummary.hasPassword && (
                          <div className="p-3 rounded-lg bg-indigo-50 border border-indigo-200 space-y-2">
                            <div className="font-bold text-indigo-950 text-xs">
                              Convertir cette commande Invité en compte client permanent
                            </div>
                            <p className="text-[11px] text-indigo-900/80">
                              Définissez simplement un mot de passe pour retrouver toutes vos commandes, factures, documents PDF, favoris et adresses en un clic dans Mon Compte.
                            </p>
                            <div className="flex flex-wrap items-center gap-2">
                              <div className="relative flex-1 min-w-[180px]">
                                <input
                                  type={showGuestUpgradePwd ? 'text' : 'password'}
                                  value={guestUpgradePassword}
                                  onChange={(e) => setGuestUpgradePassword(e.target.value)}
                                  placeholder={`Mot de passe (min ${customerAuthCfg.minPasswordLength || 8} car.)`}
                                  className="w-full px-3 py-1.5 pr-8 border border-indigo-300 rounded bg-white text-slate-900 text-xs"
                                />
                                <button
                                  type="button"
                                  onClick={() => setShowGuestUpgradePwd((v) => !v)}
                                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 cursor-pointer"
                                >
                                  {showGuestUpgradePwd ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                                </button>
                              </div>
                              <button
                                type="button"
                                disabled={guestUpgradeBusy}
                                onClick={() =>
                                  void handleGuestUpgradeAccount(
                                    guestTrackResult.guestUpgradeToken!,
                                    guestTrackResult.customerSummary.email
                                  )
                                }
                                className="px-3.5 py-1.5 rounded bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                              >
                                {guestUpgradeBusy ? 'Création...' : 'Activer mon compte'}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ) : portalAuthTab === 'favorites' ? (
                  <div className="space-y-4 text-xs">
                    <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-950 space-y-1">
                      <div className="font-bold flex items-center gap-1.5">
                        <Heart className="w-4 h-4 fill-rose-600 text-rose-600" />
                        <span>Vos produits favoris (Mode Invité)</span>
                      </div>
                      <p className="text-[11px] text-rose-900/80">
                        Vos favoris sont enregistrés sur cet appareil. Connectez-vous ou créez un compte pour les synchroniser automatiquement sur tous vos appareils.
                      </p>
                    </div>
                    {(() => {
                      const favProducts = catalog.products.filter((p) => wishlistIds.includes(p.id));
                      if (favProducts.length === 0) {
                        return (
                          <div className="py-8 text-center space-y-3 border rounded-lg border-dashed" style={{ borderColor: theme.borderColor }}>
                            <Heart className="w-8 h-8 mx-auto text-slate-300" />
                            <div className="text-slate-600 font-medium">Aucun produit dans vos favoris pour le moment.</div>
                            <button
                              type="button"
                              onClick={() => setRoute({ page: 'home' })}
                              className="px-4 py-2 rounded text-white text-xs font-bold cursor-pointer"
                              style={{ backgroundColor: theme.primaryColor }}
                            >
                              Découvrir la boutique
                            </button>
                          </div>
                        );
                      }
                      return (
                        <div className="divide-y rounded-lg border" style={{ borderColor: theme.borderColor }}>
                          {favProducts.map((p) => {
                            const loc = getLocalizedProduct(p);
                            const cover = p.images.find((i) => i.isCover) || p.images[0];
                            const inStock = p.internalStock > 0 || p.virtualStock > 0;
                            const promo = getAutoPromoForProduct(p);
                            const finalPrice = computeDiscountedTtc(p.salePriceTtc, promo);
                            return (
                              <div key={p.id} className="p-3 flex items-center justify-between gap-3">
                                <div
                                  onClick={() => {
                                    setActiveImageIdx(0);
                                    setRoute({ page: 'product', productId: p.id });
                                  }}
                                  className="flex items-center gap-3 min-w-0 cursor-pointer flex-1"
                                >
                                  <div className="w-14 h-14 rounded overflow-hidden bg-slate-100 shrink-0 flex items-center justify-center">
                                    {cover ? (
                                      <img src={cover.url} alt={loc.name} className="w-full h-full object-cover" />
                                    ) : (
                                      <Package className="w-6 h-6 text-slate-400" />
                                    )}
                                  </div>
                                  <div className="min-w-0">
                                    <div className="font-bold text-slate-900 truncate hover:underline">{loc.name}</div>
                                    <div className="font-mono font-bold text-xs mt-0.5" style={{ color: theme.priceColor }}>
                                      {formatMoney(finalPrice, findCurrency(catalog.currencies, selectedCurrencyIso), { convertFromEur: true })}
                                    </div>
                                    <div className={`text-[10px] font-medium ${inStock ? 'text-emerald-700' : 'text-red-600'}`}>
                                      {inStock ? 'En stock' : 'Rupture temporaire'}
                                    </div>
                                  </div>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    disabled={!inStock}
                                    onClick={() =>
                                      addToCart(p.id, p.variants.find((v) => v.isDefault)?.id ?? p.variants[0]?.id ?? null, 1)
                                    }
                                    className="px-2.5 py-1.5 rounded text-white text-[11px] font-semibold cursor-pointer disabled:opacity-40"
                                    style={{ backgroundColor: theme.primaryColor }}
                                  >
                                    + Panier
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void toggleWishlist(p.id)}
                                    className="p-1.5 rounded border border-slate-200 text-slate-500 hover:text-red-600 hover:border-red-200 cursor-pointer"
                                    title="Retirer des favoris"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      );
                    })()}
                  </div>
                ) : portalAuthTab === 'loyalty' ? (
                  <div className="space-y-4 text-xs">
                    <div className="p-3 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-950 space-y-2">
                      <div className="font-bold flex items-center gap-1.5">
                        <Gift className="w-4 h-4 text-indigo-600" />
                        <span>Consulter mes points fidélité, mon parrainage &amp; mes e-Cartes cadeaux</span>
                      </div>
                      <div className="flex gap-2">
                        <input
                          type="email"
                          value={guestLoyaltyEmail}
                          onChange={(e) => setGuestLoyaltyEmail(e.target.value)}
                          placeholder="Saisissez votre email de commande (invité ou client)..."
                          className="flex-1 px-3 py-2 border border-indigo-200 rounded bg-white text-slate-900"
                        />
                        <button
                          type="button"
                          onClick={() => setRoute({ page: 'gift_cards' })}
                          className="px-3 py-2 rounded bg-indigo-600 hover:bg-indigo-700 text-white font-bold cursor-pointer shrink-0"
                        >
                          Offrir une carte cadeau
                        </button>
                      </div>
                    </div>
                    {guestLoyaltyEmail.includes('@') && (
                      <StorefrontLoyaltyAccountPanel
                        email={guestLoyaltyEmail.trim().toLowerCase()}
                        accentColor={theme.primaryColor}
                        onOpenGiftCardsShop={() => setRoute({ page: 'gift_cards' })}
                      />
                    )}
                  </div>
                ) : (
                  <form onSubmit={handleCustomerRegister} className="space-y-3 text-xs">
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold opacity-75 mb-1">Prénom *</label>
                        <input
                          required
                          name="given-name"
                          autoComplete="given-name"
                          placeholder="Prénom *"
                          value={registerForm.firstName}
                          onChange={(e) => setRegisterForm({ ...registerForm, firstName: e.target.value })}
                          className="w-full px-3 py-2 border border-slate-300 rounded bg-white text-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold opacity-75 mb-1">Nom *</label>
                        <input
                          required
                          name="family-name"
                          autoComplete="family-name"
                          placeholder="Nom *"
                          value={registerForm.lastName}
                          onChange={(e) => setRegisterForm({ ...registerForm, lastName: e.target.value })}
                          className="w-full px-3 py-2 border border-slate-300 rounded bg-white text-slate-900"
                        />
                      </div>
                      <div className="col-span-2">
                        <label className="block text-[11px] font-semibold opacity-75 mb-1">Société (optionnel)</label>
                        <input
                          name="organization"
                          autoComplete="organization"
                          placeholder="Société (optionnel)"
                          value={registerForm.company}
                          onChange={(e) => setRegisterForm({ ...registerForm, company: e.target.value })}
                          className="w-full px-3 py-2 border border-slate-300 rounded bg-white text-slate-900"
                        />
                      </div>
                      <div className="col-span-2">
                        <label className="block text-[11px] font-semibold opacity-75 mb-1">Adresse email *</label>
                        <input
                          required
                          type="email"
                          name="email"
                          autoComplete="email"
                          placeholder="Email *"
                          value={registerForm.email}
                          onChange={(e) => setRegisterForm({ ...registerForm, email: e.target.value })}
                          className="w-full px-3 py-2 border border-slate-300 rounded bg-white text-slate-900"
                        />
                      </div>
                      {(() => {
                        const suggested = suggestEmailTypoCorrection(registerForm.email);
                        if (!suggested) return null;
                        return (
                          <div className="col-span-2 px-2.5 py-1.5 rounded bg-amber-50 border border-amber-300 text-[11px] text-amber-900 flex items-center justify-between gap-2">
                            <span>
                              Vouliez-vous dire <strong>{suggested}</strong> ?
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setRegisterForm((prev) => ({
                                  ...prev,
                                  email: suggested,
                                  confirmEmail: prev.confirmEmail ? suggested : prev.confirmEmail,
                                }))
                              }
                              className="px-2 py-0.5 rounded bg-amber-600 hover:bg-amber-700 text-white font-bold cursor-pointer shrink-0"
                            >
                              Corriger
                            </button>
                          </div>
                        );
                      })()}
                      {customerAuthCfg.requireEmailConfirmationField && (
                        <div className="col-span-2 space-y-1">
                          <label className="block text-[11px] font-semibold opacity-75 mb-1">Confirmer votre adresse email *</label>
                          <input
                            required
                            type="email"
                            name="confirm-email"
                            autoComplete="off"
                            placeholder="Confirmer votre adresse email *"
                            value={registerForm.confirmEmail}
                            onChange={(e) => setRegisterForm({ ...registerForm, confirmEmail: e.target.value })}
                            className={`w-full px-3 py-2 border rounded bg-white text-slate-900 ${
                              registerForm.confirmEmail &&
                              registerForm.confirmEmail.trim().toLowerCase() !== registerForm.email.trim().toLowerCase()
                                ? 'border-red-500 ring-1 ring-red-200'
                                : 'border-slate-300'
                            }`}
                          />
                          {registerForm.confirmEmail &&
                            registerForm.confirmEmail.trim().toLowerCase() !== registerForm.email.trim().toLowerCase() && (
                              <div className="text-[11px] text-red-600 font-semibold">
                                Les deux adresses email ne correspondent pas.
                              </div>
                            )}
                        </div>
                      )}
                      <div className="col-span-2">
                        <label className="block text-[11px] font-semibold opacity-75 mb-1">
                          {customerAuthCfg.requirePasswordOnStorefront
                            ? `Mot de passe * (min ${customerAuthCfg.minPasswordLength || 8} car.)`
                            : 'Mot de passe (optionnel)'}
                        </label>
                        <div className="relative">
                          <input
                            type={showRegisterPassword && customerAuthCfg.showPasswordVisibilityToggle ? 'text' : 'password'}
                            name="new-password"
                            autoComplete="new-password"
                            required={customerAuthCfg.requirePasswordOnStorefront}
                            minLength={customerAuthCfg.minPasswordLength || 8}
                            placeholder={
                              customerAuthCfg.requirePasswordOnStorefront
                                ? `Mot de passe * (min ${customerAuthCfg.minPasswordLength || 8} car.)`
                                : 'Mot de passe (optionnel)'
                            }
                            value={registerForm.password}
                            onChange={(e) => setRegisterForm({ ...registerForm, password: e.target.value })}
                            className="w-full px-3 py-2 pr-9 border border-slate-300 rounded bg-white text-slate-900"
                          />
                          {customerAuthCfg.showPasswordVisibilityToggle && (
                            <button
                              type="button"
                              onClick={() => setShowRegisterPassword((v) => !v)}
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800 cursor-pointer"
                              title={showRegisterPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                            >
                              {showRegisterPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                            </button>
                          )}
                        </div>
                      </div>
                      {renderInlineEmailVerificationBox(
                        registerForm.email,
                        registerForm.firstName,
                        registerForm.lastName,
                        customerAuthCfg.verificationRedirectTarget || 'account'
                      )}
                      <div className="col-span-2">
                        <label className="block text-[11px] font-semibold opacity-75 mb-1">Téléphone</label>
                        <input
                          type="tel"
                          inputMode="tel"
                          name="tel"
                          autoComplete="tel"
                          placeholder="Ex : 06 12 34 56 78"
                          value={registerForm.phone && !registerForm.phone.includes('@') ? registerForm.phone : ''}
                          onChange={(e) => setRegisterForm({ ...registerForm, phone: e.target.value })}
                          className="w-full px-3 py-2 border border-slate-300 rounded bg-white text-slate-900"
                        />
                      </div>
                      <div className="col-span-2">
                        <label className="block text-[11px] font-semibold opacity-75 mb-1">Adresse de livraison *</label>
                        <input
                          required
                          name="street-address"
                          autoComplete="street-address"
                          placeholder="Adresse de livraison *"
                          value={registerForm.address}
                          onChange={(e) => setRegisterForm({ ...registerForm, address: e.target.value })}
                          className="w-full px-3 py-2 border border-slate-300 rounded bg-white text-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold opacity-75 mb-1">Code postal *</label>
                        <input
                          required
                          name="postal-code"
                          autoComplete="postal-code"
                          placeholder="Code postal *"
                          value={registerForm.postalCode}
                          onChange={(e) => setRegisterForm({ ...registerForm, postalCode: e.target.value })}
                          className="w-full px-3 py-2 border border-slate-300 rounded bg-white text-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold opacity-75 mb-1">Ville *</label>
                        <input
                          required
                          name="city"
                          autoComplete="address-level2"
                          placeholder="Ville *"
                          value={registerForm.city}
                          onChange={(e) => setRegisterForm({ ...registerForm, city: e.target.value })}
                          className="w-full px-3 py-2 border border-slate-300 rounded bg-white text-slate-900"
                        />
                      </div>
                    </div>

                    {!registerForm.hasSeparateBillingAddress ? (
                      <button
                        type="button"
                        onClick={() => setRegisterForm({ ...registerForm, hasSeparateBillingAddress: true })}
                        className="w-full py-2 rounded border border-dashed text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
                        style={{ borderColor: theme.primaryColor, color: theme.primaryColor }}
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Ajouter une adresse de facturation (si différente)</span>
                      </button>
                    ) : (
                      <div className="p-3 rounded border bg-slate-50/70 space-y-2" style={{ borderColor: theme.borderColor }}>
                        <div className="flex justify-between items-center">
                          <span className="font-bold text-[11px] uppercase">Adresse de facturation</span>
                          <button type="button" onClick={() => setRegisterForm({ ...registerForm, hasSeparateBillingAddress: false })} className="text-[11px] text-red-600 underline cursor-pointer">
                            Identique à la livraison
                          </button>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <input required name="billing-given-name" autoComplete="billing given-name" placeholder="Prénom facturation *" value={registerForm.billingFirstName} onChange={(e) => setRegisterForm({ ...registerForm, billingFirstName: e.target.value })} className="px-2.5 py-1.5 border border-slate-300 rounded bg-white text-slate-900" />
                          <input required name="billing-family-name" autoComplete="billing family-name" placeholder="Nom facturation *" value={registerForm.billingLastName} onChange={(e) => setRegisterForm({ ...registerForm, billingLastName: e.target.value })} className="px-2.5 py-1.5 border border-slate-300 rounded bg-white text-slate-900" />
                          <input name="billing-organization" autoComplete="billing organization" placeholder="Société facturation" value={registerForm.billingCompany} onChange={(e) => setRegisterForm({ ...registerForm, billingCompany: e.target.value })} className="col-span-2 px-2.5 py-1.5 border border-slate-300 rounded bg-white text-slate-900" />
                          <input required name="billing-street-address" autoComplete="billing street-address" placeholder="Adresse de facturation *" value={registerForm.billingAddress1} onChange={(e) => setRegisterForm({ ...registerForm, billingAddress1: e.target.value })} className="col-span-2 px-2.5 py-1.5 border border-slate-300 rounded bg-white text-slate-900" />
                          <input required name="billing-postal-code" autoComplete="billing postal-code" placeholder="Code postal *" value={registerForm.billingPostalCode} onChange={(e) => setRegisterForm({ ...registerForm, billingPostalCode: e.target.value })} className="px-2.5 py-1.5 border border-slate-300 rounded bg-white text-slate-900" />
                          <input required name="billing-city" autoComplete="billing address-level2" placeholder="Ville *" value={registerForm.billingCity} onChange={(e) => setRegisterForm({ ...registerForm, billingCity: e.target.value })} className="px-2.5 py-1.5 border border-slate-300 rounded bg-white text-slate-900" />
                        </div>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={portalLoading}
                      className="w-full py-2.5 text-xs font-bold rounded text-white cursor-pointer disabled:opacity-50"
                      style={{ backgroundColor: theme.primaryColor }}
                    >
                      {portalLoading ? 'Création du compte...' : 'Créer mon compte client'}
                    </button>
                  </form>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Left: Orders + Official PDF Documents + Wishlist */}
                <div className="lg:col-span-8 space-y-4">
                  <div className="flex flex-wrap items-center gap-2 border-b pb-2" style={{ borderColor: theme.borderColor }}>
                    <button
                      type="button"
                      onClick={() => setAccountMainTab('orders')}
                      className={`px-3.5 py-2 rounded-md text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                        accountMainTab === 'orders' ? 'text-white' : 'border hover:opacity-80'
                      }`}
                      style={
                        accountMainTab === 'orders'
                          ? { backgroundColor: theme.primaryColor }
                          : { borderColor: theme.borderColor, color: theme.textColor }
                      }
                    >
                      <Package className="w-3.5 h-3.5" />
                      <span>Mes commandes &amp; Documents PDF ({portalData.orders.length})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setAccountMainTab('favorites')}
                      className={`px-3.5 py-2 rounded-md text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                        accountMainTab === 'favorites' ? 'bg-rose-600 text-white' : 'border hover:opacity-80'
                      }`}
                      style={
                        accountMainTab === 'favorites'
                          ? undefined
                          : { borderColor: theme.borderColor, color: theme.textColor }
                      }
                    >
                      <Heart className={`w-3.5 h-3.5 ${accountMainTab === 'favorites' ? 'fill-white' : 'text-rose-500'}`} />
                      <span>Mes Favoris ({wishlistIds.length})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setAccountMainTab('loyalty')}
                      className={`px-3.5 py-2 rounded-md text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                        accountMainTab === 'loyalty' ? 'bg-indigo-600 text-white' : 'border hover:opacity-80'
                      }`}
                      style={
                        accountMainTab === 'loyalty'
                          ? undefined
                          : { borderColor: theme.borderColor, color: theme.textColor }
                      }
                    >
                      <Gift className="w-3.5 h-3.5" />
                      <span>Fidélité, Parrainage &amp; Cartes cadeaux</span>
                    </button>
                  </div>

                  {accountMainTab === 'loyalty' ? (
                    <StorefrontLoyaltyAccountPanel
                      email={portalData.customer.email}
                      accentColor={theme.primaryColor}
                      onOpenGiftCardsShop={() => setRoute({ page: 'gift_cards' })}
                    />
                  ) : accountMainTab === 'favorites' ? (
                    <div
                      className="p-5 rounded-lg border space-y-4"
                      style={{ borderColor: theme.borderColor, backgroundColor: theme.surfaceBg }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <h2 className="font-bold text-base flex items-center gap-2">
                            <Heart className="w-4 h-4 fill-rose-600 text-rose-600" />
                            <span>Mes produits favoris ({wishlistIds.length})</span>
                          </h2>
                          <p className="text-xs mt-0.5" style={{ color: theme.mutedColor }}>
                            Synchronisés automatiquement avec votre compte client.
                          </p>
                        </div>
                      </div>
                      {(() => {
                        const favProducts = catalog.products.filter((p) => wishlistIds.includes(p.id));
                        if (favProducts.length === 0) {
                          return (
                            <div className="py-10 text-center space-y-3 border rounded-lg border-dashed" style={{ borderColor: theme.borderColor }}>
                              <Heart className="w-9 h-9 mx-auto text-slate-300" />
                              <div className="text-sm font-medium text-slate-600">
                                Vous n’avez pas encore ajouté de produit en favori.
                              </div>
                              <button
                                type="button"
                                onClick={() => setRoute({ page: 'home' })}
                                className="px-4 py-2 rounded text-white text-xs font-bold cursor-pointer"
                                style={{ backgroundColor: theme.primaryColor }}
                              >
                                Parcourir le catalogue
                              </button>
                            </div>
                          );
                        }
                        return (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            {favProducts.map((p) => {
                              const loc = getLocalizedProduct(p);
                              const cover = p.images.find((i) => i.isCover) || p.images[0];
                              const inStock = p.internalStock > 0 || p.virtualStock > 0;
                              const promo = getAutoPromoForProduct(p);
                              const finalPrice = computeDiscountedTtc(p.salePriceTtc, promo);
                              return (
                                <div
                                  key={p.id}
                                  className="p-3 rounded-lg border flex gap-3 items-center justify-between"
                                  style={{ borderColor: theme.borderColor }}
                                >
                                  <div
                                    onClick={() => {
                                      setActiveImageIdx(0);
                                      setRoute({ page: 'product', productId: p.id });
                                    }}
                                    className="flex items-center gap-3 min-w-0 cursor-pointer flex-1"
                                  >
                                    <div className="w-16 h-16 rounded overflow-hidden bg-slate-100 shrink-0 flex items-center justify-center">
                                      {cover ? (
                                        <img src={cover.url} alt={loc.name} className="w-full h-full object-cover" />
                                      ) : (
                                        <Package className="w-6 h-6 text-slate-400" />
                                      )}
                                    </div>
                                    <div className="min-w-0">
                                      <div className="font-bold text-xs truncate hover:underline">{loc.name}</div>
                                      <div className="font-mono font-bold text-sm mt-0.5" style={{ color: theme.priceColor }}>
                                        {formatMoney(finalPrice, findCurrency(catalog.currencies, selectedCurrencyIso), { convertFromEur: true })}
                                      </div>
                                      <div className={`text-[10px] font-semibold ${inStock ? 'text-emerald-700' : 'text-red-600'}`}>
                                        {inStock ? 'En stock' : 'Rupture temporaire'}
                                      </div>
                                    </div>
                                  </div>
                                  <div className="flex flex-col gap-1.5 shrink-0">
                                    <button
                                      type="button"
                                      disabled={!inStock}
                                      onClick={() =>
                                        addToCart(p.id, p.variants.find((v) => v.isDefault)?.id ?? p.variants[0]?.id ?? null, 1)
                                      }
                                      className="px-2.5 py-1.5 rounded text-white text-[11px] font-semibold cursor-pointer disabled:opacity-40"
                                      style={{ backgroundColor: theme.primaryColor }}
                                    >
                                      + Panier
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => void toggleWishlist(p.id)}
                                      className="px-2.5 py-1 rounded border border-slate-200 text-slate-600 hover:text-red-600 hover:border-red-200 text-[10px] font-semibold cursor-pointer"
                                    >
                                      Retirer
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        );
                      })()}
                    </div>
                  ) : portalData.orders.length === 0 ? (
                    <div
                      className="p-8 rounded-lg border text-center text-xs text-slate-500"
                      style={{ borderColor: theme.borderColor, backgroundColor: theme.surfaceBg }}
                    >
                      Aucune commande enregistrée pour ce compte client pour le moment.
                    </div>
                  ) : (
                    portalData.orders.map((ord) => (
                      <div
                        key={ord.id}
                        className="p-5 rounded-lg border space-y-4"
                        style={{ borderColor: theme.borderColor, backgroundColor: theme.surfaceBg }}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="font-bold font-mono text-sm">{ord.reference}</div>
                            <div className="text-xs" style={{ color: theme.mutedColor }}>
                              Passée le {formatDateFr(ord.createdAt)} · Total : <strong>{formatEur(ord.totalTtc)}</strong>
                              {ord.discountTtc > 0 ? ` (Remise -${formatEur(ord.discountTtc)})` : ''}
                            </div>
                          </div>
                          <span
                            className="px-2.5 py-1 rounded text-xs font-bold"
                            style={{ backgroundColor: ord.statusColor, color: ord.statusTextColor }}
                          >
                            {ord.statusName}
                          </span>
                        </div>

                        {ord.trackingNumber && (
                          <div className="text-xs flex items-center gap-2 p-2.5 rounded bg-slate-50 border border-slate-200 text-slate-800">
                            <Truck className="w-4 h-4 text-blue-700" />
                            <span>Suivi colis : <strong className="font-mono">{ord.trackingNumber}</strong></span>
                          </div>
                        )}

                        <div className="divide-y text-xs" style={{ borderColor: theme.borderColor }}>
                          {ord.items.map((it) => (
                            <div key={it.id} className="py-1.5 flex justify-between gap-2">
                              <span>
                                {it.quantity}× {it.productName} {it.variantLabel ? `(${it.variantLabel})` : ''}
                              </span>
                              <span className="font-mono">{formatEur(it.unitPriceTtc * it.quantity)}</span>
                            </div>
                          ))}
                        </div>

                        {renderOfficialDocsSection(ord, portalData.companyLegal)}

                        {renderOrderRmaSection(ord, portalData.customer.email, 'portal')}

                        {/* Expiring PDF Manuals & Status Attachments */}
                        {ord.downloads.length > 0 && (
                          <div className="pt-3 border-t space-y-2" style={{ borderColor: theme.borderColor }}>
                            <div className="text-xs font-bold flex items-center gap-1.5 text-indigo-800">
                              <FileText className="w-4 h-4" />
                              <span>Notices & Documents PDF joints à votre commande</span>
                            </div>
                            <div className="space-y-1.5">
                              {ord.downloads.map((dl) => (
                                <div
                                  key={dl.token}
                                  className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded border border-indigo-200 bg-indigo-50/50 text-xs"
                                >
                                  <div>
                                    <div className="font-semibold text-slate-900">{dl.fileName}</div>
                                    <div className="text-[11px] text-slate-500">
                                      Langue : {dl.langIso.toUpperCase()} ·{' '}
                                      {dl.expiresAt
                                        ? dl.isExpired
                                          ? 'Lien expiré'
                                          : `Disponible jusqu’au ${formatDateFr(dl.expiresAt)}`
                                        : 'Sans date d’expiration'}
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    disabled={dl.isExpired || downloadingToken === dl.token}
                                    onClick={() => handleDownloadToken(dl.token)}
                                    className="px-3 py-1.5 bg-indigo-700 hover:bg-indigo-800 text-white rounded text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                                  >
                                    <Download className="w-3.5 h-3.5" />
                                    <span>{dl.isExpired ? 'Expiré' : downloadingToken === dl.token ? 'PDF...' : 'Télécharger PDF'}</span>
                                  </button>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        <div className="flex justify-end">
                          <button
                            type="button"
                            onClick={() => {
                              setContactForm((prev) => ({
                                ...prev,
                                customerName: `${portalData.customer.firstName} ${portalData.customer.lastName}`.trim(),
                                customerEmail: portalData.customer.email,
                                orderId: String(ord.id),
                                selectedSkus: ord.items.map((i) => i.sku),
                              }));
                              setContactSent(false);
                              setRoute({ page: 'contact' });
                            }}
                            className="text-xs font-semibold inline-flex items-center gap-1 cursor-pointer hover:underline"
                            style={{ color: theme.accentColor }}
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                            <span>Contacter le SAV pour cette commande</span>
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {/* Right: Profile, Separate Billing Address Editor, Newsletter & RGPD */}
                <div className="lg:col-span-4 space-y-4">
                  <div className="p-5 rounded-lg border space-y-3 text-xs" style={{ borderColor: theme.borderColor, backgroundColor: theme.surfaceBg }}>
                    <div className="flex items-center justify-between">
                      <h3 className="font-bold text-sm">Mes coordonnées &amp; Adresses</h3>
                      <button
                        type="button"
                        onClick={() => setEditingAccountProfile((v) => !v)}
                        className="text-[11px] font-semibold underline cursor-pointer"
                        style={{ color: theme.primaryColor }}
                      >
                        {editingAccountProfile ? 'Fermer' : 'Modifier'}
                      </button>
                    </div>

                    {!editingAccountProfile ? (
                      <div className="space-y-2.5">
                        <div>
                          <div className="font-semibold">{portalData.customer.firstName} {portalData.customer.lastName}</div>
                          {portalData.customer.company && <div className="opacity-80">{portalData.customer.company}</div>}
                          <div>{portalData.customer.email}</div>
                          {portalData.customer.phone && !portalData.customer.phone.includes('@') && (
                            <div>{portalData.customer.phone}</div>
                          )}
                        </div>
                        <div className="pt-2 border-t" style={{ borderColor: theme.borderColor }}>
                          <div className="text-[10px] font-bold uppercase opacity-60">Adresse de livraison</div>
                          <div>{portalData.customer.address}</div>
                          <div>{portalData.customer.postalCode} {portalData.customer.city} ({portalData.customer.countryIso})</div>
                        </div>
                        <div className="pt-2 border-t" style={{ borderColor: theme.borderColor }}>
                          <div className="text-[10px] font-bold uppercase opacity-60">Adresse de facturation</div>
                          {portalData.customer.hasSeparateBillingAddress && portalData.customer.billingAddress ? (
                            <>
                              <div className="font-medium">
                                {portalData.customer.billingAddress.firstName} {portalData.customer.billingAddress.lastName}
                                {portalData.customer.billingAddress.company ? ` · ${portalData.customer.billingAddress.company}` : ''}
                              </div>
                              <div>{portalData.customer.billingAddress.address}</div>
                              <div>
                                {portalData.customer.billingAddress.postalCode} {portalData.customer.billingAddress.city} ({portalData.customer.billingAddress.countryIso})
                              </div>
                            </>
                          ) : (
                            <div className="italic opacity-75">Identique à l’adresse de livraison</div>
                          )}
                        </div>
                      </div>
                    ) : (
                      <form onSubmit={handleSaveAccountProfile} className="space-y-2.5">
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[11px] font-semibold opacity-75 mb-1">Prénom *</label>
                            <input
                              required
                              name="given-name"
                              autoComplete="given-name"
                              placeholder="Prénom"
                              value={accountEditForm.firstName}
                              onChange={(e) => setAccountEditForm({ ...accountEditForm, firstName: e.target.value })}
                              className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white text-slate-900"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold opacity-75 mb-1">Nom *</label>
                            <input
                              required
                              name="family-name"
                              autoComplete="family-name"
                              placeholder="Nom"
                              value={accountEditForm.lastName}
                              onChange={(e) => setAccountEditForm({ ...accountEditForm, lastName: e.target.value })}
                              className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white text-slate-900"
                            />
                          </div>
                          <div className="col-span-2">
                            <label className="block text-[11px] font-semibold opacity-75 mb-1">Société</label>
                            <input
                              name="organization"
                              autoComplete="organization"
                              placeholder="Société"
                              value={accountEditForm.company}
                              onChange={(e) => setAccountEditForm({ ...accountEditForm, company: e.target.value })}
                              className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white text-slate-900"
                            />
                          </div>
                          <div className="col-span-2">
                            <label className="block text-[11px] font-semibold opacity-75 mb-1">Téléphone</label>
                            <input
                              type="tel"
                              inputMode="tel"
                              name="tel"
                              autoComplete="tel"
                              placeholder="Ex : 06 12 34 56 78"
                              value={accountEditForm.phone && !accountEditForm.phone.includes('@') ? accountEditForm.phone : ''}
                              onChange={(e) => setAccountEditForm({ ...accountEditForm, phone: e.target.value })}
                              className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white text-slate-900"
                            />
                          </div>
                          <div className="col-span-2">
                            <label className="block text-[11px] font-semibold opacity-75 mb-1">Adresse de livraison *</label>
                            <input
                              required
                              name="street-address"
                              autoComplete="street-address"
                              placeholder="Adresse de livraison"
                              value={accountEditForm.address}
                              onChange={(e) => setAccountEditForm({ ...accountEditForm, address: e.target.value })}
                              className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white text-slate-900"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold opacity-75 mb-1">Code postal *</label>
                            <input
                              required
                              name="postal-code"
                              autoComplete="postal-code"
                              placeholder="Code postal"
                              value={accountEditForm.postalCode}
                              onChange={(e) => setAccountEditForm({ ...accountEditForm, postalCode: e.target.value })}
                              className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white text-slate-900"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold opacity-75 mb-1">Ville *</label>
                            <input
                              required
                              name="city"
                              autoComplete="address-level2"
                              placeholder="Ville"
                              value={accountEditForm.city}
                              onChange={(e) => setAccountEditForm({ ...accountEditForm, city: e.target.value })}
                              className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white text-slate-900"
                            />
                          </div>
                        </div>

                        {!accountEditForm.hasSeparateBillingAddress ? (
                          <button
                            type="button"
                            onClick={() => setAccountEditForm({ ...accountEditForm, hasSeparateBillingAddress: true })}
                            className="w-full py-1.5 rounded border border-dashed text-[11px] font-semibold cursor-pointer"
                            style={{ borderColor: theme.primaryColor, color: theme.primaryColor }}
                          >
                            + Ajouter une adresse de facturation (si différente)
                          </button>
                        ) : (
                          <div className="p-2.5 rounded border bg-slate-50 space-y-2" style={{ borderColor: theme.borderColor }}>
                            <div className="flex justify-between items-center">
                              <span className="font-bold text-[10px] uppercase">Facturation</span>
                              <button type="button" onClick={() => setAccountEditForm({ ...accountEditForm, hasSeparateBillingAddress: false })} className="text-[10px] text-red-600 underline cursor-pointer">
                                Supprimer
                              </button>
                            </div>
                            <div className="grid grid-cols-2 gap-1.5">
                              <input name="billing-given-name" autoComplete="billing given-name" placeholder="Prénom" value={accountEditForm.billingFirstName} onChange={(e) => setAccountEditForm({ ...accountEditForm, billingFirstName: e.target.value })} className="px-2 py-1 border border-slate-300 rounded bg-white text-slate-900" />
                              <input name="billing-family-name" autoComplete="billing family-name" placeholder="Nom" value={accountEditForm.billingLastName} onChange={(e) => setAccountEditForm({ ...accountEditForm, billingLastName: e.target.value })} className="px-2 py-1 border border-slate-300 rounded bg-white text-slate-900" />
                              <input name="billing-organization" autoComplete="billing organization" placeholder="Société" value={accountEditForm.billingCompany} onChange={(e) => setAccountEditForm({ ...accountEditForm, billingCompany: e.target.value })} className="col-span-2 px-2 py-1 border border-slate-300 rounded bg-white text-slate-900" />
                              <input required name="billing-street-address" autoComplete="billing street-address" placeholder="Adresse facturation *" value={accountEditForm.billingAddress1} onChange={(e) => setAccountEditForm({ ...accountEditForm, billingAddress1: e.target.value })} className="col-span-2 px-2 py-1 border border-slate-300 rounded bg-white text-slate-900" />
                              <input required name="billing-postal-code" autoComplete="billing postal-code" placeholder="CP *" value={accountEditForm.billingPostalCode} onChange={(e) => setAccountEditForm({ ...accountEditForm, billingPostalCode: e.target.value })} className="px-2 py-1 border border-slate-300 rounded bg-white text-slate-900" />
                              <input required name="billing-city" autoComplete="billing address-level2" placeholder="Ville *" value={accountEditForm.billingCity} onChange={(e) => setAccountEditForm({ ...accountEditForm, billingCity: e.target.value })} className="px-2 py-1 border border-slate-300 rounded bg-white text-slate-900" />
                            </div>
                          </div>
                        )}

                        <div>
                          <label className="block text-[11px] font-semibold opacity-75 mb-1">Nouveau mot de passe (optionnel)</label>
                          <input
                            type="password"
                            name="new-password"
                            autoComplete="new-password"
                            placeholder="Laisser vide pour conserver"
                            value={accountEditForm.newPassword}
                            onChange={(e) => setAccountEditForm({ ...accountEditForm, newPassword: e.target.value })}
                            className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white text-slate-900"
                          />
                        </div>

                        <button
                          type="submit"
                          disabled={savingAccountProfile}
                          className="w-full py-2 rounded text-white font-bold cursor-pointer disabled:opacity-50"
                          style={{ backgroundColor: theme.primaryColor }}
                        >
                          {savingAccountProfile ? 'Enregistrement...' : 'Enregistrer mes modifications'}
                        </button>
                      </form>
                    )}
                  </div>

                  {/* Newsletter 1-click toggle */}
                  <div className="p-5 rounded-lg border space-y-3 text-xs" style={{ borderColor: theme.borderColor, backgroundColor: theme.surfaceBg }}>
                    <h3 className="font-bold text-sm flex items-center gap-1.5">
                      <Mail className="w-4 h-4" /> Newsletter
                    </h3>
                    <p style={{ color: theme.mutedColor }}>
                      Statut actuel : <strong>{portalData.newsletterSubscribed ? 'Abonné(e)' : 'Désinscrit(e)'}</strong>
                    </p>
                    {portalData.newsletterSubscribed ? (
                      <button
                        type="button"
                        onClick={async () => {
                          await fetch('/api/storefront/newsletter/unsubscribe', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ email: portalData.customer.email }),
                          });
                          notify('Vous avez été désinscrit(e) de la newsletter.');
                          loadCustomerPortal(portalData.customer.email);
                        }}
                        className="w-full py-2 px-3 border border-red-300 text-red-700 hover:bg-red-50 rounded font-semibold cursor-pointer"
                      >
                        Se désinscrire en 1 clic
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={async () => {
                          await fetch('/api/storefront/newsletter/subscribe', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({
                              email: portalData.customer.email,
                              firstName: portalData.customer.firstName,
                              lastName: portalData.customer.lastName,
                              langIso: lang,
                              consentRgpd: true,
                            }),
                          });
                          notify('Réinscription à la newsletter confirmée.');
                          loadCustomerPortal(portalData.customer.email);
                        }}
                        className="w-full py-2 px-3 rounded text-white font-semibold cursor-pointer"
                        style={{ backgroundColor: theme.primaryColor }}
                      >
                        M’abonner à la newsletter
                      </button>
                    )}
                  </div>

                  {/* European RGPD Self-Service */}
                  <div className="p-5 rounded-lg border space-y-3 text-xs" style={{ borderColor: theme.borderColor, backgroundColor: theme.surfaceBg }}>
                    <h3 className="font-bold text-sm flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-emerald-600" /> Mes droits RGPD (UE)
                    </h3>
                    <p style={{ color: theme.mutedColor }}>
                      Conformément au Règlement Général sur la Protection des Données, vous pouvez exporter vos données ou demander leur effacement.
                    </p>
                    {rgpd.allowSelfExport !== false && (
                      <button
                        type="button"
                        onClick={() => handleRgpdAction('export')}
                        className="w-full py-2 px-3 border rounded font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        style={{ borderColor: theme.borderColor }}
                      >
                        <Download className="w-3.5 h-3.5" /> Exporter mes données (JSON)
                      </button>
                    )}
                    {rgpd.allowSelfErasure !== false && (
                      <button
                        type="button"
                        onClick={() => handleRgpdAction('erasure')}
                        className="w-full py-2 px-3 border border-red-300 text-red-700 hover:bg-red-50 rounded font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <UserX className="w-3.5 h-3.5" /> Demander l’effacement (Droit à l’oubli)
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ==================== 7. DEDICATED CONTACT PAGE (ORDER + PRODUCTS + TEMPLATES) ==================== */}
        {route.page === 'contact' && (() => {
          const templates = contactCfg.templates || [];
          const selectedOrder = portalData?.orders.find((o) => String(o.id) === contactForm.orderId) || null;
          return (
            <div className="max-w-3xl mx-auto space-y-6">
              <div>
                <h1 className="text-2xl font-bold" style={{ fontFamily: theme.fontDisplay }}>
                  Contacter notre Service Client
                </h1>
                <p className="text-sm mt-1" style={{ color: theme.mutedColor }}>
                  {contactCfg.introText ||
                    'Sélectionnez votre commande, les produits concernés et un motif prédéfini pour une prise en charge rapide.'}
                </p>
              </div>

              {contactSent ? (
                <div
                  className="p-8 rounded-lg border text-center space-y-3"
                  style={{ borderColor: theme.borderColor, backgroundColor: theme.surfaceBg }}
                >
                  <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
                  <h2 className="font-bold text-lg">Message envoyé avec succès</h2>
                  <p className="text-xs" style={{ color: theme.mutedColor }}>
                    Notre équipe SAV a reçu votre demande dans son tableau de bord et vous répondra très rapidement.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setContactSent(false);
                      setRoute({ page: 'home' });
                    }}
                    className="px-4 py-2 text-xs font-bold rounded text-white cursor-pointer"
                    style={{ backgroundColor: theme.primaryColor }}
                  >
                    Retour à l’accueil
                  </button>
                </div>
              ) : (
                <form
                  onSubmit={handleContactSubmit}
                  className="p-6 rounded-lg border space-y-4"
                  style={{ borderColor: theme.borderColor, backgroundColor: theme.surfaceBg }}
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div>
                      <label className="block font-semibold mb-1">Nom & Prénom *</label>
                      <input
                        required
                        value={contactForm.customerName}
                        onChange={(e) => setContactForm({ ...contactForm, customerName: e.target.value })}
                        placeholder="Claire Moreau"
                        className="w-full px-3 py-2 border border-slate-300 rounded bg-white text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Adresse email *</label>
                      <div className="flex gap-1.5">
                        <input
                          required
                          type="email"
                          value={contactForm.customerEmail}
                          onChange={(e) => setContactForm({ ...contactForm, customerEmail: e.target.value })}
                          placeholder="claire.moreau@email.fr"
                          className="flex-1 px-3 py-2 border border-slate-300 rounded bg-white text-slate-900"
                        />
                        <button
                          type="button"
                          onClick={() => loadCustomerPortal(contactForm.customerEmail)}
                          className="px-2.5 py-2 border border-slate-300 rounded text-[11px] font-semibold bg-slate-50 text-slate-800 cursor-pointer whitespace-nowrap"
                        >
                          Charger commandes
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Order selector */}
                  {contactCfg.allowOrderSelection !== false && portalData && portalData.orders.length > 0 && (
                    <div className="text-xs">
                      <label className="block font-semibold mb-1">Commande concernée</label>
                      <select
                        value={contactForm.orderId}
                        onChange={(e) =>
                          setContactForm({ ...contactForm, orderId: e.target.value, selectedSkus: [] })
                        }
                        className="w-full px-3 py-2 border border-slate-300 rounded bg-white text-slate-900"
                      >
                        <option value="">— Question générale (sans commande spécifique) —</option>
                        {portalData.orders.map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.reference} — {formatDateFr(o.createdAt)} ({formatEur(o.totalTtc)})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {/* Products checkboxes from selected order */}
                  {contactCfg.allowProductSelection !== false && selectedOrder && selectedOrder.items.length > 0 && (
                    <div className="text-xs space-y-1.5">
                      <label className="block font-semibold">Produits concernés dans cette commande</label>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {selectedOrder.items.map((it) => {
                          const checked = contactForm.selectedSkus.includes(it.sku);
                          return (
                            <label
                              key={it.id}
                              className="flex items-center gap-2 p-2 rounded border border-slate-200 bg-slate-50 text-slate-800 cursor-pointer"
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) =>
                                  setContactForm((prev) => ({
                                    ...prev,
                                    selectedSkus: e.target.checked
                                      ? [...prev.selectedSkus, it.sku]
                                      : prev.selectedSkus.filter((s) => s !== it.sku),
                                  }))
                                }
                              />
                              <span className="truncate">
                                {it.productName} <span className="font-mono text-[10px] text-slate-500">({it.sku})</span>
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Predefined Message Templates */}
                  {templates.length > 0 && (
                    <div className="text-xs">
                      <label className="block font-semibold mb-1">Modèle de message prédéfini (optionnel)</label>
                      <select
                        value={contactForm.templateKey}
                        onChange={(e) => {
                          const key = e.target.value;
                          const tpl = templates.find((t) => t.key === key);
                          if (tpl) {
                            const ref = selectedOrder?.reference || '{order_ref}';
                            setContactForm((prev) => ({
                              ...prev,
                              templateKey: key,
                              subject: tpl.subject.replace('{order_ref}', ref),
                              message: tpl.body.replace('{order_ref}', ref),
                            }));
                          } else {
                            setContactForm((prev) => ({ ...prev, templateKey: '' }));
                          }
                        }}
                        className="w-full px-3 py-2 border border-slate-300 rounded bg-white text-slate-900"
                      >
                        <option value="">— Choisir un motif prédéfini —</option>
                        {templates.map((t) => (
                          <option key={t.key} value={t.key}>{t.label}</option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="text-xs">
                    <label className="block font-semibold mb-1">Objet du message *</label>
                    <input
                      required
                      value={contactForm.subject}
                      onChange={(e) => setContactForm({ ...contactForm, subject: e.target.value })}
                      placeholder="Ex: Question sur ma commande"
                      className="w-full px-3 py-2 border border-slate-300 rounded bg-white text-slate-900"
                    />
                  </div>

                  <div className="text-xs">
                    <label className="block font-semibold mb-1">Votre message *</label>
                    <textarea
                      required
                      rows={5}
                      value={contactForm.message}
                      onChange={(e) => setContactForm({ ...contactForm, message: e.target.value })}
                      placeholder="Décrivez votre demande..."
                      className="w-full px-3 py-2 border border-slate-300 rounded bg-white text-slate-900"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={contactBusy}
                    className="px-6 py-2.5 text-xs font-bold rounded text-white inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
                    style={{ backgroundColor: theme.primaryColor }}
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{contactBusy ? 'Envoi en cours...' : 'Envoyer mon message'}</span>
                  </button>
                </form>
              )}
            </div>
          );
        })()}

        {/* ==================== 8. CMS & CUSTOM PAGES (SANITIZED HTML OR TEXT) ==================== */}
        {route.page === 'cms' && (() => {
          const pg = catalog.cmsPages.find((c) => c.slug === route.slug);
          if (!pg) {
            return <div className="p-8 text-center text-sm">Page introuvable.</div>;
          }
          return (
            <article
              className="max-w-4xl mx-auto p-6 sm:p-8 rounded-lg border space-y-4"
              style={{ borderColor: theme.borderColor, backgroundColor: theme.surfaceBg }}
            >
              <h1 className="text-2xl font-bold" style={{ fontFamily: theme.fontDisplay }}>
                {pg.title}
              </h1>
              {pg.editorMode === 'html' ? (
                <div
                  className="prose prose-sm max-w-none leading-relaxed"
                  dangerouslySetInnerHTML={{ __html: sanitizeCmsHtml(pg.contentHtml) }}
                />
              ) : (
                <div className="text-sm whitespace-pre-line leading-relaxed">{pg.contentText}</div>
              )}
            </article>
          );
        })()}

        {/* ==================== 9. NEWSLETTER UNSUBSCRIBE PAGE ==================== */}
        {route.page === 'unsubscribe' && (
          <div
            className="max-w-lg mx-auto p-8 rounded-lg border text-center space-y-4"
            style={{ borderColor: theme.borderColor, backgroundColor: theme.surfaceBg }}
          >
            <Mail className="w-10 h-10 mx-auto opacity-40" />
            <h1 className="text-xl font-bold">Désinscription Newsletter</h1>
            {unsubDone ? (
              <p className="text-sm text-emerald-700 font-medium">
                Votre adresse a bien été retirée de notre liste d’envoi. Vous ne recevrez plus nos newsletters.
              </p>
            ) : (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const res = await fetch('/api/storefront/newsletter/unsubscribe', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ email: unsubEmail }),
                  });
                  const json = await res.json();
                  if (!res.ok) {
                    notify(json.error || 'Adresse introuvable.', 'error');
                  } else {
                    setUnsubDone(true);
                    notify('Désinscription effectuée.');
                  }
                }}
                className="space-y-3"
              >
                <p className="text-xs" style={{ color: theme.mutedColor }}>
                  Saisissez votre adresse email pour vous désinscrire immédiatement.
                </p>
                <input
                  required
                  type="email"
                  value={unsubEmail}
                  onChange={(e) => setUnsubEmail(e.target.value)}
                  placeholder="votre@email.fr"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded bg-white text-slate-900"
                />
                <button
                  type="submit"
                  className="w-full py-2.5 text-xs font-bold rounded text-white cursor-pointer"
                  style={{ backgroundColor: theme.primaryColor }}
                >
                  Confirmer ma désinscription
                </button>
              </form>
            )}
          </div>
        )}

        {/* ==================== SUIVI COLIS UNIFIÉ (PAGE DÉDIÉE) ==================== */}
        {route.page === 'tracking' && (
          <StorefrontTrackingPage
            initialQuery={route.initialQuery}
            initialEmail={route.initialEmail}
            accentColor={theme.primaryColor}
            onBackHome={() => setRoute({ page: 'home' })}
            onOpenContact={() => setRoute({ page: 'contact' })}
          />
        )}

        {/* ==================== COMPARATEUR PRODUITS CÔTE À CÔTE ==================== */}
        {route.page === 'compare' && (
          <StorefrontComparatorPage
            products={comparableProducts}
            showPriceDiff={sfConfig.menusFiltersConfig?.comparatorShowPriceDiff !== false}
            showSpecs={sfConfig.menusFiltersConfig?.comparatorShowSpecs !== false}
            showRatings={sfConfig.menusFiltersConfig?.comparatorShowRatings !== false}
            showStock={sfConfig.menusFiltersConfig?.comparatorShowStock !== false}
            accentColor={theme.primaryColor}
            formatPrice={(eur) => formatMoney(eur, findCurrency(catalog.currencies, selectedCurrencyIso), { convertFromEur: true })}
            onRemove={(id) => toggleCompareProduct(id)}
            onClear={() => {
              setCompareIds([]);
              try {
                localStorage.removeItem('storefront_compare_v1');
              } catch {
                // ignore
              }
            }}
            onOpenProduct={(id) => {
              setActiveImageIdx(0);
              setRoute({ page: 'product', productId: id });
            }}
            onAddToCart={(id) => {
              const p = catalog.products.find((x) => x.id === id);
              if (p) {
                addToCart(p.id, p.variants.find((v) => v.isDefault)?.id ?? p.variants[0]?.id ?? null, 1);
              }
            }}
            onBackHome={() => setRoute({ page: 'home' })}
          />
        )}

        {/* ==================== e-CARTES CADEAUX NATIVES ==================== */}
        {route.page === 'gift_cards' && (
          <StorefrontGiftCardsPage
            shopName={catalog.company?.tradeName || catalog.company?.companyName || 'Boutique'}
            accentColor={theme.primaryColor}
            presets={catalog.loyaltyConfig?.giftCardPresets || [25, 50, 100, 150]}
            validityMonths={catalog.loyaltyConfig?.giftCardValidityMonths || 12}
            defaultPurchaserEmail={portalData?.customer?.email || ''}
            defaultPurchaserName={
              portalData?.customer
                ? `${portalData.customer.firstName} ${portalData.customer.lastName}`.trim()
                : ''
            }
            onBackHome={() => setRoute({ page: 'home' })}
          />
        )}

        {/* ==================== PAGE MARQUE SEO (/marque/<slug>) ==================== */}
        {route.page === 'brand' && (() => {
          const brandObj = catalog.brands.find((b) => b.id === route.brandId);
          const brandProducts = catalog.products.filter((p) => p.brandId === route.brandId);
          return (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b" style={{ borderColor: theme.borderColor }}>
                <div className="flex items-center gap-4">
                  {brandObj?.logoUrl && (
                    <img
                      src={brandObj.logoUrl}
                      alt={brandObj.name}
                      loading="lazy"
                      className="w-16 h-16 rounded-xl object-contain border bg-white p-1.5"
                    />
                  )}
                  <div>
                    <button
                      type="button"
                      onClick={() => setRoute({ page: 'home' })}
                      className="text-xs font-semibold opacity-75 hover:opacity-100 inline-flex items-center gap-1 mb-1 cursor-pointer"
                    >
                      <ArrowLeft className="w-3 h-3" /> Accueil
                    </button>
                    <h1 className="text-2xl font-extrabold" style={{ fontFamily: theme.fontDisplay }}>
                      {brandObj?.name || 'Marque'}
                    </h1>
                    {brandObj?.description && (
                      <p className="text-xs mt-1 max-w-2xl" style={{ color: theme.mutedColor }}>
                        {brandObj.description}
                      </p>
                    )}
                  </div>
                </div>
                <span className="px-3 py-1 rounded-full text-xs font-bold border" style={{ borderColor: theme.borderColor }}>
                  {brandProducts.length} produit{brandProducts.length > 1 ? 's' : ''}
                </span>
              </div>
              {brandProducts.length === 0 ? (
                <div className="p-10 text-center rounded-xl border text-xs" style={{ borderColor: theme.borderColor }}>
                  Aucun produit publié pour cette marque actuellement.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                  {brandProducts.map((p) => renderProductCard(p))}
                </div>
              )}
            </div>
          );
        })()}

        {/* ==================== PAGE FACETTE SEO INDEXABLE (/selection/<slug>) ==================== */}
        {route.page === 'facet' && (() => {
          const seoPages = sfConfig.menusFiltersConfig?.seoFacetPages || [];
          const fp = seoPages.find((x) => x.slug === route.slug);
          const matchedProducts = catalog.products.filter((p) => {
            if (!fp) return true;
            if (
              fp.categoryId &&
              p.categoryId !== fp.categoryId &&
              p.subCategoryId !== fp.categoryId &&
              p.defaultCategoryId !== fp.categoryId &&
              !(p.categoryIds || []).includes(fp.categoryId)
            )
              return false;
            if (fp.brandId && p.brandId !== fp.brandId) return false;
            if (fp.maxPrice && p.salePriceTtc > fp.maxPrice) return false;
            if (fp.onlyInStock && p.internalStock + p.virtualStock <= 0) return false;
            return true;
          });
          return (
            <div className="space-y-6">
              <div className="p-6 rounded-2xl border space-y-2" style={{ borderColor: theme.borderColor, backgroundColor: theme.surfaceBg }}>
                <button
                  type="button"
                  onClick={() => setRoute({ page: 'home' })}
                  className="text-xs font-semibold opacity-75 hover:opacity-100 inline-flex items-center gap-1 cursor-pointer"
                >
                  <ArrowLeft className="w-3 h-3" /> Retour boutique
                </button>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h1 className="text-2xl font-extrabold" style={{ fontFamily: theme.fontDisplay }}>
                    {fp?.title || route.slug}
                  </h1>
                  <span className="px-3 py-1 rounded-full text-xs font-bold bg-slate-900 text-white">
                    {matchedProducts.length} résultat{matchedProducts.length > 1 ? 's' : ''}
                  </span>
                </div>
                {fp?.introText && (
                  <p className="text-xs leading-relaxed max-w-3xl" style={{ color: theme.mutedColor }}>
                    {fp.introText}
                  </p>
                )}
              </div>
              {matchedProducts.length === 0 ? (
                <div className="p-10 text-center rounded-xl border text-xs" style={{ borderColor: theme.borderColor }}>
                  Aucun produit ne correspond actuellement à cette sélection.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                  {matchedProducts.map((p) => renderProductCard(p))}
                </div>
              )}
            </div>
          );
        })()}
      </main>

      {/* ==================== DYNAMIC CONFIGURABLE FOOTER ==================== */}
      <footer
        className="mt-12 border-t"
        style={{
          backgroundColor: theme.footerBg,
          color: theme.footerText,
          borderColor: theme.borderColor,
        }}
      >
        {/* Avis clients mis en avant en pied de page (Module Évaluations Produit) */}
        {reviewsData.enabled && reviewsData.footerReviews.length > 0 && (
          <div className="border-b border-white/10">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 py-7 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-bold text-sm">
                  <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
                  <span>{reviewsData.footerSectionTitle || 'Ce que pensent nos clients vérifiés'}</span>
                </div>
                <span className="text-[11px] opacity-75">
                  Avis sélectionnés & vérifiés par notre boutique
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                {reviewsData.footerReviews.map((fr) => (
                  <div
                    key={fr.id}
                    className="p-3.5 rounded-lg border border-white/15 bg-white/5 flex flex-col justify-between gap-2.5 text-xs"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="inline-flex items-center gap-0.5">
                          {[1, 2, 3, 4, 5].map((n) => (
                            <Star
                              key={n}
                              className={`w-3 h-3 ${
                                n <= fr.rating ? 'fill-amber-400 text-amber-400' : 'opacity-30'
                              }`}
                            />
                          ))}
                        </div>
                        {fr.verifiedPurchase && (
                          <span className="text-[10px] opacity-85 inline-flex items-center gap-0.5">
                            <CheckCircle2 className="w-3 h-3 text-emerald-400" /> Vérifié
                          </span>
                        )}
                      </div>
                      {fr.title && <div className="font-bold line-clamp-1">{fr.title}</div>}
                      <p className="text-[11px] opacity-85 line-clamp-3 leading-relaxed">
                        « {fr.comment} »
                      </p>
                    </div>
                    <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-2 text-[10px] opacity-80">
                      <span className="font-semibold truncate">{fr.authorName}</span>
                      {fr.productName && (
                        <button
                          type="button"
                          onClick={() => {
                            setActiveImageIdx(0);
                            setRoute({ page: 'product', productId: fr.productId });
                            window.scrollTo({ top: 0, behavior: 'smooth' });
                          }}
                          className="underline hover:opacity-100 truncate max-w-[130px] cursor-pointer text-right"
                          title={fr.productName}
                        >
                          {fr.productName}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 text-xs">
          {sfConfig.footerColumns
            .filter((col) => col.visible)
            .map((col) => {
              const colLinks = catalog.footerLinks.filter((l) => l.columnKey === col.key);
              const colCms = catalog.cmsPages.filter((p) => p.showInFooter && p.footerColumn === col.key);
              return (
                <div key={col.key} className="space-y-2.5">
                  <div className="font-bold text-sm">{col.title}</div>
                  <ul className="space-y-1.5 opacity-85">
                    {colLinks.map((lnk) => (
                      <li key={lnk.id}>
                        <button
                          type="button"
                          onClick={() => navigateFooterLink(lnk)}
                          className="hover:underline cursor-pointer text-left"
                        >
                          {lnk.label}
                        </button>
                      </li>
                    ))}
                    {colCms
                      .filter((pg) => !colLinks.some((l) => l.linkType === 'cms' && l.targetValue === pg.slug))
                      .map((pg) => (
                        <li key={`cms-${pg.id}`}>
                          <button
                            type="button"
                            onClick={() => {
                              setRoute({ page: 'cms', slug: pg.slug });
                              window.scrollTo({ top: 0, behavior: 'smooth' });
                            }}
                            className="hover:underline cursor-pointer text-left"
                          >
                            {pg.title}
                          </button>
                        </li>
                      ))}
                  </ul>
                </div>
              );
            })}
        </div>
        <div className="border-t border-white/10 py-4 px-4 sm:px-6 text-[11px] opacity-75">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
            <span>
              © {new Date().getFullYear()} {catalog.company?.tradeName || catalog.company?.companyName} — Tous droits réservés.
            </span>
            <div className="flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => setRoute({ page: 'tracking' })}
                className="underline cursor-pointer"
              >
                Suivi colis
              </button>
              {sfConfig.menusFiltersConfig?.comparatorEnabled !== false && (
                <button
                  type="button"
                  onClick={() => setRoute({ page: 'compare' })}
                  className="underline cursor-pointer"
                >
                  Comparateur ({compareIds.length})
                </button>
              )}
              {catalog.loyaltyConfig?.giftCardsEnabled !== false && (
                <button
                  type="button"
                  onClick={() => setRoute({ page: 'gift_cards' })}
                  className="underline cursor-pointer"
                >
                  e-Cartes cadeaux
                </button>
              )}
              <button
                type="button"
                onClick={() => setCmpForceOpen(true)}
                className="underline cursor-pointer"
              >
                Gérer mes cookies
              </button>
              {rgpd.dpoEmail && <span>DPO RGPD : {rgpd.dpoEmail}</span>}
              <button
                type="button"
                onClick={() => setRoute({ page: 'unsubscribe' })}
                className="underline cursor-pointer"
              >
                Se désinscrire de la newsletter
              </button>
            </div>
          </div>
        </div>
      </footer>

      {/* ==================== BANDEAU RGPD COOKIES GRANULAIRE (CMP NATIF) ==================== */}
      <StorefrontCookieBanner
        config={{
          ...(catalog.cmpConfig || {}),
          enabled: catalog.cmpConfig?.enabled ?? rgpd.cookieBannerEnabled !== false,
          bannerMessage: catalog.cmpConfig?.bannerMessage || rgpd.cookieBannerText,
          accentColor: catalog.cmpConfig?.accentColor || theme.primaryColor,
        }}
        forceOpen={cmpForceOpen}
        onCloseForceOpen={() => setCmpForceOpen(false)}
        onOpenPolicyPage={(slug) => {
          setCmpForceOpen(false);
          setRoute({ page: 'cms', slug });
        }}
        onConsentChange={() => setCookieConsentTick((t) => t + 1)}
      />

      {/* ==================== BARRE FLOTTANTE COMPARATEUR PRODUITS ==================== */}
      {sfConfig.menusFiltersConfig?.comparatorEnabled !== false && route.page !== 'compare' && (
        <StorefrontComparatorTray
          products={comparableProducts}
          maxItems={sfConfig.menusFiltersConfig?.comparatorMaxItems || 4}
          accentColor={theme.primaryColor}
          formatPrice={(eur) => formatMoney(eur, findCurrency(catalog.currencies, selectedCurrencyIso), { convertFromEur: true })}
          onRemove={(id) => toggleCompareProduct(id)}
          onClear={() => {
            setCompareIds([]);
            try {
              localStorage.removeItem('storefront_compare_v1');
            } catch {
              // ignore
            }
          }}
          onOpenComparePage={() => setRoute({ page: 'compare' })}
        />
      )}

      {/* Toast */}
      {toast && (
        <div
          className={`fixed top-16 right-5 z-50 px-4 py-3 rounded-lg border text-xs font-semibold shadow-lg flex items-center gap-2 ${
            toast.type === 'error'
              ? 'bg-red-50 border-red-200 text-red-800'
              : 'bg-slate-900 border-slate-800 text-white'
          }`}
        >
          <span>{toast.msg}</span>
          <button type="button" onClick={() => setToast(null)} className="opacity-70 hover:opacity-100 cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
      {/* Inline Legal Reader Modal (CGV / Droit de rétractation / RGPD sans perdre le panier) */}
      {legalReaderSlug && (() => {
        const pg = catalog.cmsPages.find((p) => p.slug === legalReaderSlug);
        return (
          <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white text-slate-900 rounded-xl shadow-2xl max-w-2xl w-full max-h-[82vh] flex flex-col overflow-hidden border border-slate-200">
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3 bg-slate-50">
                <div className="flex items-center gap-2 font-bold text-sm">
                  <ShieldCheck className="w-4 h-4 text-blue-700" />
                  <span>{pg?.title || 'Document légal'}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setLegalReaderSlug(null)}
                  className="p-1.5 rounded hover:bg-slate-200 text-slate-600 cursor-pointer"
                  aria-label="Fermer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-5 overflow-y-auto text-xs leading-relaxed space-y-3">
                {pg ? (
                  <div
                    className="prose prose-sm max-w-none"
                    dangerouslySetInnerHTML={{ __html: sanitizeCmsHtml(pg.contentHtml) }}
                  />
                ) : (
                  <p className="text-slate-600">
                    Cette page légale est disponible et personnalisable depuis le Back-Office (Pages CMS &amp; Pied de page).
                  </p>
                )}
              </div>
              <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
                {pg && (
                  <button
                    type="button"
                    onClick={() => {
                      setLegalReaderSlug(null);
                      setRoute({ page: 'cms', slug: pg.slug });
                    }}
                    className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
                  >
                    Ouvrir la page complète
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setLegalReaderSlug(null)}
                  className="ml-auto px-4 py-1.5 rounded bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
                >
                  Fermer et revenir à ma commande
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* [P2-1] Modale de demande de retour / SAV en libre-service (RMA) */}
      {rmaModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSubmitRmaRequest}
            className="bg-white text-slate-900 rounded-xl shadow-2xl max-w-xl w-full my-auto overflow-hidden border border-slate-200"
          >
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
                  <RotateCcw className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Demande de retour / SAV — {rmaModal.orderReference}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Votre dossier RMA et votre ticket SAV seront créés instantanément.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !rmaBusy && setRmaModal(null)}
                className="p-1.5 rounded hover:bg-slate-200 text-slate-500 cursor-pointer"
                aria-label="Fermer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs max-h-[72vh] overflow-y-auto">
              {/* Sélection des articles */}
              <div className="space-y-2">
                <label className="block font-bold text-slate-800">
                  1. Article(s) concerné(s) et quantité
                </label>
                <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg overflow-hidden">
                  {rmaModal.items.map((it) => {
                    const qty = rmaItemQtyMap[String(it.id)] || 0;
                    const checked = qty > 0;
                    return (
                      <div
                        key={it.id}
                        className={`px-3 py-2.5 flex items-center justify-between gap-3 ${
                          checked ? 'bg-amber-50/50' : 'bg-white'
                        }`}
                      >
                        <label className="flex items-start gap-2.5 cursor-pointer min-w-0 flex-1">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setRmaItemQtyMap((prev) => ({
                                ...prev,
                                [String(it.id)]: e.target.checked ? it.quantity : 0,
                              }))
                            }
                            className="mt-0.5 rounded border-slate-300"
                          />
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 truncate">{it.productName}</div>
                            <div className="text-[11px] text-slate-500">
                              SKU : <span className="font-mono">{it.sku}</span>
                              {it.variantLabel ? ` · ${it.variantLabel}` : ''} · {formatEur(it.unitPriceTtc)}
                            </div>
                          </div>
                        </label>
                        {checked && it.quantity > 1 && (
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="text-[11px] text-slate-500">Qté :</span>
                            <select
                              value={qty}
                              onChange={(e) =>
                                setRmaItemQtyMap((prev) => ({
                                  ...prev,
                                  [String(it.id)]: Number(e.target.value),
                                }))
                              }
                              className="px-2 py-1 border border-slate-300 rounded bg-white text-xs font-semibold"
                            >
                              {Array.from({ length: it.quantity }, (_, i) => i + 1).map((n) => (
                                <option key={n} value={n}>
                                  {n} / {it.quantity}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Motif + Solution souhaitée */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-800 mb-1">2. Motif de la demande</label>
                  <select
                    value={rmaReason}
                    onChange={(e) => setRmaReason(e.target.value as any)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-xs"
                  >
                    <option value="retractation">Droit de rétractation (14 jours)</option>
                    <option value="defectueux">Produit défectueux / en panne</option>
                    <option value="colis_endommage">Colis ou produit endommagé</option>
                    <option value="erreur_reference">Erreur de référence reçue</option>
                    <option value="non_conforme">Produit non conforme</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-800 mb-1">3. Solution souhaitée</label>
                  <select
                    value={rmaResolution}
                    onChange={(e) => setRmaResolution(e.target.value as any)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-xs"
                  >
                    <option value="refund">Remboursement</option>
                    <option value="exchange">Échange standard</option>
                    <option value="credit_slip">Avoir boutique</option>
                    <option value="repair">Réparation / Garantie</option>
                  </select>
                </div>
              </div>

              {/* Explication */}
              <div>
                <label className="block font-bold text-slate-800 mb-1">
                  4. Précisions sur votre demande <span className="text-red-600">*</span>
                </label>
                <textarea
                  rows={3}
                  required
                  value={rmaNotes}
                  onChange={(e) => setRmaNotes(e.target.value)}
                  placeholder="Décrivez le souci rencontré ou précisez l'état du colis/produit..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                />
              </div>

              {/* Photo justificative optionnelle */}
              <div className="space-y-1.5">
                <label className="block font-bold text-slate-800">
                  5. Photo justificative (optionnel — JPG, PNG ou WebP, max 2 Mo)
                </label>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700 font-semibold cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{rmaPhotoDataUrl ? 'Changer la photo' : 'Joindre une photo'}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleRmaPhotoSelect}
                      className="hidden"
                    />
                  </label>
                  {rmaPhotoDataUrl && (
                    <div className="flex items-center gap-2">
                      <img
                        src={rmaPhotoDataUrl}
                        alt="Justificatif"
                        className="w-12 h-12 rounded object-cover border border-slate-200"
                      />
                      <button
                        type="button"
                        onClick={() => setRmaPhotoDataUrl('')}
                        className="text-[11px] text-red-600 hover:underline font-semibold cursor-pointer"
                      >
                        Retirer
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={rmaBusy}
                onClick={() => setRmaModal(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={rmaBusy}
                className="px-4 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{rmaBusy ? 'Envoi en cours...' : 'Envoyer ma demande RMA'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      <VideoPreviewModal video={storefrontPreviewVideo} onClose={() => setStorefrontPreviewVideo(null)} />
    </div>
  );
};
