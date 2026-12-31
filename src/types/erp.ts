import type { ProductRequiredFieldsConfig } from '../lib/productRequiredFields.ts';
import type { SupplierIdentifiersEditPolicy } from '../lib/supplierIdentifiersPolicy.ts';

export interface ModulePermission {
  read: boolean;
  write: boolean;
  delete: boolean;
}

export type EmployeePermissions = Record<string, ModulePermission>;

export type EmployeeTwoFactorMode = 'inherit' | 'required' | 'optional' | 'disabled';
export type GlobalTwoFactorPolicyMode = 'disabled' | 'super_admin_only' | 'sensitive_roles' | 'all_employees' | 'per_employee';

export interface Security2faPolicyConfig {
  mode: GlobalTwoFactorPolicyMode;
  issuerName: string;
  enforceOnEmployeeUnlock: boolean;
}

export interface EmployeeAllowedHours {
  enabled: boolean;
  start: string;
  end: string;
  weekdaysOnly?: boolean;
}

export interface EffectiveEmployee {
  id: number | null;
  email: string;
  name: string;
  roleName: string;
  isSuperAdmin: boolean;
  isActive: boolean;
  permissions: EmployeePermissions;
  requireLoginCredentials?: boolean;
  sessionTimeoutMinutes?: number;
  hiddenMenus?: string[];
  allowAllModules?: boolean;
  allowedModuleCodes?: string[];
  twoFactorMode?: EmployeeTwoFactorMode;
  totpEnabled?: boolean;
}

export interface Employee {
  id: number;
  firstName: string;
  lastName: string;
  email: string;
  roleName: string;
  isSuperAdmin: boolean;
  isActive: boolean;
  permissions: EmployeePermissions;
  requireLoginCredentials?: boolean;
  sessionTimeoutMinutes?: number;
  hasPassword?: boolean;
  hiddenMenus?: string[];
  allowAllModules?: boolean;
  allowedModuleCodes?: string[];
  twoFactorMode?: EmployeeTwoFactorMode;
  totpEnabled?: boolean;
  allowedIps?: string;
  allowedHours?: EmployeeAllowedHours;
  createdAt: string;
}

export interface EmployeeSessionRecord {
  id: number;
  jti: string;
  employeeId: number | null;
  employeeEmail: string;
  employeeName: string;
  roleName: string;
  authMode: string;
  ipAddress: string;
  userAgent: string;
  deviceLabel: string;
  twoFactorVerified: boolean;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  revokedAt: string | null;
  revokedBy: string;
}

export interface EmployeeLog {
  id: number;
  employeeEmail: string;
  employeeName: string;
  roleName: string;
  action: string;
  resource: string;
  details: string;
  createdAt: string;
}

export interface OrderLayoutBlock {
  key: string;
  label: string;
  zone: 'top' | 'left' | 'right' | 'bottom';
  order: number;
  visible: boolean;
  row?: number;
  col?: number;
  colSpan?: number;
  rowSpan?: number;
}

export interface ShopUrlsConfig {
  shopDomain: string;
  sslDomain: string;
  baseUri: string;
  adminPath: string;
  forceHttps: boolean;
  canonicalRedirect: 'none' | '302' | '301';
  friendlyUrls: boolean;
  accentedUrls: boolean;
  routeProduct: string;
  routeCategory: string;
  routeCms: string;
  maintenanceMode: boolean;
  maintenanceIps: string;
  maintenanceMessage: string;
  customRobotsTxt: string;
}

export interface SupplierWarehouseStock {
  countryCode: string;
  label: string;
  stock: number;
  leadTimeDays: number;
}

export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  displayName: string | null;
  role: string;
}

export interface Language {
  id: number;
  isoCode: string;
  name: string;
  nativeName: string;
  isDefault: boolean;
  isActive: boolean;
  sortOrder: number;
}

export interface Country {
  id: number;
  isoCode: string;
  name: string;
  zoneId: number | null;
  shippingAllowed: boolean;
  isActive: boolean;
}

export interface CompanySettings {
  id: number;
  companyName: string;
  tradeName: string;
  siret: string;
  vatNumber: string;
  address: string;
  postalCode: string;
  city: string;
  countryIso: string;
  email: string;
  phone: string;
  website: string;
  currency: string;
  timezone: string;
  logoUrl: string;
  storefrontLogoUrl: string;
  faviconUrl?: string;
  prepDelayMin: number;
  prepDelayMax: number;
  prepDelayUnit: string;
  prepDelayLogoUrl: string;
  showPrepLogo: boolean;
  showPrepOnProduct: boolean;
  showPrepOnCart: boolean;
  orderLayoutConfig: OrderLayoutBlock[];
  logRetentionDays: number;
  autoPurgeLogs: boolean;
  workspaceModulesConfig: Record<string, any>;
  rgpdSettings: Record<string, any>;
  storefrontConfig: Record<string, any>;
  contactConfig: Record<string, any>;
  brandLogoConfig?: { widthPx: number; heightPx: number; fitMode: 'contain' | 'cover' };
  adminUiConfig?: AdminUiConfig;
  customerAuthConfig?: CustomerAuthConfig;
  marketplaceStockConfig?: MarketplaceStockConfig;
  rioIossConfig?: RioIossConfig;
  productRequiredFieldsConfig?: ProductRequiredFieldsConfig;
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

export interface ShippingRule {
  id: number;
  name: string;
  supplierId: number | null;
  categoryId: number | null;
  carrierIds: number[];
  freeShipping: boolean;
  additionalShippingCostHt: number;
  priority: number;
  notes: string;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface ProductReview {
  id: number;
  productId: number;
  productName?: string;
  productSku?: string;
  customerId: number | null;
  authorName: string;
  authorEmail: string;
  rating: number;
  title: string;
  comment: string;
  verifiedPurchase: boolean;
  status: 'pending' | 'approved' | 'rejected';
  showInFooter: boolean;
  adminReply: string;
  helpfulCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface GoogleAdsCampaign {
  id: number;
  name: string;
  campaignType: 'search' | 'shopping' | 'pmax' | 'display_remarketing';
  status: 'draft' | 'active' | 'paused' | 'ended';
  objective: 'sales' | 'traffic' | 'roas';
  dailyBudgetEur: number;
  targetOrdersPerMonth: number;
  targetAvgBasketEur: number;
  targetRoas: number;
  productIds: number[];
  keywords: string[];
  negativeKeywords: string[];
  impressions: number;
  clicks: number;
  costEur: number;
  conversions: number;
  revenueEur: number;
  googleCampaignId: string;
  aiRecommendation: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface GoogleAdsPayment {
  id: number;
  label: string;
  amountEur: number;
  dueDate: string;
  paidAt: string;
  status: 'pending' | 'paid' | 'scheduled' | 'overdue';
  paymentMethod: string;
  googleInvoiceRef: string;
  billingThresholdEur: number;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface GoogleCenterState {
  id?: number;
  googleAdsCustomerId: string;
  merchantCenterId: string;
  searchConsoleProperty: string;
  googleTagId: string;
  searchConsoleVerificationToken: string;
  consentModeV2Enabled: boolean;
  monthlyBudgetCapEur: number;
  completedSteps: string[];
  excludedShoppingProductIds: number[];
  lastNewsDigest: Record<string, any>;
  noviceGoalSettings: Record<string, any>;
  updatedAt?: string;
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

export interface AdminMenuSectionConfig {
  id: string;
  label: string;
  order: number;
  isCustom?: boolean;
  textColor?: string;
}

export interface AdminCustomSubTabConfig {
  id: string;
  label: string;
  order: number;
  visible?: boolean;
  isNative?: boolean;
  textColor?: string;
  bgColor?: string;
  moduleCode?: string;
  content?: string;
}

export interface AdminCustomTabConfig {
  id: string;
  label: string;
  order: number;
  visible?: boolean;
  isNative?: boolean;
  textColor?: string;
  bgColor?: string;
  moduleCode?: string;
  content?: string;
  subTabs?: AdminCustomSubTabConfig[];
}

export interface AdminMenuItemConfig {
  id: string;
  label: string;
  group: string;
  sectionId?: string;
  order: number;
  visible: boolean;
  isCustom?: boolean;
  textColor?: string;
  bgColor?: string;
  allowedRoles?: string[];
  showInTopBar?: boolean;
  customTabs?: AdminCustomTabConfig[];
}

export interface AdminShortcutItem {
  id: string;
  label: string;
  kind?: 'admin_page' | 'calculator' | 'software_action' | 'external_embed';
  position?: 'top' | 'left' | 'right';
  target?: string;
  targetSection?: string;
  adminUrl?: string;
  actionKey?:
    | 'run_cron_all'
    | 'open_cron_settings'
    | 'backup_now'
    | 'open_storefront'
    | 'refresh_data'
    | 'open_seo'
    | 'open_sav'
    | 'open_accounting'
    | 'open_abandoned_carts'
    | 'open_tiktok_live_fullscreen';
  externalUrl?: string;
  color?: string;
  visible: boolean;
}

export interface ModuleApiWatchEntry {
  code: string;
  name: string;
  category: string;
  isInstalled: boolean;
  isEnabled: boolean;
  installedVersion: string;
  registryLatestVersion: string;
  detectedLatestVersion: string;
  probeUrl: string;
  httpStatus: number | null;
  status:
    | 'baseline_initialized'
    | 'verified_unchanged'
    | 'update_detected'
    | 'api_deprecation_warning'
    | 'unreachable'
    | 'no_endpoint';
  updateAlertPending: boolean;
  changeSummary: string;
  deprecationHeader: string;
  sunsetHeader: string;
  apiVersionHeader: string;
  lastCheckedAt: string;
  acknowledgedAt?: string;
}

export interface ModuleApiWatchSdkEntry {
  packageName: string;
  installedVersion: string;
  npmLatestVersion: string;
  hasUpdate: boolean;
  checkedAt: string;
  error?: string;
}

export interface ModuleApiWatchState {
  intervalDays: number;
  lastRunAt: string | null;
  nextRunAt: string | null;
  lastTriggerSource: 'manual' | 'weekly_scheduler' | null;
  lastActor: string;
  durationMs: number;
  totalModulesScanned: number;
  activeModulesScanned: number;
  inactiveModulesScanned: number;
  updatesDetectedCount: number;
  deprecationWarningsCount: number;
  unreachableCount: number;
  baselineInitializedCount: number;
  verifiedUnchangedCount: number;
  sdks: ModuleApiWatchSdkEntry[];
  alerts: ModuleApiWatchEntry[];
  entries: ModuleApiWatchEntry[];
}

export interface AdminUiConfig {
  sidebarBg?: string;
  sidebarText?: string;
  sidebarActiveBg?: string;
  headerBg?: string;
  primaryColor?: string;
  primaryBtnBg?: string;
  primaryBtnText?: string;
  brandTitle?: string;
  brandSubtitle?: string;
  fontSize?: 'sm' | 'md' | 'lg' | 'small' | 'normal' | 'large';
  compactMode?: boolean;
  navigationMode?: 'tabs' | 'sidebar_submenus';
  menuSections?: AdminMenuSectionConfig[];
  menuItems?: AdminMenuItemConfig[];
  topLinks?: AdminShortcutItem[];
  listColumnsConfig?: Record<string, any>;
  currencyRateRefreshInterval?: 'manual' | '6h' | '12h' | '24h' | 'weekly';
  currencyLastSyncedAt?: string;
  orderGridConfig?: { cols: number; rows: number; useGridLayout?: boolean };
  shopUrlsConfig?: ShopUrlsConfig;
  supplierIdentifiersPolicy?: SupplierIdentifiersEditPolicy;
  moduleApiWatchState?: ModuleApiWatchState;
}

export interface PdfTemplate {
  id: number;
  type: string;
  name: string;
  prefix: string;
  nextNumber: number;
  accentColor: string;
  headerText: string;
  legalMentions: string;
  footerText: string;
  emailSubject?: string;
  emailBody?: string;
  isSystem?: boolean;
  showLogo: boolean;
  showVatBreakdown: boolean;
  themeId: string;
  styleConfig: Record<string, any>;
  blocksConfig: any[];
  isActive: boolean;
}

export interface TaxRule {
  id: number;
  name: string;
  rate: number;
  countryIso: string;
  description: string;
  isDefault: boolean;
  isActive: boolean;
}

export interface ShippingZone {
  id: number;
  name: string;
  countries: string[];
  isActive: boolean;
}

export interface CarrierRange {
  id?: number;
  carrierId?: number;
  zoneId: number;
  minVal: number;
  maxVal: number;
  priceHt: number;
}

export interface Carrier {
  id: number;
  name: string;
  code: string;
  logoUrl: string;
  delayText: string;
  trackingUrl: string;
  billingMode: 'weight' | 'price';
  handlingFeeHt: number;
  freeShippingThreshold: number;
  applyTax?: boolean;
  taxRuleId?: number | null;
  moduleCode?: string;
  minDays: number;
  maxDays: number;
  isActive: boolean;
  ranges: CarrierRange[];
}

export interface DeliveryBadge {
  id: number;
  stockState: string;
  label: string;
  subLabel: string;
  iconName: string;
  logoUrl: string;
  showLogo: boolean;
  color: string;
  minDays: number;
  maxDays: number;
  translations: Record<string, { label: string; subLabel: string }>;
  isActive: boolean;
}

export interface OrderStatus {
  id: number;
  code: string;
  name: string;
  color: string;
  textColor: string;
  isValid: boolean;
  isPaid: boolean;
  isShipped: boolean;
  isDelivered: boolean;
  allowInvoicePdf: boolean;
  allowDeliveryPdf: boolean;
  allowPurchaseOrderPdf?: boolean;
  allowCreditSlipPdf?: boolean;
  pdfTemplateType: string;
  sendEmail: boolean;
  emailSubject: string;
  emailHtmlTemplate: string;
  emailTextTemplate: string;
  attachProductManuals: boolean;
  customAttachments: StatusAttachment[];
  refundMode?: RefundMode;
  isActive: boolean;
  sortOrder: number;
}

export interface StatusAttachment {
  id: string;
  nameByLang: Record<string, string>;
  fileDataUrl: string;
  sourceImages?: string[];
  expirationDays: number;
  expirationDate?: string | null;
}

export interface AiSettings {
  id: number;
  defaultModel: string;
  thinkingLevel: 'LOW' | 'MEDIUM' | 'HIGH';
  editorialTone: string;
  seoSystemPrompt: string;
  categoryMappingPrompt: string;
  savSystemPrompt: string;
  translationPrompt: string;
  autoTranslateLangs: string[];
  autoSeoOnImport: boolean;
  brandVoiceGuidelines: string;
}

export interface GeminiModelOption {
  id: string;
  label: string;
  shortLabel: string;
  family: 'gemini-4' | 'gemini-3.5' | 'gemini-3' | 'gemini-2.5' | 'other';
  tier: 'standard' | 'pro' | 'economy';
  billingType: 'free' | 'paid';
  isNew: boolean;
  autoDiscoveredFromGoogle?: boolean;
  speed: string;
  freeDailyRequests: number;
  freeDailyTokens: number;
  costPer1kInputEur: number;
  costPer1kOutputEur: number;
  recommendedFor: string;
  desc: string;
  supportedThinkingLevels?: ('MINIMAL' | 'LOW' | 'MEDIUM' | 'HIGH')[];
}

export interface AiModelUsageBreakdown {
  modelId: string;
  label: string;
  shortLabel: string;
  family: string;
  isNew: boolean;
  billingType: 'free' | 'paid';
  callsToday: number;
  callsMonth: number;
  promptTokensMonth: number;
  completionTokensMonth: number;
  totalTokensToday: number;
  totalTokensMonth: number;
  estimatedCostTodayEur: number;
  estimatedCostMonthEur: number;
  sharePct: number;
  lastUsedAt: string | null;
}

export interface AiTelemetrySummary {
  activeModel: string;
  activeModelMeta: GeminiModelOption;
  effectiveBillingMode: 'free' | 'paid';
  configuredBillingMode: 'free' | 'paid';
  billingLockedByPaidModel: boolean;
  freeDailyRequestLimit: number;
  freeRequestsUsedToday: number;
  freeRequestsRemainingToday: number;
  freeDailyTokenLimit: number;
  freeTokensUsedToday: number;
  freeTokensRemainingToday: number;
  callsToday: number;
  callsMonth: number;
  tokensToday: number;
  tokensMonth: number;
  promptTokensToday: number;
  completionTokensToday: number;
  promptTokensMonth: number;
  completionTokensMonth: number;
  paidTokensToday: number;
  paidTokensMonth: number;
  spentTodayEur: number;
  spentMonthEur: number;
  estimatedCostMonthEur: number;
  monthlyBudgetLimitEur: number;
  remainingBudgetEur: number;
  alertThresholdPct: number;
  dailyResetAt: string;
  secondsUntilDailyReset: number;
  monthlyResetAt: string;
  daysUntilMonthlyReset: number;
  avgTokensPerCallMonth: number;
  projectedMonthTokens: number;
  projectedMonthEur: number;
  newModelsCallsToday: number;
  newModelsTokensToday: number;
  legacyModelsCallsToday: number;
  legacyModelsTokensToday: number;
  newModelsCallsMonth: number;
  newModelsTokensMonth: number;
  legacyModelsCallsMonth: number;
  legacyModelsTokensMonth: number;
  freeModelsTokensMonth: number;
  paidModelsTokensMonth: number;
  modelsUsage: AiModelUsageBreakdown[];
  topFeaturesMonth: Array<{ feature: string; calls: number; totalTokens: number; costEur: number }>;
  topEmployeesMonth: Array<{ employee: string; calls: number; totalTokens: number }>;
  serverKeyConfigured: boolean;
  modelsLastSyncedAt: string | null;
  googleSyncStatus: 'ok' | 'cached' | 'offline_catalog' | 'no_key';
  googleSyncError?: string;
}

export interface Category {
  id: number;
  parentId: number | null;
  slug: string;
  name: string;
  description: string;
  isActive: boolean;
  sortOrder: number;
  translations?: Record<string, any>;
}

export interface Brand {
  id: number;
  name: string;
  slug: string;
  logoUrl: string;
  description: string;
  website: string;
  isActive: boolean;
}

export interface Supplier {
  id: number;
  name: string;
  code: string;
  type: 'dropshipping' | 'wholesale' | 'internal';
  website: string;
  contactEmail: string;
  contactPhone: string;
  currency: string;
  defaultLeadTimeDays: number;
  defaultBufferStock: number;
  defaultShippingCostHt: number;
  moduleCode: string;
  notes: string;
  isActive: boolean;
}

export type MarginRuleSourceType = 'all' | 'dropshipping_supplier' | 'external_site' | 'manual';
export type MarginCalcType = 'percentage' | 'fixed' | 'coefficient' | 'target_margin_rate' | 'percentage_plus_fixed';
export type MarginRoundingRule = 'none' | '0.90' | '0.95' | '0.99' | 'integer' | 'nearest_5';
export type TriStateFlag = 'any' | 'yes' | 'no';

export interface MarginRule {
  id: number;
  name: string;
  priority: number;
  sourceType?: MarginRuleSourceType;
  conditionMatch?: 'all' | 'any';
  calcType: MarginCalcType;
  value: number;
  extraFixedFeeHt?: number;
  marketplaceFeePercent?: number;
  minMarginAmountHt?: number;
  minSalePriceTtc?: number | null;
  maxSalePriceTtc?: number | null;
  minPurchaseHt: number;
  maxPurchaseHt: number;
  categoryId: number | null;
  categoryOperator?: 'is' | 'is_not';
  subCategoryId?: number | null;
  brandId?: number | null;
  brandOperator?: 'is' | 'is_not';
  supplierId: number | null;
  supplierOperator?: 'is' | 'is_not';
  externalSiteDomain?: string;
  externalSiteMatchMode?: 'exact' | 'contains' | 'not_equals';
  onlyInStock?: TriStateFlag;
  hasVariantsCondition?: TriStateFlag;
  isPackCondition?: TriStateFlag;
  hasShippingCondition?: TriStateFlag;
  minShippingHt?: number;
  minStockQty?: number | null;
  maxStockQty?: number | null;
  minWeightKg?: number | null;
  maxWeightKg?: number | null;
  keywordContains?: string;
  keywordExcludes?: string;
  warehouseCountryIso?: string;
  includeSupplierShipping: boolean;
  freeShippingByAddingCost: boolean;
  roundingRule: MarginRoundingRule;
  notes?: string;
  isActive: boolean;
}

export type ExternalSyncFrequency = '1h' | '3h' | '6h' | '12h' | '24h' | 'weekly' | 'manual';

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

export interface ExternalScrapeSite {
  id: number;
  name: string;
  domain: string;
  baseUrl: string;
  syncEnabled: boolean;
  priceSyncFrequency: ExternalSyncFrequency;
  availabilitySyncFrequency: ExternalSyncFrequency;
  stockQtySyncFrequency: ExternalSyncFrequency;
  autoUpdateProductPrice: boolean;
  autoDisableOutOfStock: boolean;
  defaultTaxRate: number;
  defaultShippingCostHt: number;
  defaultMarginRuleId: number | null;
  currency: string;
  notes: string;
  lastSyncedAt: string | null;
  lastSyncStatus: 'idle' | 'success' | 'warning' | 'error';
  lastSyncMessage: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ExternalScrapeDraft {
  id: number;
  siteId: number | null;
  siteName: string;
  siteDomain: string;
  sourceUrl: string;
  status: 'draft' | 'published' | 'archived';
  publishedProductId: number | null;
  sku: string;
  ean13: string;
  name: string;
  brandName: string;
  shortDescription: string;
  description: string;
  priceTtcScraped: number;
  priceHtScraped: number;
  taxRate: number;
  currency: string;
  shippingCostHt: number;
  availability: 'in_stock' | 'out_of_stock' | 'preorder' | 'unknown';
  stockQuantity: number;
  categoryId: number | null;
  subCategoryId: number | null;
  brandId: number | null;
  marginRuleId: number | null;
  salePriceHt: number;
  salePriceTtc: number;
  marginAmount: number;
  marginPercent: number;
  images: string[];
  variants: ExternalScrapeVariant[];
  specifications: Record<string, string>;
  rawMeta: Record<string, any>;
  syncEnabled: boolean;
  lastScrapedAt: string;
  lastPriceChangeAt: string | null;
  lastSyncError: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface ExternalScrapeLog {
  id: number;
  siteId: number | null;
  siteDomain: string;
  draftId: number | null;
  productId: number | null;
  action: 'scrape' | 'sync_site' | 'sync_product' | 'publish';
  status: 'success' | 'warning' | 'error';
  message: string;
  changes: Record<string, any>;
  createdAt: string;
}

export interface ProductTranslation {
  name: string;
  shortDescription: string;
  description: string;
  metaTitle: string;
  metaDescription: string;
  slug: string;
}

export interface ProductImage {
  id?: number;
  url: string;
  metaTitle: string;
  altText: string;
  legend: string;
  isCover: boolean;
  position: number;
}

export interface ProductVideo {
  id?: number;
  title: string;
  url: string;
  sourceType: 'url' | 'server_file' | 'youtube' | 'ai_studio';
  posterUrl: string;
  position: number;
}

export interface ProductPackItem {
  id?: number;
  componentProductId: number;
  quantity: number;
}

export interface ProductVariant {
  id?: number;
  sku: string;
  ean13: string;
  manufacturerCode?: string;
  supplierSku?: string;
  supplierEan13?: string;
  supplierMpn?: string;
  label: string;
  attributes: Record<string, string>;
  purchasePriceHt: number;
  supplierShippingCostHt: number;
  salePriceHt: number;
  salePriceTtc: number;
  internalStock: number;
  virtualStock: number;
  bufferStock: number;
  marketplaceStocks?: MarketplaceStockEntry[];
  stockActivationMode: 'manual' | 'internal_only' | 'virtual_only' | 'internal_or_virtual';
  weightKg: number;
  isDefault: boolean;
  isActive: boolean;
}

export interface ProductSupplierLink {
  id?: number;
  supplierId: number;
  variantId?: number | null;
  supplierSku: string;
  supplierProductUrl: string;
  purchasePriceHt: number;
  shippingCostHt: number;
  virtualStock: number;
  bufferStock: number;
  leadTimeDays: number;
  isPrimary: boolean;
}

export interface Product {
  id: number;
  sku: string;
  ean13: string;
  manufacturerCode?: string;
  supplierSku?: string;
  supplierEan13?: string;
  supplierMpn?: string;
  name: string;
  slug: string;
  shortDescription: string;
  description: string;
  metaTitle: string;
  metaDescription: string;
  translations: Record<string, ProductTranslation>;
  categoryId: number | null;
  subCategoryId: number | null;
  categoryIds?: number[];
  defaultCategoryId?: number | null;
  brandId: number | null;
  taxRuleId: number | null;
  marginRuleId: number | null;
  shippingRuleId?: number | null;
  defaultSupplierId: number | null;
  selectedCarrierIds?: number[];
  freeShipping?: boolean;
  additionalShippingCostHt?: number;
  carrierPriceOverrides?: ProductCarrierOverride[];
  purchasePriceHt: number;
  supplierShippingCostHt: number;
  includeShippingInPrice: boolean;
  salePriceHt: number;
  salePriceTtc: number;
  marginAmount: number;
  marginPercent: number;
  internalStock: number;
  virtualStock: number;
  bufferStock: number;
  lowStockThreshold: number;
  depotLocation: string;
  supplierWarehouseStocks: SupplierWarehouseStock[];
  marketplaceStocks?: MarketplaceStockEntry[];
  stockActivationMode: 'manual' | 'internal_only' | 'virtual_only' | 'internal_or_virtual';
  weightKg: number;
  lengthCm: number;
  widthCm: number;
  heightCm: number;
  hasVariants: boolean;
  isPack: boolean;
  isDraft: boolean;
  isFeatured: boolean;
  isNew: boolean;
  isSelected: boolean;
  standardIds: number[];
  customComplianceNote: string;
  warrantyId?: number | null;
  conditionId?: number | null;
  supplierDocs?: ProductSupplierDoc[];
  tiktokChannel?: 'both' | 'shop_only' | 'live_auction_only' | 'disabled';
  tiktokAuctionMeta?: {
    startPriceTtc?: number | null;
    reservePriceTtc?: number | null;
    bidStepEur?: number | null;
    referenceLinks?: Array<{ label: string; url: string }>;
    liveNotes?: string;
  };
  sourceModule: string;
  externalProductId: string;
  isActive: boolean;
  images: ProductImage[];
  videos: ProductVideo[];
  packItems: ProductPackItem[];
  variants: ProductVariant[];
  supplierLinks: ProductSupplierLink[];
  features?: ProductFeatureAssignment[];
  createdAt?: string;
  updatedAt?: string;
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

export interface Currency {
  id: number;
  isoCode: string;
  name: string;
  symbol: string;
  exchangeRate: number;
  decimals: number;
  symbolPosition: 'before' | 'after';
  isDefault: boolean;
  isActive: boolean;
  sortOrder: number;
  lastRateUpdatedAt: string;
}

export interface ProductWarranty {
  id: number;
  code: string;
  name: string;
  durationMonths: number;
  description: string;
  translations: Record<string, { name: string; description: string }>;
  showOnStorefront: boolean;
  showOnPdf: boolean;
  isDefault: boolean;
  sortOrder: number;
  isActive: boolean;
  createdAt?: string;
}

export interface ProductCondition {
  id: number;
  code: string;
  name: string;
  description: string;
  googleCondition: 'new' | 'refurbished' | 'used';
  marketplaceCode: string;
  badgeColor: string;
  translations: Record<string, { name: string; description: string }>;
  showOnStorefront: boolean;
  showOnPdf: boolean;
  isDefault: boolean;
  sortOrder: number;
  isActive: boolean;
  createdAt?: string;
}

export interface CronExecutionLog {
  id: number;
  marketplaceCode: string;
  marketplaceName: string;
  taskType: string;
  triggerSource: string;
  status: 'success' | 'warning' | 'error' | 'queued';
  durationMs: number;
  itemsProcessed: number;
  ordersImported: number;
  trackingsPushed: number;
  offersSynced: number;
  message: string;
  details: Record<string, any>;
  retryCount: number;
  createdAt: string;
}

export interface SupplierImportDraft {
  id: number;
  supplierId: number;
  title: string;
  supplierSku: string;
  status: 'draft' | 'imported';
  importedProductId: number | null;
  payload: Record<string, any>;
  createdAt: string;
  updatedAt: string;
}

export interface Customer {
  id: number;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  company: string;
  marketplaceSource: string;
  marketplaceCustomerId: string;
  address: string;
  postalCode: string;
  city: string;
  countryIso: string;
  hasSeparateBillingAddress?: boolean;
  billingAddress?: CustomerBillingAddress | null;
  bankRibs?: CustomerBankRib[];
  hasPassword?: boolean;
  passwordUpdatedAt?: string | null;
  notes: string;
  isActive: boolean;
  createdAt: string;
}

export interface OrderItem {
  id: number;
  orderId: number;
  productId: number | null;
  variantId: number | null;
  supplierId: number | null;
  sku: string;
  productName: string;
  variantLabel: string;
  quantity: number;
  unitPriceHt: number;
  unitPriceTtc: number;
  unitCostHt: number;
  taxRate: number;
  stockSource: 'internal' | 'supplier_virtual' | 'marketplace_stock';
  marketplaceStockCode?: string;
  supplierOrderRef: string;
  supplierOrderStatus: string;
  supplierOrderUrl: string;
  supplierTrackingNumber: string;
}

export interface OrderHistoryEntry {
  id: number;
  orderId: number;
  statusId: number | null;
  statusName: string;
  comment: string;
  emailSent: boolean;
  pdfAttached: string;
  createdBy: string;
  createdAt: string;
}

export interface ErpDocument {
  id: number;
  type: 'purchase_order' | 'invoice' | 'delivery_slip' | 'credit_slip';
  number: string;
  orderId: number | null;
  customerId: number | null;
  status: 'brouillon' | 'emise' | 'payee' | 'annulee';
  totalHt: number;
  taxTotal: number;
  totalTtc: number;
  issueDate: string;
  notes: string;
  isActive: boolean;
  createdAt: string;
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

export interface Order {
  id: number;
  reference: string;
  customerId: number | null;
  marketplaceSource: string;
  marketplaceOrderId: string;
  statusId: number | null;
  carrierId: number | null;
  trackingNumber: string;
  trackingUrl: string;
  currency: string;
  subtotalHt: number;
  shippingHt: number;
  taxTotal: number;
  totalTtc: number;
  costTotalHt: number;
  estimatedMarginHt: number;
  promoCode: string;
  discountHt: number;
  discountTtc: number;
  isGuest: boolean;
  paymentMethodCode?: string;
  paymentMethodName?: string;
  paymentStatus?: string;
  paymentTransactionId?: string;
  paymentRiskScore?: number;
  paymentDetails?: OrderPaymentDetails | null;
  refundDetails?: OrderRefundDetails | null;
  shippingAddress: {
    firstName: string;
    lastName: string;
    company?: string;
    address1: string;
    postalCode: string;
    city: string;
    countryIso: string;
    phone?: string;
  };
  billingAddress: {
    firstName: string;
    lastName: string;
    company?: string;
    phone?: string;
    address1: string;
    postalCode: string;
    city: string;
    countryIso: string;
  };
  customerNote: string;
  internalNote: string;
  privateAttachments?: OrderPrivateAttachment[];
  createdAt: string;
  customer: Customer | null;
  status: OrderStatus | null;
  carrier: Carrier | null;
  items: OrderItem[];
  history: OrderHistoryEntry[];
  documents: ErpDocument[];
  supplierPurchaseOrders?: SupplierPurchaseOrder[];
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

export type SupplierPoStatus =
  | 'brouillon'
  | 'envoyee_api'
  | 'confirmee'
  | 'en_preparation'
  | 'expediee'
  | 'livree'
  | 'annulee'
  | 'erreur_api';

export interface SupplierPurchaseOrder {
  id: number;
  orderId: number;
  supplierId: number | null;
  supplierName: string;
  supplierCode: string;
  moduleCode: string;
  dispatchMode: 'api' | 'portal_manual' | 'email';
  supplierOrderRef: string;
  supplierOrderUrl: string;
  status: SupplierPoStatus;
  warehouseCountry: string;
  carrierName: string;
  carrierService: string;
  estimatedDaysMin: number;
  estimatedDaysMax: number;
  shippingCostHt: number;
  itemsTotalHt: number;
  taxTotal: number;
  totalHt: number;
  totalTtc: number;
  estimatedMarginHt: number;
  blindDropshipping: boolean;
  items: SupplierPurchaseOrderItem[];
  trackingNumbers: SupplierTrackingEntry[];
  apiPayload?: Record<string, any>;
  apiResponse?: Record<string, any>;
  notes: string;
  rioNumberUsed?: string;
  orderedAt?: string | null;
  lastSyncedAt: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface SupplierCarrierQuote {
  id: string;
  carrierName: string;
  serviceName: string;
  priceHt: number;
  estimatedDaysMin: number;
  estimatedDaysMax: number;
  tracked: boolean;
  warehouseCountry: string;
  source: 'api_live' | 'supplier_grid';
}

export interface SupplierCandidateOption {
  supplierId: number;
  supplierName: string;
  supplierCode: string;
  supplierType: string;
  moduleCode: string;
  apiConfigured: boolean;
  apiEnabled: boolean;
  dispatchMode: 'api' | 'portal_manual' | 'email';
  isPrimary: boolean;
  isLinked: boolean;
  supplierSku: string;
  supplierProductUrl: string;
  unitPurchaseHt: number;
  baseShippingHt: number;
  availableStock: number;
  bufferStock: number;
  usableStock: number;
  warehouseCountry: string;
  leadTimeDays: number;
  unitMarginHt: number;
  unitMarginPercent: number;
  carriers: SupplierCarrierQuote[];
}

export interface OrderItemSupplierCheck {
  orderItemId: number;
  productId: number | null;
  variantId: number | null;
  sku: string;
  productName: string;
  variantLabel: string;
  imageUrl: string;
  quantityOrdered: number;
  alreadyOrderedQty: number;
  remainingQty: number;
  unitSaleHt: number;
  unitSaleTtc: number;
  taxRate: number;
  weightKg: number;
  internalStock: number;
  marketplaceStock: number;
  marketplaceCode: string;
  virtualStock: number;
  bufferStock: number;
  currentStockSource: string;
  eligibility:
    | 'already_ordered'
    | 'internal_available'
    | 'marketplace_available'
    | 'dropship_ready'
    | 'no_supplier_available';
  eligibilityReason: string;
  recommendedAction: 'order_supplier' | 'use_internal' | 'use_marketplace' | 'skip';
  recommendedSupplierId: number | null;
  candidates: SupplierCandidateOption[];
}

export interface SupplierCheckStrategyPlan {
  id: 'best_compromise' | 'best_margin' | 'fastest_delivery' | 'single_supplier';
  label: string;
  description: string;
  assignments: Record<number, { action: 'order_supplier' | 'use_internal' | 'use_marketplace' | 'skip'; supplierId: number | null; carrierId?: string }>;
  supplierCount: number;
  totalPurchaseHt: number;
  totalShippingHt: number;
  totalCostHt: number;
  estimatedMarginHt: number;
  estimatedMarginPercent: number;
  maxDeliveryDays: number;
  allItemsCovered: boolean;
}

export interface OrderSupplierCheckResponse {
  orderId: number;
  orderReference: string;
  marketplaceSource: string;
  shippingCountryIso: string;
  shippingAddress: Order['shippingAddress'];
  existingPurchaseOrdersCount: number;
  lines: OrderItemSupplierCheck[];
  strategies: SupplierCheckStrategyPlan[];
  recommendedStrategyId: SupplierCheckStrategyPlan['id'];
}

export interface ModuleConfigField {
  key: string;
  label: string;
  type: 'text' | 'password' | 'select' | 'boolean' | 'number' | 'textarea';
  placeholder?: string;
  options?: { value: string; label: string }[];
  defaultValue?: string | boolean | number;
}

export interface ErpModule {
  id: number;
  code: string;
  name: string;
  category:
    | 'supplier_connector'
    | 'marketplace_connector'
    | 'accounting'
    | 'analytics'
    | 'seo'
    | 'marketing'
    | 'ean'
    | 'video_ai'
    | 'reviews'
    | 'payment_bank'
    | 'payment_wallet'
    | 'payment_bnpl'
    | 'payment_offline'
    | 'shipping'
    | 'automation'
    | 'warehouse_stock'
    | 'pricing_margin'
    | 'catalog_content'
    | 'conversion_ux'
    | 'sav_returns'
    | 'security_b2b';
  version: string;
  latestVersion: string;
  author: string;
  description: string;
  providerSummary?: string;
  websiteUrl?: string;
  capabilities: string[];
  securityBadge?: string;
  changelog?: string;
  isInstalled: boolean;
  isEnabled: boolean;
  config: Record<string, any>;
  webhookUrl: string;
  lastSyncAt: string | null;
  lastSyncStatus: string;
  configSchema: ModuleConfigField[];
}

export interface ModuleLog {
  id: number;
  moduleCode: string;
  level: string;
  action: string;
  message: string;
  details: Record<string, any>;
  createdAt: string;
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
  themeId?: 'industrial_pro' | 'minimalist' | 'tech_blue' | 'eco_green';
  includeToc?: boolean;
  boxContents?: string[];
  specsTable?: { label: string; value: string }[];
  safetyPictograms?: string[];
  safetyNotes?: string[];
  troubleshooting?: { symptom: string; cause: string; fix: string }[];
  maintenance?: string;
  warrantyContact?: string;
  qrCodeUrl?: string;
}

export interface ProductManual {
  id: number;
  productId: number | null;
  importDraftId: number | null;
  title: string;
  status: 'en_preparation' | 'finalise';
  schematized: boolean;
  pdfFileNames: Record<string, string>;
  sourceImages: string[];
  translations: Record<string, ManualLangContent>;
  expirationDays: number;
  expirationDate: string | null;
  attachOnOrderStatusIds: number[];
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerDownload {
  id: number;
  token: string;
  orderId: number;
  customerId: number | null;
  productId: number | null;
  manualId: number | null;
  fileName: string;
  langIso: string;
  sourceType: 'manual' | 'status_attachment';
  filePayload: Record<string, any>;
  expiresAt: string | null;
  downloadCount: number;
  createdAt: string;
}

export interface Promotion {
  id: number;
  name: string;
  code: string;
  discountType: 'percentage' | 'fixed';
  discountValue: number;
  scopeType: 'all' | 'products' | 'categories';
  productIds: number[];
  categoryIds: number[];
  startDate: string | null;
  endDate: string | null;
  minOrderTtc: number;
  maxUses: number;
  usedCount: number;
  badgeText: string;
  badgeLogoUrl: string;
  showLogo: boolean;
  badgeBgColor: string;
  badgeTextColor: string;
  displayZones: string[];
  showEndDate: boolean;
  showBeforeAfterPrice: boolean;
  isActive: boolean;
  createdAt: string;
}

export interface ProductStandard {
  id: number;
  code: string;
  name: string;
  region: 'FR' | 'EU' | 'INT';
  description: string;
  logoUrl: string;
  mandatoryText: string;
  isActive: boolean;
}

export interface RgpdRequest {
  id: number;
  customerId: number | null;
  customerEmail: string;
  requestType: 'export' | 'erasure' | 'rectification' | 'consent_withdraw';
  status: 'en_attente' | 'traitee' | 'refusee';
  notes: string;
  createdAt: string;
  processedAt: string | null;
}

export interface NewsletterSubscriber {
  id: number;
  email: string;
  firstName: string;
  lastName: string;
  langIso: string;
  source: string;
  status: 'abonnee' | 'desinscrite';
  consentRgpd: boolean;
  unsubscribeToken: string;
  subscribedAt: string;
  unsubscribedAt: string | null;
}

export interface NewsletterCampaign {
  id: number;
  subject: string;
  htmlContent: string;
  textContent: string;
  targetLang: string;
  status: 'brouillon' | 'envoyee';
  sentCount: number;
  sentAt: string | null;
  createdAt: string;
}

export interface CmsPage {
  id: number;
  title: string;
  slug: string;
  pageType: 'cms' | 'custom_page';
  editorMode: 'html' | 'text';
  contentHtml: string;
  contentText: string;
  blocksConfig: any[];
  metaTitle: string;
  metaDescription: string;
  metaKeywords: string;
  robotsIndex: boolean;
  robotsFollow: boolean;
  showInFooter: boolean;
  footerColumn: 'informations' | 'service_client' | 'legal' | 'boutique';
  showInHeader: boolean;
  isActive: boolean;
  sortOrder: number;
  updatedAt: string;
}

export interface FooterLink {
  id: number;
  columnKey: 'informations' | 'service_client' | 'legal' | 'boutique';
  label: string;
  linkType: 'cms' | 'url' | 'store_route';
  targetValue: string;
  openNewTab: boolean;
  isActive: boolean;
  sortOrder: number;
}

export interface ContactMessage {
  id: number;
  customerId: number | null;
  customerName: string;
  customerEmail: string;
  orderId: number | null;
  orderReference: string;
  selectedProductSkus: string[];
  templateKey: string;
  subject: string;
  message: string;
  status: 'nouveau' | 'en_cours' | 'resolu';
  adminReply: string;
  createdAt: string;
  updatedAt: string;
}

export interface AttributeValue {
  id: number;
  groupId: number;
  name: string;
  colorHex: string;
  textureUrl: string;
  translations: Record<string, string>;
  sortOrder: number;
  isActive: boolean;
}

export interface AttributeGroup {
  id: number;
  name: string;
  publicName: string;
  groupType: 'select' | 'color' | 'radio';
  isColorGroup: boolean;
  translations: Record<string, { name: string; publicName: string }>;
  sortOrder: number;
  isActive: boolean;
  values: AttributeValue[];
}

export interface ProductFeatureValue {
  id: number;
  featureId: number;
  value: string;
  translations: Record<string, string>;
  sortOrder: number;
  isActive: boolean;
}

export interface ProductFeature {
  id: number;
  name: string;
  publicName: string;
  unit: string;
  showInProductSheet: boolean;
  showInFilters: boolean;
  translations: Record<string, { name: string; publicName: string }>;
  sortOrder: number;
  isActive: boolean;
  values: ProductFeatureValue[];
}

export interface ProductFeatureAssignment {
  id?: number;
  productId?: number;
  featureId: number;
  featureValueId: number | null;
  customValue: string;
  sortOrder?: number;
}

export interface ModuleMapping {
  id: number;
  moduleCode: string;
  mappingType: string;
  localKey: string;
  localLabel: string;
  remoteKey: string;
  remoteLabel: string;
  extraConfig: Record<string, any>;
  isActive: boolean;
  updatedAt: string;
}

export interface CompanyDocSection {
  id: number;
  name: string;
  description: string;
  docTypes: string[];
  sortOrder: number;
  isActive: boolean;
}

export interface CompanyDocument {
  id: number;
  sectionId: number;
  docType: string;
  title: string;
  fileName: string;
  mimeType: string;
  fileDataUrl: string;
  pageCount: number;
  fileSizeBytes: number;
  issueDate: string;
  expiryDate: string;
  notes: string;
  uploadedBy: string;
  createdAt: string;
}

export interface AccountingAccount {
  id: number;
  accountNumber: string;
  label: string;
  accountClass: number;
  accountType: string;
  vatRate: number | null;
  ebpCode: string;
  isActive: boolean;
}

export interface AccountingJournal {
  id: number;
  code: string;
  name: string;
  journalType: string;
  defaultCounterpartAccount: string;
  isActive: boolean;
}

export interface AccountingDocument {
  id: number;
  docCategory: string;
  title: string;
  fileName: string;
  mimeType: string;
  fileDataUrl: string;
  supplierOrParty: string;
  documentRef: string;
  documentDate: string;
  amountHt: number;
  vatRate: number;
  amountVat: number;
  amountTtc: number;
  suggestedAccount: string;
  suggestedJournal: string;
  aiScanned: boolean;
  aiConfidence: number;
  extractedNotes: string;
  status: 'a_valider' | 'valide' | 'comptabilise' | 'rejete';
  isPointed: boolean;
  pointedBy: string;
  pointedAt: string | null;
  restockOrderId?: number | null;
  restockOrderNumber?: string;
  createdAt: string;
}

export interface SupplierRestockDocumentMeta {
  id: number;
  restockOrderId: number;
  docType: string;
  title: string;
  fileName: string;
  originalFileName: string;
  mimeType: string;
  fileDataUrl?: string;
  fileSizeBytes: number;
  convertedFromOriginal: boolean;
  documentRef: string;
  documentDate: string;
  amountHt: number;
  vatRate: number;
  amountVat: number;
  amountTtc: number;
  notes: string;
  sendToAccounting: boolean;
  accountingDocumentId: number | null;
  uploadedBy: string;
  createdAt: string;
}

export interface AccountingEntry {
  id: number;
  entryNumber: string;
  journalCode: string;
  entryDate: string;
  accountNumber: string;
  accountLabel: string;
  auxiliaryAccount: string;
  label: string;
  pieceRef: string;
  debit: number;
  credit: number;
  vatRate: number;
  currency: string;
  orderId: number | null;
  accountingDocId: number | null;
  status: 'brouillard' | 'valide' | 'exporte';
  isPointed: boolean;
  pointedBy: string;
  pointedAt: string | null;
  lettrageCode: string;
  createdBy: string;
  createdAt: string;
}

export interface AccountingBankLine {
  id: number;
  statementId: number;
  txDate: string;
  valueDate: string;
  label: string;
  reference: string;
  amount: number;
  matchedEntryId: number | null;
  isPointed: boolean;
  pointedBy: string;
  pointedAt: string | null;
  notes: string;
}

export interface AccountingBankStatement {
  id: number;
  bankName: string;
  iban: string;
  periodLabel: string;
  fileName: string;
  fileDataUrl: string;
  openingBalance: number;
  closingBalance: number;
  status: 'en_cours' | 'rapproche';
  importedBy: string;
  createdAt: string;
  lines: AccountingBankLine[];
}

export interface AccountingExportLog {
  id: number;
  direction: 'export' | 'import';
  format: string;
  fileName: string;
  periodStart: string;
  periodEnd: string;
  rowCount: number;
  totalDebit: number;
  totalCredit: number;
  createdBy: string;
  notes: string;
  createdAt: string;
}

export interface SupplierEanPolicy {
  useSupplierEan: boolean;
  countryIso: string;
  prefix: string;
  autoReplaceOnImport: boolean;
}

export interface EanSettings {
  id: number;
  autoGenerateOnCreate: boolean;
  autoGenerateForVariants: boolean;
  defaultCountryIso: string;
  defaultPrefix: string;
  avoidChinesePrefixByDefault: boolean;
  replaceDuplicateSupplierEans: boolean;
  supplierPolicies: Record<string, SupplierEanPolicy>;
  updatedAt: string;
}

export interface EanRegistryItem {
  id: number;
  ean13: string;
  prefix: string;
  countryIso: string;
  source: 'generated' | 'supplier';
  supplierId: number | null;
  productId: number | null;
  variantId: number | null;
  isVerifiedUnique: boolean;
  notes: string;
  createdAt: string;
}

export interface MarketplacePushJob {
  id: number;
  moduleCode: string;
  actionType: 'create_products' | 'update_stock' | 'update_prices' | 'full_sync';
  scopeType: 'all' | 'categories' | 'products';
  categoryIds: number[];
  productIds: number[];
  includeVariants: boolean;
  totalProducts: number;
  totalVariants: number;
  successCount: number;
  errorCount: number;
  status: 'completed' | 'partial' | 'failed';
  summary: string;
  details: Record<string, any>;
  triggeredBy: string;
  createdAt: string;
}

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

export interface AiVideoProject {
  id: number;
  title: string;
  status: 'draft' | 'finalized';
  productId: number | null;
  productSku: string;
  platform: 'tiktok' | 'reels' | 'shorts' | 'youtube' | 'storefront';
  aspectRatio: '9:16' | '1:1' | '4:5' | '16:9';
  durationSec: number;
  hookText: string;
  voiceoverScript: string;
  voiceStyle: string;
  ctaText: string;
  showPrice: boolean;
  priceLabel: string;
  showLogo: boolean;
  logoUrl: string;
  musicMood: string;
  brandColor: string;
  scenes: VideoSceneItem[];
  renderedVideoUrl: string;
  thumbnailUrl: string;
  hashtags: string;
  aiPromptNotes: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface SeoAuditLog {
  id: number;
  targetType: 'product' | 'cms' | 'image' | 'batch';
  targetId: number | null;
  targetLabel: string;
  mode: 'ai' | 'manual' | 'rules';
  scoreBefore: number;
  scoreAfter: number;
  changesSummary: string;
  employeeName: string;
  createdAt: string;
}

export interface BootstrapData {
  user: UserProfile;
  currentEmployee: EffectiveEmployee;
  company: CompanySettings;
  languages: Language[];
  countries: Country[];
  employees: Employee[];
  employeeLogs: EmployeeLog[];
  pdfTemplates: PdfTemplate[];
  taxRules: TaxRule[];
  shippingZones: ShippingZone[];
  carriers: Carrier[];
  deliveryBadges: DeliveryBadge[];
  orderStatuses: OrderStatus[];
  aiSettings: AiSettings;
  aiTelemetry?: AiTelemetrySummary;
  categories: Category[];
  brands: Brand[];
  suppliers: Supplier[];
  marginRules: MarginRule[];
  products: Product[];
  importDrafts: SupplierImportDraft[];
  customers: Customer[];
  orders: Order[];
  documents: ErpDocument[];
  modules: ErpModule[];
  moduleLogs: ModuleLog[];
  productManuals: ProductManual[];
  customerDownloads: CustomerDownload[];
  promotions: Promotion[];
  productStandards: ProductStandard[];
  rgpdRequests: RgpdRequest[];
  newsletterSubscribers: NewsletterSubscriber[];
  newsletterCampaigns: NewsletterCampaign[];
  cmsPages: CmsPage[];
  footerLinks: FooterLink[];
  contactMessages: ContactMessage[];
  attributeGroups: AttributeGroup[];
  productFeatures?: ProductFeature[];
  moduleMappings: ModuleMapping[];
  companyDocSections: CompanyDocSection[];
  companyDocuments: CompanyDocument[];
  aiVideoProjects?: AiVideoProject[];
  externalScrapeSites?: ExternalScrapeSite[];
  externalScrapeDrafts?: ExternalScrapeDraft[];
  externalScrapeLogs?: ExternalScrapeLog[];
  shippingRules?: ShippingRule[];
  productReviews?: ProductReview[];
  currencies?: Currency[];
  productWarranties?: ProductWarranty[];
  productConditions?: ProductCondition[];
  cronLogs?: CronExecutionLog[];
  savOpenCount?: number;
  savOpenIds?: string[];
  employeeMenuNotificationsSeen?: Record<string, { seenAt: string; seenIds: string[] }>;
}

export const MARKETPLACE_LABELS: Record<string, string> = {
  boutique_directe: 'Boutique directe (Site web)',
  sur_place: 'Sur place / Magasin',
  amazon: 'Amazon Europe',
  cdiscount: 'Cdiscount / Octopia',
  ebay: 'eBay Europe',
  fnac: 'Fnac (FR)',
  darty: 'Darty (FR)',
  rakuten: 'Rakuten France',
  leroy_merlin: 'Leroy Merlin (Adeo)',
  manomano: 'ManoMano (EU)',
  la_redoute: 'La Redoute (FR)',
  boulanger: 'Boulanger (FR)',
  conforama: 'Conforama (FR)',
  but: 'BUT (FR)',
  rue_du_commerce: 'Rue du Commerce (FR)',
  carrefour: 'Carrefour.fr',
  auchan: 'Auchan.fr',
  leclerc: 'E.Leclerc (FR)',
  backmarket: 'Back Market (EU)',
  decathlon: 'Decathlon (EU)',
  maisons_du_monde: 'Maisons du Monde',
  galeries_lafayette: 'Galeries Lafayette',
  veepee: 'Veepee Brandsplace',
  showroomprive: 'Showroomprivé',
  castorama: 'Castorama (FR)',
  pixmania: 'Pixmania (EU)',
  vinted_pro: 'Vinted Pro (EU)',
  otto: 'OTTO Market (DE)',
  kaufland: 'Kaufland Global (EU)',
  zalando: 'Zalando Partner (EU)',
  mediamarkt: 'MediaMarktSaturn (EU)',
  galaxus: 'Galaxus / Digitec (CH/DE/FR)',
  bol_com: 'Bol.com (NL/BE)',
  allegro: 'Allegro (PL/EU)',
  cdon: 'CDON (Nordics)',
  blokker: 'Blokker (NL)',
  fnac_be: 'Fnac.be / Vanden Borre',
  pccomponentes: 'PcComponentes (ES)',
  el_corte_ingles: 'El Corte Inglés (ES)',
  miravia: 'Miravia (ES)',
  worten: 'Worten (PT/ES)',
  eprice: 'ePRICE (IT)',
  emag: 'eMAG (RO/HU/BG)',
  onbuy: 'OnBuy (UK)',
  fruugo: 'Fruugo (Pan-EU)',
  etsy: 'Etsy Europe',
  temu: 'Temu Seller (EU)',
  aliexpress: 'AliExpress Seller (EU)',
  tiktok_shop: 'TikTok Shop',
  tiktok_live_auction: 'TikTok Live Enchères',
  facebook_instagram: 'Facebook / Instagram',
};

export interface SavTicketMessage {
  id: string;
  senderType: 'customer' | 'agent' | 'system';
  senderName: string;
  body: string;
  createdAt: string;
}

export interface SavTicket {
  id: number;
  ticketNumber: string;
  orderId: number | null;
  orderReference: string;
  customerId: number | null;
  customerName: string;
  customerEmail: string;
  channel: string;
  subject: string;
  category: string;
  status: 'open' | 'waiting_customer' | 'waiting_supplier' | 'resolved' | 'closed';
  priority: 'low' | 'normal' | 'high' | 'urgent';
  assignedTo: string;
  slaHours: number;
  messages: SavTicketMessage[];
  internalNotes: string;
  createdAt: string;
  updatedAt: string;
}

export interface SavRmaReturn {
  id: number;
  rmaNumber: string;
  orderId: number | null;
  orderReference: string;
  customerId: number | null;
  customerName: string;
  customerEmail: string;
  reason: string;
  resolutionType: 'refund' | 'exchange' | 'credit_slip' | 'repair';
  status: 'requested' | 'approved' | 'label_sent' | 'in_transit' | 'received' | 'refunded' | 'exchanged' | 'rejected';
  productSummary: string;
  quantity: number;
  returnCarrier: string;
  returnTrackingNumber: string;
  refundAmountEur: number;
  proofPhotoUrl: string;
  customerNotes: string;
  internalNotes: string;
  createdAt: string;
  updatedAt: string;
}

export interface SavQuickReply {
  id: number;
  title: string;
  category: string;
  langIso: string;
  subject: string;
  body: string;
  shortcut: string;
  usageCount: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SavWarranty {
  id: number;
  orderId: number | null;
  orderReference: string;
  customerId: number | null;
  customerName: string;
  productId: number | null;
  productName: string;
  serialNumber: string;
  warrantyType: 'legal_24m' | 'extension_12m' | 'extension_24m' | 'extension_36m' | 'manufacturer';
  durationMonths: number;
  startDate: string;
  endDate: string;
  extensionPriceEur: number;
  status: 'active' | 'claim_open' | 'replaced' | 'expired';
  claimNotes: string;
  createdAt: string;
  updatedAt: string;
}

export interface SavCsatSurvey {
  id: number;
  ticketId: number | null;
  ticketNumber: string;
  orderReference: string;
  customerName: string;
  channel: string;
  rating: number;
  npsScore: number;
  resolvedInHours: number;
  comment: string;
  createdAt: string;
}

export const DOCUMENT_TYPE_LABELS: Record<string, string> = {
  purchase_order: 'Bon de commande',
  invoice: 'Facture',
  delivery_slip: 'Bon de livraison',
  credit_slip: 'Avoir',
};

export const WAREHOUSE_FLAGS: Record<string, string> = {
  FR: '🇫🇷',
  DE: '🇩🇪',
  CN: '🇨🇳',
  ES: '🇪🇸',
  PL: '🇵🇱',
  IT: '🇮🇹',
  GB: '🇬🇧',
  US: '🇺🇸',
};

export interface WaveCartSlot {
  slotIndex: number;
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

export interface PickingWave {
  id: number;
  waveNumber: string;
  status: 'en_cours' | 'tri_termine' | 'expediee' | 'annulee';
  assignedPicker: string;
  cartName: string;
  totalOrders: number;
  totalUnits: number;
  pickedUnits: number;
  orderIds: number[];
  cartSlots: WaveCartSlot[];
  pickLines: WavePickLine[];
  notes: string;
  startedAt: string;
  completedAt: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface AccountingLedgerItem {
  id: number;
  partyType: 'client_411' | 'fournisseur_401';
  partyName: string;
  auxiliaryAccount: string;
  iban: string;
  bic: string;
  pieceRef: string;
  issueDate: string;
  dueDate: string;
  amountTotal: number;
  amountPaid: number;
  status: 'a_ech' | 'en_retard' | 'partiel' | 'solde';
  lettrageCode: string;
  reminderCount: number;
  lastReminderAt: string | null;
  sepaBatchId: string;
  orderId: number | null;
  restockOrderId: number | null;
  accountingEntryId: number | null;
  notes: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface AccountingExpenseReport {
  id: number;
  reportNumber: string;
  employeeId: number | null;
  employeeName: string;
  expenseDate: string;
  category: 'repas' | 'hotel' | 'carburant' | 'peage_parking' | 'materiel' | 'kilometrique' | 'autre';
  merchant: string;
  description: string;
  kmDistance: number;
  vehicleFiscalHp: number;
  kmRateApplied: number;
  amountHt: number;
  vatRate: number;
  amountVat: number;
  amountTtc: number;
  receiptFileName: string;
  receiptDataUrl: string;
  accountNumber: string;
  status: 'brouillon' | 'soumise' | 'validee' | 'comptabilisee' | 'rejetee';
  reviewedBy: string;
  accountingPieceRef: string;
  createdAt: string;
  updatedAt: string;
}

export interface DepreciationYearRow {
  year: number;
  base: number;
  annuity: number;
  cumulative: number;
  vnc: number;
}

export interface AccountingFixedAsset {
  id: number;
  assetCode: string;
  name: string;
  category: '205_logiciels' | '2181_installations' | '2182_vehicules' | '2183_materiel_info' | '2184_mobilier' | '215_outillage';
  accountAsset: string;
  accountAmort: string;
  accountDotation: string;
  acquisitionDate: string;
  commissioningDate: string;
  supplierName: string;
  acquisitionCostHt: number;
  residualValueHt: number;
  durationYears: number;
  depreciationMode: 'lineaire' | 'degressif';
  status: 'en_service' | 'cede' | 'amorti';
  lastBookedYear: number;
  notes: string;
  createdAt: string;
  updatedAt: string;
  schedule?: DepreciationYearRow[];
}

export interface ShippingPackage {
  id: number;
  code: string;
  name: string;
  packageType: 'envelope' | 'extra_flat' | 'box' | 'tube';
  carrierHint: 'lettre_suivie' | 'colissimo' | 'chronopost' | 'mondial_relay' | 'any';
  maxLengthCm: number;
  maxWidthCm: number;
  maxHeightCm: number;
  tareWeightGrams: number;
  maxWeightKg: number;
  packagingCostHt: number;
  isLettreSuivieCompatible: boolean;
  isDefault: boolean;
  isActive: boolean;
  sortOrder: number;
  consumableId?: number | null;
  stockCurrent?: number | null;
  alertThreshold?: number | null;
  createdAt: string;
}

export type ConsumableCategory =
  | 'envelope'
  | 'extra_flat'
  | 'box'
  | 'tube'
  | 'tape'
  | 'label_roll'
  | 'toner'
  | 'protection'
  | 'other';

export interface ConsumableSupplier {
  id: number;
  code: string;
  name: string;
  websiteUrl: string;
  contactEmail: string;
  contactPhone: string;
  accountNumberEbp: string;
  auxiliaryAccount: string;
  notes: string;
  isDefault: boolean;
  isActive: boolean;
  sortOrder: number;
  createdAt: string;
}

export interface ConsumableItem {
  id: number;
  sku: string;
  name: string;
  category: ConsumableCategory;
  supplierId: number | null;
  supplierName?: string;
  supplierWebsiteUrl?: string;
  supplierProductRef: string;
  supplierProductUrl: string;
  photoUrl: string;
  purchasePriceHt: number;
  vatRate: number;
  purchasePriceTtc: number;
  unitLabel: string;
  packQuantity: number;
  stockCurrent: number;
  stockIncoming: number;
  alertThreshold: number;
  maxLengthCm: number;
  maxWidthCm: number;
  maxHeightCm: number;
  tareWeightGrams: number;
  maxWeightKg: number;
  isLettreSuivieCompatible: boolean;
  useInShippingHub: boolean;
  accountingAccount: string;
  notes: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export type ConsumableOrderStatus =
  | 'a_commander'
  | 'en_cours'
  | 'expediee'
  | 'recue_partiel'
  | 'recue'
  | 'annulee';

export interface ConsumableOrderItem {
  id: number;
  consumableOrderId: number;
  consumableId: number | null;
  sku: string;
  name: string;
  supplierProductRef: string;
  supplierProductUrl: string;
  qtyOrdered: number;
  qtyReceived: number;
  unitPriceHt: number;
  vatRate: number;
  unitPriceTtc: number;
  lineTotalHt: number;
  lineTotalTtc: number;
}

export interface ConsumableOrder {
  id: number;
  orderNumber: string;
  supplierId: number | null;
  supplierName: string;
  supplierWebsiteUrl?: string;
  status: ConsumableOrderStatus;
  supplierOrderRef: string;
  carrierName: string;
  trackingNumber: string;
  trackingUrl: string;
  shippingCostHt: number;
  vatRate: number;
  totalHt: number;
  taxTotal: number;
  totalTtc: number;
  ebpSynced: boolean;
  ebpPieceRef: string;
  ebpAccountingDocId: number | null;
  expectedDate: string;
  receivedAt: string | null;
  notes: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  items: ConsumableOrderItem[];
}

export type ConsumableAlertLocation =
  | 'header_banner'
  | 'sales_tools_badge'
  | 'dashboard_widget'
  | 'login_toast';

export interface ConsumableAlertsSettings {
  enabled: boolean;
  lowStockEmailEnabled: boolean;
  displayLocations: ConsumableAlertLocation[];
  notifyAllEmployees: boolean;
  notifyEmployeeIds: number[];
  autoDecrementOnLabel: boolean;
  autoBookEbpOnOrderOrReceipt: 'on_order' | 'on_receipt' | 'manual';
}

export interface ConsumableActiveAlertsResponse {
  enabled: boolean;
  shouldShowToCurrentEmployee: boolean;
  displayLocations: ConsumableAlertLocation[];
  lowStockItems: Array<{
    id: number;
    sku: string;
    name: string;
    category: ConsumableCategory;
    stockCurrent: number;
    stockIncoming: number;
    alertThreshold: number;
    unitLabel: string;
    supplierName: string;
    supplierProductUrl: string;
    photoUrl: string;
  }>;
  settings: ConsumableAlertsSettings;
}

export interface ShippingLabelRecord {
  id: number;
  labelNumber: string;
  orderId: number;
  orderReference: string;
  waveId: number | null;
  provider: 'boxtal' | 'sendcloud' | 'packlink' | 'laposte_okapi' | 'montimbrenligne_csv' | 'native_sandbox';
  serviceCode: string;
  serviceName: string;
  carrierId: number | null;
  carrierName: string;
  trackingNumber: string;
  trackingUrl: string;
  packageId: number | null;
  packageName: string;
  weightKg: number;
  lengthCm: number;
  widthCm: number;
  heightCm: number;
  parcelsCount: number;
  insuranceEur: number;
  signatureRequired: boolean;
  isReturnLabel: boolean;
  clientShippingPaidHt: number;
  clientShippingPaidTtc: number;
  carrierCostHt: number;
  packagingCostHt: number;
  handlingMarginHt: number;
  currency: string;
  status: 'generated' | 'printed' | 'manifested' | 'in_transit' | 'delivered' | 'cancelled' | 'awaiting_reimport';
  recipientSnapshot: {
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
  };
  pickupPointId: string;
  pickupPointName: string;
  customsData?: {
    enabled: boolean;
    category: 'merchandise' | 'gift' | 'documents' | 'commercial_sample' | 'returned_goods';
    hsCode: string;
    originCountryIso: string;
    declaredValueEur: number;
    contentsDescription: string;
  };
  labelFormat: '10x15' | 'a4_4up';
  externalShipmentId: string;
  externalLabelUrl: string;
  manifestBatchRef: string;
  liveTrackingStatus: string;
  liveTrackingCheckedAt: string | null;
  notes: string;
  printedAt: string | null;
  cancelledAt: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  itemsSummary?: Array<{ sku: string; name: string; quantity: number; depotLocation: string }>;
}

export interface ShippingHubSettings {
  activeProvider: 'native_sandbox' | 'boxtal' | 'sendcloud' | 'packlink' | 'laposte_okapi';
  environment: 'sandbox' | 'production';
  defaultLabelFormat: '10x15' | 'a4_4up';
  autoTargetOrderStatusId: number | null;
  autoSendTrackingEmail: boolean;
  autoOptimizeCheaperService: boolean;
  allowDowngradeColissimoToLettreSuivie: boolean;
  defaultHandlingMarkupEur: number;
  defaultHandlingMarkupPct: number;
  autoBookAccountingExpense: boolean;
  senderOverrideEnabled: boolean;
  senderName: string;
  senderAddress: string;
  senderPostalCode: string;
  senderCity: string;
  senderCountryIso: string;
  senderPhone: string;
  senderEmail: string;
  boxtalLogin: string;
  boxtalHasPassword: boolean;
  boxtalHasApiKey: boolean;
  sendcloudHasPublicKey: boolean;
  sendcloudHasSecretKey: boolean;
  packlinkHasApiKey: boolean;
  laposteOkapiHasKey: boolean;
  laposteContractNumber: string;
}

export function formatEur(amount: number): string {
  return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(amount || 0);
}
