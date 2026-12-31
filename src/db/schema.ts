import {
  pgTable,
  serial,
  text,
  integer,
  boolean,
  doublePrecision,
  timestamp,
  jsonb,
  index,
} from 'drizzle-orm/pg-core';
import { relations } from 'drizzle-orm';
import {
  DEFAULT_PRODUCT_REQUIRED_FIELDS_CONFIG,
  type ProductRequiredFieldsConfig,
} from '../lib/productRequiredFields.ts';

export interface ProductTranslation {
  name: string;
  shortDescription: string;
  description: string;
  metaTitle: string;
  metaDescription: string;
  slug: string;
}

export interface CategoryTranslation {
  name: string;
  description: string;
  metaTitle: string;
  metaDescription: string;
  slug: string;
}

export interface OrderAddress {
  firstName: string;
  lastName: string;
  company?: string;
  address1: string;
  address2?: string;
  postalCode: string;
  city: string;
  countryIso: string;
  phone?: string;
}

export interface ModulePermission {
  read: boolean;
  write: boolean;
  delete: boolean;
}

export type EmployeePermissions = Record<string, ModulePermission>;

export interface OrderLayoutBlock {
  key: string;
  label: string;
  zone: 'top' | 'left' | 'right' | 'bottom';
  order: number;
  visible: boolean;
}

export interface SupplierWarehouseStock {
  countryCode: string; // FR, DE, CN, ES, PL, US
  label: string;
  stock: number;
  leadTimeDays: number;
}

export interface SupplierPurchaseOrderItem {
  orderItemId: number;
  productId: number | null;
  variantId: number | null;
  sku: string;
  supplierSku: string;
  productName: string;
  variantLabel: string;
  quantity: number;
  unitPurchaseHt: number;
  unitSaleHt: number;
  subtotalPurchaseHt: number;
  supplierProductUrl?: string;
}

export interface SupplierTrackingEntry {
  id: string;
  trackingNumber: string;
  carrierName: string;
  trackingUrl: string;
  parcelLabel?: string;
  addedAt: string;
  source: 'api' | 'manual';
}

export interface RioIossConfig {
  rioNumber: string;
  eoriNumber: string;
  iossEnabled: boolean;
  autoIncludeOnChinaOrders: boolean;
  thresholdEur: number;
  customsNotes: string;
}

export interface ProductCarrierOverride {
  carrierId: number;
  customPriceHt?: number | null;
  freeShipping?: boolean;
  enabled?: boolean;
}

export interface StatusAttachment {
  id: string;
  nameByLang: Record<string, string>;
  fileDataUrl: string;
  sourceImages?: string[];
  expirationDays: number;
  expirationDate?: string | null;
}

export interface ManualSection {
  heading: string;
  body: string;
  schematicSteps?: string[];
}

export interface ManualLangContent {
  title: string;
  summary: string;
  sections: ManualSection[];
}

export interface OrderPaymentDetails {
  methodCode?: string;
  methodName?: string;
  category?: string;
  providerCategory?: string;
  status?: string;
  transactionId?: string;
  installments?: number;
  providerUrl?: string;
  partnerRedirectUrl?: string;
  customerInfoText?: string;
  paidAt?: string;
  ipAddress?: string;
  countryCode?: string;
  countryName?: string;
  region?: string;
  city?: string;
  postalCode?: string;
  timezone?: string;
  isp?: string;
  isProxyOrVpn?: boolean;
  riskScore?: number;
  riskLevel?: 'faible' | 'modere' | 'eleve';
  riskFactors?: (string | { label: string; points: number; severity: 'ok' | 'warn' | 'danger' })[];
}

export interface AdminMenuItemConfig {
  id: string;
  label: string;
  group: string;
  order: number;
  visible: boolean;
  allowedRoles?: string[]; // empty/undefined = all roles
  showInTopBar?: boolean;
}

export interface ProductSupplierDoc {
  id: string;
  title: string;
  docType: 'rohs' | 'manual' | 'certificate' | 'datasheet';
  langIso?: string;
  url?: string;
  contentText?: string;
  isActive: boolean;
  sourceSupplier?: string;
  createdAt?: string;
}

export interface AdminUiConfig {
  sidebarBg?: string;
  sidebarText?: string;
  sidebarActiveBg?: string;
  headerBg?: string;
  primaryBtnBg?: string;
  primaryBtnText?: string;
  fontSize?: 'sm' | 'md' | 'lg';
  compactMode?: boolean;
  menuSections?: any[];
  menuItems?: any[];
  topLinks?: { id: string; label: string; target: string; visible: boolean }[];
  listColumnsConfig?: Record<string, any>;
  currencyRateRefreshInterval?: 'manual' | '6h' | '12h' | '24h' | 'weekly';
  currencyLastSyncedAt?: string;
}

export interface CustomerBillingAddress {
  firstName: string;
  lastName: string;
  company?: string;
  phone?: string;
  address: string;
  postalCode: string;
  city: string;
  countryIso: string;
}

export interface CustomerBankRib {
  id: string;
  label: string;
  accountHolder: string;
  bankName: string;
  iban: string;
  bic: string;
  isDefault?: boolean;
  createdAt?: string;
}

export type RefundMode = 'none' | 'virement_rib' | 'cheque' | 'cb' | 'paypal' | 'avoir' | 'especes' | 'autre';

export interface MarketplaceStockEntry {
  marketplaceCode: string;
  quantity: number;
  warehouseLabel?: string;
  sku?: string;
  updatedAt?: string;
}

export interface MarketplaceStockConfig {
  enabled: boolean;
  autoDeductOnMarketplaceOrder: boolean;
  fallbackSourceWhenZero: 'internal' | 'supplier_virtual' | 'alert_only';
  lowStockAlertThreshold: number;
  matchByFamily: boolean;
  autoRestoreOnCancelOrRefund: boolean;
}

export type ProductTikTokChannel = 'both' | 'shop_only' | 'live_auction_only' | 'disabled';

export interface ProductTikTokAuctionMeta {
  startPriceTtc?: number | null;
  reservePriceTtc?: number | null;
  bidStepEur?: number | null;
  referenceLinks?: Array<{ label: string; url: string }>;
  liveNotes?: string;
}

export interface OrderPrivateAttachment {
  id: string;
  kind: 'file' | 'link';
  name: string;
  url?: string;
  fileDataUrl?: string;
  mimeType?: string;
  sizeBytes?: number;
  uploadedBy: string;
  createdAt: string;
}

export interface OrderRefundDetails {
  refundMode?: RefundMode;
  customerId?: number | null;
  customerName?: string;
  ribId?: string;
  ribLabel?: string;
  accountHolder?: string;
  bankName?: string;
  iban?: string;
  bic?: string;
  chequeBank?: string;
  chequeNumber?: string;
  chequeDate?: string;
  chequePayee?: string;
  transactionRef?: string;
  amount: number;
  reference?: string;
  notes?: string;
  refundedAt: string;
  refundedBy: string;
}

export interface CustomerAuthConfig {
  requirePasswordOnStorefront: boolean;
  allowGuestCheckout: boolean;
  allowSelfRegistration: boolean;
  sendWelcomeEmailWithPassword: boolean;
  minPasswordLength: number;
  emailVerificationMode?: 'non_blocking' | 'otp_blocking' | 'link_blocking';
  requireEmailConfirmationField?: boolean;
  enableEmailTypoSuggestions?: boolean;
  showPasswordVisibilityToggle?: boolean;
  verificationCodeExpiryMinutes?: number;
  verificationRedirectTarget?: 'cart' | 'account';
  verificationEmailSubject?: string;
  verificationEmailBody?: string;
  verificationEmailButtonLabel?: string;
}

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name').default(''),
  role: text('role').notNull().default('admin'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const employees = pgTable('employees', {
  id: serial('id').primaryKey(),
  firstName: text('first_name').notNull(),
  lastName: text('last_name').notNull(),
  email: text('email').notNull().unique(),
  roleName: text('role_name').notNull().default('Gestionnaire Catalogue'),
  isSuperAdmin: boolean('is_super_admin').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
  permissions: jsonb('permissions').$type<EmployeePermissions>().notNull().default({}),
  requireLoginCredentials: boolean('require_login_credentials').notNull().default(true),
  sessionTimeoutMinutes: integer('session_timeout_minutes').notNull().default(480),
  passwordHash: text('password_hash').notNull().default(''),
  hiddenMenus: jsonb('hidden_menus').$type<string[]>().notNull().default([]),
  allowAllModules: boolean('allow_all_modules').notNull().default(true),
  allowedModuleCodes: jsonb('allowed_module_codes').$type<string[]>().notNull().default([]),
  twoFactorMode: text('two_factor_mode').notNull().default('inherit'), // inherit | required | optional | disabled
  totpEnabled: boolean('totp_enabled').notNull().default(false),
  totpSecretEnc: text('totp_secret_enc').notNull().default(''),
  totpRecoveryHashes: jsonb('totp_recovery_hashes').$type<string[]>().notNull().default([]),
  allowedIps: text('allowed_ips').notNull().default(''),
  allowedHours: jsonb('allowed_hours')
    .$type<{ enabled: boolean; start: string; end: string; weekdaysOnly?: boolean }>()
    .notNull()
    .default({ enabled: false, start: '07:00', end: '21:00', weekdaysOnly: false }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const employeeSessions = pgTable('employee_sessions', {
  id: serial('id').primaryKey(),
  jti: text('jti').notNull().unique(),
  employeeId: integer('employee_id').references(() => employees.id, { onDelete: 'cascade' }),
  employeeEmail: text('employee_email').notNull(),
  employeeName: text('employee_name').notNull().default(''),
  roleName: text('role_name').notNull().default(''),
  authMode: text('auth_mode').notNull().default('native_admin'), // native_admin | employee_lock | firebase
  ipAddress: text('ip_address').notNull().default(''),
  userAgent: text('user_agent').notNull().default(''),
  deviceLabel: text('device_label').notNull().default(''),
  twoFactorVerified: boolean('two_factor_verified').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  lastSeenAt: timestamp('last_seen_at').defaultNow().notNull(),
  expiresAt: timestamp('expires_at').notNull(),
  revokedAt: timestamp('revoked_at'),
  revokedBy: text('revoked_by').notNull().default(''),
}, (t) => [
  index('idx_emp_sessions_emp').on(t.employeeId, t.revokedAt),
  index('idx_emp_sessions_expires').on(t.expiresAt),
]);

export const employeeLogs = pgTable('employee_logs', {
  id: serial('id').primaryKey(),
  employeeEmail: text('employee_email').notNull(),
  employeeName: text('employee_name').notNull().default('Administrateur'),
  roleName: text('role_name').notNull().default('Super Admin'),
  action: text('action').notNull(), // create | update | delete | toggle | login | import | purge
  resource: text('resource').notNull(),
  details: text('details').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const languages = pgTable('languages', {
  id: serial('id').primaryKey(),
  isoCode: text('iso_code').notNull().unique(),
  name: text('name').notNull(),
  nativeName: text('native_name').notNull(),
  isDefault: boolean('is_default').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
});

export const countries = pgTable('countries', {
  id: serial('id').primaryKey(),
  isoCode: text('iso_code').notNull().unique(),
  name: text('name').notNull(),
  zoneId: integer('zone_id'),
  shippingAllowed: boolean('shipping_allowed').notNull().default(true),
  isActive: boolean('is_active').notNull().default(true),
});

export const companySettings = pgTable('company_settings', {
  id: serial('id').primaryKey(),
  companyName: text('company_name').notNull().default('Ma Boutique Dropshipping SAS'),
  tradeName: text('trade_name').notNull().default('Logiciel e-commerce dropshipping'),
  siret: text('siret').notNull().default('894 210 547 00024'),
  vatNumber: text('vat_number').notNull().default('FR52894210547'),
  address: text('address').notNull().default('42 Avenue de la République'),
  postalCode: text('postal_code').notNull().default('75011'),
  city: text('city').notNull().default('Paris'),
  countryIso: text('country_iso').notNull().default('FR'),
  email: text('email').notNull().default('contact@boutique-pro.fr'),
  phone: text('phone').notNull().default('+33 1 84 60 12 90'),
  website: text('website').notNull().default('https://boutique-pro.fr'),
  currency: text('currency').notNull().default('EUR'),
  timezone: text('timezone').notNull().default('Europe/Paris'),
  logoUrl: text('logo_url').notNull().default(''),
  storefrontLogoUrl: text('storefront_logo_url').notNull().default(''),
  faviconUrl: text('favicon_url').notNull().default(''),
  prepDelayMin: integer('prep_delay_min').notNull().default(1),
  prepDelayMax: integer('prep_delay_max').notNull().default(2),
  prepDelayUnit: text('prep_delay_unit').notNull().default('jours ouvrés'),
  prepDelayLogoUrl: text('prep_delay_logo_url').notNull().default(''),
  showPrepLogo: boolean('show_prep_logo').notNull().default(false),
  showPrepOnProduct: boolean('show_prep_on_product').notNull().default(true),
  showPrepOnCart: boolean('show_prep_on_cart').notNull().default(true),
  orderLayoutConfig: jsonb('order_layout_config').$type<OrderLayoutBlock[]>().notNull().default([]),
  logRetentionDays: integer('log_retention_days').notNull().default(90),
  autoPurgeLogs: boolean('auto_purge_logs').notNull().default(false),
  workspaceModulesConfig: jsonb('workspace_modules_config').$type<Record<string, any>>().notNull().default({}),
  rgpdSettings: jsonb('rgpd_settings').$type<Record<string, any>>().notNull().default({}),
  storefrontConfig: jsonb('storefront_config').$type<Record<string, any>>().notNull().default({}),
  contactConfig: jsonb('contact_config').$type<Record<string, any>>().notNull().default({}),
  brandLogoConfig: jsonb('brand_logo_config').$type<{ widthPx: number; heightPx: number; fitMode: 'contain' | 'cover' }>().notNull().default({ widthPx: 96, heightPx: 96, fitMode: 'contain' }),
  adminUiConfig: jsonb('admin_ui_config').$type<AdminUiConfig>().notNull().default({}),
  customerAuthConfig: jsonb('customer_auth_config').$type<CustomerAuthConfig>().notNull().default({
    requirePasswordOnStorefront: true,
    allowGuestCheckout: true,
    allowSelfRegistration: true,
    sendWelcomeEmailWithPassword: true,
    minPasswordLength: 8,
    emailVerificationMode: 'non_blocking',
    requireEmailConfirmationField: true,
    enableEmailTypoSuggestions: true,
    showPasswordVisibilityToggle: true,
    verificationCodeExpiryMinutes: 20,
    verificationRedirectTarget: 'cart',
    verificationEmailSubject: 'Confirmez votre adresse email — {shop_name}',
    verificationEmailBody:
      'Bonjour {first_name},\n\nMerci d’avoir créé votre compte client sur {shop_name}.\n\nPour sécuriser votre compte et être certain de bien recevoir vos confirmations de commande, factures et suivis de colis, confirmez votre adresse email en cliquant sur le bouton ci-dessous ou en saisissant le code : {verification_code} (valable {expiry_minutes} minutes).\n\nVous serez automatiquement redirigé vers votre panier / espace client.\n\nÀ très vite,\nL’équipe {shop_name}',
    verificationEmailButtonLabel: 'Confirmer mon email et accéder à mon panier',
  }),
  marketplaceStockConfig: jsonb('marketplace_stock_config').$type<MarketplaceStockConfig>().notNull().default({
    enabled: true,
    autoDeductOnMarketplaceOrder: true,
    fallbackSourceWhenZero: 'internal',
    lowStockAlertThreshold: 3,
    matchByFamily: true,
    autoRestoreOnCancelOrRefund: true,
  }),
  rioIossConfig: jsonb('rio_ioss_config').$type<RioIossConfig>().notNull().default({
    rioNumber: '',
    eoriNumber: '',
    iossEnabled: true,
    autoIncludeOnChinaOrders: true,
    thresholdEur: 150,
    customsNotes: 'Déclaration import Chine (numéro RIO / IOSS) pour envois <= 150 € HT vers l’UE.',
  }),
  productRequiredFieldsConfig: jsonb('product_required_fields_config')
    .$type<ProductRequiredFieldsConfig>()
    .notNull()
    .default(DEFAULT_PRODUCT_REQUIRED_FIELDS_CONFIG),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const pdfTemplates = pgTable('pdf_templates', {
  id: serial('id').primaryKey(),
  type: text('type').notNull().unique(), // invoice | delivery_slip | credit_slip | custom_*
  name: text('name').notNull(),
  prefix: text('prefix').notNull(),
  nextNumber: integer('next_number').notNull().default(1001),
  accentColor: text('accent_color').notNull().default('#1E40AF'),
  headerText: text('header_text').notNull().default(''),
  legalMentions: text('legal_mentions').notNull().default('TVA applicable selon l’article 256 du CGI. Pénalités de retard : 3 fois le taux légal.'),
  footerText: text('footer_text').notNull().default('Merci pour votre confiance.'),
  emailSubject: text('email_subject').notNull().default('Votre document {doc_name} ({doc_number}) — Commande {order_ref}'),
  emailBody: text('email_body').notNull().default('Bonjour {customer_name},\n\nVeuillez trouver ci-joint votre document {doc_name} ({doc_number}) relatif à votre commande {order_ref}.\n\nCordialement.'),
  isSystem: boolean('is_system').notNull().default(false),
  showLogo: boolean('show_logo').notNull().default(true),
  showVatBreakdown: boolean('show_vat_breakdown').notNull().default(true),
  themeId: text('theme_id').notNull().default('pdf_classic_paris'),
  styleConfig: jsonb('style_config').$type<Record<string, any>>().notNull().default({}),
  blocksConfig: jsonb('blocks_config').$type<any[]>().notNull().default([]),
  isActive: boolean('is_active').notNull().default(true),
});

export const taxRules = pgTable('tax_rules', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  rate: doublePrecision('rate').notNull().default(20),
  countryIso: text('country_iso').notNull().default('FR'),
  description: text('description').notNull().default(''),
  isDefault: boolean('is_default').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
});

export const shippingZones = pgTable('shipping_zones', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  countries: jsonb('countries').$type<string[]>().notNull().default([]),
  isActive: boolean('is_active').notNull().default(true),
});

export const carriers = pgTable('carriers', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  code: text('code').notNull().unique(),
  logoUrl: text('logo_url').notNull().default(''),
  delayText: text('delay_text').notNull().default('48h à 72h ouvrées'),
  trackingUrl: text('tracking_url').notNull().default(''),
  billingMode: text('billing_mode').notNull().default('weight'), // weight | price
  handlingFeeHt: doublePrecision('handling_fee_ht').notNull().default(0),
  freeShippingThreshold: doublePrecision('free_shipping_threshold').notNull().default(0),
  applyTax: boolean('apply_tax').notNull().default(true),
  taxRuleId: integer('tax_rule_id').references(() => taxRules.id),
  moduleCode: text('module_code').notNull().default(''),
  minDays: integer('min_days').notNull().default(2),
  maxDays: integer('max_days').notNull().default(4),
  isActive: boolean('is_active').notNull().default(true),
});

export const carrierRanges = pgTable('carrier_ranges', {
  id: serial('id').primaryKey(),
  carrierId: integer('carrier_id').references(() => carriers.id, { onDelete: 'cascade' }).notNull(),
  zoneId: integer('zone_id').references(() => shippingZones.id, { onDelete: 'cascade' }).notNull(),
  minVal: doublePrecision('min_val').notNull().default(0),
  maxVal: doublePrecision('max_val').notNull().default(5),
  priceHt: doublePrecision('price_ht').notNull().default(5.9),
});

export const deliveryBadges = pgTable('delivery_badges', {
  id: serial('id').primaryKey(),
  stockState: text('stock_state').notNull().unique(),
  label: text('label').notNull(),
  subLabel: text('sub_label').notNull().default(''),
  iconName: text('icon_name').notNull().default('truck'),
  logoUrl: text('logo_url').notNull().default(''),
  showLogo: boolean('show_logo').notNull().default(false),
  color: text('color').notNull().default('#16A34A'),
  minDays: integer('min_days').notNull().default(1),
  maxDays: integer('max_days').notNull().default(3),
  translations: jsonb('translations').$type<Record<string, { label: string; subLabel: string }>>().notNull().default({}),
  isActive: boolean('is_active').notNull().default(true),
});

export const orderStatuses = pgTable('order_statuses', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  color: text('color').notNull().default('#DBEAFE'),
  textColor: text('text_color').notNull().default('#1E3A8A'),
  isValid: boolean('is_valid').notNull().default(true),
  isPaid: boolean('is_paid').notNull().default(false),
  isShipped: boolean('is_shipped').notNull().default(false),
  isDelivered: boolean('is_delivered').notNull().default(false),
  allowInvoicePdf: boolean('allow_invoice_pdf').notNull().default(false),
  allowDeliveryPdf: boolean('allow_delivery_pdf').notNull().default(false),
  allowPurchaseOrderPdf: boolean('allow_purchase_order_pdf').notNull().default(true),
  allowCreditSlipPdf: boolean('allow_credit_slip_pdf').notNull().default(false),
  pdfTemplateType: text('pdf_template_type').notNull().default('none'),
  sendEmail: boolean('send_email').notNull().default(false),
  emailSubject: text('email_subject').notNull().default('Mise à jour de votre commande {order_ref}'),
  emailHtmlTemplate: text('email_html_template').notNull().default('<p>Bonjour {firstname},</p><p>Le statut de votre commande <strong>{order_ref}</strong> est désormais : {status_name}.</p>'),
  emailTextTemplate: text('email_text_template').notNull().default('Bonjour {firstname},\nLe statut de votre commande {order_ref} est désormais : {status_name}.'),
  attachProductManuals: boolean('attach_product_manuals').notNull().default(false),
  customAttachments: jsonb('custom_attachments').$type<StatusAttachment[]>().notNull().default([]),
  refundMode: text('refund_mode').notNull().default('none'),
  isActive: boolean('is_active').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
});

export const aiSettings = pgTable('ai_settings', {
  id: serial('id').primaryKey(),
  defaultModel: text('default_model').notNull().default('gemini-4-hydrogen'),
  thinkingLevel: text('thinking_level').notNull().default('LOW'),
  editorialTone: text('editorial_tone').notNull().default('Professionnel, rassurant et orienté conversion e-commerce'),
  seoSystemPrompt: text('seo_system_prompt').notNull().default('Tu es un expert SEO e-commerce PrestaShop. Rédige des titres accrocheurs, des descriptions structurées et des balises meta optimisées pour le référencement naturel.'),
  categoryMappingPrompt: text('category_mapping_prompt').notNull().default('Associe chaque produit fournisseur à la catégorie la plus pertinente de la boutique en justifiant brièvement ton choix.'),
  savSystemPrompt: text('sav_system_prompt').notNull().default('Tu es un conseiller SAV e-commerce courtois et efficace. Réponds en français de manière claire, empathique et précise en utilisant les données de la commande.'),
  translationPrompt: text('translation_prompt').notNull().default('Traduis fidèlement la fiche produit en adaptant les expressions commerciales et SEO à la langue cible.'),
  autoTranslateLangs: jsonb('auto_translate_langs').$type<string[]>().notNull().default(['en', 'de', 'es', 'it']),
  autoSeoOnImport: boolean('auto_seo_on_import').notNull().default(true),
  brandVoiceGuidelines: text('brand_voice_guidelines').notNull().default('Mettre en avant la garantie 2 ans, l’expédition suivie et les bénéfices concrets pour le client.'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const categories = pgTable('categories', {
  id: serial('id').primaryKey(),
  parentId: integer('parent_id'),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  translations: jsonb('translations').$type<Record<string, CategoryTranslation>>().notNull().default({}),
  isActive: boolean('is_active').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
});

export const brands = pgTable('brands', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  slug: text('slug').notNull().unique(),
  logoUrl: text('logo_url').notNull().default(''),
  description: text('description').notNull().default(''),
  website: text('website').notNull().default(''),
  isActive: boolean('is_active').notNull().default(true),
});

export const suppliers = pgTable('suppliers', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  code: text('code').notNull().unique(),
  type: text('type').notNull().default('dropshipping'),
  website: text('website').notNull().default(''),
  contactEmail: text('contact_email').notNull().default(''),
  contactPhone: text('contact_phone').notNull().default(''),
  currency: text('currency').notNull().default('EUR'),
  defaultLeadTimeDays: integer('default_lead_time_days').notNull().default(5),
  defaultBufferStock: integer('default_buffer_stock').notNull().default(5),
  defaultShippingCostHt: doublePrecision('default_shipping_cost_ht').notNull().default(4.5),
  moduleCode: text('module_code').notNull().default(''),
  notes: text('notes').notNull().default(''),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const marginRules = pgTable('margin_rules', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  priority: integer('priority').notNull().default(10),
  sourceType: text('source_type').notNull().default('all'), // all | dropshipping_supplier | external_site | manual
  conditionMatch: text('condition_match').notNull().default('all'), // all (ET) | any (OU)
  calcType: text('calc_type').notNull().default('percentage'), // percentage | fixed | coefficient | target_margin_rate | percentage_plus_fixed
  value: doublePrecision('value').notNull().default(45),
  extraFixedFeeHt: doublePrecision('extra_fixed_fee_ht').notNull().default(0),
  marketplaceFeePercent: doublePrecision('marketplace_fee_percent').notNull().default(0),
  minMarginAmountHt: doublePrecision('min_margin_amount_ht').notNull().default(0),
  minSalePriceTtc: doublePrecision('min_sale_price_ttc'),
  maxSalePriceTtc: doublePrecision('max_sale_price_ttc'),
  minPurchaseHt: doublePrecision('min_purchase_ht').notNull().default(0),
  maxPurchaseHt: doublePrecision('max_purchase_ht').notNull().default(99999),
  categoryId: integer('category_id').references(() => categories.id, { onDelete: 'set null' }),
  categoryOperator: text('category_operator').notNull().default('is'), // is | is_not
  subCategoryId: integer('sub_category_id').references(() => categories.id, { onDelete: 'set null' }),
  brandId: integer('brand_id').references(() => brands.id, { onDelete: 'set null' }),
  brandOperator: text('brand_operator').notNull().default('is'), // is | is_not
  supplierId: integer('supplier_id').references(() => suppliers.id, { onDelete: 'set null' }),
  supplierOperator: text('supplier_operator').notNull().default('is'), // is | is_not
  externalSiteDomain: text('external_site_domain').notNull().default(''),
  externalSiteMatchMode: text('external_site_match_mode').notNull().default('contains'), // exact | contains | not_equals
  onlyInStock: text('only_in_stock').notNull().default('any'), // any | yes | no
  hasVariantsCondition: text('has_variants_condition').notNull().default('any'), // any | yes | no
  isPackCondition: text('is_pack_condition').notNull().default('any'), // any | yes | no
  hasShippingCondition: text('has_shipping_condition').notNull().default('any'), // any | yes | no
  minShippingHt: doublePrecision('min_shipping_ht').notNull().default(0),
  minStockQty: integer('min_stock_qty'),
  maxStockQty: integer('max_stock_qty'),
  minWeightKg: doublePrecision('min_weight_kg'),
  maxWeightKg: doublePrecision('max_weight_kg'),
  keywordContains: text('keyword_contains').notNull().default(''),
  keywordExcludes: text('keyword_excludes').notNull().default(''),
  warehouseCountryIso: text('warehouse_country_iso').notNull().default(''),
  includeSupplierShipping: boolean('include_supplier_shipping').notNull().default(true),
  freeShippingByAddingCost: boolean('free_shipping_by_adding_cost').notNull().default(false),
  roundingRule: text('rounding_rule').notNull().default('0.90'),
  notes: text('notes').notNull().default(''),
  isActive: boolean('is_active').notNull().default(true),
});

export const shippingRules = pgTable('shipping_rules', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  supplierId: integer('supplier_id').references(() => suppliers.id, { onDelete: 'set null' }),
  categoryId: integer('category_id').references(() => categories.id, { onDelete: 'set null' }),
  carrierIds: jsonb('carrier_ids').$type<number[]>().notNull().default([]),
  freeShipping: boolean('free_shipping').notNull().default(false),
  additionalShippingCostHt: doublePrecision('additional_shipping_cost_ht').notNull().default(0),
  priority: integer('priority').notNull().default(10),
  notes: text('notes').notNull().default(''),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const products = pgTable('products', {
  id: serial('id').primaryKey(),
  sku: text('sku').notNull().unique(),
  ean13: text('ean13').notNull().default(''),
  manufacturerCode: text('manufacturer_code').notNull().default(''),
  supplierSku: text('supplier_sku').notNull().default(''),
  supplierEan13: text('supplier_ean13').notNull().default(''),
  supplierMpn: text('supplier_mpn').notNull().default(''),
  name: text('name').notNull(),
  slug: text('slug').notNull(),
  shortDescription: text('short_description').notNull().default(''),
  description: text('description').notNull().default(''),
  metaTitle: text('meta_title').notNull().default(''),
  metaDescription: text('meta_description').notNull().default(''),
  translations: jsonb('translations').$type<Record<string, ProductTranslation>>().notNull().default({}),
  categoryId: integer('category_id').references(() => categories.id, { onDelete: 'set null' }),
  subCategoryId: integer('sub_category_id').references(() => categories.id, { onDelete: 'set null' }),
  categoryIds: jsonb('category_ids').$type<number[]>().notNull().default([]),
  defaultCategoryId: integer('default_category_id').references(() => categories.id, { onDelete: 'set null' }),
  brandId: integer('brand_id').references(() => brands.id, { onDelete: 'set null' }),
  taxRuleId: integer('tax_rule_id').references(() => taxRules.id, { onDelete: 'set null' }),
  marginRuleId: integer('margin_rule_id').references(() => marginRules.id, { onDelete: 'set null' }),
  shippingRuleId: integer('shipping_rule_id').references(() => shippingRules.id, { onDelete: 'set null' }),
  defaultSupplierId: integer('default_supplier_id').references(() => suppliers.id, { onDelete: 'set null' }),
  selectedCarrierIds: jsonb('selected_carrier_ids').$type<number[]>().notNull().default([]),
  freeShipping: boolean('free_shipping').notNull().default(false),
  additionalShippingCostHt: doublePrecision('additional_shipping_cost_ht').notNull().default(0),
  carrierPriceOverrides: jsonb('carrier_price_overrides').$type<ProductCarrierOverride[]>().notNull().default([]),
  purchasePriceHt: doublePrecision('purchase_price_ht').notNull().default(0),
  supplierShippingCostHt: doublePrecision('supplier_shipping_cost_ht').notNull().default(0),
  includeShippingInPrice: boolean('include_shipping_in_price').notNull().default(false),
  salePriceHt: doublePrecision('sale_price_ht').notNull().default(0),
  salePriceTtc: doublePrecision('sale_price_ttc').notNull().default(0),
  marginAmount: doublePrecision('margin_amount').notNull().default(0),
  marginPercent: doublePrecision('margin_percent').notNull().default(0),
  internalStock: integer('internal_stock').notNull().default(0),
  virtualStock: integer('virtual_stock').notNull().default(0),
  bufferStock: integer('buffer_stock').notNull().default(3),
  lowStockThreshold: integer('low_stock_threshold').notNull().default(5),
  depotLocation: text('depot_location').notNull().default(''),
  supplierWarehouseStocks: jsonb('supplier_warehouse_stocks').$type<SupplierWarehouseStock[]>().notNull().default([]),
  marketplaceStocks: jsonb('marketplace_stocks').$type<MarketplaceStockEntry[]>().notNull().default([]),
  stockActivationMode: text('stock_activation_mode').notNull().default('manual'), // manual | internal_only | virtual_only | internal_or_virtual
  weightKg: doublePrecision('weight_kg').notNull().default(0.3),
  lengthCm: doublePrecision('length_cm').notNull().default(15),
  widthCm: doublePrecision('width_cm').notNull().default(10),
  heightCm: doublePrecision('height_cm').notNull().default(5),
  hasVariants: boolean('has_variants').notNull().default(false),
  isPack: boolean('is_pack').notNull().default(false),
  isDraft: boolean('is_draft').notNull().default(false),
  isFeatured: boolean('is_featured').notNull().default(false),
  isNew: boolean('is_new').notNull().default(false),
  isSelected: boolean('is_selected').notNull().default(false),
  standardIds: jsonb('standard_ids').$type<number[]>().notNull().default([]),
  customComplianceNote: text('custom_compliance_note').notNull().default(''),
  warrantyId: integer('warranty_id').references(() => productWarranties.id, { onDelete: 'set null' }),
  conditionId: integer('condition_id').references(() => productConditions.id, { onDelete: 'set null' }),
  supplierDocs: jsonb('supplier_docs').$type<ProductSupplierDoc[]>().notNull().default([]),
  tiktokChannel: text('tiktok_channel').$type<ProductTikTokChannel>().notNull().default('both'),
  tiktokAuctionMeta: jsonb('tiktok_auction_meta').$type<ProductTikTokAuctionMeta>().notNull().default({}),
  sourceModule: text('source_module').notNull().default('manual'),
  externalProductId: text('external_product_id').notNull().default(''),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => [
  index('idx_products_active_draft').on(t.isActive, t.isDraft),
  index('idx_products_category_id').on(t.categoryId),
  index('idx_products_sub_category_id').on(t.subCategoryId),
  index('idx_products_default_category_id').on(t.defaultCategoryId),
  index('idx_products_brand_id').on(t.brandId),
  index('idx_products_default_supplier_id').on(t.defaultSupplierId),
  index('idx_products_slug').on(t.slug),
]);

export const productImages = pgTable('product_images', {
  id: serial('id').primaryKey(),
  productId: integer('product_id').references(() => products.id, { onDelete: 'cascade' }).notNull(),
  url: text('url').notNull(),
  metaTitle: text('meta_title').notNull().default(''),
  altText: text('alt_text').notNull().default(''),
  legend: text('legend').notNull().default(''),
  isCover: boolean('is_cover').notNull().default(false),
  position: integer('position').notNull().default(0),
}, (t) => [
  index('idx_product_images_prod_pos').on(t.productId, t.position),
]);

export const productVideos = pgTable('product_videos', {
  id: serial('id').primaryKey(),
  productId: integer('product_id').references(() => products.id, { onDelete: 'cascade' }).notNull(),
  title: text('title').notNull().default('Vidéo produit'),
  url: text('url').notNull(),
  sourceType: text('source_type').notNull().default('url'), // url | server_file | youtube
  posterUrl: text('poster_url').notNull().default(''),
  position: integer('position').notNull().default(0),
}, (t) => [
  index('idx_product_videos_prod_id').on(t.productId),
]);

export const productPackItems = pgTable('product_pack_items', {
  id: serial('id').primaryKey(),
  packProductId: integer('pack_product_id').references(() => products.id, { onDelete: 'cascade' }).notNull(),
  componentProductId: integer('component_product_id').references(() => products.id, { onDelete: 'cascade' }).notNull(),
  quantity: integer('quantity').notNull().default(1),
});

export const productVariants = pgTable('product_variants', {
  id: serial('id').primaryKey(),
  productId: integer('product_id').references(() => products.id, { onDelete: 'cascade' }).notNull(),
  sku: text('sku').notNull().unique(),
  ean13: text('ean13').notNull().default(''),
  manufacturerCode: text('manufacturer_code').notNull().default(''),
  supplierSku: text('supplier_sku').notNull().default(''),
  supplierEan13: text('supplier_ean13').notNull().default(''),
  supplierMpn: text('supplier_mpn').notNull().default(''),
  label: text('label').notNull(),
  attributes: jsonb('attributes').$type<Record<string, string>>().notNull().default({}),
  purchasePriceHt: doublePrecision('purchase_price_ht').notNull().default(0),
  supplierShippingCostHt: doublePrecision('supplier_shipping_cost_ht').notNull().default(0),
  salePriceHt: doublePrecision('sale_price_ht').notNull().default(0),
  salePriceTtc: doublePrecision('sale_price_ttc').notNull().default(0),
  internalStock: integer('internal_stock').notNull().default(0),
  virtualStock: integer('virtual_stock').notNull().default(0),
  bufferStock: integer('buffer_stock').notNull().default(2),
  marketplaceStocks: jsonb('marketplace_stocks').$type<MarketplaceStockEntry[]>().notNull().default([]),
  stockActivationMode: text('stock_activation_mode').notNull().default('manual'), // manual | internal_only | virtual_only | internal_or_virtual
  weightKg: doublePrecision('weight_kg').notNull().default(0.3),
  isDefault: boolean('is_default').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
}, (t) => [
  index('idx_product_variants_prod_id').on(t.productId),
]);

export const productSupplierLinks = pgTable('product_supplier_links', {
  id: serial('id').primaryKey(),
  productId: integer('product_id').references(() => products.id, { onDelete: 'cascade' }).notNull(),
  variantId: integer('variant_id').references(() => productVariants.id, { onDelete: 'cascade' }),
  supplierId: integer('supplier_id').references(() => suppliers.id, { onDelete: 'cascade' }).notNull(),
  supplierSku: text('supplier_sku').notNull(),
  supplierProductUrl: text('supplier_product_url').notNull().default(''),
  purchasePriceHt: doublePrecision('purchase_price_ht').notNull().default(0),
  shippingCostHt: doublePrecision('shipping_cost_ht').notNull().default(0),
  virtualStock: integer('virtual_stock').notNull().default(0),
  bufferStock: integer('buffer_stock').notNull().default(3),
  leadTimeDays: integer('lead_time_days').notNull().default(5),
  isPrimary: boolean('is_primary').notNull().default(false),
  lastSyncedAt: timestamp('last_synced_at').defaultNow(),
}, (t) => [
  index('idx_product_supplier_links_prod_id').on(t.productId),
  index('idx_product_supplier_links_sup_sku').on(t.supplierId, t.supplierSku),
]);

export const supplierImportDrafts = pgTable('supplier_import_drafts', {
  id: serial('id').primaryKey(),
  supplierId: integer('supplier_id').references(() => suppliers.id, { onDelete: 'cascade' }).notNull(),
  title: text('title').notNull(),
  supplierSku: text('supplier_sku').notNull().default(''),
  status: text('status').notNull().default('draft'), // draft | imported
  importedProductId: integer('imported_product_id').references(() => products.id, { onDelete: 'set null' }),
  payload: jsonb('payload').$type<Record<string, any>>().notNull().default({}),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => [
  index('idx_supplier_import_drafts_sup_status').on(t.supplierId, t.status),
]);

export const customers = pgTable('customers', {
  id: serial('id').primaryKey(),
  firstName: text('first_name').notNull(),
  lastName: text('last_name').notNull(),
  email: text('email').notNull(),
  phone: text('phone').notNull().default(''),
  company: text('company').notNull().default(''),
  marketplaceSource: text('marketplace_source').notNull().default('boutique_directe'),
  marketplaceCustomerId: text('marketplace_customer_id').notNull().default(''),
  address: text('address').notNull().default(''),
  postalCode: text('postal_code').notNull().default(''),
  city: text('city').notNull().default(''),
  countryIso: text('country_iso').notNull().default('FR'),
  hasSeparateBillingAddress: boolean('has_separate_billing_address').notNull().default(false),
  billingAddress: jsonb('billing_address').$type<CustomerBillingAddress | null>(),
  bankRibs: jsonb('bank_ribs').$type<CustomerBankRib[]>().notNull().default([]),
  passwordHash: text('password_hash').notNull().default(''),
  passwordUpdatedAt: timestamp('password_updated_at'),
  loyaltyPoints: integer('loyalty_points').notNull().default(0),
  referralCode: text('referral_code').notNull().default(''),
  referredByCode: text('referred_by_code').notNull().default(''),
  notes: text('notes').notNull().default(''),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (t) => [
  index('idx_customers_email').on(t.email),
]);

export const orders = pgTable('orders', {
  id: serial('id').primaryKey(),
  reference: text('reference').notNull().unique(),
  customerId: integer('customer_id').references(() => customers.id, { onDelete: 'set null' }),
  marketplaceSource: text('marketplace_source').notNull().default('boutique_directe'),
  marketplaceOrderId: text('marketplace_order_id').notNull().default(''),
  statusId: integer('status_id').references(() => orderStatuses.id, { onDelete: 'set null' }),
  carrierId: integer('carrier_id').references(() => carriers.id, { onDelete: 'set null' }),
  trackingNumber: text('tracking_number').notNull().default(''),
  trackingUrl: text('tracking_url').notNull().default(''),
  currency: text('currency').notNull().default('EUR'),
  subtotalHt: doublePrecision('subtotal_ht').notNull().default(0),
  shippingHt: doublePrecision('shipping_ht').notNull().default(0),
  taxTotal: doublePrecision('tax_total').notNull().default(0),
  totalTtc: doublePrecision('total_ttc').notNull().default(0),
  costTotalHt: doublePrecision('cost_total_ht').notNull().default(0),
  estimatedMarginHt: doublePrecision('estimated_margin_ht').notNull().default(0),
  promoCode: text('promo_code').notNull().default(''),
  discountHt: doublePrecision('discount_ht').notNull().default(0),
  discountTtc: doublePrecision('discount_ttc').notNull().default(0),
  isGuest: boolean('is_guest').notNull().default(false),
  paymentMethodCode: text('payment_method_code').notNull().default(''),
  paymentMethodName: text('payment_method_name').notNull().default(''),
  paymentStatus: text('payment_status').notNull().default('en_attente'),
  paymentTransactionId: text('payment_transaction_id').notNull().default(''),
  paymentRiskScore: integer('payment_risk_score').notNull().default(0),
  paymentDetails: jsonb('payment_details').$type<OrderPaymentDetails | null>(),
  refundDetails: jsonb('refund_details').$type<OrderRefundDetails | null>(),
  shippingAddress: jsonb('shipping_address').$type<OrderAddress>().notNull(),
  billingAddress: jsonb('billing_address').$type<OrderAddress>().notNull(),
  customerNote: text('customer_note').notNull().default(''),
  internalNote: text('internal_note').notNull().default(''),
  privateAttachments: jsonb('private_attachments').$type<OrderPrivateAttachment[]>().notNull().default([]),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => [
  index('idx_orders_customer_id').on(t.customerId),
  index('idx_orders_status_created').on(t.statusId, t.createdAt),
]);

export const orderItems = pgTable('order_items', {
  id: serial('id').primaryKey(),
  orderId: integer('order_id').references(() => orders.id, { onDelete: 'cascade' }).notNull(),
  productId: integer('product_id').references(() => products.id, { onDelete: 'set null' }),
  variantId: integer('variant_id').references(() => productVariants.id, { onDelete: 'set null' }),
  supplierId: integer('supplier_id').references(() => suppliers.id, { onDelete: 'set null' }),
  sku: text('sku').notNull(),
  productName: text('product_name').notNull(),
  variantLabel: text('variant_label').notNull().default(''),
  quantity: integer('quantity').notNull().default(1),
  unitPriceHt: doublePrecision('unit_price_ht').notNull().default(0),
  unitPriceTtc: doublePrecision('unit_price_ttc').notNull().default(0),
  unitCostHt: doublePrecision('unit_cost_ht').notNull().default(0),
  taxRate: doublePrecision('tax_rate').notNull().default(20),
  stockSource: text('stock_source').notNull().default('internal'),
  marketplaceStockCode: text('marketplace_stock_code').notNull().default(''),
  supplierOrderRef: text('supplier_order_ref').notNull().default(''),
  supplierOrderStatus: text('supplier_order_status').notNull().default('non_transmise'),
  supplierOrderUrl: text('supplier_order_url').notNull().default(''),
  supplierTrackingNumber: text('supplier_tracking_number').notNull().default(''),
}, (t) => [
  index('idx_order_items_order_id').on(t.orderId),
]);

export const orderHistory = pgTable('order_history', {
  id: serial('id').primaryKey(),
  orderId: integer('order_id').references(() => orders.id, { onDelete: 'cascade' }).notNull(),
  statusId: integer('status_id').references(() => orderStatuses.id, { onDelete: 'set null' }),
  statusName: text('status_name').notNull(),
  comment: text('comment').notNull().default(''),
  emailSent: boolean('email_sent').notNull().default(false),
  pdfAttached: text('pdf_attached').notNull().default('none'),
  createdBy: text('created_by').notNull().default('Système'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (t) => [
  index('idx_order_history_order_id').on(t.orderId),
]);

export const documents = pgTable('documents', {
  id: serial('id').primaryKey(),
  type: text('type').notNull().default('invoice'), // invoice | delivery_slip | credit_slip
  number: text('number').notNull().unique(),
  orderId: integer('order_id').references(() => orders.id, { onDelete: 'set null' }),
  customerId: integer('customer_id').references(() => customers.id, { onDelete: 'set null' }),
  status: text('status').notNull().default('emise'), // brouillon | emise | payee | annulee
  totalHt: doublePrecision('total_ht').notNull().default(0),
  taxTotal: doublePrecision('tax_total').notNull().default(0),
  totalTtc: doublePrecision('total_ttc').notNull().default(0),
  issueDate: timestamp('issue_date').defaultNow().notNull(),
  notes: text('notes').notNull().default(''),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (t) => [
  index('idx_documents_order_id').on(t.orderId),
]);

export const modules = pgTable('modules', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  category: text('category').notNull(),
  version: text('version').notNull().default('1.0.0'),
  latestVersion: text('latest_version').notNull().default('1.0.0'),
  author: text('author').notNull().default('Core SaaS'),
  description: text('description').notNull(),
  capabilities: jsonb('capabilities').$type<string[]>().notNull().default([]),
  isInstalled: boolean('is_installed').notNull().default(false),
  isEnabled: boolean('is_enabled').notNull().default(false),
  config: jsonb('config').$type<Record<string, unknown>>().notNull().default({}),
  webhookUrl: text('webhook_url').notNull().default(''),
  lastSyncAt: timestamp('last_sync_at'),
  lastSyncStatus: text('last_sync_status').notNull().default('jamais'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const moduleLogs = pgTable('module_logs', {
  id: serial('id').primaryKey(),
  moduleCode: text('module_code').notNull(),
  level: text('level').notNull().default('info'),
  action: text('action').notNull(),
  message: text('message').notNull(),
  details: jsonb('details').$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const productManuals = pgTable('product_manuals', {
  id: serial('id').primaryKey(),
  productId: integer('product_id').references(() => products.id, { onDelete: 'cascade' }),
  importDraftId: integer('import_draft_id').references(() => supplierImportDrafts.id, { onDelete: 'set null' }),
  title: text('title').notNull().default('Notice d’utilisation'),
  status: text('status').notNull().default('en_preparation'), // en_preparation | finalise
  schematized: boolean('schematized').notNull().default(true),
  pdfFileNames: jsonb('pdf_file_names').$type<Record<string, string>>().notNull().default({}),
  sourceImages: jsonb('source_images').$type<string[]>().notNull().default([]),
  translations: jsonb('translations').$type<Record<string, ManualLangContent>>().notNull().default({}),
  expirationDays: integer('expiration_days').notNull().default(30),
  expirationDate: timestamp('expiration_date'),
  attachOnOrderStatusIds: jsonb('attach_on_order_status_ids').$type<number[]>().notNull().default([]),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const customerDownloads = pgTable('customer_downloads', {
  id: serial('id').primaryKey(),
  token: text('token').notNull().unique(),
  orderId: integer('order_id').references(() => orders.id, { onDelete: 'cascade' }).notNull(),
  customerId: integer('customer_id').references(() => customers.id, { onDelete: 'set null' }),
  productId: integer('product_id').references(() => products.id, { onDelete: 'set null' }),
  manualId: integer('manual_id').references(() => productManuals.id, { onDelete: 'set null' }),
  fileName: text('file_name').notNull(),
  langIso: text('lang_iso').notNull().default('fr'),
  sourceType: text('source_type').notNull().default('manual'), // manual | status_attachment
  filePayload: jsonb('file_payload').$type<Record<string, any>>().notNull().default({}),
  expiresAt: timestamp('expires_at'),
  downloadCount: integer('download_count').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const promotions = pgTable('promotions', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  code: text('code').notNull().default(''),
  discountType: text('discount_type').notNull().default('percentage'), // percentage | fixed
  discountValue: doublePrecision('discount_value').notNull().default(10),
  scopeType: text('scope_type').notNull().default('all'), // all | products | categories
  productIds: jsonb('product_ids').$type<number[]>().notNull().default([]),
  categoryIds: jsonb('category_ids').$type<number[]>().notNull().default([]),
  startDate: timestamp('start_date'),
  endDate: timestamp('end_date'),
  minOrderTtc: doublePrecision('min_order_ttc').notNull().default(0),
  maxUses: integer('max_uses').notNull().default(0),
  usedCount: integer('used_count').notNull().default(0),
  badgeText: text('badge_text').notNull().default('Offre spéciale'),
  badgeLogoUrl: text('badge_logo_url').notNull().default(''),
  showLogo: boolean('show_logo').notNull().default(false),
  badgeBgColor: text('badge_bg_color').notNull().default('#DC2626'),
  badgeTextColor: text('badge_text_color').notNull().default('#FFFFFF'),
  displayZones: jsonb('display_zones').$type<string[]>().notNull().default(['product_page', 'product_card', 'cart', 'dedicated_promo_page']),
  showEndDate: boolean('show_end_date').notNull().default(true),
  showBeforeAfterPrice: boolean('show_before_after_price').notNull().default(true),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const productStandards = pgTable('product_standards', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  region: text('region').notNull().default('EU'), // FR | EU | INT
  description: text('description').notNull().default(''),
  logoUrl: text('logo_url').notNull().default(''),
  mandatoryText: text('mandatory_text').notNull().default(''),
  isActive: boolean('is_active').notNull().default(true),
});

export const rgpdRequests = pgTable('rgpd_requests', {
  id: serial('id').primaryKey(),
  customerId: integer('customer_id').references(() => customers.id, { onDelete: 'set null' }),
  customerEmail: text('customer_email').notNull(),
  requestType: text('request_type').notNull().default('export'), // export | erasure | rectification | consent_withdraw
  status: text('status').notNull().default('en_attente'), // en_attente | traitee | refusee
  notes: text('notes').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  processedAt: timestamp('processed_at'),
});

export const newsletterSubscribers = pgTable('newsletter_subscribers', {
  id: serial('id').primaryKey(),
  email: text('email').notNull().unique(),
  firstName: text('first_name').notNull().default(''),
  lastName: text('last_name').notNull().default(''),
  langIso: text('lang_iso').notNull().default('fr'),
  source: text('source').notNull().default('vitrine'),
  status: text('status').notNull().default('abonnee'), // abonnee | desinscrite
  consentRgpd: boolean('consent_rgpd').notNull().default(true),
  unsubscribeToken: text('unsubscribe_token').notNull().unique(),
  subscribedAt: timestamp('subscribed_at').defaultNow().notNull(),
  unsubscribedAt: timestamp('unsubscribed_at'),
});

export const newsletterCampaigns = pgTable('newsletter_campaigns', {
  id: serial('id').primaryKey(),
  subject: text('subject').notNull(),
  htmlContent: text('html_content').notNull().default(''),
  textContent: text('text_content').notNull().default(''),
  targetLang: text('target_lang').notNull().default('all'),
  status: text('status').notNull().default('brouillon'), // brouillon | envoyee
  sentCount: integer('sent_count').notNull().default(0),
  sentAt: timestamp('sent_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const cmsPages = pgTable('cms_pages', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  slug: text('slug').notNull().unique(),
  pageType: text('page_type').notNull().default('cms'), // cms | custom_page
  editorMode: text('editor_mode').notNull().default('html'), // html | text
  contentHtml: text('content_html').notNull().default(''),
  contentText: text('content_text').notNull().default(''),
  blocksConfig: jsonb('blocks_config').$type<any[]>().notNull().default([]),
  metaTitle: text('meta_title').notNull().default(''),
  metaDescription: text('meta_description').notNull().default(''),
  metaKeywords: text('meta_keywords').notNull().default(''),
  robotsIndex: boolean('robots_index').notNull().default(true),
  robotsFollow: boolean('robots_follow').notNull().default(true),
  showInFooter: boolean('show_in_footer').notNull().default(true),
  footerColumn: text('footer_column').notNull().default('informations'), // informations | service_client | legal | boutique
  showInHeader: boolean('show_in_header').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const footerLinks = pgTable('footer_links', {
  id: serial('id').primaryKey(),
  columnKey: text('column_key').notNull().default('informations'),
  label: text('label').notNull(),
  linkType: text('link_type').notNull().default('cms'), // cms | url | store_route
  targetValue: text('target_value').notNull(),
  openNewTab: boolean('open_new_tab').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
});

export const contactMessages = pgTable('contact_messages', {
  id: serial('id').primaryKey(),
  customerId: integer('customer_id').references(() => customers.id, { onDelete: 'set null' }),
  customerName: text('customer_name').notNull(),
  customerEmail: text('customer_email').notNull(),
  orderId: integer('order_id').references(() => orders.id, { onDelete: 'set null' }),
  orderReference: text('order_reference').notNull().default(''),
  selectedProductSkus: jsonb('selected_product_skus').$type<string[]>().notNull().default([]),
  templateKey: text('template_key').notNull().default(''),
  subject: text('subject').notNull(),
  message: text('message').notNull(),
  status: text('status').notNull().default('nouveau'), // nouveau | en_cours | resolu
  adminReply: text('admin_reply').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// ============================================================================
// COMBINAISONS & ATTRIBUTS (STYLE PRESTASHOP : COULEURS, TAILLES, MODÈLES...)
// ============================================================================
export const attributeGroups = pgTable('attribute_groups', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(), // ex: Couleur, Modèle, Capacité
  publicName: text('public_name').notNull(), // affiché côté vitrine
  groupType: text('group_type').notNull().default('select'), // select | color | radio
  isColorGroup: boolean('is_color_group').notNull().default(false),
  translations: jsonb('translations').$type<Record<string, { name: string; publicName: string }>>().notNull().default({}),
  sortOrder: integer('sort_order').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (t) => [
  index('idx_attr_groups_active_sort').on(t.isActive, t.sortOrder),
]);

export const attributeValues = pgTable('attribute_values', {
  id: serial('id').primaryKey(),
  groupId: integer('group_id').references(() => attributeGroups.id, { onDelete: 'cascade' }).notNull(),
  name: text('name').notNull(), // ex: Noir Titane, 44mm, 256 Go
  colorHex: text('color_hex').notNull().default(''), // #111827 si groupe couleur
  textureUrl: text('texture_url').notNull().default(''),
  translations: jsonb('translations').$type<Record<string, string>>().notNull().default({}),
  sortOrder: integer('sort_order').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
}, (t) => [
  index('idx_attr_values_group').on(t.groupId, t.sortOrder),
]);

// ============================================================================
// CARACTÉRISTIQUES PRODUITS (STYLE PRESTASHOP 8.1 : MATIÈRE, ORIGINE, PUISSANCE...)
// ============================================================================
export const productFeatures = pgTable('product_features', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(), // ex: Matière, Origine, Puissance, Composition
  publicName: text('public_name').notNull(), // affiché sur la fiche technique vitrine
  unit: text('unit').notNull().default(''), // unité optionnelle (W, kg, cm, mAh...)
  showInProductSheet: boolean('show_in_product_sheet').notNull().default(true),
  showInFilters: boolean('show_in_filters').notNull().default(true),
  translations: jsonb('translations').$type<Record<string, { name: string; publicName: string }>>().notNull().default({}),
  sortOrder: integer('sort_order').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (t) => [
  index('idx_product_features_active_sort').on(t.isActive, t.sortOrder),
]);

export const productFeatureValues = pgTable('product_feature_values', {
  id: serial('id').primaryKey(),
  featureId: integer('feature_id').references(() => productFeatures.id, { onDelete: 'cascade' }).notNull(),
  value: text('value').notNull(), // valeur prédéfinie (ex: Aluminium anodisé, France, USB-C...)
  translations: jsonb('translations').$type<Record<string, string>>().notNull().default({}),
  sortOrder: integer('sort_order').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
}, (t) => [
  index('idx_product_feature_values_feat').on(t.featureId, t.sortOrder),
]);

export const productFeatureAssignments = pgTable('product_feature_assignments', {
  id: serial('id').primaryKey(),
  productId: integer('product_id').references(() => products.id, { onDelete: 'cascade' }).notNull(),
  featureId: integer('feature_id').references(() => productFeatures.id, { onDelete: 'cascade' }).notNull(),
  featureValueId: integer('feature_value_id').references(() => productFeatureValues.id, { onDelete: 'set null' }),
  customValue: text('custom_value').notNull().default(''),
  sortOrder: integer('sort_order').notNull().default(0),
}, (t) => [
  index('idx_prod_feat_assign_prod').on(t.productId, t.sortOrder),
  index('idx_prod_feat_assign_feat').on(t.featureId),
]);

// ============================================================================
// MATCHING CENTRALISÉ DES MODULES (FOURNISSEURS, MARKETPLACES, EBP, PAIEMENTS)
// ============================================================================
export const moduleMappings = pgTable('module_mappings', {
  id: serial('id').primaryKey(),
  moduleCode: text('module_code').notNull(),
  mappingType: text('mapping_type').notNull(), // category | attribute | brand | carrier | order_status | tax | warehouse | price_rule | accounting_account
  localKey: text('local_key').notNull(),
  localLabel: text('local_label').notNull().default(''),
  remoteKey: text('remote_key').notNull(),
  remoteLabel: text('remote_label').notNull().default(''),
  extraConfig: jsonb('extra_config').$type<Record<string, any>>().notNull().default({}),
  isActive: boolean('is_active').notNull().default(true),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => [
  index('idx_mod_mappings_code_type').on(t.moduleCode, t.mappingType),
  index('idx_mod_mappings_local').on(t.localKey),
]);

// ============================================================================
// COFFRE-FORT DOCUMENTS INTERNES SOCIÉTÉ (KBIS, ASSURANCES, CONTRATS, AUTO-PDF)
// ============================================================================
export const companyDocSections = pgTable('company_doc_sections', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  docTypes: jsonb('doc_types').$type<string[]>().notNull().default([]), // ex: ["Kbis", "Statuts", "PV AG"]
  sortOrder: integer('sort_order').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const companyDocuments = pgTable('company_documents', {
  id: serial('id').primaryKey(),
  sectionId: integer('section_id').references(() => companyDocSections.id, { onDelete: 'cascade' }).notNull(),
  docType: text('doc_type').notNull(), // ex: Kbis, RC Pro, Contrat fournisseur
  title: text('title').notNull(),
  fileName: text('file_name').notNull(),
  mimeType: text('mime_type').notNull().default('application/pdf'),
  fileDataUrl: text('file_data_url').notNull(), // Always PDF data URL (images auto-converted to PDF)
  pageCount: integer('page_count').notNull().default(1),
  fileSizeBytes: integer('file_size_bytes').notNull().default(0),
  issueDate: text('issue_date').notNull().default(''),
  expiryDate: text('expiry_date').notNull().default(''),
  notes: text('notes').notNull().default(''),
  uploadedBy: text('uploaded_by').notNull().default('Administrateur'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (t) => [
  index('idx_company_docs_section_type').on(t.sectionId, t.docType),
]);

// ============================================================================
// MODULE COMPTABILITÉ EBP (PLAN COMPTABLE, JOURNAUX, ÉCRITURES, BANQUE, SCAN, FEC)
// ============================================================================
export const accountingAccounts = pgTable('accounting_accounts', {
  id: serial('id').primaryKey(),
  accountNumber: text('account_number').notNull().unique(), // PCG ex: 707000, 445710, 607000
  label: text('label').notNull(),
  accountClass: integer('account_class').notNull().default(7), // 1..7
  accountType: text('account_type').notNull().default('general'), // general | client | fournisseur | tva | banque | produit | charge
  vatRate: doublePrecision('vat_rate'),
  ebpCode: text('ebp_code').notNull().default(''),
  isActive: boolean('is_active').notNull().default(true),
}, (t) => [
  index('idx_acc_accounts_type').on(t.accountType, t.accountClass),
]);

export const accountingJournals = pgTable('accounting_journals', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(), // VE, AC, BQ, OD, AN
  name: text('name').notNull(),
  journalType: text('journal_type').notNull().default('ventes'), // ventes | achats | tresorerie | od | anouveaux
  defaultCounterpartAccount: text('default_counterpart_account').notNull().default(''),
  isActive: boolean('is_active').notNull().default(true),
});

export const accountingDocuments = pgTable('accounting_documents', {
  id: serial('id').primaryKey(),
  docCategory: text('doc_category').notNull().default('facture_achat'), // facture_achat | facture_vente | releve_bancaire | note_frais | avoir | declaration_tva | kbis_statut | autre
  title: text('title').notNull(),
  fileName: text('file_name').notNull(),
  mimeType: text('mime_type').notNull().default('application/pdf'),
  fileDataUrl: text('file_data_url').notNull(),
  supplierOrParty: text('supplier_or_party').notNull().default(''),
  documentRef: text('document_ref').notNull().default(''),
  documentDate: text('document_date').notNull().default(''),
  amountHt: doublePrecision('amount_ht').notNull().default(0),
  vatRate: doublePrecision('vat_rate').notNull().default(20),
  amountVat: doublePrecision('amount_vat').notNull().default(0),
  amountTtc: doublePrecision('amount_ttc').notNull().default(0),
  suggestedAccount: text('suggested_account').notNull().default('607000'),
  suggestedJournal: text('suggested_journal').notNull().default('AC'),
  aiScanned: boolean('ai_scanned').notNull().default(false),
  aiConfidence: integer('ai_confidence').notNull().default(0),
  extractedNotes: text('extracted_notes').notNull().default(''),
  status: text('status').notNull().default('a_valider'), // a_valider | valide | comptabilise | rejete
  isPointed: boolean('is_pointed').notNull().default(false),
  pointedBy: text('pointed_by').notNull().default(''),
  pointedAt: timestamp('pointed_at'),
  restockOrderId: integer('restock_order_id'),
  restockOrderNumber: text('restock_order_number').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (t) => [
  index('idx_acc_docs_status_cat').on(t.status, t.docCategory),
  index('idx_acc_docs_date').on(t.documentDate),
  index('idx_acc_docs_restock').on(t.restockOrderId),
]);

export const accountingEntries = pgTable('accounting_entries', {
  id: serial('id').primaryKey(),
  entryNumber: text('entry_number').notNull().default(''), // numéro pièce
  journalCode: text('journal_code').notNull().default('VE'),
  entryDate: text('entry_date').notNull(), // YYYY-MM-DD
  accountNumber: text('account_number').notNull(),
  accountLabel: text('account_label').notNull().default(''),
  auxiliaryAccount: text('auxiliary_account').notNull().default(''), // ex: CLI001 / FRN001
  label: text('label').notNull(),
  pieceRef: text('piece_ref').notNull().default(''),
  debit: doublePrecision('debit').notNull().default(0),
  credit: doublePrecision('credit').notNull().default(0),
  vatRate: doublePrecision('vat_rate').notNull().default(0),
  currency: text('currency').notNull().default('EUR'),
  orderId: integer('order_id').references(() => orders.id, { onDelete: 'set null' }),
  accountingDocId: integer('accounting_doc_id').references(() => accountingDocuments.id, { onDelete: 'set null' }),
  status: text('status').notNull().default('brouillard'), // brouillard | valide | exporte
  isPointed: boolean('is_pointed').notNull().default(false),
  pointedBy: text('pointed_by').notNull().default(''),
  pointedAt: timestamp('pointed_at'),
  lettrageCode: text('lettrage_code').notNull().default(''),
  createdBy: text('created_by').notNull().default('Système'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (t) => [
  index('idx_acc_entries_journal_date').on(t.journalCode, t.entryDate),
  index('idx_acc_entries_account').on(t.accountNumber),
  index('idx_acc_entries_pointed').on(t.isPointed, t.status),
  index('idx_acc_entries_order').on(t.orderId),
]);

export const accountingBankStatements = pgTable('accounting_bank_statements', {
  id: serial('id').primaryKey(),
  bankName: text('bank_name').notNull(),
  iban: text('iban').notNull().default(''),
  periodLabel: text('period_label').notNull(), // ex: 2026-11
  fileName: text('file_name').notNull().default(''),
  fileDataUrl: text('file_data_url').notNull().default(''),
  openingBalance: doublePrecision('opening_balance').notNull().default(0),
  closingBalance: doublePrecision('closing_balance').notNull().default(0),
  status: text('status').notNull().default('en_cours'), // en_cours | rapproche
  importedBy: text('imported_by').notNull().default('Comptable'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const accountingBankLines = pgTable('accounting_bank_lines', {
  id: serial('id').primaryKey(),
  statementId: integer('statement_id').references(() => accountingBankStatements.id, { onDelete: 'cascade' }).notNull(),
  txDate: text('tx_date').notNull(), // YYYY-MM-DD
  valueDate: text('value_date').notNull().default(''),
  label: text('label').notNull(),
  reference: text('reference').notNull().default(''),
  amount: doublePrecision('amount').notNull().default(0), // positif = crédit, négatif = débit
  matchedEntryId: integer('matched_entry_id').references(() => accountingEntries.id, { onDelete: 'set null' }),
  isPointed: boolean('is_pointed').notNull().default(false),
  pointedBy: text('pointed_by').notNull().default(''),
  pointedAt: timestamp('pointed_at'),
  notes: text('notes').notNull().default(''),
}, (t) => [
  index('idx_acc_bank_lines_stmt').on(t.statementId, t.isPointed),
]);

export const accountingExportLogs = pgTable('accounting_export_logs', {
  id: serial('id').primaryKey(),
  direction: text('direction').notNull().default('export'), // export | import
  format: text('format').notNull(), // ebp_csv | ebp_txt | fec_dgfip | tva_ca3_pdf | inventaire_pdf | releve_csv | scan_ia
  fileName: text('file_name').notNull(),
  periodStart: text('period_start').notNull().default(''),
  periodEnd: text('period_end').notNull().default(''),
  rowCount: integer('row_count').notNull().default(0),
  totalDebit: doublePrecision('total_debit').notNull().default(0),
  totalCredit: doublePrecision('total_credit').notNull().default(0),
  createdBy: text('created_by').notNull().default('Comptable'),
  notes: text('notes').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// ============================================================================
// STATISTIQUES & ANALYTICS PRO (Visites vitrine & Consommation Tokens IA)
// ============================================================================
export const pageViews = pgTable('page_views', {
  id: serial('id').primaryKey(),
  pageType: text('page_type').notNull().default('home'), // home | product | category | cms | cart | checkout | search | contact | account
  path: text('path').notNull().default('/'),
  pageTitle: text('page_title').notNull().default(''),
  productId: integer('product_id').references(() => products.id, { onDelete: 'set null' }),
  categoryId: integer('category_id').references(() => categories.id, { onDelete: 'set null' }),
  languageIso: text('language_iso').notNull().default('fr'),
  source: text('source').notNull().default('direct'), // direct | seo | marketplace | social | newsletter | other
  sessionKey: text('session_key').notNull().default(''),
  durationSec: integer('duration_sec').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (t) => [
  index('idx_page_views_created').on(t.createdAt),
  index('idx_page_views_type').on(t.pageType),
  index('idx_page_views_product').on(t.productId),
]);

export const aiUsageLogs = pgTable('ai_usage_logs', {
  id: serial('id').primaryKey(),
  feature: text('feature').notNull().default('other'), // product_seo | manual_studio | translation | chat_assistant | ocr_accounting | supplier_extract | category_mapping | sav_reply | other
  model: text('model').notNull().default('gemini-4-hydrogen'),
  promptTokens: integer('prompt_tokens').notNull().default(0),
  completionTokens: integer('completion_tokens').notNull().default(0),
  totalTokens: integer('total_tokens').notNull().default(0),
  estimatedCostEur: doublePrecision('estimated_cost_eur').notNull().default(0),
  employeeEmail: text('employee_email').notNull().default('system'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (t) => [
  index('idx_ai_usage_created').on(t.createdAt),
  index('idx_ai_usage_feature').on(t.feature),
]);

// ============================================================================
// MODULE EAN-13 ANTI-CONCURRENCE (Registre unique & Politiques par fournisseur)
// ============================================================================
export interface SupplierEanPolicy {
  useSupplierEan: boolean; // true = garder EAN fournisseur, false = générer EAN unique
  countryIso: string; // FR, DE, ES, IT, BE, NL, CN, CUSTOM...
  prefix: string; // ex: '37', '30', '40', '69', '200'
  autoReplaceOnImport: boolean;
}

export const eanSettings = pgTable('ean_settings', {
  id: serial('id').primaryKey(),
  autoGenerateOnCreate: boolean('auto_generate_on_create').notNull().default(true),
  autoGenerateForVariants: boolean('auto_generate_for_variants').notNull().default(true),
  defaultCountryIso: text('default_country_iso').notNull().default('FR'),
  defaultPrefix: text('default_prefix').notNull().default('37'),
  avoidChinesePrefixByDefault: boolean('avoid_chinese_prefix_by_default').notNull().default(true),
  replaceDuplicateSupplierEans: boolean('replace_duplicate_supplier_eans').notNull().default(true),
  supplierPolicies: jsonb('supplier_policies').$type<Record<string, SupplierEanPolicy>>().notNull().default({}),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const eanRegistry = pgTable('ean_registry', {
  id: serial('id').primaryKey(),
  ean13: text('ean13').notNull().unique(),
  prefix: text('prefix').notNull().default('37'),
  countryIso: text('country_iso').notNull().default('FR'),
  source: text('source').notNull().default('generated'), // generated | supplier
  supplierId: integer('supplier_id').references(() => suppliers.id, { onDelete: 'set null' }),
  productId: integer('product_id').references(() => products.id, { onDelete: 'set null' }),
  variantId: integer('variant_id').references(() => productVariants.id, { onDelete: 'set null' }),
  isVerifiedUnique: boolean('is_verified_unique').notNull().default(true),
  notes: text('notes').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (t) => [
  index('idx_ean_registry_product').on(t.productId),
  index('idx_ean_registry_supplier').on(t.supplierId),
]);

// ============================================================================
// EXPORT / CRÉATION / MISE À JOUR PRODUITS MARKETPLACES (Lots & Catégories)
// ============================================================================
export const marketplacePushJobs = pgTable('marketplace_push_jobs', {
  id: serial('id').primaryKey(),
  moduleCode: text('module_code').notNull(),
  actionType: text('action_type').notNull().default('create_products'), // create_products | update_stock | update_prices | full_sync
  scopeType: text('scope_type').notNull().default('all'), // all | categories | products
  categoryIds: jsonb('category_ids').$type<number[]>().notNull().default([]),
  productIds: jsonb('product_ids').$type<number[]>().notNull().default([]),
  includeVariants: boolean('include_variants').notNull().default(true),
  totalProducts: integer('total_products').notNull().default(0),
  totalVariants: integer('total_variants').notNull().default(0),
  successCount: integer('success_count').notNull().default(0),
  errorCount: integer('error_count').notNull().default(0),
  status: text('status').notNull().default('completed'), // completed | partial | failed
  summary: text('summary').notNull().default(''),
  details: jsonb('details').$type<Record<string, unknown>>().notNull().default({}),
  triggeredBy: text('triggered_by').notNull().default('Admin'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (t) => [
  index('idx_mp_push_jobs_module').on(t.moduleCode, t.createdAt),
]);

// ============================================================================
// STUDIO CRÉATION DE VIDÉOS IA (Pub, TikTok, Reels, Produits)
// ============================================================================
export interface VideoSceneItem {
  id: string;
  title: string;
  durationSec: number;
  mediaType: 'image' | 'video' | 'color';
  mediaUrl: string;
  caption: string;
  voiceText: string;
  badgeText: string;
  transition: 'fade' | 'zoom' | 'slide' | 'cut';
  bgColor: string;
}

export const aiVideoProjects = pgTable('ai_video_projects', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  status: text('status').notNull().default('draft'), // draft | finalized
  productId: integer('product_id').references(() => products.id, { onDelete: 'set null' }),
  productSku: text('product_sku').notNull().default(''),
  platform: text('platform').notNull().default('tiktok'), // tiktok | reels | shorts | youtube | storefront
  aspectRatio: text('aspect_ratio').notNull().default('9:16'), // 9:16 | 1:1 | 16:9
  durationSec: integer('duration_sec').notNull().default(15),
  hookText: text('hook_text').notNull().default(''),
  voiceoverScript: text('voiceover_script').notNull().default(''),
  voiceStyle: text('voice_style').notNull().default('dynamique_fr'),
  ctaText: text('cta_text').notNull().default('Disponible maintenant sur notre boutique !'),
  showPrice: boolean('show_price').notNull().default(true),
  priceLabel: text('price_label').notNull().default(''),
  showLogo: boolean('show_logo').notNull().default(true),
  logoUrl: text('logo_url').notNull().default(''),
  musicMood: text('music_mood').notNull().default('upbeat_tech'),
  brandColor: text('brand_color').notNull().default('#2563EB'),
  scenes: jsonb('scenes').$type<VideoSceneItem[]>().notNull().default([]),
  renderedVideoUrl: text('rendered_video_url').notNull().default(''),
  thumbnailUrl: text('thumbnail_url').notNull().default(''),
  hashtags: text('hashtags').notNull().default(''),
  aiPromptNotes: text('ai_prompt_notes').notNull().default(''),
  createdBy: text('created_by').notNull().default('Admin'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => [
  index('idx_ai_videos_status').on(t.status),
  index('idx_ai_videos_product').on(t.productId),
]);

// ============================================================================
// JOURNAL OPTIMISATIONS SEO PRO
// ============================================================================
export const seoAuditLogs = pgTable('seo_audit_logs', {
  id: serial('id').primaryKey(),
  targetType: text('target_type').notNull().default('product'), // product | cms | image | batch
  targetId: integer('target_id'),
  targetLabel: text('target_label').notNull().default(''),
  mode: text('mode').notNull().default('ai'), // ai | manual | rules
  scoreBefore: integer('score_before').notNull().default(0),
  scoreAfter: integer('score_after').notNull().default(0),
  changesSummary: text('changes_summary').notNull().default(''),
  employeeName: text('employee_name').notNull().default('Admin'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (t) => [
  index('idx_seo_audit_created').on(t.createdAt),
]);

// External Site Scraping & Monitoring
export interface ExternalScrapeVariant {
  label: string;
  attributes: Record<string, string>;
  priceTtc: number;
  stockQuantity: number;
  availability: 'in_stock' | 'out_of_stock' | 'preorder' | 'unknown';
  sku: string;
  ean13: string;
  imageUrl?: string;
}

export const externalScrapeSites = pgTable('external_scrape_sites', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  domain: text('domain').notNull().unique(),
  baseUrl: text('base_url').notNull().default(''),
  syncEnabled: boolean('sync_enabled').notNull().default(true),
  priceSyncFrequency: text('price_sync_frequency').notNull().default('24h'), // 1h | 3h | 6h | 12h | 24h | weekly | manual
  availabilitySyncFrequency: text('availability_sync_frequency').notNull().default('6h'),
  stockQtySyncFrequency: text('stock_qty_sync_frequency').notNull().default('12h'),
  autoUpdateProductPrice: boolean('auto_update_product_price').notNull().default(true),
  autoDisableOutOfStock: boolean('auto_disable_out_of_stock').notNull().default(true),
  defaultTaxRate: doublePrecision('default_tax_rate').notNull().default(20),
  defaultShippingCostHt: doublePrecision('default_shipping_cost_ht').notNull().default(0),
  defaultMarginRuleId: integer('default_margin_rule_id').references(() => marginRules.id, { onDelete: 'set null' }),
  currency: text('currency').notNull().default('EUR'),
  notes: text('notes').notNull().default(''),
  lastSyncedAt: timestamp('last_synced_at'),
  lastSyncStatus: text('last_sync_status').notNull().default('idle'), // idle | success | warning | error
  lastSyncMessage: text('last_sync_message').notNull().default(''),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const externalScrapeDrafts = pgTable('external_scrape_drafts', {
  id: serial('id').primaryKey(),
  siteId: integer('site_id').references(() => externalScrapeSites.id, { onDelete: 'set null' }),
  siteName: text('site_name').notNull().default(''),
  siteDomain: text('site_domain').notNull().default(''),
  sourceUrl: text('source_url').notNull(),
  status: text('status').notNull().default('draft'), // draft | published | archived
  publishedProductId: integer('published_product_id').references(() => products.id, { onDelete: 'set null' }),
  sku: text('sku').notNull().default(''),
  ean13: text('ean13').notNull().default(''),
  name: text('name').notNull().default(''),
  brandName: text('brand_name').notNull().default(''),
  shortDescription: text('short_description').notNull().default(''),
  description: text('description').notNull().default(''),
  priceTtcScraped: doublePrecision('price_ttc_scraped').notNull().default(0),
  priceHtScraped: doublePrecision('price_ht_scraped').notNull().default(0),
  taxRate: doublePrecision('tax_rate').notNull().default(20),
  currency: text('currency').notNull().default('EUR'),
  shippingCostHt: doublePrecision('shipping_cost_ht').notNull().default(0),
  availability: text('availability').notNull().default('unknown'), // in_stock | out_of_stock | preorder | unknown
  stockQuantity: integer('stock_quantity').notNull().default(0),
  categoryId: integer('category_id').references(() => categories.id, { onDelete: 'set null' }),
  subCategoryId: integer('sub_category_id').references(() => categories.id, { onDelete: 'set null' }),
  brandId: integer('brand_id').references(() => brands.id, { onDelete: 'set null' }),
  marginRuleId: integer('margin_rule_id').references(() => marginRules.id, { onDelete: 'set null' }),
  salePriceHt: doublePrecision('sale_price_ht').notNull().default(0),
  salePriceTtc: doublePrecision('sale_price_ttc').notNull().default(0),
  marginAmount: doublePrecision('margin_amount').notNull().default(0),
  marginPercent: doublePrecision('margin_percent').notNull().default(0),
  images: jsonb('images').$type<string[]>().notNull().default([]),
  variants: jsonb('variants').$type<ExternalScrapeVariant[]>().notNull().default([]),
  specifications: jsonb('specifications').$type<Record<string, string>>().notNull().default({}),
  rawMeta: jsonb('raw_meta').$type<Record<string, any>>().notNull().default({}),
  syncEnabled: boolean('sync_enabled').notNull().default(true),
  lastScrapedAt: timestamp('last_scraped_at').defaultNow().notNull(),
  lastPriceChangeAt: timestamp('last_price_change_at'),
  lastSyncError: text('last_sync_error').notNull().default(''),
  createdBy: text('created_by').notNull().default('Admin'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => [
  index('idx_ext_scrape_drafts_domain').on(t.siteDomain),
  index('idx_ext_scrape_drafts_status').on(t.status),
]);

export const externalScrapeLogs = pgTable('external_scrape_logs', {
  id: serial('id').primaryKey(),
  siteId: integer('site_id').references(() => externalScrapeSites.id, { onDelete: 'set null' }),
  siteDomain: text('site_domain').notNull().default(''),
  draftId: integer('draft_id').references(() => externalScrapeDrafts.id, { onDelete: 'set null' }),
  productId: integer('product_id').references(() => products.id, { onDelete: 'set null' }),
  action: text('action').notNull().default('scrape'), // scrape | sync_site | sync_product | publish
  status: text('status').notNull().default('success'), // success | warning | error
  message: text('message').notNull().default(''),
  changes: jsonb('changes').$type<Record<string, any>>().notNull().default({}),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (t) => [
  index('idx_ext_scrape_logs_created').on(t.createdAt),
]);

export const supplierPurchaseOrders = pgTable('supplier_purchase_orders', {
  id: serial('id').primaryKey(),
  orderId: integer('order_id').references(() => orders.id, { onDelete: 'cascade' }).notNull(),
  supplierId: integer('supplier_id').references(() => suppliers.id, { onDelete: 'set null' }),
  supplierName: text('supplier_name').notNull(),
  supplierCode: text('supplier_code').notNull().default(''),
  moduleCode: text('module_code').notNull().default(''),
  dispatchMode: text('dispatch_mode').notNull().default('api'), // api | portal_manual | email
  supplierOrderRef: text('supplier_order_ref').notNull().default(''),
  supplierOrderUrl: text('supplier_order_url').notNull().default(''),
  status: text('status').notNull().default('envoyee_api'), // brouillon | envoyee_api | confirmee | en_preparation | expediee | livree | annulee | erreur_api
  warehouseCountry: text('warehouse_country').notNull().default('FR'),
  carrierName: text('carrier_name').notNull().default(''),
  carrierService: text('carrier_service').notNull().default(''),
  estimatedDaysMin: integer('estimated_days_min').notNull().default(2),
  estimatedDaysMax: integer('estimated_days_max').notNull().default(5),
  shippingCostHt: doublePrecision('shipping_cost_ht').notNull().default(0),
  itemsTotalHt: doublePrecision('items_total_ht').notNull().default(0),
  taxTotal: doublePrecision('tax_total').notNull().default(0),
  totalHt: doublePrecision('total_ht').notNull().default(0),
  totalTtc: doublePrecision('total_ttc').notNull().default(0),
  estimatedMarginHt: doublePrecision('estimated_margin_ht').notNull().default(0),
  blindDropshipping: boolean('blind_dropshipping').notNull().default(true),
  items: jsonb('items').$type<SupplierPurchaseOrderItem[]>().notNull().default([]),
  trackingNumbers: jsonb('tracking_numbers').$type<SupplierTrackingEntry[]>().notNull().default([]),
  apiPayload: jsonb('api_payload').$type<Record<string, any>>().notNull().default({}),
  apiResponse: jsonb('api_response').$type<Record<string, any>>().notNull().default({}),
  notes: text('notes').notNull().default(''),
  rioNumberUsed: text('rio_number_used').notNull().default(''),
  orderedAt: timestamp('ordered_at'),
  lastSyncedAt: timestamp('last_synced_at'),
  createdBy: text('created_by').notNull().default('Admin'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => [
  index('idx_supplier_po_order').on(t.orderId),
]);

export const productReviews = pgTable('product_reviews', {
  id: serial('id').primaryKey(),
  productId: integer('product_id').references(() => products.id, { onDelete: 'cascade' }).notNull(),
  customerId: integer('customer_id').references(() => customers.id, { onDelete: 'set null' }),
  authorName: text('author_name').notNull(),
  authorEmail: text('author_email').notNull().default(''),
  rating: integer('rating').notNull().default(5),
  title: text('title').notNull().default(''),
  comment: text('comment').notNull().default(''),
  verifiedPurchase: boolean('verified_purchase').notNull().default(false),
  status: text('status').notNull().default('pending'), // pending | approved | rejected
  showInFooter: boolean('show_in_footer').notNull().default(false),
  adminReply: text('admin_reply').notNull().default(''),
  helpfulCount: integer('helpful_count').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => [
  index('idx_product_reviews_prod_status').on(t.productId, t.status),
]);

export const googleAdsCampaigns = pgTable('google_ads_campaigns', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  campaignType: text('campaign_type').notNull().default('search'), // search | shopping | pmax | display_remarketing
  status: text('status').notNull().default('draft'), // draft | active | paused | ended
  objective: text('objective').notNull().default('sales'), // sales | traffic | roas
  dailyBudgetEur: doublePrecision('daily_budget_eur').notNull().default(20),
  targetOrdersPerMonth: integer('target_orders_per_month').notNull().default(30),
  targetAvgBasketEur: doublePrecision('target_avg_basket_eur').notNull().default(65),
  targetRoas: doublePrecision('target_roas').notNull().default(3.5),
  productIds: jsonb('product_ids').$type<number[]>().notNull().default([]),
  keywords: jsonb('keywords').$type<string[]>().notNull().default([]),
  negativeKeywords: jsonb('negative_keywords').$type<string[]>().notNull().default([]),
  impressions: integer('impressions').notNull().default(0),
  clicks: integer('clicks').notNull().default(0),
  costEur: doublePrecision('cost_eur').notNull().default(0),
  conversions: integer('conversions').notNull().default(0),
  revenueEur: doublePrecision('revenue_eur').notNull().default(0),
  googleCampaignId: text('google_campaign_id').notNull().default(''),
  aiRecommendation: text('ai_recommendation').notNull().default(''),
  notes: text('notes').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const googleAdsPayments = pgTable('google_ads_payments', {
  id: serial('id').primaryKey(),
  label: text('label').notNull(),
  amountEur: doublePrecision('amount_eur').notNull().default(0),
  dueDate: text('due_date').notNull().default(''),
  paidAt: text('paid_at').notNull().default(''),
  status: text('status').notNull().default('pending'), // pending | paid | scheduled | overdue
  paymentMethod: text('payment_method').notNull().default('CB Entreprise'),
  googleInvoiceRef: text('google_invoice_ref').notNull().default(''),
  billingThresholdEur: doublePrecision('billing_threshold_eur').notNull().default(500),
  notes: text('notes').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const googleCenterState = pgTable('google_center_state', {
  id: serial('id').primaryKey(),
  googleAdsCustomerId: text('google_ads_customer_id').notNull().default(''),
  merchantCenterId: text('merchant_center_id').notNull().default(''),
  searchConsoleProperty: text('search_console_property').notNull().default(''),
  googleTagId: text('google_tag_id').notNull().default(''),
  searchConsoleVerificationToken: text('search_console_verification_token').notNull().default(''),
  consentModeV2Enabled: boolean('consent_mode_v2_enabled').notNull().default(true),
  monthlyBudgetCapEur: doublePrecision('monthly_budget_cap_eur').notNull().default(900),
  completedSteps: jsonb('completed_steps').$type<string[]>().notNull().default([]),
  excludedShoppingProductIds: jsonb('excluded_shopping_product_ids').$type<number[]>().notNull().default([]),
  lastNewsDigest: jsonb('last_news_digest').$type<Record<string, any>>().notNull().default({}),
  noviceGoalSettings: jsonb('novice_goal_settings').$type<Record<string, any>>().notNull().default({}),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// =========================================================================
// ESPACE SAV UNIFIÉ (Modules #6 RMA, #33 Boîte SAV, #34 Templates, #116 Garanties, #124 CSAT)
// =========================================================================
export interface SavTicketMessage {
  id: string;
  senderType: 'customer' | 'agent' | 'system';
  senderName: string;
  body: string;
  createdAt: string;
}

export const savTickets = pgTable('sav_tickets', {
  id: serial('id').primaryKey(),
  ticketNumber: text('ticket_number').notNull().unique(),
  orderId: integer('order_id').references(() => orders.id, { onDelete: 'set null' }),
  orderReference: text('order_reference').notNull().default(''),
  customerId: integer('customer_id').references(() => customers.id, { onDelete: 'set null' }),
  customerName: text('customer_name').notNull().default(''),
  customerEmail: text('customer_email').notNull().default(''),
  channel: text('channel').notNull().default('boutique_directe'), // boutique_directe | amazon | cdiscount | manomano | ebay | fnac | email
  subject: text('subject').notNull(),
  category: text('category').notNull().default('question'), // question | livraison | retour | produit_defectueux | remboursement | garantie | litige
  status: text('status').notNull().default('open'), // open | waiting_customer | waiting_supplier | resolved | closed
  priority: text('priority').notNull().default('normal'), // low | normal | high | urgent
  assignedTo: text('assigned_to').notNull().default(''),
  slaHours: integer('sla_hours').notNull().default(24),
  messages: jsonb('messages').$type<SavTicketMessage[]>().notNull().default([]),
  internalNotes: text('internal_notes').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const savRmaReturns = pgTable('sav_rma_returns', {
  id: serial('id').primaryKey(),
  rmaNumber: text('rma_number').notNull().unique(),
  orderId: integer('order_id').references(() => orders.id, { onDelete: 'set null' }),
  orderReference: text('order_reference').notNull().default(''),
  customerId: integer('customer_id').references(() => customers.id, { onDelete: 'set null' }),
  customerName: text('customer_name').notNull().default(''),
  customerEmail: text('customer_email').notNull().default(''),
  reason: text('reason').notNull().default('retractation'), // retractation | defectueux | erreur_reference | colis_endommage | non_conforme
  resolutionType: text('resolution_type').notNull().default('refund'), // refund | exchange | credit_slip | repair
  status: text('status').notNull().default('requested'), // requested | approved | label_sent | in_transit | received | refunded | exchanged | rejected
  productSummary: text('product_summary').notNull().default(''),
  quantity: integer('quantity').notNull().default(1),
  returnCarrier: text('return_carrier').notNull().default(''),
  returnTrackingNumber: text('return_tracking_number').notNull().default(''),
  refundAmountEur: doublePrecision('refund_amount_eur').notNull().default(0),
  proofPhotoUrl: text('proof_photo_url').notNull().default(''),
  customerNotes: text('customer_notes').notNull().default(''),
  internalNotes: text('internal_notes').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const savQuickReplies = pgTable('sav_quick_replies', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  category: text('category').notNull().default('suivi'), // suivi | retard | retour | remboursement | garantie | litige | autre
  langIso: text('lang_iso').notNull().default('fr'),
  subject: text('subject').notNull().default(''),
  body: text('body').notNull(),
  shortcut: text('shortcut').notNull().default(''),
  usageCount: integer('usage_count').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const savWarranties = pgTable('sav_warranties', {
  id: serial('id').primaryKey(),
  orderId: integer('order_id').references(() => orders.id, { onDelete: 'set null' }),
  orderReference: text('order_reference').notNull().default(''),
  customerId: integer('customer_id').references(() => customers.id, { onDelete: 'set null' }),
  customerName: text('customer_name').notNull().default(''),
  productId: integer('product_id').references(() => products.id, { onDelete: 'set null' }),
  productName: text('product_name').notNull(),
  serialNumber: text('serial_number').notNull().default(''),
  warrantyType: text('warranty_type').notNull().default('legal_24m'), // legal_24m | extension_12m | extension_24m | extension_36m | manufacturer
  durationMonths: integer('duration_months').notNull().default(24),
  startDate: text('start_date').notNull().default(''),
  endDate: text('end_date').notNull().default(''),
  extensionPriceEur: doublePrecision('extension_price_eur').notNull().default(0),
  status: text('status').notNull().default('active'), // active | claim_open | replaced | expired
  claimNotes: text('claim_notes').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const savCsatSurveys = pgTable('sav_csat_surveys', {
  id: serial('id').primaryKey(),
  ticketId: integer('ticket_id').references(() => savTickets.id, { onDelete: 'set null' }),
  ticketNumber: text('ticket_number').notNull().default(''),
  orderReference: text('order_reference').notNull().default(''),
  customerName: text('customer_name').notNull().default(''),
  channel: text('channel').notNull().default('boutique_directe'),
  rating: integer('rating').notNull().default(5), // 1..5
  npsScore: integer('nps_score').notNull().default(9), // 0..10
  resolvedInHours: doublePrecision('resolved_in_hours').notNull().default(4),
  comment: text('comment').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// =========================================================================
// DEVISES, GARANTIES, ÉTATS PRODUITS & CENTRE CRON MARKETPLACES
// =========================================================================
export const currencies = pgTable('currencies', {
  id: serial('id').primaryKey(),
  isoCode: text('iso_code').notNull().unique(),
  name: text('name').notNull(),
  symbol: text('symbol').notNull(),
  exchangeRate: doublePrecision('exchange_rate').notNull().default(1),
  decimals: integer('decimals').notNull().default(2),
  symbolPosition: text('symbol_position').notNull().default('after'), // before | after
  isDefault: boolean('is_default').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
  lastRateUpdatedAt: timestamp('last_rate_updated_at').defaultNow().notNull(),
});

export const productWarranties = pgTable('product_warranties', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  durationMonths: integer('duration_months').notNull().default(24),
  description: text('description').notNull().default(''),
  translations: jsonb('translations').$type<Record<string, { name: string; description: string }>>().notNull().default({}),
  showOnStorefront: boolean('show_on_storefront').notNull().default(true),
  showOnPdf: boolean('show_on_pdf').notNull().default(true),
  isDefault: boolean('is_default').notNull().default(false),
  sortOrder: integer('sort_order').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const productConditions = pgTable('product_conditions', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  googleCondition: text('google_condition').notNull().default('new'), // new | refurbished | used
  marketplaceCode: text('marketplace_code').notNull().default('NEW'),
  badgeColor: text('badge_color').notNull().default('#16A34A'),
  translations: jsonb('translations').$type<Record<string, { name: string; description: string }>>().notNull().default({}),
  showOnStorefront: boolean('show_on_storefront').notNull().default(true),
  showOnPdf: boolean('show_on_pdf').notNull().default(true),
  isDefault: boolean('is_default').notNull().default(false),
  sortOrder: integer('sort_order').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const cronExecutionLogs = pgTable('cron_execution_logs', {
  id: serial('id').primaryKey(),
  marketplaceCode: text('marketplace_code').notNull().default('all'),
  marketplaceName: text('marketplace_name').notNull().default('Master CRON'),
  taskType: text('task_type').notNull().default('master'), // master | import_orders | push_tracking | sync_offers | sync_catalog | event_oos | event_tracking
  triggerSource: text('trigger_source').notNull().default('manual'), // master_cron | task_cron | manual | event_queue | retry
  status: text('status').notNull().default('success'), // success | warning | error | queued
  durationMs: integer('duration_ms').notNull().default(0),
  itemsProcessed: integer('items_processed').notNull().default(0),
  ordersImported: integer('orders_imported').notNull().default(0),
  trackingsPushed: integer('trackings_pushed').notNull().default(0),
  offersSynced: integer('offers_synced').notNull().default(0),
  message: text('message').notNull().default(''),
  details: jsonb('details').$type<Record<string, any>>().notNull().default({}),
  retryCount: integer('retry_count').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (t) => [
  index('idx_cron_logs_mp_created').on(t.marketplaceCode, t.createdAt),
]);

export const cookieConsents = pgTable('cookie_consents', {
  id: serial('id').primaryKey(),
  visitorId: text('visitor_id').notNull(),
  ipHash: text('ip_hash').notNull().default(''),
  essential: boolean('essential').notNull().default(true),
  analytics: boolean('analytics').notNull().default(false),
  marketing: boolean('marketing').notNull().default(false),
  preferences: boolean('preferences').notNull().default(false),
  consentVersion: text('consent_version').notNull().default('v1'),
  userAgent: text('user_agent').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => [
  index('idx_cookie_consents_visitor').on(t.visitorId),
]);

export const giftCards = pgTable('gift_cards', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  initialAmountEur: doublePrecision('initial_amount_eur').notNull().default(50),
  remainingBalanceEur: doublePrecision('remaining_balance_eur').notNull().default(50),
  currency: text('currency').notNull().default('EUR'),
  purchaserEmail: text('purchaser_email').notNull().default(''),
  purchaserName: text('purchaser_name').notNull().default(''),
  recipientEmail: text('recipient_email').notNull().default(''),
  recipientName: text('recipient_name').notNull().default(''),
  personalMessage: text('personal_message').notNull().default(''),
  status: text('status').notNull().default('active'), // active | used | expired | disabled
  orderReference: text('order_reference').notNull().default(''),
  expiresAt: timestamp('expires_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const loyaltyLedger = pgTable('loyalty_ledger', {
  id: serial('id').primaryKey(),
  customerId: integer('customer_id').references(() => customers.id, { onDelete: 'set null' }),
  customerEmail: text('customer_email').notNull(),
  type: text('type').notNull().default('earn_order'), // earn_order | redeem_order | referral_bonus_referrer | referral_bonus_referee | manual_adjust
  pointsDelta: integer('points_delta').notNull().default(0),
  euroValue: doublePrecision('euro_value').notNull().default(0),
  orderReference: text('order_reference').notNull().default(''),
  referralCode: text('referral_code').notNull().default(''),
  note: text('note').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (t) => [
  index('idx_loyalty_ledger_email').on(t.customerEmail),
]);

// ============================================================================
// SCALABILITÉ HAUTE PERFORMANCE : JOBS ASYNCHRONES, VERROUS CRON, IDEMPOTENCE,
// DELTA SYNC PRIX, COUPE-CIRCUIT API FOURNISSEURS & CDN MÉDIAS
// ============================================================================
export const backgroundJobs = pgTable('background_jobs', {
  id: serial('id').primaryKey(),
  jobType: text('job_type').notNull(), // cron_sync | supplier_stock_price | bulk_product_edit | media_optimize | offsite_backup | delta_sync | email_batch
  title: text('title').notNull().default('Tâche asynchrone'),
  supplierId: integer('supplier_id').references(() => suppliers.id, { onDelete: 'set null' }),
  status: text('status').notNull().default('pending'), // pending | running | completed | failed | dead_letter | cancelled
  priority: integer('priority').notNull().default(5),
  payload: jsonb('payload').$type<Record<string, any>>().notNull().default({}),
  totalItems: integer('total_items').notNull().default(0),
  processedItems: integer('processed_items').notNull().default(0),
  successCount: integer('success_count').notNull().default(0),
  errorCount: integer('error_count').notNull().default(0),
  attempts: integer('attempts').notNull().default(0),
  maxAttempts: integer('max_attempts').notNull().default(3),
  nextRetryAt: timestamp('next_retry_at'),
  lockedBy: text('locked_by').notNull().default(''),
  lockedAt: timestamp('locked_at'),
  startedAt: timestamp('started_at'),
  completedAt: timestamp('completed_at'),
  lastError: text('last_error').notNull().default(''),
  resultSummary: jsonb('result_summary').$type<Record<string, any>>().notNull().default({}),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => [
  index('idx_bg_jobs_status_priority').on(t.status, t.priority, t.createdAt),
  index('idx_bg_jobs_type').on(t.jobType),
]);

export const cronLocks = pgTable('cron_locks', {
  lockKey: text('lock_key').primaryKey(),
  ownerId: text('owner_id').notNull(),
  acquiredAt: timestamp('acquired_at').defaultNow().notNull(),
  expiresAt: timestamp('expires_at').notNull(),
  meta: jsonb('meta').$type<Record<string, any>>().notNull().default({}),
});

export const webhookIdempotencyEvents = pgTable('webhook_idempotency_events', {
  id: serial('id').primaryKey(),
  provider: text('provider').notNull(), // stripe | paypal | mypos | sunsky | cj | marketplace | import
  eventKey: text('event_key').notNull().unique(),
  eventType: text('event_type').notNull().default('webhook'),
  status: text('status').notNull().default('processed'), // processed | duplicate_ignored | failed
  payloadHash: text('payload_hash').notNull().default(''),
  responseCode: integer('response_code').notNull().default(200),
  meta: jsonb('meta').$type<Record<string, any>>().notNull().default({}),
  processedAt: timestamp('processed_at').defaultNow().notNull(),
}, (t) => [
  index('idx_webhook_idemp_provider_time').on(t.provider, t.processedAt),
]);

export const supplierDeltaSnapshots = pgTable('supplier_delta_snapshots', {
  id: serial('id').primaryKey(),
  supplierId: integer('supplier_id').references(() => suppliers.id, { onDelete: 'cascade' }),
  productId: integer('product_id').references(() => products.id, { onDelete: 'cascade' }).notNull(),
  supplierSku: text('supplier_sku').notNull().default(''),
  contentHash: text('content_hash').notNull().default(''),
  lastPurchasePriceHt: doublePrecision('last_purchase_price_ht').notNull().default(0),
  previousPurchasePriceHt: doublePrecision('previous_purchase_price_ht').notNull().default(0),
  priceDeltaPct: doublePrecision('price_delta_pct').notNull().default(0),
  lastStock: integer('last_stock').notNull().default(0),
  previousStock: integer('previous_stock').notNull().default(0),
  quarantined: boolean('quarantined').notNull().default(false),
  quarantineReason: text('quarantine_reason').notNull().default(''),
  syncedAt: timestamp('synced_at').defaultNow().notNull(),
}, (t) => [
  index('idx_delta_snap_prod_sup').on(t.productId, t.supplierId),
  index('idx_delta_snap_quarantine').on(t.quarantined, t.syncedAt),
]);

export const supplierApiHealth = pgTable('supplier_api_health', {
  id: serial('id').primaryKey(),
  supplierId: integer('supplier_id').references(() => suppliers.id, { onDelete: 'cascade' }).notNull().unique(),
  supplierName: text('supplier_name').notNull(),
  requestsPerSecondLimit: doublePrecision('requests_per_second_limit').notNull().default(2),
  consecutiveFailures: integer('consecutive_failures').notNull().default(0),
  circuitState: text('circuit_state').notNull().default('closed'), // closed | open | half_open
  circuitOpenedAt: timestamp('circuit_opened_at'),
  cooldownMinutes: integer('cooldown_minutes').notNull().default(15),
  stockDropGuardPct: integer('stock_drop_guard_pct').notNull().default(80),
  lastRequestAt: timestamp('last_request_at'),
  lastSuccessAt: timestamp('last_success_at'),
  lastErrorAt: timestamp('last_error_at'),
  lastErrorMessage: text('last_error_message').notNull().default(''),
  totalRequests24h: integer('total_requests_24h').notNull().default(0),
  totalErrors24h: integer('total_errors_24h').notNull().default(0),
  avgLatencyMs: integer('avg_latency_ms').notNull().default(0),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const mediaCdnAssets = pgTable('media_cdn_assets', {
  id: serial('id').primaryKey(),
  productId: integer('product_id').references(() => products.id, { onDelete: 'cascade' }).notNull(),
  sourceUrl: text('source_url').notNull(),
  cdnUrl: text('cdn_url').notNull().default(''),
  storageProvider: text('storage_provider').notNull().default('local_proxy'), // local_proxy | s3 | cloudflare_r2 | gcs
  format: text('format').notNull().default('webp'), // webp | avif | original
  width: integer('width').notNull().default(0),
  height: integer('height').notNull().default(0),
  originalSizeBytes: integer('original_size_bytes').notNull().default(0),
  optimizedSizeBytes: integer('optimized_size_bytes').notNull().default(0),
  status: text('status').notNull().default('pending'), // pending | optimized | broken | failed
  lastError: text('last_error').notNull().default(''),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => [
  index('idx_media_cdn_product_status').on(t.productId, t.status),
]);

// =========================================================================
// TIKTOK LIVE AUCTIONS & SHOP SYNC
// =========================================================================
export const tiktokLiveSessions = pgTable('tiktok_live_sessions', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  tiktokLiveId: text('tiktok_live_id').notNull().default(''),
  status: text('status').notNull().default('active'), // active | ended
  startedAt: timestamp('started_at').defaultNow().notNull(),
  endedAt: timestamp('ended_at'),
  notes: text('notes').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const tiktokLiveAuctions = pgTable('tiktok_live_auctions', {
  id: serial('id').primaryKey(),
  lotNumber: text('lot_number').notNull(),
  sessionId: integer('session_id').references(() => tiktokLiveSessions.id, { onDelete: 'set null' }),
  productId: integer('product_id').references(() => products.id, { onDelete: 'set null' }),
  variantId: integer('variant_id').references(() => productVariants.id, { onDelete: 'set null' }),
  productSku: text('product_sku').notNull().default(''),
  productEan: text('product_ean').notNull().default(''),
  productTitle: text('product_title').notNull(),
  productImageUrl: text('product_image_url').notNull().default(''),
  recommendedPriceTtc: doublePrecision('recommended_price_ttc').notNull().default(0),
  saleType: text('sale_type').notNull().default('live_auction'), // live_auction | live_flash | fixed_live | tiktok_shop
  status: text('status').notNull().default('draft'), // draft | live | awaiting_payment | paid | expired_unpaid | failed_payment | cancelled | relisted
  startingPriceTtc: doublePrecision('starting_price_ttc').notNull().default(1),
  bidStepEur: doublePrecision('bid_step_eur').notNull().default(2),
  reservePriceTtc: doublePrecision('reserve_price_ttc').notNull().default(0),
  winningPriceTtc: doublePrecision('winning_price_ttc').notNull().default(0),
  quantity: integer('quantity').notNull().default(1),
  auctionDurationSec: integer('auction_duration_sec').notNull().default(30),
  paymentTimeoutSec: integer('payment_timeout_sec').notNull().default(300),
  startedAt: timestamp('started_at'),
  endedAt: timestamp('ended_at'),
  paymentDeadlineAt: timestamp('payment_deadline_at'),
  paidAt: timestamp('paid_at'),
  cancelledAt: timestamp('cancelled_at'),
  cancelReason: text('cancel_reason').notNull().default(''),
  buyerTiktokHandle: text('buyer_tiktok_handle').notNull().default(''),
  buyerFullName: text('buyer_full_name').notNull().default(''),
  buyerEmail: text('buyer_email').notNull().default(''),
  buyerPhone: text('buyer_phone').notNull().default(''),
  buyerAddress: text('buyer_address').notNull().default(''),
  buyerPostalCode: text('buyer_postal_code').notNull().default(''),
  buyerCity: text('buyer_city').notNull().default(''),
  buyerCountry: text('buyer_country').notNull().default('FR'),
  customerId: integer('customer_id').references(() => customers.id, { onDelete: 'set null' }),
  orderId: integer('order_id').references(() => orders.id, { onDelete: 'set null' }),
  orderNumber: text('order_number').notNull().default(''),
  stockReserved: boolean('stock_reserved').notNull().default(false),
  stockDeducted: boolean('stock_deducted').notNull().default(false),
  tiktokAuctionRef: text('tiktok_auction_ref').notNull().default(''),
  tiktokOrderRef: text('tiktok_order_ref').notNull().default(''),
  paymentStatus: text('payment_status').notNull().default('pending'), // pending | paid | failed | expired | cancelled | refunded
  notes: text('notes').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => [
  index('idx_tiktok_auctions_status').on(t.status, t.createdAt),
  index('idx_tiktok_auctions_product').on(t.productId),
  index('idx_tiktok_auctions_session').on(t.sessionId),
]);

// =========================================================================
// ACHATS CHEZ FOURNISSEURS (Réassort entrepôt, Réception scanner, Stock réel)
// =========================================================================
export interface SupplierRestockStatusEvent {
  status: string;
  date: string;
  note: string;
  by: string;
}

export const supplierRestockOrders = pgTable('supplier_restock_orders', {
  id: serial('id').primaryKey(),
  orderNumber: text('order_number').notNull().unique(),
  supplierId: integer('supplier_id').references(() => suppliers.id, { onDelete: 'set null' }),
  supplierName: text('supplier_name').notNull(),
  supplierCode: text('supplier_code').notNull().default(''),
  supplierOrderRef: text('supplier_order_ref').notNull().default(''),
  status: text('status').notNull().default('brouillon'), // brouillon | commandee | en_preparation | expediee | recue_partielle | recue | annulee
  priceMode: text('price_mode').notNull().default('ht'), // ht | ttc
  vatRate: doublePrecision('vat_rate').notNull().default(20),
  shippingCostHt: doublePrecision('shipping_cost_ht').notNull().default(0),
  shippingCostTtc: doublePrecision('shipping_cost_ttc').notNull().default(0),
  shippingVatRate: doublePrecision('shipping_vat_rate').notNull().default(20),
  otherFeesHt: doublePrecision('other_fees_ht').notNull().default(0),
  otherFeesTtc: doublePrecision('other_fees_ttc').notNull().default(0),
  otherFeesLabel: text('other_fees_label').notNull().default('Frais divers'),
  currency: text('currency').notNull().default('EUR'),
  itemsTotalHt: doublePrecision('items_total_ht').notNull().default(0),
  itemsTotalTtc: doublePrecision('items_total_ttc').notNull().default(0),
  taxTotal: doublePrecision('tax_total').notNull().default(0),
  totalHt: doublePrecision('total_ht').notNull().default(0),
  totalTtc: doublePrecision('total_ttc').notNull().default(0),
  orderedAt: timestamp('ordered_at'),
  preparingAt: timestamp('preparing_at'),
  shippedAt: timestamp('shipped_at'),
  expectedDeliveryAt: timestamp('expected_delivery_at'),
  receivedAt: timestamp('received_at'),
  statusHistory: jsonb('status_history').$type<SupplierRestockStatusEvent[]>().notNull().default([]),
  carrierName: text('carrier_name').notNull().default(''),
  trackingNumber: text('tracking_number').notNull().default(''),
  trackingUrl: text('tracking_url').notNull().default(''),
  stockApplied: boolean('stock_applied').notNull().default(false),
  stockAppliedAt: timestamp('stock_applied_at'),
  stockAppliedBy: text('stock_applied_by').notNull().default(''),
  receptionStatus: text('reception_status').notNull().default('en_attente'), // en_attente | en_cours | validee_ok | problemes_detectes
  receptionValidatedAt: timestamp('reception_validated_at'),
  receptionValidatedBy: text('reception_validated_by').notNull().default(''),
  receptionNotes: text('reception_notes').notNull().default(''),
  notes: text('notes').notNull().default(''),
  createdBy: text('created_by').notNull().default('Admin'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => [
  index('idx_restock_orders_status').on(t.status, t.createdAt),
  index('idx_restock_orders_supplier').on(t.supplierId),
]);

export const supplierRestockOrderItems = pgTable('supplier_restock_order_items', {
  id: serial('id').primaryKey(),
  restockOrderId: integer('restock_order_id').references(() => supplierRestockOrders.id, { onDelete: 'cascade' }).notNull(),
  productId: integer('product_id').references(() => products.id, { onDelete: 'set null' }),
  variantId: integer('variant_id').references(() => productVariants.id, { onDelete: 'set null' }),
  productName: text('product_name').notNull(),
  variantLabel: text('variant_label').notNull().default(''),
  imageUrl: text('image_url').notNull().default(''),
  ourSku: text('our_sku').notNull().default(''),
  supplierSku: text('supplier_sku').notNull().default(''),
  manufacturerCode: text('manufacturer_code').notNull().default(''),
  ean13: text('ean13').notNull().default(''),
  quantityOrdered: integer('quantity_ordered').notNull().default(1),
  quantityReceived: integer('quantity_received').notNull().default(0),
  quantityAppliedToStock: integer('quantity_applied_to_stock').notNull().default(0),
  vatRate: doublePrecision('vat_rate').notNull().default(20),
  unitPriceHt: doublePrecision('unit_price_ht').notNull().default(0),
  unitPriceTtc: doublePrecision('unit_price_ttc').notNull().default(0),
  lineTotalHt: doublePrecision('line_total_ht').notNull().default(0),
  lineTotalTtc: doublePrecision('line_total_ttc').notNull().default(0),
  hasIssue: boolean('has_issue').notNull().default(false),
  issueType: text('issue_type').notNull().default(''), // manquant | excedent | endommage | erreur_reference | non_conforme | date_courte | autre
  issueQuantity: integer('issue_quantity').notNull().default(0),
  issueNote: text('issue_note').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (t) => [
  index('idx_restock_items_order').on(t.restockOrderId),
  index('idx_restock_items_product').on(t.productId, t.variantId),
  index('idx_restock_items_ean').on(t.ean13),
  index('idx_restock_items_sku').on(t.ourSku),
]);

export const supplierRestockDocuments = pgTable('supplier_restock_documents', {
  id: serial('id').primaryKey(),
  restockOrderId: integer('restock_order_id').references(() => supplierRestockOrders.id, { onDelete: 'cascade' }).notNull(),
  docType: text('doc_type').notNull().default('facture_fournisseur'), // bon_commande_fournisseur | facture_fournisseur | bon_livraison | avoir_fournisseur | bordereau_transport | certificat_douane | autre
  title: text('title').notNull(),
  fileName: text('file_name').notNull(),
  originalFileName: text('original_file_name').notNull().default(''),
  mimeType: text('mime_type').notNull().default('application/pdf'),
  fileDataUrl: text('file_data_url').notNull(),
  fileSizeBytes: integer('file_size_bytes').notNull().default(0),
  convertedFromOriginal: boolean('converted_from_original').notNull().default(false),
  documentRef: text('document_ref').notNull().default(''),
  documentDate: text('document_date').notNull().default(''),
  amountHt: doublePrecision('amount_ht').notNull().default(0),
  vatRate: doublePrecision('vat_rate').notNull().default(20),
  amountVat: doublePrecision('amount_vat').notNull().default(0),
  amountTtc: doublePrecision('amount_ttc').notNull().default(0),
  notes: text('notes').notNull().default(''),
  sendToAccounting: boolean('send_to_accounting').notNull().default(true),
  accountingDocumentId: integer('accounting_document_id').references(() => accountingDocuments.id, { onDelete: 'set null' }),
  uploadedBy: text('uploaded_by').notNull().default('Admin'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (t) => [
  index('idx_restock_docs_order').on(t.restockOrderId, t.createdAt),
  index('idx_restock_docs_type').on(t.docType),
  index('idx_restock_docs_acc').on(t.accountingDocumentId),
]);

// ============================================================================
// PRÉPARATION GROUPÉE PAR CHARIOT (WAVE PICKING / PICK-TO-CART)
// ============================================================================
export interface WaveCartSlot {
  slotIndex: number; // Bac #1..#50
  orderId: number;
  orderRef: string;
  customerName: string;
  carrierName: string;
  shippingMethod: string;
  itemsCount: number;
  pickedCount: number;
  status: 'en_attente' | 'en_cours' | 'pret' | 'anomalie';
}

export interface WavePickLineSlotAllocation {
  slotIndex: number;
  orderId: number;
  orderRef: string;
  qtyNeeded: number;
  qtyPicked: number;
}

export interface WavePickLine {
  lineKey: string;
  productId: number | null;
  variantId: number | null;
  sku: string;
  supplierSku: string;
  ean13: string;
  mpn: string;
  productName: string;
  variantLabel: string;
  depotLocation: string;
  imageUrl: string;
  stockInternal: number;
  totalQty: number;
  pickedQty: number;
  shortageQty: number;
  shortageReason: string;
  slots: WavePickLineSlotAllocation[];
}

export const pickingWaves = pgTable('picking_waves', {
  id: serial('id').primaryKey(),
  waveNumber: text('wave_number').notNull().unique(),
  status: text('status').notNull().default('en_cours'), // en_cours | tri_termine | expediee | annulee
  assignedPicker: text('assigned_picker').notNull().default('Magasinier'),
  cartName: text('cart_name').notNull().default('Chariot #1'),
  totalOrders: integer('total_orders').notNull().default(0),
  totalUnits: integer('total_units').notNull().default(0),
  pickedUnits: integer('picked_units').notNull().default(0),
  orderIds: jsonb('order_ids').$type<number[]>().notNull().default([]),
  cartSlots: jsonb('cart_slots').$type<WaveCartSlot[]>().notNull().default([]),
  pickLines: jsonb('pick_lines').$type<WavePickLine[]>().notNull().default([]),
  notes: text('notes').notNull().default(''),
  startedAt: timestamp('started_at').defaultNow().notNull(),
  completedAt: timestamp('completed_at'),
  createdBy: text('created_by').notNull().default('Admin'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => [
  index('idx_picking_waves_status').on(t.status, t.createdAt),
]);

// ============================================================================
// COMPTA EBP : ÉCHÉANCIER 411/401 & SEPA, NOTES DE FRAIS / IK, IMMOBILISATIONS
// ============================================================================
export const accountingLedgerItems = pgTable('accounting_ledger_items', {
  id: serial('id').primaryKey(),
  partyType: text('party_type').notNull().default('fournisseur_401'), // client_411 | fournisseur_401
  partyName: text('party_name').notNull(),
  auxiliaryAccount: text('auxiliary_account').notNull().default(''),
  iban: text('iban').notNull().default(''),
  bic: text('bic').notNull().default(''),
  pieceRef: text('piece_ref').notNull(),
  issueDate: text('issue_date').notNull(),
  dueDate: text('due_date').notNull(),
  amountTotal: doublePrecision('amount_total').notNull().default(0),
  amountPaid: doublePrecision('amount_paid').notNull().default(0),
  status: text('status').notNull().default('a_ech'), // a_ech | en_retard | partiel | solde
  lettrageCode: text('lettrage_code').notNull().default(''),
  reminderCount: integer('reminder_count').notNull().default(0),
  lastReminderAt: timestamp('last_reminder_at'),
  sepaBatchId: text('sepa_batch_id').notNull().default(''),
  orderId: integer('order_id').references(() => orders.id, { onDelete: 'set null' }),
  restockOrderId: integer('restock_order_id').references(() => supplierRestockOrders.id, { onDelete: 'set null' }),
  accountingEntryId: integer('accounting_entry_id').references(() => accountingEntries.id, { onDelete: 'set null' }),
  notes: text('notes').notNull().default(''),
  createdBy: text('created_by').notNull().default('Comptable'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => [
  index('idx_acc_ledger_party_due').on(t.partyType, t.dueDate),
  index('idx_acc_ledger_status').on(t.status),
]);

export const accountingExpenseReports = pgTable('accounting_expense_reports', {
  id: serial('id').primaryKey(),
  reportNumber: text('report_number').notNull().unique(),
  employeeId: integer('employee_id').references(() => employees.id, { onDelete: 'set null' }),
  employeeName: text('employee_name').notNull(),
  expenseDate: text('expense_date').notNull(),
  category: text('category').notNull().default('repas'), // repas | hotel | carburant | peage_parking | materiel | kilometrique | autre
  merchant: text('merchant').notNull().default(''),
  description: text('description').notNull(),
  kmDistance: doublePrecision('km_distance').notNull().default(0),
  vehicleFiscalHp: integer('vehicle_fiscal_hp').notNull().default(5),
  kmRateApplied: doublePrecision('km_rate_applied').notNull().default(0),
  amountHt: doublePrecision('amount_ht').notNull().default(0),
  vatRate: doublePrecision('vat_rate').notNull().default(20),
  amountVat: doublePrecision('amount_vat').notNull().default(0),
  amountTtc: doublePrecision('amount_ttc').notNull().default(0),
  receiptFileName: text('receipt_file_name').notNull().default(''),
  receiptDataUrl: text('receipt_data_url').notNull().default(''),
  accountNumber: text('account_number').notNull().default('625600'),
  status: text('status').notNull().default('soumise'), // brouillon | soumise | validee | comptabilisee | rejetee
  reviewedBy: text('reviewed_by').notNull().default(''),
  accountingPieceRef: text('accounting_piece_ref').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => [
  index('idx_acc_expense_date').on(t.expenseDate),
  index('idx_acc_expense_status').on(t.status),
]);

export const accountingFixedAssets = pgTable('accounting_fixed_assets', {
  id: serial('id').primaryKey(),
  assetCode: text('asset_code').notNull().unique(),
  name: text('name').notNull(),
  category: text('category').notNull().default('2183_materiel_info'), // 205_logiciels | 2181_installations | 2182_vehicules | 2183_materiel_info | 2184_mobilier | 215_outillage
  accountAsset: text('account_asset').notNull().default('218300'),
  accountAmort: text('account_amort').notNull().default('281830'),
  accountDotation: text('account_dotation').notNull().default('681120'),
  acquisitionDate: text('acquisition_date').notNull(),
  commissioningDate: text('commissioning_date').notNull(),
  supplierName: text('supplier_name').notNull().default(''),
  acquisitionCostHt: doublePrecision('acquisition_cost_ht').notNull().default(0),
  residualValueHt: doublePrecision('residual_value_ht').notNull().default(0),
  durationYears: integer('duration_years').notNull().default(3),
  depreciationMode: text('depreciation_mode').notNull().default('lineaire'), // lineaire | degressif
  status: text('status').notNull().default('en_service'), // en_service | cede | amorti
  lastBookedYear: integer('last_booked_year').notNull().default(0),
  notes: text('notes').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => [
  index('idx_acc_fixed_assets_status').on(t.status),
]);

// ============================================================================
// VISITEURS EN LIGNE & ROBOTS (Temps réel, Clients, IP, Géolocalisation & Historique)
// ============================================================================
export interface VisitorCartItemSnapshot {
  productId: number;
  variantId?: number | null;
  sku: string;
  name: string;
  variantLabel?: string;
  qty: number;
  unitPriceTtc: number;
}

export const visitorSessions = pgTable('visitor_sessions', {
  id: serial('id').primaryKey(),
  sessionKey: text('session_key').notNull().unique(),
  visitorType: text('visitor_type').notNull().default('human'), // human | bot | suspicious
  botName: text('bot_name').notNull().default(''),
  botCategory: text('bot_category').notNull().default(''), // search_engine | ai_crawler | social_preview | seo_tool | monitoring | scraper | ''
  customerId: integer('customer_id').references(() => customers.id, { onDelete: 'set null' }),
  customerName: text('customer_name').notNull().default(''),
  customerEmail: text('customer_email').notNull().default(''),
  ipAddress: text('ip_address').notNull().default(''),
  countryCode: text('country_code').notNull().default(''),
  countryName: text('country_name').notNull().default(''),
  region: text('region').notNull().default(''),
  city: text('city').notNull().default(''),
  latitude: doublePrecision('latitude'),
  longitude: doublePrecision('longitude'),
  isp: text('isp').notNull().default(''),
  userAgent: text('user_agent').notNull().default(''),
  deviceType: text('device_type').notNull().default('desktop'), // desktop | mobile | tablet | bot
  browser: text('browser').notNull().default(''),
  os: text('os').notNull().default(''),
  languageIso: text('language_iso').notNull().default('fr'),
  source: text('source').notNull().default('direct'),
  referrer: text('referrer').notNull().default(''),
  landingUrl: text('landing_url').notNull().default(''),
  utmSource: text('utm_source').notNull().default(''),
  utmMedium: text('utm_medium').notNull().default(''),
  utmCampaign: text('utm_campaign').notNull().default(''),
  entryPath: text('entry_path').notNull().default('/'),
  currentPath: text('current_path').notNull().default('/'),
  currentPageTitle: text('current_page_title').notNull().default(''),
  currentPageType: text('current_page_type').notNull().default('home'),
  currentProductId: integer('current_product_id'),
  behaviorStage: text('behavior_stage').notNull().default('browsing'), // browsing | viewing_product | cart | registering | logging_in | checkout | paying | payment_module_redirect | order_confirmed
  behaviorLabel: text('behavior_label').notNull().default(''),
  pageViewsCount: integer('page_views_count').notNull().default(1),
  cartItemsCount: integer('cart_items_count').notNull().default(0),
  cartTotalTtc: doublePrecision('cart_total_ttc').notNull().default(0),
  cartItemsJson: jsonb('cart_items_json').$type<VisitorCartItemSnapshot[]>().notNull().default([]),
  exitPath: text('exit_path').notNull().default(''),
  exitedAt: timestamp('exited_at'),
  firstSeenAt: timestamp('first_seen_at').defaultNow().notNull(),
  lastSeenAt: timestamp('last_seen_at').defaultNow().notNull(),
}, (t) => [
  index('idx_visitor_sessions_last_seen').on(t.lastSeenAt),
  index('idx_visitor_sessions_type').on(t.visitorType),
  index('idx_visitor_sessions_customer').on(t.customerId),
  index('idx_visitor_sessions_ip').on(t.ipAddress),
]);

export const visitorActivityLogs = pgTable('visitor_activity_logs', {
  id: serial('id').primaryKey(),
  sessionId: integer('session_id').references(() => visitorSessions.id, { onDelete: 'cascade' }),
  sessionKey: text('session_key').notNull(),
  visitorType: text('visitor_type').notNull().default('human'), // human | bot | suspicious
  botName: text('bot_name').notNull().default(''),
  customerId: integer('customer_id'),
  customerEmail: text('customer_email').notNull().default(''),
  ipAddress: text('ip_address').notNull().default(''),
  locationLabel: text('location_label').notNull().default(''),
  countryCode: text('country_code').notNull().default(''),
  pageType: text('page_type').notNull().default('home'),
  path: text('path').notNull().default('/'),
  pageTitle: text('page_title').notNull().default(''),
  productId: integer('product_id'),
  categoryId: integer('category_id'),
  referrer: text('referrer').notNull().default(''),
  userAgent: text('user_agent').notNull().default(''),
  deviceType: text('device_type').notNull().default('desktop'),
  durationSec: integer('duration_sec').notNull().default(0),
  eventType: text('event_type').notNull().default('pageview'), // pageview | heartbeat | cart_update | registering | checkout | paying | exit | bot_hit
  details: text('details').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (t) => [
  index('idx_visitor_logs_created').on(t.createdAt),
  index('idx_visitor_logs_session').on(t.sessionKey),
  index('idx_visitor_logs_type').on(t.visitorType),
  index('idx_visitor_logs_customer').on(t.customerId),
]);

// ============================================================================
// EXPÉDITIONS, COLISAGE & AFFRANCHISSEMENT ÉTIQUETTES TRANSPORTEURS (NATIF)
// ============================================================================
export interface ShippingRecipientSnapshot {
  firstName: string;
  lastName: string;
  company: string;
  address1: string;
  address2: string;
  postalCode: string;
  city: string;
  countryIso: string;
  phone: string;
  email: string;
}

export interface ShippingCustomsData {
  enabled: boolean;
  category: 'merchandise' | 'gift' | 'documents' | 'commercial_sample' | 'returned_goods';
  hsCode: string;
  originCountryIso: string;
  declaredValueEur: number;
  contentsDescription: string;
}

// ============================================================================
// CONSOMMABLES ENTREPÔT, FOURNISSEURS, COMMANDES & SYNCHRO EXPÉDITIONS / EBP
// ============================================================================
export const consumableSuppliers = pgTable('consumable_suppliers', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  websiteUrl: text('website_url').notNull().default(''),
  contactEmail: text('contact_email').notNull().default(''),
  contactPhone: text('contact_phone').notNull().default(''),
  accountNumberEbp: text('account_number_ebp').notNull().default('401000'),
  auxiliaryAccount: text('auxiliary_account').notNull().default(''),
  notes: text('notes').notNull().default(''),
  isDefault: boolean('is_default').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(10),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (t) => [
  index('idx_conso_suppliers_active').on(t.isActive, t.sortOrder),
]);

export const consumables = pgTable('consumables', {
  id: serial('id').primaryKey(),
  sku: text('sku').notNull().unique(),
  name: text('name').notNull(),
  category: text('category').notNull().default('box'), // envelope | extra_flat | box | tube | tape | label_roll | toner | protection | other
  supplierId: integer('supplier_id').references(() => consumableSuppliers.id, { onDelete: 'set null' }),
  supplierProductRef: text('supplier_product_ref').notNull().default(''),
  supplierProductUrl: text('supplier_product_url').notNull().default(''),
  photoUrl: text('photo_url').notNull().default(''),
  purchasePriceHt: doublePrecision('purchase_price_ht').notNull().default(0),
  vatRate: doublePrecision('vat_rate').notNull().default(20),
  purchasePriceTtc: doublePrecision('purchase_price_ttc').notNull().default(0),
  unitLabel: text('unit_label').notNull().default('pièce'),
  packQuantity: integer('pack_quantity').notNull().default(1),
  stockCurrent: integer('stock_current').notNull().default(0),
  stockIncoming: integer('stock_incoming').notNull().default(0),
  alertThreshold: integer('alert_threshold').notNull().default(10),
  maxLengthCm: doublePrecision('max_length_cm').notNull().default(25),
  maxWidthCm: doublePrecision('max_width_cm').notNull().default(18),
  maxHeightCm: doublePrecision('max_height_cm').notNull().default(10),
  tareWeightGrams: integer('tare_weight_grams').notNull().default(50),
  maxWeightKg: doublePrecision('max_weight_kg').notNull().default(5),
  isLettreSuivieCompatible: boolean('is_lettre_suivie_compatible').notNull().default(false),
  useInShippingHub: boolean('use_in_shipping_hub').notNull().default(false),
  accountingAccount: text('accounting_account').notNull().default('602600'),
  notes: text('notes').notNull().default(''),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => [
  index('idx_consumables_cat_active').on(t.category, t.isActive),
  index('idx_consumables_supplier').on(t.supplierId),
  index('idx_consumables_shipping').on(t.useInShippingHub, t.isActive),
]);

export const consumableOrders = pgTable('consumable_orders', {
  id: serial('id').primaryKey(),
  orderNumber: text('order_number').notNull().unique(),
  supplierId: integer('supplier_id').references(() => consumableSuppliers.id, { onDelete: 'set null' }),
  supplierName: text('supplier_name').notNull(),
  status: text('status').notNull().default('a_commander'), // a_commander | en_cours | expediee | recue_partiel | recue | annulee
  supplierOrderRef: text('supplier_order_ref').notNull().default(''),
  carrierName: text('carrier_name').notNull().default(''),
  trackingNumber: text('tracking_number').notNull().default(''),
  trackingUrl: text('tracking_url').notNull().default(''),
  shippingCostHt: doublePrecision('shipping_cost_ht').notNull().default(0),
  vatRate: doublePrecision('vat_rate').notNull().default(20),
  totalHt: doublePrecision('total_ht').notNull().default(0),
  taxTotal: doublePrecision('tax_total').notNull().default(0),
  totalTtc: doublePrecision('total_ttc').notNull().default(0),
  ebpSynced: boolean('ebp_synced').notNull().default(false),
  ebpPieceRef: text('ebp_piece_ref').notNull().default(''),
  ebpAccountingDocId: integer('ebp_accounting_doc_id').references(() => accountingDocuments.id, { onDelete: 'set null' }),
  expectedDate: text('expected_date').notNull().default(''),
  receivedAt: timestamp('received_at'),
  notes: text('notes').notNull().default(''),
  createdBy: text('created_by').notNull().default('Admin'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => [
  index('idx_conso_orders_status').on(t.status, t.createdAt),
  index('idx_conso_orders_supplier').on(t.supplierId),
]);

export const consumableOrderItems = pgTable('consumable_order_items', {
  id: serial('id').primaryKey(),
  consumableOrderId: integer('consumable_order_id').references(() => consumableOrders.id, { onDelete: 'cascade' }).notNull(),
  consumableId: integer('consumable_id').references(() => consumables.id, { onDelete: 'set null' }),
  sku: text('sku').notNull().default(''),
  name: text('name').notNull(),
  supplierProductRef: text('supplier_product_ref').notNull().default(''),
  supplierProductUrl: text('supplier_product_url').notNull().default(''),
  qtyOrdered: integer('qty_ordered').notNull().default(1),
  qtyReceived: integer('qty_received').notNull().default(0),
  unitPriceHt: doublePrecision('unit_price_ht').notNull().default(0),
  vatRate: doublePrecision('vat_rate').notNull().default(20),
  unitPriceTtc: doublePrecision('unit_price_ttc').notNull().default(0),
  lineTotalHt: doublePrecision('line_total_ht').notNull().default(0),
  lineTotalTtc: doublePrecision('line_total_ttc').notNull().default(0),
}, (t) => [
  index('idx_conso_order_items_order').on(t.consumableOrderId),
  index('idx_conso_order_items_conso').on(t.consumableId),
]);

export const shippingPackages = pgTable('shipping_packages', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  packageType: text('package_type').notNull().default('box'), // envelope | extra_flat | box | tube
  carrierHint: text('carrier_hint').notNull().default('any'), // lettre_suivie | colissimo | chronopost | mondial_relay | any
  maxLengthCm: doublePrecision('max_length_cm').notNull().default(24),
  maxWidthCm: doublePrecision('max_width_cm').notNull().default(16),
  maxHeightCm: doublePrecision('max_height_cm').notNull().default(3),
  tareWeightGrams: integer('tare_weight_grams').notNull().default(25),
  maxWeightKg: doublePrecision('max_weight_kg').notNull().default(2),
  packagingCostHt: doublePrecision('packaging_cost_ht').notNull().default(0.35),
  isLettreSuivieCompatible: boolean('is_lettre_suivie_compatible').notNull().default(false),
  isDefault: boolean('is_default').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(10),
  consumableId: integer('consumable_id').references(() => consumables.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (t) => [
  index('idx_shipping_packages_active_sort').on(t.isActive, t.sortOrder),
]);

export const shippingLabels = pgTable('shipping_labels', {
  id: serial('id').primaryKey(),
  labelNumber: text('label_number').notNull().unique(),
  orderId: integer('order_id').references(() => orders.id, { onDelete: 'cascade' }).notNull(),
  orderReference: text('order_reference').notNull(),
  waveId: integer('wave_id').references(() => pickingWaves.id, { onDelete: 'set null' }),
  provider: text('provider').notNull().default('native_sandbox'), // boxtal | sendcloud | packlink | laposte_okapi | montimbrenligne_csv | native_sandbox
  serviceCode: text('service_code').notNull().default('colissimo_domicile'), // lettre_verte_suivie | lettre_plus_suivie | colissimo_domicile | colissimo_signature | colissimo_relais | chronopost_13 | chronopost_18 | chronopost_relais | mondial_relay
  serviceName: text('service_name').notNull().default('Colissimo Domicile'),
  carrierId: integer('carrier_id').references(() => carriers.id, { onDelete: 'set null' }),
  carrierName: text('carrier_name').notNull().default('Colissimo'),
  trackingNumber: text('tracking_number').notNull().default(''),
  trackingUrl: text('tracking_url').notNull().default(''),
  packageId: integer('package_id').references(() => shippingPackages.id, { onDelete: 'set null' }),
  packageName: text('package_name').notNull().default(''),
  weightKg: doublePrecision('weight_kg').notNull().default(0.5),
  lengthCm: doublePrecision('length_cm').notNull().default(20),
  widthCm: doublePrecision('width_cm').notNull().default(15),
  heightCm: doublePrecision('height_cm').notNull().default(10),
  parcelsCount: integer('parcels_count').notNull().default(1),
  insuranceEur: doublePrecision('insurance_eur').notNull().default(0),
  signatureRequired: boolean('signature_required').notNull().default(false),
  isReturnLabel: boolean('is_return_label').notNull().default(false),
  clientShippingPaidHt: doublePrecision('client_shipping_paid_ht').notNull().default(0),
  clientShippingPaidTtc: doublePrecision('client_shipping_paid_ttc').notNull().default(0),
  carrierCostHt: doublePrecision('carrier_cost_ht').notNull().default(0),
  packagingCostHt: doublePrecision('packaging_cost_ht').notNull().default(0),
  handlingMarginHt: doublePrecision('handling_margin_ht').notNull().default(0),
  currency: text('currency').notNull().default('EUR'),
  status: text('status').notNull().default('generated'), // generated | printed | manifested | in_transit | delivered | cancelled | awaiting_reimport
  recipientSnapshot: jsonb('recipient_snapshot').$type<ShippingRecipientSnapshot>().notNull().default({
    firstName: '',
    lastName: '',
    company: '',
    address1: '',
    address2: '',
    postalCode: '',
    city: '',
    countryIso: 'FR',
    phone: '',
    email: '',
  }),
  pickupPointId: text('pickup_point_id').notNull().default(''),
  pickupPointName: text('pickup_point_name').notNull().default(''),
  customsData: jsonb('customs_data').$type<ShippingCustomsData>().notNull().default({
    enabled: false,
    category: 'merchandise',
    hsCode: '',
    originCountryIso: 'FR',
    declaredValueEur: 0,
    contentsDescription: '',
  }),
  labelFormat: text('label_format').notNull().default('10x15'), // 10x15 | a4_4up
  externalShipmentId: text('external_shipment_id').notNull().default(''),
  externalLabelUrl: text('external_label_url').notNull().default(''),
  manifestBatchRef: text('manifest_batch_ref').notNull().default(''),
  liveTrackingStatus: text('live_tracking_status').notNull().default(''),
  liveTrackingCheckedAt: timestamp('live_tracking_checked_at'),
  notes: text('notes').notNull().default(''),
  printedAt: timestamp('printed_at'),
  cancelledAt: timestamp('cancelled_at'),
  createdBy: text('created_by').notNull().default('Magasinier'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => [
  index('idx_shipping_labels_order').on(t.orderId, t.createdAt),
  index('idx_shipping_labels_status').on(t.status, t.createdAt),
  index('idx_shipping_labels_tracking').on(t.trackingNumber),
  index('idx_shipping_labels_provider').on(t.provider, t.serviceCode),
]);

// Relations
export const productsRelations = relations(products, ({ one, many }) => ({
  category: one(categories, { fields: [products.categoryId], references: [categories.id] }),
  brand: one(brands, { fields: [products.brandId], references: [brands.id] }),
  taxRule: one(taxRules, { fields: [products.taxRuleId], references: [taxRules.id] }),
  marginRule: one(marginRules, { fields: [products.marginRuleId], references: [marginRules.id] }),
  defaultSupplier: one(suppliers, { fields: [products.defaultSupplierId], references: [suppliers.id] }),
  images: many(productImages),
  videos: many(productVideos),
  variants: many(productVariants),
  supplierLinks: many(productSupplierLinks),
}));

export const productImagesRelations = relations(productImages, ({ one }) => ({
  product: one(products, { fields: [productImages.productId], references: [products.id] }),
}));

export const productVideosRelations = relations(productVideos, ({ one }) => ({
  product: one(products, { fields: [productVideos.productId], references: [products.id] }),
}));

export const productVariantsRelations = relations(productVariants, ({ one, many }) => ({
  product: one(products, { fields: [productVariants.productId], references: [products.id] }),
  supplierLinks: many(productSupplierLinks),
}));

export const productSupplierLinksRelations = relations(productSupplierLinks, ({ one }) => ({
  product: one(products, { fields: [productSupplierLinks.productId], references: [products.id] }),
  variant: one(productVariants, { fields: [productSupplierLinks.variantId], references: [productVariants.id] }),
  supplier: one(suppliers, { fields: [productSupplierLinks.supplierId], references: [suppliers.id] }),
}));

export const ordersRelations = relations(orders, ({ one, many }) => ({
  customer: one(customers, { fields: [orders.customerId], references: [customers.id] }),
  status: one(orderStatuses, { fields: [orders.statusId], references: [orderStatuses.id] }),
  carrier: one(carriers, { fields: [orders.carrierId], references: [carriers.id] }),
  items: many(orderItems),
  history: many(orderHistory),
  documents: many(documents),
  supplierPurchaseOrders: many(supplierPurchaseOrders),
}));

export const supplierPurchaseOrdersRelations = relations(supplierPurchaseOrders, ({ one }) => ({
  order: one(orders, { fields: [supplierPurchaseOrders.orderId], references: [orders.id] }),
  supplier: one(suppliers, { fields: [supplierPurchaseOrders.supplierId], references: [suppliers.id] }),
}));

export const orderItemsRelations = relations(orderItems, ({ one }) => ({
  order: one(orders, { fields: [orderItems.orderId], references: [orders.id] }),
  product: one(products, { fields: [orderItems.productId], references: [products.id] }),
  variant: one(productVariants, { fields: [orderItems.variantId], references: [productVariants.id] }),
  supplier: one(suppliers, { fields: [orderItems.supplierId], references: [suppliers.id] }),
}));

export const orderHistoryRelations = relations(orderHistory, ({ one }) => ({
  order: one(orders, { fields: [orderHistory.orderId], references: [orders.id] }),
  status: one(orderStatuses, { fields: [orderHistory.statusId], references: [orderStatuses.id] }),
}));

export const carriersRelations = relations(carriers, ({ many }) => ({
  ranges: many(carrierRanges),
}));

export const carrierRangesRelations = relations(carrierRanges, ({ one }) => ({
  carrier: one(carriers, { fields: [carrierRanges.carrierId], references: [carriers.id] }),
  zone: one(shippingZones, { fields: [carrierRanges.zoneId], references: [shippingZones.id] }),
}));
