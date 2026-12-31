import React, { useEffect, useState } from 'react';
import { BootstrapData, ErpModule } from '../types/erp.ts';
import { apiFetch } from '../lib/api.ts';
import { formatDateFr, formatDateTimeFr } from '../lib/dateFormat.ts';
import { getMarketplaceVisualMeta } from '../lib/marketplaceMeta.ts';
import {
  getPlacementSummary,
  readModulePlacement,
  writePlacementToConfig,
  type ModulePlacementConfig,
} from '../lib/modulePlacement.ts';
import { ModulePlacementEditor } from './ModulePlacementEditor.tsx';
import { getSupplierWarehouseInfo } from '../lib/supplierWarehouses.ts';
import {
  MyPosPaymentPanel,
  SiteSecurityShieldPanel,
} from './modules/CommerceSecurityModulesPanels.tsx';
import { LogPeriodPurgeBar } from './LogPeriodPurgeBar.tsx';
import {
  Blocks,
  Settings,
  RefreshCw,
  Download,
  ArrowUpCircle,
  Power,
  X,
  Save,
  Play,
  CreditCard,
  Wallet,
  CalendarClock,
  Landmark,
  Search,
  Info,
  BarChart3,
  ShieldCheck,
  Sparkles,
  Barcode,
  Film,
  ShoppingBag,
  Megaphone,
  Globe,
  CheckCircle2,
  Truck,
  Star,
  ExternalLink,
  Warehouse,
  Percent,
  PackageCheck,
  ShoppingCart,
  LifeBuoy,
  Shield,
  CalendarClock as CalendarWatchIcon,
  AlertTriangle,
  Activity,
} from 'lucide-react';

interface ModulesViewProps {
  data: BootstrapData;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  initialConfigModuleCode?: string | null;
  onInitialConfigHandled?: () => void;
}

const EuFlagIcon: React.FC = () => (
  <svg
    viewBox="0 0 24 16"
    className="w-5 h-3.5 rounded-[2px] border border-blue-950/20 shrink-0 shadow-2xs"
    aria-label="Drapeau Européen"
  >
    <rect width="24" height="16" fill="#003399" />
    {[0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((deg) => {
      const rad = (deg * Math.PI) / 180;
      const cx = 12 + Math.cos(rad) * 4.8;
      const cy = 8 + Math.sin(rad) * 4.8;
      return <circle key={deg} cx={cx} cy={cy} r="0.65" fill="#FFCC00" />;
    })}
  </svg>
);

const UkFlagIcon: React.FC = () => (
  <svg
    viewBox="0 0 24 16"
    className="w-5 h-3.5 rounded-[2px] border border-slate-900/20 shrink-0 shadow-2xs"
    aria-label="Drapeau Royaume-Uni"
  >
    <rect width="24" height="16" fill="#012169" />
    <path d="M0 0L24 16M24 0L0 16" stroke="#FFFFFF" strokeWidth="3.2" />
    <path d="M0 0L24 16M24 0L0 16" stroke="#C8102E" strokeWidth="1.5" />
    <path d="M12 0V16M0 8H24" stroke="#FFFFFF" strokeWidth="4.6" />
    <path d="M12 0V16M0 8H24" stroke="#C8102E" strokeWidth="2.6" />
  </svg>
);

const ChinaFlagIcon: React.FC = () => (
  <svg
    viewBox="0 0 24 16"
    className="w-5 h-3.5 rounded-[2px] border border-red-950/20 shrink-0 shadow-2xs"
    aria-label="Drapeau Chinois"
  >
    <rect width="24" height="16" fill="#DE2910" />
    <polygon
      points="4.8,2.2 5.4,4.0 7.3,4.0 5.8,5.1 6.4,6.9 4.8,5.8 3.2,6.9 3.8,5.1 2.3,4.0 4.2,4.0"
      fill="#FFDE00"
    />
    <circle cx="9.2" cy="2.2" r="0.6" fill="#FFDE00" />
    <circle cx="10.4" cy="3.7" r="0.6" fill="#FFDE00" />
    <circle cx="10.4" cy="5.6" r="0.6" fill="#FFDE00" />
    <circle cx="9.2" cy="7.0" r="0.6" fill="#FFDE00" />
  </svg>
);

const CAPABILITY_LABELS: Record<string, string> = {
  catalog_import: 'Import catalogue',
  variant_import: 'Import déclinaisons',
  stock_price_sync: 'Synchro stock/prix',
  carrier_mapping: 'Mapping transporteurs',
  order_push_api: 'Commande auto API',
  tracking_sync: 'Récupération tracking',
  webhook_callbacks: 'Webhooks temps réel',
  offer_sync: 'Synchro offres',
  order_import: 'Import commandes',
  tracking_push: 'Remontée tracking',
  multi_country: 'Multi-pays',
  variant_sync: 'Synchro variantes',
  catalog_feed: 'Flux catalogue',
  payment_gateway: 'Redirection partenaire',
  '3ds_v2': '3D-Secure v2',
  ipn_callback: 'Retour IPN / Webhook',
  refund_api: 'Remboursement API',
  express_checkout: 'Express Checkout',
  paypal_4x: 'PayPal 4× sans frais',
  bnpl_installments: 'Paiement en X fois',
  eligibility_check: 'Contrôle éligibilité',
  offline_payment: 'Validation manuelle banque',
  sepa_instant: 'SEPA & Instantané',
  custom_customer_notice: 'Texte libre client personnalisable',
  ebp_export: 'Export EBP OpenLine CSV / TXT',
  fec_dgfip: 'Export FEC DGFiP',
  vat_ca3: 'Déclaration TVA CA3 France',
  ai_ocr_scan: 'Scan IA pièces & factures',
  bank_reconciliation: 'Rapprochement bancaire',
  employee_pointage: 'Pointage & lettrage employés',
  stock_inventory_pdf: 'Inventaire valorisé PDF (rayons)',
  analytics_marketplaces: 'Ventes par marketplace',
  analytics_suppliers: 'Ventes par fournisseur',
  analytics_top_rankings: 'Top produits / catégories / clients',
  analytics_page_views: 'Pages les plus visitées',
  analytics_ai_tokens: 'Suivi tokens & coût IA',
  analytics_yearly_compare: 'Comparatif multi-années',
  analytics_csv_export: 'Export CSV & impression',
  seo_products: 'SEO Fiches Produits',
  seo_cms: 'SEO Pages CMS',
  seo_images: 'SEO ALT / Title Images',
  seo_bulk: 'Traitement par lot',
  seo_ai_and_rules: 'Mode IA ou sans IA',
  seo_schema_jsonld: 'Schema.org JSON-LD',
  seo_audit_score: 'Audit score /100',
  google_ads_feed: 'Flux CSV Google Ads',
  google_conversions: 'Suivi conversions',
  google_remarketing: 'Remarketing dynamique',
  google_consent_v2: 'Consent Mode v2',
  google_blacklist: 'Liste noire produits/catégories',
  google_cron: 'Tâches CRON automatisées',
  google_shopping_xml: 'Flux XML Merchant Center',
  google_shopping_tsv: 'Flux TSV Merchant Center',
  google_category_matching: 'Matching taxonomie Google',
  google_variants_export: 'Export déclinaisons',
  ean13_gs1_valid: 'Norme GS1 Modulo 10',
  ean13_anti_competition: 'EAN-13 Anti-Concurrence',
  ean13_per_supplier_rules: 'Règles par fournisseur',
  ean13_country_headers: 'En-têtes pays GS1',
  ean13_bulk_variants: 'Génération lot & déclinaisons',
  video_ai_script: 'Script & paroles IA',
  video_storyboard: 'Storyboard multi-scènes',
  video_supplier_media: 'Médias fournisseur / produit',
  video_canvas_export: 'Export vidéo WebM',
  video_catalog_publish: 'Publication Catalogue Vidéos',
  carrier_sync: 'Synchro transporteur boutique',
  tracking_auto: 'Suivi colis auto',
  label_print: 'Étiquettes colis',
  ioss_china: 'Compatible RIO / IOSS Chine',
  star_ratings: 'Notes 1 à 5 étoiles',
  review_moderation: 'Modération admin & lot',
  footer_showcase: 'Affichage pied de page',
  google_ads_coach: 'Coach IA Google Ads',
  google_step_by_step_visual: 'Guide visuel pas-à-pas',
  google_shopping_audit: 'Audit Google Shopping',
  google_search_console_sitemap: 'Search Console & Sitemap',
  google_payments_tracking: 'Suivi budgets & paiements',
  google_updates_watch: 'Veille MAJ Google Live',
  perfume_authentic_eu: 'Parfums authentiques UE',
  selective_perfumery: 'Parfumerie sélective / Grandes marques',
  niche_luxury_brands: 'Haute parfumerie & Niche',
  oriental_arabian_brands: 'Parfums orientaux / Dubai authentiques',
  ean_batch_traceability: 'Codes EAN & Lots (Batch codes)',
  cpnp_eu_compliant: 'Conforme CPNP / Règlement UE',
  adr_flammable_shipping: 'Expédition ADR (alcool/flacons)',
  dropshipping_neutral: 'Dropshipping expédition neutre',
};

const CATEGORY_LABELS: Record<string, string> = {
  supplier_connector: 'Fournisseurs & Dropshipping',
  marketplace_connector: 'Marketplaces Pro',
  shipping: 'Logistique & Transporteurs',
  warehouse_stock: 'Stock, Entrepôt & Achats',
  pricing_margin: 'Prix, Marges & Promos',
  catalog_content: 'Catalogue, Packs & Conformité',
  conversion_ux: 'Conversion, Panier & Boutique',
  sav_returns: 'SAV, Retours & Garanties',
  marketing: 'Google Ads, Shopping & Acquisition',
  seo: 'SEO & Contenu Organique',
  accounting: 'Finance, Compta, TVA & Douanes',
  security_b2b: 'Sécurité, B2B & Productivité',
  reviews: 'Évaluations & Avis Clients',
  analytics: 'Statistiques & Pilotage 360°',
  ean: 'Codes EAN-13 Anti-Concurrence',
  video_ai: 'Studio Vidéos IA',
  payment_bank: 'Paiement · Banque / CB / PSP',
  payment_wallet: 'Paiement · PayPal / Wallet',
  payment_bnpl: 'Paiement · X fois (BNPL)',
  payment_offline: 'Paiement · Chèque / Virement',
  automation: 'Automatisation',
};

type CategoryFilterKey =
  | 'all'
  | 'marketing'
  | 'shipping'
  | 'warehouse_stock'
  | 'supplier_connector'
  | 'perfume_eu'
  | 'marketplace_connector'
  | 'pricing_margin'
  | 'catalog_content'
  | 'conversion_ux'
  | 'sav_returns'
  | 'seo'
  | 'accounting'
  | 'security_b2b'
  | 'all_payments'
  | 'reviews'
  | 'ean'
  | 'video_ai'
  | 'analytics';

type StatusFilterKey = 'all' | 'to_install' | 'installed' | 'enabled' | 'disabled' | 'updates';

interface BrandVisual {
  bg: string;
  text: string;
  label: string;
  ring?: string;
}

const MODULE_BRAND_LOGOS: Record<string, BrandVisual> = {
  // Nouveaux modules croissance & IA
  google_ads_center: { bg: '#1a73e8', text: '#ffffff', label: 'G·HUB' },
  seo_pro: { bg: '#0f766e', text: '#ffffff', label: 'SEO' },
  google_ads: { bg: '#1a73e8', text: '#ffffff', label: 'G·Ads' },
  google_shopping: { bg: '#ea4335', text: '#ffffff', label: 'G·Shop' },
  ean13_generator: { bg: '#111827', text: '#ffffff', label: 'EAN13' },
  ai_video_studio: { bg: '#7c3aed', text: '#ffffff', label: 'VID·IA' },
  analytics_pro: { bg: '#2563eb', text: '#ffffff', label: '360°' },
  ebp_accounting: { bg: '#0369a1', text: '#ffffff', label: 'EBP' },

  // Paiements
  stripe_cb: { bg: '#635bff', text: '#ffffff', label: 'Stripe' },
  paypal_express: { bg: '#003087', text: '#ffffff', label: 'PayPal' },
  paypal_4x: { bg: '#0070ba', text: '#ffffff', label: 'PP·4×' },
  alma_bnpl: { bg: '#fa5022', text: '#ffffff', label: 'Alma' },
  klarna_bnpl: { bg: '#ffb3c7', text: '#111827', label: 'Klarna' },
  oney_bnpl: { bg: '#7ac142', text: '#ffffff', label: 'Oney' },
  floa_bnpl: { bg: '#0ea5e9', text: '#ffffff', label: 'Floa' },
  scalapay_bnpl: { bg: '#111827', text: '#ffffff', label: 'Scala' },
  payplug_cb: { bg: '#00a88f', text: '#ffffff', label: 'PayPlug' },
  monetico_cmcic: { bg: '#004f9f', text: '#ffffff', label: 'CM·CIC' },
  systempay_bpce: { bg: '#5b21b6', text: '#ffffff', label: 'BPCE' },
  mercanet_bnp: { bg: '#00915a', text: '#ffffff', label: 'BNP' },
  sogenactif_sg: { bg: '#e60028', text: '#ffffff', label: 'SG' },
  up2pay_ca: { bg: '#007d8f', text: '#ffffff', label: 'CA' },
  scellius_lbp: { bg: '#1d4ed8', text: '#fde047', label: 'LBP' },
  sherlocks_lcl: { bg: '#1e3a8a', text: '#facc15', label: 'LCL' },
  lyra_collect: { bg: '#1e40af', text: '#ffffff', label: 'Lyra' },
  mollie_eu: { bg: '#0f172a', text: '#ffffff', label: 'mollie' },
  adyen_eu: { bg: '#0abf53', text: '#ffffff', label: 'adyen' },
  viva_wallet: { bg: '#1e293b', text: '#38bdf8', label: 'Viva' },
  sumup_cb: { bg: '#0066ff', text: '#ffffff', label: 'SumUp' },
  payment_check: { bg: '#065f46', text: '#ffffff', label: 'CHQ' },
  payment_bank_transfer: { bg: '#047857', text: '#ffffff', label: 'SEPA' },

  // Fournisseurs directs majeurs
  sunsky_online: { bg: '#0f172a', text: '#38bdf8', label: 'SUN' },
  bigbuy_dropshipping: { bg: '#1d4ed8', text: '#ffffff', label: 'BB' },
  aliexpress_ds_api: { bg: '#e62e04', text: '#ffffff', label: 'AE' },
  vidaxl_dropshipping: { bg: '#6d28d9', text: '#ffffff', label: 'vidaXL' },
  nedis_europe: { bg: '#0284c7', text: '#ffffff', label: 'NEDIS' },
  westock_europe: { bg: '#1e3a8a', text: '#ffffff', label: 'WST' },
  brandsdistribution_api: { bg: '#111827', text: '#ffffff', label: 'BD' },
  bdroppy_dropshipping: { bg: '#1e293b', text: '#ffffff', label: 'BDR' },
  griffati_dropshipping: { bg: '#991b1b', text: '#ffffff', label: 'GRF' },
  matterhorn_wholesale: { bg: '#be185d', text: '#ffffff', label: 'MTH' },
  ingram_micro_eu: { bg: '#0369a1', text: '#ffffff', label: 'INGR' },
  td_synnex_eu: { bg: '#0d9488', text: '#ffffff', label: 'TDS' },
  octopia_fr: { bg: '#4f46e5', text: '#ffffff', label: 'OCT' },
  vevor_eu: { bg: '#ea580c', text: '#ffffff', label: 'VEVOR' },
  ugreen_eu: { bg: '#15803d', text: '#ffffff', label: 'UGR' },
  anker_eu: { bg: '#0284c7', text: '#ffffff', label: 'ANKER' },
  ecoflow_eu: { bg: '#0f172a', text: '#22c55e', label: 'ECOF' },
  bambulab_eu: { bg: '#16a34a', text: '#ffffff', label: 'BAMBU' },
  creality_eu: { bg: '#2563eb', text: '#ffffff', label: 'CR3D' },
};

function renderModuleLogo(mod: ErpModule) {
  // 1. Logo spécifique configuré
  const exact = MODULE_BRAND_LOGOS[mod.code];
  if (exact) {
    return (
      <div
        className="w-11 h-11 rounded-lg flex items-center justify-center shrink-0 font-extrabold text-[10px] tracking-tight shadow-xs border border-black/10 select-none"
        style={{ backgroundColor: exact.bg, color: exact.text }}
        title={mod.name}
      >
        {exact.label}
      </div>
    );
  }

  // 2. Marketplaces via marketplaceMeta
  if (mod.category === 'marketplace_connector') {
    const meta = getMarketplaceVisualMeta(mod.code);
    return (
      <div
        className="w-11 h-11 rounded-lg flex items-center justify-center shrink-0 font-extrabold text-[11px] tracking-tight shadow-xs border select-none"
        style={{ backgroundColor: meta.bgColor, color: meta.textColor, borderColor: meta.borderColor }}
        title={meta.name}
      >
        {meta.shortTag}
      </div>
    );
  }

  // 3. Fallback par catégorie avec monogramme + icône
  if (mod.category === 'payment_bank') {
    return (
      <div className="w-11 h-11 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center shrink-0">
        <CreditCard className="w-5 h-5 text-blue-700" />
      </div>
    );
  }
  if (mod.category === 'payment_wallet') {
    return (
      <div className="w-11 h-11 rounded-lg bg-indigo-50 border border-indigo-200 flex items-center justify-center shrink-0">
        <Wallet className="w-5 h-5 text-indigo-700" />
      </div>
    );
  }
  if (mod.category === 'payment_bnpl') {
    return (
      <div className="w-11 h-11 rounded-lg bg-violet-50 border border-violet-200 flex items-center justify-center shrink-0">
        <CalendarClock className="w-5 h-5 text-violet-700" />
      </div>
    );
  }
  if (mod.category === 'payment_offline') {
    return (
      <div className="w-11 h-11 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
        <Landmark className="w-5 h-5 text-emerald-700" />
      </div>
    );
  }
  if (mod.category === 'analytics') {
    return (
      <div className="w-11 h-11 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
        <BarChart3 className="w-5 h-5" />
      </div>
    );
  }
  if (mod.category === 'seo') {
    return (
      <div className="w-11 h-11 rounded-lg bg-teal-600 text-white flex items-center justify-center shrink-0">
        <Globe className="w-5 h-5" />
      </div>
    );
  }
  if (mod.category === 'marketing') {
    return (
      <div className="w-11 h-11 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
        {mod.code === 'google_shopping' ? <ShoppingBag className="w-5 h-5" /> : <Megaphone className="w-5 h-5" />}
      </div>
    );
  }
  if (mod.category === 'ean') {
    return (
      <div className="w-11 h-11 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
        <Barcode className="w-5 h-5" />
      </div>
    );
  }
  if (mod.category === 'video_ai') {
    return (
      <div className="w-11 h-11 rounded-lg bg-violet-600 text-white flex items-center justify-center shrink-0">
        <Film className="w-5 h-5" />
      </div>
    );
  }
  if (mod.category === 'shipping') {
    return (
      <div className="w-11 h-11 rounded-lg bg-sky-50 border border-sky-200 text-sky-700 flex items-center justify-center shrink-0">
        <Truck className="w-5 h-5" />
      </div>
    );
  }
  if (mod.category === 'reviews') {
    return (
      <div className="w-11 h-11 rounded-lg bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center shrink-0">
        <Star className="w-5 h-5 fill-amber-400 text-amber-500" />
      </div>
    );
  }
  if (mod.category === 'warehouse_stock') {
    return (
      <div className="w-11 h-11 rounded-lg bg-slate-100 border border-slate-300 text-slate-700 flex items-center justify-center shrink-0">
        <Warehouse className="w-5 h-5" />
      </div>
    );
  }
  if (mod.category === 'pricing_margin') {
    return (
      <div className="w-11 h-11 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
        <Percent className="w-5 h-5" />
      </div>
    );
  }
  if (mod.category === 'catalog_content') {
    return (
      <div className="w-11 h-11 rounded-lg bg-cyan-50 border border-cyan-200 text-cyan-700 flex items-center justify-center shrink-0">
        <PackageCheck className="w-5 h-5" />
      </div>
    );
  }
  if (mod.category === 'conversion_ux') {
    return (
      <div className="w-11 h-11 rounded-lg bg-orange-50 border border-orange-200 text-orange-700 flex items-center justify-center shrink-0">
        <ShoppingCart className="w-5 h-5" />
      </div>
    );
  }
  if (mod.category === 'sav_returns') {
    return (
      <div className="w-11 h-11 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 flex items-center justify-center shrink-0">
        <LifeBuoy className="w-5 h-5" />
      </div>
    );
  }
  if (mod.category === 'security_b2b') {
    return (
      <div className="w-11 h-11 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-700 flex items-center justify-center shrink-0">
        <Shield className="w-5 h-5" />
      </div>
    );
  }

  // Fournisseur dropshipping monogramme couleur déterministe
  const words = mod.name.replace(/[^a-zA-Z0-9\s]/g, '').trim().split(/\s+/);
  const initials = (words.length >= 2 ? words[0][0] + words[1][0] : mod.name.slice(0, 2)).toUpperCase();
  const palette = ['#0f766e', '#1d4ed8', '#6d28d9', '#b45309', '#be123c', '#0369a1', '#334155'];
  const hash = mod.code.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const bg = palette[hash % palette.length];
  return (
    <div
      className="w-11 h-11 rounded-lg flex items-center justify-center shrink-0 font-bold text-xs text-white shadow-xs select-none"
      style={{ backgroundColor: bg }}
      title={mod.name}
    >
      {initials || <Blocks className="w-5 h-5" />}
    </div>
  );
}

export const ModulesView: React.FC<ModulesViewProps> = ({
  data,
  onRefresh,
  onToast,
  initialConfigModuleCode,
  onInitialConfigHandled,
}) => {
  const [filterCat, setFilterCat] = useState<CategoryFilterKey>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilterKey>('all');
  const [search, setSearch] = useState('');
  const [configuring, setConfiguring] = useState<ErpModule | null>(null);
  const [configDraft, setConfigDraft] = useState<Record<string, any>>({});
  const [placementDraft, setPlacementDraft] = useState<ModulePlacementConfig | null>(null);
  const [busyCode, setBusyCode] = useState<string | null>(null);
  const [checkingUpdates, setCheckingUpdates] = useState(false);
  const [showWatchReport, setShowWatchReport] = useState(false);
  const [watchFilter, setWatchFilter] = useState<'all' | 'alerts' | 'unreachable' | 'ok'>('all');
  const [watchSearch, setWatchSearch] = useState('');

  useEffect(() => {
    if (!initialConfigModuleCode) return;
    const target = data.modules.find((m) => m.code === initialConfigModuleCode);
    if (target) {
      setFilterCat('all');
      setStatusFilter('all');
      const merged: Record<string, any> = {};
      for (const f of target.configSchema || []) {
        if (f.defaultValue !== undefined) merged[f.key] = f.defaultValue;
      }
      Object.assign(merged, target.config || {});
      setConfiguring(target);
      setConfigDraft(merged);
    }
    onInitialConfigHandled?.();
  }, [initialConfigModuleCode, data.modules, onInitialConfigHandled]);

  const watchState = data.company?.adminUiConfig?.moduleApiWatchState;
  const watchEntryByCode = new Map((watchState?.entries || []).map((e) => [e.code, e]));
  const paymentCount = data.modules.filter((m) => m.category.startsWith('payment_')).length;
  const activePaymentCount = data.modules.filter((m) => m.category.startsWith('payment_') && m.isEnabled).length;
  const toInstallCount = data.modules.filter((m) => !m.isInstalled).length;
  const installedCount = data.modules.filter((m) => m.isInstalled).length;
  const enabledCount = data.modules.filter((m) => m.isInstalled && m.isEnabled).length;
  const disabledCount = data.modules.filter((m) => m.isInstalled && !m.isEnabled).length;
  const updatesCount = data.modules.filter(
    (m) => m.version !== m.latestVersion || Boolean(watchEntryByCode.get(m.code)?.updateAlertPending)
  ).length;

  const perfumeEuCount = data.modules.filter((m) => (m.capabilities || []).includes('perfume_authentic_eu')).length;
  const filteredModules = data.modules.filter((m) => {
    const matchCat =
      filterCat === 'all'
        ? true
        : filterCat === 'all_payments'
          ? m.category.startsWith('payment_')
          : filterCat === 'perfume_eu'
            ? (m.capabilities || []).includes('perfume_authentic_eu')
            : m.category === filterCat;

    const matchStatus =
      statusFilter === 'all'
        ? true
        : statusFilter === 'to_install'
          ? !m.isInstalled
          : statusFilter === 'installed'
            ? m.isInstalled
            : statusFilter === 'enabled'
              ? m.isInstalled && m.isEnabled
              : statusFilter === 'disabled'
                ? m.isInstalled && !m.isEnabled
                : m.version !== m.latestVersion || Boolean(watchEntryByCode.get(m.code)?.updateAlertPending);

    const q = search.trim().toLowerCase();
    const matchQ =
      !q ||
      m.name.toLowerCase().includes(q) ||
      m.description.toLowerCase().includes(q) ||
      m.author.toLowerCase().includes(q) ||
      m.code.toLowerCase().includes(q) ||
      (m.securityBadge || '').toLowerCase().includes(q);
    return matchCat && matchStatus && matchQ;
  });

  const openConfig = (mod: ErpModule) => {
    const merged: Record<string, any> = {};
    for (const f of mod.configSchema || []) {
      if (f.defaultValue !== undefined) merged[f.key] = f.defaultValue;
    }
    Object.assign(merged, mod.config || {});
    setConfiguring(mod);
    setConfigDraft(merged);
    setPlacementDraft(readModulePlacement(mod, data.company?.adminUiConfig));
  };

  const handleCheckUpdates = async () => {
    setCheckingUpdates(true);
    try {
      const res = await apiFetch<{
        totalModules: number;
        updatesAvailable: number;
        message: string;
      }>('/api/modules/check-updates', { method: 'POST' });
      onToast(res.message || `Veille réelle terminée : ${res.updatesAvailable} alerte(s).`);
      setShowWatchReport(true);
      await onRefresh();
    } catch (e: any) {
      onToast(e.message || 'Erreur lors de la vérification réelle des API.', 'error');
    } finally {
      setCheckingUpdates(false);
    }
  };

  const handleAckUpdate = async (code: string) => {
    setBusyCode(code);
    try {
      await apiFetch(`/api/modules/${code}/ack-update`, { method: 'POST' });
      onToast('Alerte API / mise à jour acquittée.');
      await onRefresh();
    } catch (e: any) {
      onToast(e.message || 'Erreur acquittement alerte.', 'error');
    } finally {
      setBusyCode(null);
    }
  };

  const handleInstall = async (code: string) => {
    setBusyCode(code);
    try {
      await apiFetch(`/api/modules/${code}/install`, { method: 'POST' });
      onToast('Module installé et activé.');
      await onRefresh();
    } catch (e: any) {
      onToast(e.message, 'error');
    } finally {
      setBusyCode(null);
    }
  };

  const handleToggle = async (mod: ErpModule) => {
    setBusyCode(mod.code);
    try {
      await apiFetch(`/api/modules/${mod.code}/toggle`, {
        method: 'POST',
        body: JSON.stringify({ isEnabled: !mod.isEnabled }),
      });
      onToast(`Module « ${mod.name} » ${!mod.isEnabled ? 'activé' : 'désactivé'}.`);
      await onRefresh();
    } catch (e: any) {
      onToast(e.message, 'error');
    } finally {
      setBusyCode(null);
    }
  };

  const handleUpgrade = async (code: string) => {
    setBusyCode(code);
    try {
      await apiFetch(`/api/modules/${code}/upgrade`, { method: 'POST' });
      onToast('Module mis à jour vers la dernière version sécurisée.');
      await onRefresh();
    } catch (e: any) {
      onToast(e.message, 'error');
    } finally {
      setBusyCode(null);
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!configuring) return;
    setBusyCode(configuring.code);
    try {
      const finalConfig = placementDraft
        ? writePlacementToConfig(configDraft, placementDraft)
        : configDraft;
      await apiFetch(`/api/modules/${configuring.code}/config`, {
        method: 'PUT',
        body: JSON.stringify({ config: finalConfig }),
      });
      onToast(`Configuration et emplacement de « ${configuring.name} » enregistrés.`);
      setConfiguring(null);
      setPlacementDraft(null);
      await onRefresh();
    } catch (err: any) {
      onToast(err.message, 'error');
    } finally {
      setBusyCode(null);
    }
  };

  const handleRunAction = async (code: string, action: string) => {
    setBusyCode(code);
    try {
      const res = await apiFetch<{ message: string }>(`/api/modules/${code}/action`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
      onToast(res.message);
      await onRefresh();
    } catch (err: any) {
      onToast(err.message, 'error');
    } finally {
      setBusyCode(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* En-tête + Recherche + Vérification sécurité/MAJ */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            Catalogue de Modules, Paiements, SEO, Google, EAN-13 & Vidéos IA
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Gérez vos connecteurs fournisseurs, marketplaces européennes, passerelles de paiement, SEO, Google Ads/Shopping, codes EAN-13 et mises à jour de sécurité.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCheckUpdates}
            disabled={checkingUpdates}
            className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-md flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            <span>{checkingUpdates ? 'Vérification en cours...' : 'Vérifier mises à jour & sécurité'}</span>
          </button>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher un module (Amazon, SEO, Stripe...)"
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
            />
          </div>
        </div>
      </div>

      {/* Bandeau résumé sécurité & paiements */}
      <div className="bg-blue-50/80 border border-blue-200 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-blue-900">
        <div className="flex items-start gap-2.5">
          <Info className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
          <div>
            <strong>{data.modules.length} modules disponibles</strong> ({enabledCount} actif{enabledCount > 1 ? 's' : ''}, {paymentCount} moyens de paiement regroupés dont {activePaymentCount} actif{activePaymentCount > 1 ? 's' : ''}).
            {updatesCount > 0 ? (
              <span className="ml-1.5 font-semibold text-amber-800">
                · {updatesCount} mise{updatesCount > 1 ? 's' : ''} à jour ou alerte API détectée{updatesCount > 1 ? 's' : ''} !
              </span>
            ) : (
              <span className="ml-1.5 font-semibold text-emerald-800">
                · Tous vos modules et API surveillées sont conformes.
              </span>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowWatchReport((v) => !v)}
            className="px-2.5 py-1 bg-white hover:bg-blue-100 text-blue-800 border border-blue-300 text-[11px] font-semibold rounded cursor-pointer whitespace-nowrap flex items-center gap-1"
          >
            <Activity className="w-3.5 h-3.5" />
            <span>{showWatchReport ? 'Masquer la veille hebdo (7j)' : 'Rapport veille hebdo (7j)'}</span>
          </button>
          {updatesCount > 0 && (
            <button
              type="button"
              onClick={() => {
                setFilterCat('all');
                setStatusFilter('updates');
              }}
              className="px-2.5 py-1 bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-semibold rounded cursor-pointer whitespace-nowrap"
            >
              Voir les {updatesCount} MAJ / alertes
            </button>
          )}
        </div>
      </div>

      {/* Panneau dédié : Veille Hebdomadaire Automatique 7j (APIs fournisseurs, marketplaces, paiements, SDKs) */}
      {(showWatchReport || (watchState?.alerts?.length || 0) > 0) && (
        <div className="bg-white border border-slate-300 rounded-lg p-4 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <CalendarWatchIcon className="w-4 h-4 text-blue-700" />
                <span>Veille Hebdomadaire Automatique (tous les 7 jours) — Modules actifs, inactifs & SDKs</span>
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {watchState?.lastRunAt ? (
                  <>
                    Dernier contrôle réel : <strong>{formatDateTimeFr(watchState.lastRunAt)}</strong> ({watchState.lastTriggerSource === 'weekly_scheduler' ? 'Planificateur 7j' : 'Manuel'})
                    {watchState.nextRunAt && (
                      <> · Prochain contrôle auto : <strong>{formatDateFr(watchState.nextRunAt)}</strong></>
                    )}
                    {' · '}Durée : {(watchState.durationMs / 1000).toFixed(1)}s
                  </>
                ) : (
                  'Aucun scan HTTP/NPM enregistré pour le moment — le planificateur automatique démarre toutes les semaines ou cliquez sur « Vérifier mises à jour & sécurité ».'
                )}
              </p>
            </div>
            {watchState && (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold">
                  {watchState.totalModulesScanned} sondés ({watchState.activeModulesScanned} actifs / {watchState.inactiveModulesScanned} inactifs)
                </span>
                <span className={`px-2 py-0.5 rounded font-semibold ${watchState.updatesDetectedCount + watchState.deprecationWarningsCount > 0 ? 'bg-amber-100 text-amber-900' : 'bg-emerald-100 text-emerald-800'}`}>
                  {watchState.updatesDetectedCount} MAJ · {watchState.deprecationWarningsCount} dépréciation(s)
                </span>
                {watchState.unreachableCount > 0 && (
                  <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-800 font-semibold">
                    {watchState.unreachableCount} injoignable(s)
                  </span>
                )}
              </div>
            )}
          </div>

          {watchState?.sdks && watchState.sdks.length > 0 && (
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500 mb-1.5">
                SDKs & Moteurs principaux (Registre NPM officiel en direct)
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {watchState.sdks.map((sdk) => (
                  <div
                    key={sdk.packageName}
                    className={`px-2.5 py-1.5 rounded border text-[11px] flex items-center justify-between gap-2 ${
                      sdk.hasUpdate ? 'bg-amber-50 border-amber-200 text-amber-900' : 'bg-slate-50 border-slate-200 text-slate-700'
                    }`}
                  >
                    <span className="font-mono font-semibold truncate">{sdk.packageName}</span>
                    <span className="font-mono shrink-0">
                      {sdk.installedVersion}
                      {sdk.hasUpdate ? ` → ${sdk.npmLatestVersion}` : ''}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {showWatchReport && watchState?.entries && (
            <div className="space-y-2 pt-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {([
                    ['all', `Tous (${watchState.entries.length})`],
                    ['alerts', `Alertes / MAJ (${watchState.alerts.length})`],
                    ['unreachable', `Injoignables (${watchState.unreachableCount})`],
                    ['ok', `Conformes (${watchState.baselineInitializedCount + watchState.verifiedUnchangedCount})`],
                  ] as const).map(([k, lbl]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setWatchFilter(k)}
                      className={`px-2.5 py-1 rounded text-[11px] font-semibold border cursor-pointer ${
                        watchFilter === k ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-300'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={watchSearch}
                  onChange={(e) => setWatchSearch(e.target.value)}
                  placeholder="Filtrer module / URL API..."
                  className="px-2.5 py-1 border border-slate-300 rounded text-xs w-56"
                />
              </div>

              <div className="max-h-72 overflow-y-auto border border-slate-200 rounded">
                <table className="w-full text-[11px]">
                  <thead className="bg-slate-50 border-b border-slate-300 text-slate-600 sticky top-0">
                    <tr>
                      <th className="text-left px-2.5 py-1.5">Module</th>
                      <th className="text-left px-2.5 py-1.5">État</th>
                      <th className="text-left px-2.5 py-1.5">HTTP / API</th>
                      <th className="text-left px-2.5 py-1.5">Constat réel</th>
                      <th className="text-right px-2.5 py-1.5">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-300">
                    {watchState.entries
                      .filter((entry) => {
                        if (watchFilter === 'alerts') return entry.updateAlertPending || entry.status === 'api_deprecation_warning';
                        if (watchFilter === 'unreachable') return entry.status === 'unreachable';
                        if (watchFilter === 'ok') return entry.status === 'baseline_initialized' || entry.status === 'verified_unchanged';
                        return true;
                      })
                      .filter((entry) => {
                        const q = watchSearch.trim().toLowerCase();
                        return !q || entry.name.toLowerCase().includes(q) || entry.code.toLowerCase().includes(q) || entry.probeUrl.toLowerCase().includes(q);
                      })
                      .slice(0, 150)
                      .map((entry) => (
                        <tr key={entry.code} className="hover:bg-slate-50">
                          <td className="px-2.5 py-1.5">
                            <div className="font-semibold text-slate-900">{entry.name}</div>
                            <div className="text-[10px] text-slate-400 font-mono">
                              {entry.isEnabled ? 'Actif' : entry.isInstalled ? 'Désactivé' : 'Inactif'} · v{entry.installedVersion}
                            </div>
                          </td>
                          <td className="px-2.5 py-1.5">
                            <span
                              className={`px-1.5 py-0.5 rounded font-semibold ${
                                entry.status === 'api_deprecation_warning'
                                  ? 'bg-red-100 text-red-800'
                                  : entry.status === 'update_detected'
                                    ? 'bg-amber-100 text-amber-800'
                                    : entry.status === 'unreachable'
                                      ? 'bg-rose-50 text-rose-700'
                                      : 'bg-emerald-50 text-emerald-700'
                              }`}
                            >
                              {entry.status === 'api_deprecation_warning'
                                ? 'Dépréciation API'
                                : entry.status === 'update_detected'
                                  ? 'MAJ / Évolution'
                                  : entry.status === 'unreachable'
                                    ? 'Injoignable'
                                    : entry.status === 'verified_unchanged'
                                      ? 'Vérifié conforme'
                                      : entry.status === 'baseline_initialized'
                                        ? 'Réf. enregistrée'
                                        : 'Local'}
                            </span>
                          </td>
                          <td className="px-2.5 py-1.5 font-mono text-slate-600">
                            {entry.httpStatus ? `HTTP ${entry.httpStatus}` : '—'}
                            {entry.apiVersionHeader ? ` · ${entry.apiVersionHeader}` : ''}
                          </td>
                          <td className="px-2.5 py-1.5 text-slate-600 max-w-sm truncate" title={entry.changeSummary}>
                            {entry.changeSummary}
                          </td>
                          <td className="px-2.5 py-1.5 text-right">
                            {entry.updateAlertPending ? (
                              <button
                                type="button"
                                disabled={busyCode === entry.code}
                                onClick={() => handleAckUpdate(entry.code)}
                                className="px-2 py-0.5 rounded bg-amber-600 text-white font-semibold hover:bg-amber-700 cursor-pointer"
                              >
                                Acquitter
                              </button>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Barre de filtres par STATUT (À installer / Installés / Actifs / Désactivés / Mises à jour dispo) */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 mr-1">Statut :</span>
        {([
          ['all', `Tous (${data.modules.length})`],
          ['to_install', `À installer (${toInstallCount})`],
          ['installed', `Installés (${installedCount})`],
          ['enabled', `Actifs (${enabledCount})`],
          ['disabled', `Désactivés (${disabledCount})`],
          ['updates', `Mises à jour dispo (${updatesCount})`],
        ] as [StatusFilterKey, string][]).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setStatusFilter(key)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
              statusFilter === key
                ? key === 'updates'
                  ? 'bg-amber-600 text-white border-amber-600'
                  : 'bg-slate-900 text-white border-slate-900'
                : key === 'updates' && updatesCount > 0
                  ? 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Filtres catégories organisés par pôles métier */}
      <div className="flex flex-wrap items-center gap-1.5 bg-slate-200/70 p-1.5 rounded-lg">
        {([
          ['all', `Tout (${data.modules.length})`],
          ['marketing', `Google Ads & Acquisition (${data.modules.filter((m) => m.category === 'marketing').length})`],
          ['shipping', `Logistique & Transport (${data.modules.filter((m) => m.category === 'shipping').length})`],
          ['warehouse_stock', `Stock & Entrepôt (${data.modules.filter((m) => m.category === 'warehouse_stock').length})`],
          ['supplier_connector', `Fournisseurs & DS (${data.modules.filter((m) => m.category === 'supplier_connector').length})`],
          ['perfume_eu', `Parfumerie Authentique UE (${perfumeEuCount})`],
          ['marketplace_connector', `Marketplaces Pro (${data.modules.filter((m) => m.category === 'marketplace_connector').length})`],
          ['pricing_margin', `Prix, Marges & Promos (${data.modules.filter((m) => m.category === 'pricing_margin').length})`],
          ['catalog_content', `Catalogue & Conformité (${data.modules.filter((m) => m.category === 'catalog_content').length})`],
          ['conversion_ux', `Conversion & Boutique (${data.modules.filter((m) => m.category === 'conversion_ux').length})`],
          ['sav_returns', `SAV, Retours & Garanties (${data.modules.filter((m) => m.category === 'sav_returns').length})`],
          ['seo', `SEO & Contenu (${data.modules.filter((m) => m.category === 'seo').length})`],
          ['accounting', `Finance, Compta & TVA (${data.modules.filter((m) => m.category === 'accounting').length})`],
          ['security_b2b', `Sécurité, B2B & Équipe (${data.modules.filter((m) => m.category === 'security_b2b').length})`],
          ['all_payments', `Paiements (${paymentCount})`],
          ['reviews', `Évaluations (${data.modules.filter((m) => m.category === 'reviews').length})`],
          ['ean', `Codes EAN-13 (${data.modules.filter((m) => m.category === 'ean').length})`],
          ['video_ai', `Vidéos IA (${data.modules.filter((m) => m.category === 'video_ai').length})`],
          ['analytics', `Statistiques (${data.modules.filter((m) => m.category === 'analytics').length})`],
        ] as [CategoryFilterKey, string][]).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilterCat(key)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              filterCat === key ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Grille des modules */}
      {filteredModules.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg p-10 text-center space-y-2">
          <CheckCircle2 className="w-8 h-8 text-slate-300 mx-auto" />
          <div className="text-sm font-semibold text-slate-700">Aucun module ne correspond à ces filtres.</div>
          <button
            type="button"
            onClick={() => {
              setFilterCat('all');
              setStatusFilter('all');
              setSearch('');
            }}
            className="px-3 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md cursor-pointer"
          >
            Réinitialiser les filtres
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredModules.map((mod) => {
            const watchEntry = watchEntryByCode.get(mod.code);
            const hasUpdate = mod.version !== mod.latestVersion || Boolean(watchEntry?.updateAlertPending);
            const isBusy = busyCode === mod.code;
            const isPayment = mod.category.startsWith('payment_');
            const warehouseInfo = getSupplierWarehouseInfo(mod);
            return (
              <div
                key={mod.code}
                className={`bg-white border rounded-lg p-5 flex flex-col justify-between gap-4 transition-colors ${
                  mod.isEnabled
                    ? 'border-emerald-300'
                    : hasUpdate
                      ? 'border-amber-300'
                      : 'border-slate-200'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      {renderModuleLogo(mod)}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h3 className="text-sm font-bold text-slate-900">{mod.name}</h3>
                          {hasUpdate && (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-200">
                              v{mod.version} → v{mod.latestVersion}
                            </span>
                          )}
                          {watchEntry?.status === 'api_deprecation_warning' && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-red-100 text-red-800 border border-red-200">
                              <AlertTriangle className="w-3 h-3" />
                              Dépréciation API détectée
                            </span>
                          )}
                        </div>
                        {warehouseInfo && (
                          <div className="mt-1.5 flex flex-col gap-1">
                            {warehouseInfo.hasEu && (
                              <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold text-blue-900">
                                <EuFlagIcon />
                                <span>Dispose d’entrepôt Européen</span>
                                {warehouseInfo.euCountries.length > 0 && (
                                  <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200">
                                    {warehouseInfo.euCountries.join(', ')}
                                  </span>
                                )}
                              </div>
                            )}
                            {warehouseInfo.hasUk && (
                              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-indigo-900">
                                <UkFlagIcon />
                                <span>Dispose d’entrepôt UK</span>
                              </div>
                            )}
                            {warehouseInfo.hasChina && (
                              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-red-900">
                                <ChinaFlagIcon />
                                <span>Dispose d’entrepôt Chinois</span>
                              </div>
                            )}
                          </div>
                        )}
                        <div className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-1.5">
                          <span>{CATEGORY_LABELS[mod.category] || mod.category}</span>
                          <span>·</span>
                          <span className="font-mono">v{mod.version}</span>
                          <span>·</span>
                          <span>{mod.author}</span>
                        </div>
                      </div>
                    </div>

                    <span
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded whitespace-nowrap shrink-0 ${
                        !mod.isInstalled
                          ? 'bg-slate-100 text-slate-600 border border-slate-200'
                          : mod.isEnabled
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-slate-100 text-slate-600 border border-slate-200'
                      }`}
                    >
                      {!mod.isInstalled ? 'À installer' : mod.isEnabled ? 'Actif' : 'Désactivé'}
                    </span>
                  </div>

                  {/* Badge Sécurité & Notes de mise à jour */}
                  {(mod.securityBadge || hasUpdate) && (
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      {mod.securityBadge && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200/80">
                          <ShieldCheck className="w-3 h-3" />
                          <span>{mod.securityBadge}</span>
                        </span>
                      )}
                      {hasUpdate && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded bg-amber-50 text-amber-900 border border-amber-200">
                          <Sparkles className="w-3 h-3 text-amber-600" />
                          <span>Nouvelle version v{mod.latestVersion} recommandée</span>
                        </span>
                      )}
                    </div>
                  )}

                  {mod.changelog && (
                    <div
                      className={`mt-2.5 px-3 py-2 rounded text-[11px] border ${
                        hasUpdate
                          ? 'bg-amber-50/70 border-amber-200 text-amber-950'
                          : 'bg-slate-50 border-slate-200/80 text-slate-600'
                      }`}
                    >
                      <span className="font-semibold">
                        {hasUpdate ? `Nouveautés v${mod.latestVersion} : ` : `Dernière révision (v${mod.latestVersion}) : `}
                      </span>
                      <span>{mod.changelog}</span>
                    </div>
                  )}

                  <p className="text-xs text-slate-700 mt-3 leading-relaxed">
                    {mod.providerSummary || mod.description}
                  </p>

                  {mod.websiteUrl && /^https?:\/\//i.test(mod.websiteUrl) && (
                    <div className="mt-2">
                      <a
                        href={mod.websiteUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 hover:text-blue-900 hover:underline"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Accéder au site officiel ({(() => { try { return new URL(mod.websiteUrl).hostname.replace(/^www\./, ''); } catch { return mod.name; } })()})</span>
                      </a>
                    </div>
                  )}

                  {mod.category === 'shipping' && (
                    <div className="mt-2 px-2.5 py-1.5 bg-sky-50 border border-sky-200/80 rounded text-[11px] text-sky-900">
                      L’activation synchronise automatiquement ce transporteur dans <strong>Expédition & Transporteurs</strong> (disponible pour la boutique et le matching fournisseurs).
                    </div>
                  )}

                  {isPayment && mod.config?.customerInfoText && (
                    <div className="mt-2.5 p-2.5 bg-amber-50/70 border border-amber-200/80 rounded text-[11px] text-amber-950">
                      <span className="font-semibold">Texte client configuré : </span>
                      <span className="line-clamp-2">{String(mod.config.customerInfoText)}</span>
                    </div>
                  )}

                  <div className="mt-3 text-[11px] text-slate-500">
                    {mod.capabilities.map((c) => CAPABILITY_LABELS[c] || c).join(' · ')}
                  </div>
                  {mod.isInstalled && (
                    <div className="mt-2 text-[11px] text-slate-600">
                      <span className="font-semibold text-slate-700">Affichage admin : </span>
                      <span>{getPlacementSummary(mod, data.company?.adminUiConfig)}</span>
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[11px] text-slate-400 font-mono">
                    {mod.lastSyncAt
                      ? `Dernier test : ${new Date(mod.lastSyncAt).toLocaleTimeString('fr-FR')}`
                      : watchEntry?.lastCheckedAt
                        ? `Veille API : ${watchEntry.httpStatus ? `HTTP ${watchEntry.httpStatus}` : 'vérifiée'} (${new Date(watchEntry.lastCheckedAt).toLocaleDateString('fr-FR')})`
                        : isPayment
                          ? 'Prêt à paramétrer'
                          : 'Prêt à synchroniser'}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {watchEntry?.updateAlertPending && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleAckUpdate(mod.code)}
                        className="px-2 py-1 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 text-[11px] font-semibold rounded cursor-pointer"
                      >
                        Acquitter alerte
                      </button>
                    )}
                    {!mod.isInstalled ? (
                      <>
                        {hasUpdate && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleUpgrade(mod.code)}
                            className="px-2.5 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-medium rounded-md flex items-center gap-1 cursor-pointer"
                            title="Mettre à niveau la version avant installation"
                          >
                            <ArrowUpCircle className="w-3.5 h-3.5" />
                            <span>MAJ v{mod.latestVersion}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleInstall(mod.code)}
                          className="px-3 py-1.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-md flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Installer {hasUpdate ? `v${mod.latestVersion}` : ''}</span>
                        </button>
                      </>
                    ) : (
                      <>
                        {hasUpdate && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleUpgrade(mod.code)}
                            className="px-2.5 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-semibold rounded-md flex items-center gap-1 cursor-pointer"
                          >
                            <ArrowUpCircle className="w-3.5 h-3.5" />
                            <span>Mettre à jour v{mod.latestVersion}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleRunAction(mod.code, 'sync_test')}
                          className="px-2.5 py-1.5 border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-medium rounded-md flex items-center gap-1 cursor-pointer"
                          title="Exécuter une vérification test"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>Tester</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openConfig(mod)}
                          className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium rounded-md flex items-center gap-1 cursor-pointer"
                        >
                          <Settings className="w-3.5 h-3.5" />
                          <span>Configurer</span>
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleToggle(mod)}
                          className={`px-2.5 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1 cursor-pointer border ${
                            mod.isEnabled
                              ? 'bg-red-50 border-red-200 text-red-700 hover:bg-red-100'
                              : 'bg-emerald-600 border-emerald-600 text-white hover:bg-emerald-700'
                          }`}
                        >
                          <Power className="w-3.5 h-3.5" />
                          <span>{mod.isEnabled ? 'Désactiver' : 'Activer'}</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Journal des modules */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900">Journal d’activité des modules & passerelles</h3>
          <LogPeriodPurgeBar
            section="module_logs"
            sectionLabel="Journaux des modules"
            onPurged={onRefresh}
            onToast={onToast}
            compact
          />
        </div>
        <div className="divide-y divide-slate-100 text-xs max-h-64 overflow-y-auto">
          {data.moduleLogs.length === 0 ? (
            <div className="p-6 text-center text-slate-500">Aucun événement enregistré.</div>
          ) : (
            data.moduleLogs.map((log) => (
              <div key={log.id} className="px-5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="font-mono font-semibold text-slate-700">{log.moduleCode}</span>
                  <span className="text-slate-400">·</span>
                  <span className="text-slate-700">{log.message}</span>
                </div>
                <span className="font-mono text-slate-400">
                  {new Date(log.createdAt).toLocaleString('fr-FR')}
                </span>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Modale de configuration dynamique du module */}
      {configuring && (() => {
        const hasDedicatedConfigPanel = [
          'mypos_payment',
          'site_security_shield',
        ].includes(configuring.code);

        const isSandboxMode =
          configDraft.environment === 'sandbox' ||
          configDraft.mode === 'sandbox' ||
          Boolean(configDraft.sandboxMode);

        const setUniversalSandboxMode = (sandbox: boolean) => {
          setConfigDraft((prev) => ({
            ...prev,
            environment: sandbox ? 'sandbox' : 'production',
            sandboxMode: sandbox,
            ...(prev.mode !== undefined || configuring.code === 'mypos_payment'
              ? { mode: sandbox ? 'sandbox' : 'live' }
              : {}),
          }));
        };

        return (
          <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
            <div className={`bg-white rounded-lg border border-slate-200 ${hasDedicatedConfigPanel ? 'max-w-4xl' : 'max-w-2xl'} w-full max-h-[92vh] overflow-y-auto p-6 space-y-5`}>
              <div className="flex items-start justify-between border-b border-slate-200 pb-3 gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  {renderModuleLogo(configuring)}
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-slate-900 truncate">
                      Module : {configuring.name}{' '}
                      <span className="font-mono text-xs font-normal text-slate-500">v{configuring.version}</span>{' '}
                      <span className="text-slate-400">·</span>{' '}
                      <span className={`text-xs font-semibold ${configuring.isEnabled ? 'text-emerald-700' : 'text-slate-500'}`}>
                        {configuring.isEnabled ? 'Module actif' : 'Module en pause'}
                      </span>
                    </h3>
                    {configuring.webhookUrl && (
                      <p className="text-[11px] text-slate-500 font-mono truncate">
                        Webhook : {configuring.webhookUrl}
                      </p>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setConfiguring(null);
                    setPlacementDraft(null);
                  }}
                  className="text-slate-400 hover:text-slate-800 cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Panneau complet dédié (ex: myPOS Checkout SID/Wallet/Package Base64/RSA, WAF, Sauvegarde, FTP, GitHub...) */}
              {configuring.code === 'mypos_payment' && (
                <MyPosPaymentPanel onToast={onToast} onRefresh={onRefresh} canWrite={true} />
              )}
              {configuring.code === 'site_security_shield' && (
                <SiteSecurityShieldPanel onToast={onToast} onRefresh={onRefresh} canWrite={true} />
              )}

              <form onSubmit={handleSaveConfig} className="space-y-4">
                {placementDraft && (
                  <ModulePlacementEditor
                    module={configuring}
                    placement={placementDraft}
                    adminUiConfig={data.company?.adminUiConfig}
                    onChange={setPlacementDraft}
                  />
                )}

                {!hasDedicatedConfigPanel && (
                  <>
                    {/* Sélecteur universel 1-clic Mode Test (Sandbox fictif) / Production réelle */}
                    <div
                      className={`p-3 rounded-lg border flex flex-wrap items-center justify-between gap-2.5 text-xs ${
                        isSandboxMode
                          ? 'bg-amber-50 border-amber-300 text-amber-950'
                          : 'bg-emerald-50 border-emerald-200 text-emerald-950'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-bold">
                          {isSandboxMode
                            ? 'Mode Test / Sandbox (fictif activé)'
                            : 'Mode Production (Environnement réel)'}
                        </div>
                        <div className="text-[11px] opacity-85">
                          {isSandboxMode
                            ? 'Testez librement ce module sans impact réel ni transaction bancaire/API en production.'
                            : 'Utilise vos vrais identifiants de production enregistrés ci-dessous.'}
                        </div>
                      </div>
                      <div className="inline-flex rounded-md border border-slate-300 bg-white p-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setUniversalSandboxMode(true)}
                          className={`px-2.5 py-1 text-[11px] font-semibold rounded cursor-pointer transition ${
                            isSandboxMode ? 'bg-amber-500 text-white' : 'text-slate-600 hover:bg-slate-100'
                          }`}
                        >
                          Mode Test (Sandbox)
                        </button>
                        <button
                          type="button"
                          onClick={() => setUniversalSandboxMode(false)}
                          className={`px-2.5 py-1 text-[11px] font-semibold rounded cursor-pointer transition ${
                            !isSandboxMode ? 'bg-emerald-600 text-white' : 'text-slate-600 hover:bg-slate-100'
                          }`}
                        >
                          Production (Réel)
                        </button>
                      </div>
                    </div>

                    <div className="space-y-3.5">
                      {configuring.configSchema.length > 0 && (
                        <h4 className="text-xs font-bold text-slate-900 pt-1">
                          Identifiants & paramètres techniques du module
                        </h4>
                      )}
                      {configuring.configSchema.map((field) => (
                        <div key={field.key}>
                          {field.type === 'boolean' ? (
                            <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={Boolean(configDraft[field.key])}
                                onChange={(e) => setConfigDraft({ ...configDraft, [field.key]: e.target.checked })}
                              />
                              <span>{field.label}</span>
                            </label>
                          ) : field.type === 'select' ? (
                            <div>
                              <label className="block text-xs font-medium text-slate-700 mb-1">{field.label}</label>
                              <select
                                value={String(configDraft[field.key] ?? field.defaultValue ?? '')}
                                onChange={(e) => setConfigDraft({ ...configDraft, [field.key]: e.target.value })}
                                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                              >
                                {(field.options || []).map((opt) => (
                                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                                ))}
                              </select>
                            </div>
                          ) : field.type === 'textarea' ? (
                            <div>
                              <label className="block text-xs font-medium text-slate-700 mb-1">{field.label}</label>
                              <textarea
                                rows={4}
                                value={String(configDraft[field.key] ?? '')}
                                placeholder={field.placeholder}
                                onChange={(e) => setConfigDraft({ ...configDraft, [field.key]: e.target.value })}
                                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono"
                              />
                            </div>
                          ) : (
                            <div>
                              <label className="block text-xs font-medium text-slate-700 mb-1">{field.label}</label>
                              <input
                                type={field.type === 'password' ? 'password' : field.type === 'number' ? 'number' : 'text'}
                                value={String(configDraft[field.key] ?? '')}
                                placeholder={field.placeholder}
                                onChange={(e) =>
                                  setConfigDraft({
                                    ...configDraft,
                                    [field.key]: field.type === 'number' ? Number(e.target.value) : e.target.value,
                                  })
                                }
                                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono"
                              />
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={() => handleRunAction(configuring.code, 'test_connection')}
                    className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-medium rounded-md flex items-center gap-1.5 cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>Tester la configuration</span>
                  </button>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setConfiguring(null);
                        setPlacementDraft(null);
                      }}
                      className="px-3.5 py-2 border border-slate-300 text-xs font-medium rounded-md cursor-pointer"
                    >
                      Fermer
                    </button>
                    <button type="submit" className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-md flex items-center gap-1.5 cursor-pointer">
                      <Save className="w-3.5 h-3.5" />
                      <span>{hasDedicatedConfigPanel ? 'Enregistrer l’emplacement' : 'Enregistrer'}</span>
                    </button>
                  </div>
                </div>
              </form>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
