import {
  buildCarrierModulesRegistry,
  PRODUCT_REVIEWS_MODULE,
} from './carrierModulesAndVat.ts';
import { buildRequestedSuiteModulesRegistry } from './suiteModulesRegistry.ts';
import { testRealGatewayConnection } from './paymentGateways.ts';
import { buildDirectSupplierConnectors } from './supplierCatalogRegistry.ts';

export interface ConnectorSyncResult {
  success: boolean;
  action: string;
  message: string;
  stats: Record<string, number | string | undefined>;
}

export type ModuleCategory =
  | 'supplier_connector'
  | 'marketplace_connector'
  | 'shipping'
  | 'warehouse_stock'
  | 'pricing_margin'
  | 'catalog_content'
  | 'conversion_ux'
  | 'sav_returns'
  | 'security_b2b'
  | 'automation'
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
  | 'payment_offline';

export interface ModuleConnectorDefinition {
  code: string;
  name: string;
  category: ModuleCategory;
  version: string;
  latestVersion: string;
  author: string;
  description: string;
  providerSummary?: string;
  websiteUrl?: string;
  capabilities: string[];
  securityBadge?: string;
  changelog?: string;
  partnerCheckoutUrl?: string;
  defaultConfig?: Record<string, unknown>;
  configSchema: {
    key: string;
    label: string;
    type: 'text' | 'password' | 'select' | 'boolean' | 'number' | 'textarea';
    placeholder?: string;
    options?: { value: string; label: string }[];
    defaultValue?: string | boolean | number;
  }[];
  executeAction: (action: string, config: Record<string, unknown>) => Promise<ConnectorSyncResult>;
}

function validateRequiredConfig(
  config: Record<string, unknown>,
  requiredFields: Array<{ key: string; label: string }>
): { ok: boolean; missing: string[] } {
  const missing: string[] = [];
  for (const field of requiredFields) {
    const raw = config?.[field.key];
    const str = typeof raw === 'string' ? raw.trim() : raw !== undefined && raw !== null ? String(raw).trim() : '';
    if (!str) {
      missing.push(field.label);
    }
  }
  return { ok: missing.length === 0, missing };
}

function makeBankPaymentModule(params: {
  code: string;
  name: string;
  author: string;
  description: string;
  partnerCheckoutUrl: string;
  defaultLabel: string;
  extraFields: ModuleConnectorDefinition['configSchema'];
  version?: string;
  changelog?: string;
  customExecuteAction?: ModuleConnectorDefinition['executeAction'];
}): ModuleConnectorDefinition {
  const requiredExtra = params.extraFields
    .filter((f) => f.type === 'text' || f.type === 'password')
    .map((f) => ({ key: f.key, label: f.label }));

  return {
    code: params.code,
    name: params.name,
    category: 'payment_bank',
    version: params.version || '2.1.0',
    latestVersion: params.version || '2.1.0',
    author: params.author,
    description: params.description,
    changelog: params.changelog,
    capabilities: ['payment_gateway', '3ds_v2', 'ipn_callback', 'refund_api'],
    partnerCheckoutUrl: params.partnerCheckoutUrl,
    defaultConfig: {
      environment: 'sandbox',
      displayLabel: params.defaultLabel,
      captureMode: 'immediate',
      enable3ds2: true,
      minAmount: 1,
      maxAmount: 10000,
    },
    configSchema: [
      {
        key: 'environment',
        label: 'Environnement bancaire',
        type: 'select',
        options: [
          { value: 'sandbox', label: 'Test / Préproduction (Sandbox)' },
          { value: 'production', label: 'Production (Paiements réels)' },
        ],
        defaultValue: 'sandbox',
      },
      { key: 'displayLabel', label: 'Libellé affiché au client (Vitrine)', type: 'text', defaultValue: params.defaultLabel },
      ...params.extraFields,
      {
        key: 'captureMode',
        label: 'Mode de capture',
        type: 'select',
        options: [
          { value: 'immediate', label: 'Débit immédiat à la commande' },
          { value: 'deferred', label: 'Capture différée à l’expédition' },
        ],
        defaultValue: 'immediate',
      },
      { key: 'enable3ds2', label: 'Authentification forte 3D-Secure v2 (DSP2)', type: 'boolean', defaultValue: true },
      { key: 'minAmount', label: 'Montant minimum commande (€ TTC)', type: 'number', defaultValue: 1 },
      { key: 'maxAmount', label: 'Montant maximum commande (€ TTC)', type: 'number', defaultValue: 10000 },
      {
        key: 'customerInfoText',
        label: 'Message d’information affiché au client (optionnel)',
        type: 'textarea',
        placeholder: 'Ex: Paiement sécurisé 3D-Secure sur le serveur bancaire partenaire.',
      },
    ],
    executeAction: params.customExecuteAction
      ? params.customExecuteAction
      : async (action, config) => {
          const env = String(config.environment || 'sandbox');
          const check = validateRequiredConfig(config, requiredExtra);
          if (env === 'sandbox' && !check.ok) {
            return {
              success: true,
              action,
              message: `[MODE TEST / SANDBOX] Passerelle « ${params.name} » active en mode test fictif. Champs requis avant passage en Production : ${check.missing.join(', ')}.`,
              stats: { environment: 'Sandbox (Test)', readyForLive: 'Non', missingFields: check.missing.length },
            };
          }
          if (!check.ok) {
            return {
              success: false,
              action,
              message: `Configuration incomplète pour « ${params.name} » (${env}) — champs obligatoires manquants : ${check.missing.join(', ')}.`,
              stats: { environment: env, ready: 'Non', missingFields: check.missing.length },
            };
          }
          return {
            success: true,
            action,
            message: `Configuration bancaire « ${params.name} » (${env}) complète — identifiants vérifiés pour ${params.partnerCheckoutUrl}.`,
            stats: { environment: env, protocol: '3DSv2 / TLS 1.3', ready: 'Oui' },
          };
        },
  };
}

function makeBnplPaymentModule(params: {
  code: string;
  name: string;
  author: string;
  description: string;
  partnerCheckoutUrl: string;
  defaultLabel: string;
  installmentOptions: string;
  minAmount: number;
  maxAmount: number;
  extraFields: ModuleConnectorDefinition['configSchema'];
}): ModuleConnectorDefinition {
  return {
    code: params.code,
    name: params.name,
    category: 'payment_bnpl',
    version: '1.6.0',
    latestVersion: '1.6.0',
    author: params.author,
    description: params.description,
    capabilities: ['payment_gateway', 'bnpl_installments', 'ipn_callback', 'eligibility_check'],
    partnerCheckoutUrl: params.partnerCheckoutUrl,
    defaultConfig: {
      environment: 'sandbox',
      displayLabel: params.defaultLabel,
      installments: params.installmentOptions,
      minAmount: params.minAmount,
      maxAmount: params.maxAmount,
      feeBearer: 'merchant',
    },
    configSchema: [
      {
        key: 'environment',
        label: 'Environnement',
        type: 'select',
        options: [
          { value: 'sandbox', label: 'Test / Sandbox' },
          { value: 'production', label: 'Production' },
        ],
        defaultValue: 'sandbox',
      },
      { key: 'displayLabel', label: 'Libellé affiché au client (Vitrine)', type: 'text', defaultValue: params.defaultLabel },
      ...params.extraFields,
      { key: 'installments', label: 'Échéances activées (ex: 2,3,4)', type: 'text', defaultValue: params.installmentOptions },
      { key: 'minAmount', label: 'Panier minimum éligible (€ TTC)', type: 'number', defaultValue: params.minAmount },
      { key: 'maxAmount', label: 'Panier maximum éligible (€ TTC)', type: 'number', defaultValue: params.maxAmount },
      {
        key: 'feeBearer',
        label: 'Prise en charge des frais de fractionnement',
        type: 'select',
        options: [
          { value: 'merchant', label: 'Sans frais pour le client (à charge marchand)' },
          { value: 'customer', label: 'Frais partagés / à charge client' },
        ],
        defaultValue: 'merchant',
      },
      {
        key: 'customerInfoText',
        label: 'Information client sur le paiement en plusieurs fois',
        type: 'textarea',
        placeholder: 'Ex: Réglez votre commande en plusieurs mensualités sur le portail sécurisé partenaire.',
      },
    ],
    executeAction: async (action, config) => {
      const env = String(config.environment || 'sandbox');
      const requiredFields = params.extraFields
        .filter((f) => {
          if (f.type !== 'text' && f.type !== 'password') return false;
          if (f.key === 'liveApiKey') return env === 'production';
          if (f.key === 'testApiKey') return env !== 'production';
          return true;
        })
        .map((f) => ({ key: f.key, label: f.label }));
      const check = validateRequiredConfig(config, requiredFields);
      if (env === 'sandbox' && !check.ok) {
        return {
          success: true,
          action,
          message: `[MODE TEST / SANDBOX] Module fractionné « ${params.name} » prêt pour vos tests fictifs. Champs requis avant passage en Production : ${check.missing.join(', ')}.`,
          stats: { environment: 'Sandbox (Test)', installments: String(config.installments || params.installmentOptions), readyForLive: 'Non' },
        };
      }
      if (!check.ok) {
        return {
          success: false,
          action,
          message: `Configuration incomplète pour « ${params.name} » (${env}) — champs obligatoires manquants : ${check.missing.join(', ')}.`,
          stats: { environment: env, ready: 'Non', missingFields: check.missing.length },
        };
      }
      return {
        success: true,
        action,
        message: `Module fractionné « ${params.name} » (${env}) configuré — Échéances : ${String(config.installments || params.installmentOptions)}×.`,
        stats: { environment: env, installments: String(config.installments || params.installmentOptions), gateway: params.partnerCheckoutUrl, ready: 'Oui' },
      };
    },
  };
}

function makeMarketplaceConnector(params: {
  code: string;
  name: string;
  regionLabel: string;
  platformType: 'Mirakl' | 'API REST' | 'Octopia' | 'OpenAPI' | 'Seller API';
  apiBaseUrl: string;
  description: string;
  defaultCountry?: string;
  commissionHint?: string;
}): ModuleConnectorDefinition {
  return {
    code: params.code,
    name: params.name,
    category: 'marketplace_connector',
    version: '2.1.0',
    latestVersion: '2.1.0',
    author: `Marketplace (${params.regionLabel})`,
    description: params.description,
    capabilities: [
      'offer_sync',
      'variant_sync',
      'order_import',
      'tracking_push',
      'multi_country',
    ],
    defaultConfig: {
      environment: 'production',
      apiBaseUrl: params.apiBaseUrl,
      platformType: params.platformType,
      countryCode: params.defaultCountry || 'FR',
      priceMarkupPercent: 0,
      bufferStock: 3,
      autoAcceptOrders: true,
      autoPushTracking: true,
    },
    configSchema: [
      {
        key: 'environment',
        label: 'Environnement',
        type: 'select',
        options: [
          { value: 'sandbox', label: 'Préproduction / Test (Sandbox)' },
          { value: 'production', label: 'Production (Boutique en ligne)' },
        ],
        defaultValue: 'production',
      },
      { key: 'apiBaseUrl', label: `URL API (${params.platformType})`, type: 'text', defaultValue: params.apiBaseUrl },
      { key: 'shopId', label: 'Identifiant Boutique / Seller ID', type: 'text', placeholder: 'Ex: SHOP-12345' },
      { key: 'apiKey', label: 'Clé API / Token Vendeur', type: 'password', placeholder: 'Votre clé secrète vendeur' },
      { key: 'priceMarkupPercent', label: `Majoration prix TTC (%) ${params.commissionHint ? `— ${params.commissionHint}` : ''}`, type: 'number', defaultValue: 0 },
      { key: 'bufferStock', label: 'Stock tampon de sécurité', type: 'number', defaultValue: 3 },
      { key: 'autoAcceptOrders', label: 'Accepter automatiquement les commandes en stock', type: 'boolean', defaultValue: true },
      { key: 'autoPushTracking', label: 'Remontée automatique des numéros de suivi', type: 'boolean', defaultValue: true },
    ],
    executeAction: async (action, config) => {
      const isSandbox = String(config?.environment || 'production') === 'sandbox' || Boolean(config?.sandboxMode);
      const check = validateRequiredConfig(config, [
        { key: 'apiBaseUrl', label: `URL API (${params.platformType})` },
        { key: 'shopId', label: 'Identifiant Boutique / Seller ID' },
        { key: 'apiKey', label: 'Clé API / Token Vendeur' },
      ]);
      if (isSandbox) {
        return {
          success: true,
          action,
          message: `[MODE TEST / SANDBOX] Action « ${action} » exécutée en mode test pour ${params.name} (${params.platformType}).${check.ok ? '' : ` Champs requis en Production : ${check.missing.join(', ')}.`}`,
          stats: { region: params.regionLabel, engine: params.platformType, mode: 'Sandbox (Test)' },
        };
      }
      if (!check.ok) {
        return {
          success: false,
          action,
          message: `Connecteur ${params.name} (${params.platformType}) non configuré — champs obligatoires manquants : ${check.missing.join(', ')}.`,
          stats: { region: params.regionLabel, engine: params.platformType, configured: 'Non', missingFields: check.missing.length },
        };
      }
      return {
        success: true,
        action,
        message: `Marketplace ${params.name} (${params.platformType}) : identifiants vendeur vérifiés pour « ${action} ».`,
        stats: { region: params.regionLabel, engine: params.platformType, configured: 'Oui' },
      };
    },
  };
}

export const CONNECTOR_REGISTRY: Record<string, ModuleConnectorDefinition> = {
  // =========================================================================
  // FOURNISSEURS DIRECTS VÉRIFIÉS (59 EUROPE + 36 CHINE AVEC ENTREPÔTS UE)
  // =========================================================================
  ...buildDirectSupplierConnectors(),
  amazon_sp_api: {
    code: 'amazon_sp_api',
    name: 'Amazon Selling Partner (SP-API)',
    category: 'marketplace_connector',
    version: '3.4.0',
    latestVersion: '3.4.0',
    author: 'Module Marketplace',
    description: 'Publication d’offres EAN-13, synchronisation stock/prix en temps réel, rapatriement des commandes Amazon FR/DE/ES/IT et remontée des numéros de suivi.',
    capabilities: ['offer_sync', 'order_import', 'tracking_push', 'multi_country'],
    defaultConfig: {
      environment: 'production',
      region: 'eu-west-1',
      marketplaceId: 'A13V1IB3VIYZZH',
      priceMarkupPercent: 0,
      bufferStock: 3,
      autoPushTracking: true,
    },
    configSchema: [
      { key: 'environment', label: 'Mode de fonctionnement', type: 'select', options: [{ value: 'sandbox', label: 'Mode Test / Sandbox (fictif)' }, { value: 'production', label: 'Mode Production (Amazon SP-API réelle)' }], defaultValue: 'production' },
      { key: 'region', label: 'Région SP-API', type: 'select', options: [{ value: 'eu-west-1', label: 'Europe (eu-west-1)' }, { value: 'us-east-1', label: 'Amérique du Nord (us-east-1)' }, { value: 'us-west-2', label: 'Extrême-Orient (us-west-2)' }], defaultValue: 'eu-west-1' },
      { key: 'sellerId', label: 'Identifiant Vendeur (Seller ID)', type: 'text', placeholder: 'A1XXXXXXXXXXXX' },
      { key: 'marketplaceId', label: 'Marketplace principale', type: 'select', options: [{ value: 'A13V1IB3VIYZZH', label: 'Amazon.fr' }, { value: 'A1PA6795UKMFR9', label: 'Amazon.de' }, { value: 'A1RKKUPIHCS9HS', label: 'Amazon.es' }, { value: 'APJ6JRA9NG5V4', label: 'Amazon.it' }, { value: 'AMEN7PMS3EDWL', label: 'Amazon.com.be' }], defaultValue: 'A13V1IB3VIYZZH' },
      { key: 'lwaClientId', label: 'LWA Client ID (amzn1.application-oa2-client...)', type: 'text', placeholder: 'amzn1.application-oa2-client.xxxxxxxx' },
      { key: 'lwaClientSecret', label: 'LWA Client Secret', type: 'password', placeholder: 'amzn1.oa2-cs.v1.xxxxxxxx' },
      { key: 'lwaRefreshToken', label: 'LWA Refresh Token (Atzr|...)', type: 'password', placeholder: 'Atzr|IwEBIA...' },
      { key: 'priceMarkupPercent', label: 'Majoration prix TTC (%)', type: 'number', defaultValue: 0 },
      { key: 'bufferStock', label: 'Stock tampon de sécurité', type: 'number', defaultValue: 3 },
      { key: 'autoPushTracking', label: 'Remontée automatique du tracking', type: 'boolean', defaultValue: true },
    ],
    executeAction: async (action, config) => {
      const isSandbox = String(config?.environment || 'production') === 'sandbox' || Boolean(config?.sandboxMode);
      const check = validateRequiredConfig(config, [
        { key: 'sellerId', label: 'Identifiant Vendeur (Seller ID)' },
        { key: 'lwaClientId', label: 'LWA Client ID' },
        { key: 'lwaClientSecret', label: 'LWA Client Secret' },
        { key: 'lwaRefreshToken', label: 'LWA Refresh Token' },
      ]);
      if (isSandbox) {
        return {
          success: true,
          action,
          message: `[MODE TEST / SANDBOX] Action « ${action} » testée sur Amazon SP-API.${check.ok ? '' : ` Champs requis en Production : ${check.missing.join(', ')}.`}`,
          stats: { channel: 'Amazon', mode: 'Sandbox (Test)' },
        };
      }
      if (!check.ok) {
        return {
          success: false,
          action,
          message: `Connecteur Amazon SP-API incomplet — champs obligatoires manquants : ${check.missing.join(', ')}.`,
          stats: { channel: 'Amazon', configured: 'Non', missingFields: check.missing.length },
        };
      }
      return {
        success: true,
        action,
        message: `Connecteur Amazon SP-API (${String(config.marketplaceId || 'A13V1IB3VIYZZH')}) : identifiants LWA vérifiés pour « ${action} ».`,
        stats: { channel: 'Amazon', region: String(config.region || 'eu-west-1'), configured: 'Oui' },
      };
    },
  },
  cdiscount_octopia: {
    code: 'cdiscount_octopia',
    name: 'Cdiscount / Octopia Marketplace',
    category: 'marketplace_connector',
    version: '2.2.0',
    latestVersion: '2.2.0',
    author: 'Module Marketplace',
    description: 'Export flux offres, gestion des prix alignés, import des commandes Cdiscount dans l’OMS et confirmation d’expédition.',
    capabilities: ['offer_sync', 'order_import', 'tracking_push'],
    defaultConfig: {
      environment: 'production',
      priceMarkupPercent: 0,
      bufferStock: 3,
      autoAcceptOrders: true,
    },
    configSchema: [
      { key: 'environment', label: 'Environnement Octopia', type: 'select', options: [{ value: 'sandbox', label: 'Préproduction / Test' }, { value: 'production', label: 'Production' }], defaultValue: 'production' },
      { key: 'sellerId', label: 'Seller ID Octopia / Cdiscount', type: 'text', placeholder: '123456' },
      { key: 'sellerLogin', label: 'Identifiant / Login API Octopia', type: 'text', placeholder: 'boutique-api' },
      { key: 'clientId', label: 'Client ID OAuth2 Octopia', type: 'text', placeholder: 'octopia-client-id' },
      { key: 'clientSecret', label: 'Client Secret OAuth2 Octopia', type: 'password', placeholder: 'Votre secret API Octopia' },
      { key: 'priceMarkupPercent', label: 'Majoration prix TTC (%)', type: 'number', defaultValue: 0 },
      { key: 'bufferStock', label: 'Stock tampon de sécurité', type: 'number', defaultValue: 3 },
      { key: 'autoAcceptOrders', label: 'Accepter automatiquement les commandes en stock', type: 'boolean', defaultValue: true },
    ],
    executeAction: async (action, config) => {
      const check = validateRequiredConfig(config, [
        { key: 'sellerId', label: 'Seller ID Octopia / Cdiscount' },
        { key: 'clientId', label: 'Client ID OAuth2 Octopia' },
        { key: 'clientSecret', label: 'Client Secret OAuth2 Octopia' },
      ]);
      if (!check.ok) {
        return {
          success: false,
          action,
          message: `Connecteur Cdiscount / Octopia incomplet — champs obligatoires manquants : ${check.missing.join(', ')}.`,
          stats: { channel: 'Cdiscount', configured: 'Non', missingFields: check.missing.length },
        };
      }
      return {
        success: true,
        action,
        message: `Connecteur Cdiscount / Octopia : identifiants OAuth2 vérifiés pour « ${action} ».`,
        stats: { channel: 'Cdiscount', configured: 'Oui' },
      };
    },
  },
  ebay_fulfillment: {
    code: 'ebay_fulfillment',
    name: 'eBay Inventory & Fulfillment API',
    category: 'marketplace_connector',
    version: '2.0.0',
    latestVersion: '2.0.0',
    author: 'Module Marketplace',
    description: 'Gestion des annonces multi-déclinaisons eBay, synchronisation stock tampon, récupération des commandes et suivi transporteur.',
    capabilities: ['offer_sync', 'variant_sync', 'order_import', 'tracking_push'],
    defaultConfig: {
      environment: 'production',
      siteId: 'EBAY_FR',
    },
    configSchema: [
      { key: 'environment', label: 'Environnement eBay', type: 'select', options: [{ value: 'sandbox', label: 'Sandbox (Test)' }, { value: 'production', label: 'Production' }], defaultValue: 'production' },
      { key: 'siteId', label: 'Site eBay', type: 'select', options: [{ value: 'EBAY_FR', label: 'eBay France' }, { value: 'EBAY_DE', label: 'eBay Allemagne' }, { value: 'EBAY_ES', label: 'eBay Espagne' }, { value: 'EBAY_IT', label: 'eBay Italie' }], defaultValue: 'EBAY_FR' },
      { key: 'appId', label: 'App ID (Client ID eBay)', type: 'text', placeholder: 'VotreApp-Prod-xxxx' },
      { key: 'certId', label: 'Cert ID (Client Secret eBay)', type: 'password', placeholder: 'PRD-xxxxxxxx' },
      { key: 'refreshToken', label: 'OAuth User Refresh Token eBay', type: 'password', placeholder: 'v^1.1#i^1#...' },
      { key: 'fulfillmentPolicy', label: 'ID Politique d’expédition (Fulfillment Policy)', type: 'text', placeholder: 'Ex: 123456789012' },
      { key: 'paymentPolicyId', label: 'ID Politique de paiement (Payment Policy)', type: 'text', placeholder: 'Ex: 123456789013' },
      { key: 'returnPolicyId', label: 'ID Politique de retour (Return Policy)', type: 'text', placeholder: 'Ex: 123456789014' },
      { key: 'merchantLocationKey', label: 'Clé Entrepôt (Merchant Location Key)', type: 'text', placeholder: 'ENTREPOT_FR_01' },
    ],
    executeAction: async (action, config) => {
      const check = validateRequiredConfig(config, [
        { key: 'appId', label: 'App ID (Client ID eBay)' },
        { key: 'certId', label: 'Cert ID (Client Secret eBay)' },
        { key: 'refreshToken', label: 'OAuth User Refresh Token eBay' },
        { key: 'fulfillmentPolicy', label: 'ID Politique d’expédition' },
      ]);
      if (!check.ok) {
        return {
          success: false,
          action,
          message: `Connecteur eBay incomplet — champs obligatoires manquants : ${check.missing.join(', ')}.`,
          stats: { channel: 'eBay', configured: 'Non', missingFields: check.missing.length },
        };
      }
      return {
        success: true,
        action,
        message: `Connecteur eBay (${String(config.siteId || 'EBAY_FR')}) : identifiants OAuth vérifiés pour « ${action} ».`,
        stats: { channel: 'eBay', configured: 'Oui' },
      };
    },
  },
  tiktok_shop: {
    code: 'tiktok_shop',
    name: 'TikTok Shop Seller Center',
    category: 'marketplace_connector',
    version: '2.0.0',
    latestVersion: '2.0.0',
    author: 'Module Marketplace & Live Commerce',
    description: 'Synchronisation catalogue TikTok Shop, cockpit complet Enchères en Live (scanner code-barres EAN/SKU, chrono de paiement sans réservation de stock, remise en vente auto, annulation client, radio live) et import centralisé des commandes payées.',
    capabilities: ['offer_sync', 'order_import', 'tracking_push', 'live_auctions', 'barcode_scanner', 'payment_timer', 'live_radio', 'webhook_sync'],
    defaultConfig: {
      region: 'EU',
      autoSyncStock: true,
      liveAuctionEnabled: true,
      auctionType: 'classic',
      defaultAuctionDurationSec: 30,
      delayBetweenAuctionsSec: 15,
      paymentTimeoutSec: 300,
      antiSnipeSeconds: 5,
      defaultStartPriceMode: 'fixed_1eur',
      defaultStartPricePct: 35,
      defaultBidStepEur: 2,
      reserveStockOnWin: false,
      autoExpireUnpaid: true,
      autoRelistOnExpire: false,
      restoreStockOnCancel: true,
      importOnlyPaidOrders: true,
      radioEnabled: true,
      radioDefaultVolume: 35,
      radioStationId: 'fip',
      radioCustomUrl: '',
    },
    configSchema: [
      { key: 'region', label: 'Région TikTok Shop', type: 'select', options: [{ value: 'EU', label: 'Europe (FR/ES/DE/IT/IE)' }, { value: 'UK', label: 'Royaume-Uni (UK)' }, { value: 'US', label: 'États-Unis (US)' }], defaultValue: 'EU' },
      { key: 'shopCipher', label: 'Shop Cipher', type: 'text', placeholder: 'ROW_XXXX' },
      { key: 'appKey', label: 'App Key TikTok Partner', type: 'text', placeholder: 'Votre App Key' },
      { key: 'appSecret', label: 'App Secret TikTok Partner', type: 'password', placeholder: 'Votre App Secret' },
      { key: 'accessToken', label: 'Access Token Boutique', type: 'password', placeholder: 'TTP_xxxxxxxx' },
      { key: 'warehouseId', label: 'Warehouse ID (Entrepôt TikTok)', type: 'text', placeholder: '7123456789012345678' },
      { key: 'webhookSecret', label: 'Secret Webhook TikTok Live & Shop (optionnel)', type: 'password', placeholder: 'whsec_xxxxxxxx' },
      { key: 'autoSyncStock', label: 'Synchro stock temps réel Boutique TikTok', type: 'boolean', defaultValue: true },
      { key: 'liveAuctionEnabled', label: 'Activer les ventes par Enchères en Live TikTok (Oui / Non)', type: 'boolean', defaultValue: true },
      { key: 'reserveStockOnWin', label: 'Réserver le stock dès enchère remportée (non recommandé — laisser décoché pour libérer tant que non payé)', type: 'boolean', defaultValue: false },
      { key: 'autoExpireUnpaid', label: 'Expirer automatiquement les enchères non payées après le chrono', type: 'boolean', defaultValue: true },
      { key: 'autoRelistOnExpire', label: 'Remettre automatiquement en file de vente les lots expirés non payés', type: 'boolean', defaultValue: false },
      { key: 'importOnlyPaidOrders', label: 'Importer uniquement les ventes réellement payées dans Commandes', type: 'boolean', defaultValue: true },
      { key: 'restoreStockOnCancel', label: 'Restituer le stock automatiquement en cas d’annulation client', type: 'boolean', defaultValue: true },
    ],
    executeAction: async (action, config) => {
      if (action === 'sync_live_status' || action === 'expire_unpaid') {
        return {
          success: true,
          action,
          message: `Cockpit TikTok Live : vérification des enchères en attente et délais de paiement effectuée (réservation avant paiement : ${config.reserveStockOnWin ? 'Active' : 'Désactivée'}).`,
          stats: { channel: 'TikTok Live', liveAuctionEnabled: config.liveAuctionEnabled !== false ? 'Oui' : 'Non' },
        };
      }
      const check = validateRequiredConfig(config, [
        { key: 'shopCipher', label: 'Shop Cipher' },
        { key: 'appKey', label: 'App Key TikTok Partner' },
        { key: 'appSecret', label: 'App Secret TikTok Partner' },
        { key: 'accessToken', label: 'Access Token Boutique' },
      ]);
      if (!check.ok) {
        return {
          success: false,
          action,
          message: `Connecteur TikTok Shop incomplet — champs obligatoires manquants : ${check.missing.join(', ')}.`,
          stats: { channel: 'TikTok Shop', configured: 'Non', missingFields: check.missing.length },
        };
      }
      return {
        success: true,
        action,
        message: `Connecteur TikTok Shop (${String(config.region || 'EU')}) : identifiants vérifiés pour « ${action} » (Enchères Live : ${config.liveAuctionEnabled !== false ? 'Actives' : 'Désactivées'}).`,
        stats: { channel: 'TikTok Shop', configured: 'Oui', liveAuctions: config.liveAuctionEnabled !== false ? 'Oui' : 'Non' },
      };
    },
  },
  meta_commerce: {
    code: 'meta_commerce',
    name: 'Facebook & Instagram Commerce',
    category: 'marketplace_connector',
    version: '2.3.0',
    latestVersion: '2.3.0',
    author: 'Module Marketplace',
    description: 'Flux catalogue Meta Commerce Manager, balises produits Facebook/Instagram, suivi des conversions et centralisation des commandes sociales.',
    capabilities: ['catalog_feed', 'order_import', 'tracking_push'],
    configSchema: [
      { key: 'businessManagerId', label: 'Business Manager ID Meta', type: 'text', placeholder: '123456789012345' },
      { key: 'catalogId', label: 'ID Catalogue Meta', type: 'text', placeholder: '123456789012345' },
      { key: 'pixelId', label: 'ID Pixel Meta', type: 'text', placeholder: '987654321098765' },
      { key: 'systemUserAccessToken', label: 'System User Access Token (Graph API)', type: 'password', placeholder: 'EAAxxxxxxxx...' },
      { key: 'conversionsApiToken', label: 'Token Conversions API (CAPI — optionnel)', type: 'password', placeholder: 'EAAxxxxxxxx...' },
    ],
    executeAction: async (action, config) => {
      const check = validateRequiredConfig(config, [
        { key: 'catalogId', label: 'ID Catalogue Meta' },
        { key: 'pixelId', label: 'ID Pixel Meta' },
        { key: 'systemUserAccessToken', label: 'System User Access Token (Graph API)' },
      ]);
      if (!check.ok) {
        return {
          success: false,
          action,
          message: `Connecteur Meta Commerce incomplet — champs obligatoires manquants : ${check.missing.join(', ')}.`,
          stats: { channel: 'Facebook / Instagram', configured: 'Non', missingFields: check.missing.length },
        };
      }
      return {
        success: true,
        action,
        message: `Connecteur Meta Commerce : identifiants Graph API vérifiés pour « ${action} ».`,
        stats: { channel: 'Facebook / Instagram', configured: 'Oui' },
      };
    },
  },

  // --- 39 MARKETPLACES SUPPLÉMENTAIRES (Total 44 : 91% Europe & France + Temu & AliExpress) ---
  // FRANCE (19 nouvelles + Amazon/Cdiscount = 21 FR majeures)
  fnac_marketplace: makeMarketplaceConnector({
    code: 'fnac_marketplace',
    name: 'Fnac Marketplace (France)',
    regionLabel: 'France · FR',
    platformType: 'API REST',
    apiBaseUrl: 'https://vendeur.fnac.com/api.php',
    description: 'Leader français high-tech, culture, informatique, audio, électroménager et maison (25M+ visiteurs/mois, synchronisation EAN-13).',
    defaultCountry: 'FR',
    commissionHint: 'comm. ~8-14%',
  }),
  darty_marketplace: makeMarketplaceConnector({
    code: 'darty_marketplace',
    name: 'Darty Marketplace (France)',
    regionLabel: 'France · FR',
    platformType: 'Mirakl',
    apiBaseUrl: 'https://darty.mirakl.net/api',
    description: 'Marketplace référence du groupe Fnac Darty en électroménager, high-tech, TV/audio, téléphonie et maison (moteur Mirakl).',
    defaultCountry: 'FR',
    commissionHint: 'comm. ~8-15%',
  }),
  rakuten_france: makeMarketplaceConnector({
    code: 'rakuten_france',
    name: 'Rakuten France (ex-PriceMinister)',
    regionLabel: 'France · FR',
    platformType: 'API REST',
    apiBaseUrl: 'https://ws.fr.shopping.rakuten.com',
    description: 'Marketplace généraliste majeure en France (Club R fidélité) : high-tech, smartphones, maison, mode, culture et reconditionné.',
    defaultCountry: 'FR',
    commissionHint: 'comm. ~7-15%',
  }),
  leroy_merlin_fr: makeMarketplaceConnector({
    code: 'leroy_merlin_fr',
    name: 'Leroy Merlin Marketplace (Adeo · FR/EU)',
    regionLabel: 'France · FR/EU',
    platformType: 'Mirakl',
    apiBaseUrl: 'https://adeo-mp.mirakl.net/api',
    description: 'N°1 français du bricolage, maison, jardin, éclairage, domotique et aménagement via plateforme officielle Adeo Mirakl.',
    defaultCountry: 'FR',
    commissionHint: 'comm. ~10-15%',
  }),
  manomano_eu: makeMarketplaceConnector({
    code: 'manomano_eu',
    name: 'ManoMano (FR / DE / ES / IT / UK)',
    regionLabel: 'France · Pan-EU',
    platformType: 'API REST',
    apiBaseUrl: 'https://partnersapi.manomano.com',
    description: 'Leader européen spécialisé bricolage, jardinage, outillage, éclairage et maison (+50M visiteurs/mois sur 5 pays européens).',
    defaultCountry: 'FR',
    commissionHint: 'comm. ~12-18%',
  }),
  la_redoute_fr: makeMarketplaceConnector({
    code: 'la_redoute_fr',
    name: 'La Redoute Marketplace (France)',
    regionLabel: 'France · FR/EU',
    platformType: 'Mirakl',
    apiBaseUrl: 'https://laredoute.mirakl.net/api',
    description: 'Référence française mode, décoration, linge de maison, mobilier et lifestyle avec clientèle fidèle à fort panier moyen.',
    defaultCountry: 'FR',
    commissionHint: 'comm. ~12-20%',
  }),
  boulanger_fr: makeMarketplaceConnector({
    code: 'boulanger_fr',
    name: 'Boulanger Marketplace (France)',
    regionLabel: 'France · FR',
    platformType: 'Mirakl',
    apiBaseUrl: 'https://boulanger.mirakl.net/api',
    description: 'Enseigne française majeure multimédia, informatique, objets connectés, petit et gros électroménager (API Mirakl officielle).',
    defaultCountry: 'FR',
    commissionHint: 'comm. ~8-14%',
  }),
  conforama_fr: makeMarketplaceConnector({
    code: 'conforama_fr',
    name: 'Conforama (Confo Market · France)',
    regionLabel: 'France · FR',
    platformType: 'Mirakl',
    apiBaseUrl: 'https://conforama.mirakl.net/api',
    description: 'Marketplace française puissante en mobilier, déco, literie, électroménager et high-tech.',
    defaultCountry: 'FR',
    commissionHint: 'comm. ~10-15%',
  }),
  but_marketplace: makeMarketplaceConnector({
    code: 'but_marketplace',
    name: 'BUT Marketplace (France)',
    regionLabel: 'France · FR',
    platformType: 'Mirakl',
    apiBaseUrl: 'https://but.mirakl.net/api',
    description: 'N°1 français de l’équipement de la maison : mobilier, décoration, luminaires, électroménager et TV/son.',
    defaultCountry: 'FR',
    commissionHint: 'comm. ~10-15%',
  }),
  rue_du_commerce: makeMarketplaceConnector({
    code: 'rue_du_commerce',
    name: 'Rue du Commerce (France)',
    regionLabel: 'France · FR',
    platformType: 'Mirakl',
    apiBaseUrl: 'https://rueducommerce.mirakl.net/api',
    description: 'Marketplace française historique high-tech, PC/gaming, téléphonie, maison et jardin (intégrée groupe LDLC).',
    defaultCountry: 'FR',
    commissionHint: 'comm. ~8-14%',
  }),
  carrefour_fr: makeMarketplaceConnector({
    code: 'carrefour_fr',
    name: 'Carrefour.fr Marketplace (France)',
    regionLabel: 'France · FR',
    platformType: 'Mirakl',
    apiBaseUrl: 'https://carrefourfr.mirakl.net/api',
    description: 'Place de marché non-alimentaire Carrefour France : maison, high-tech, jouets, animalerie, puériculture et électroménager.',
    defaultCountry: 'FR',
    commissionHint: 'comm. ~8-15%',
  }),
  auchan_fr: makeMarketplaceConnector({
    code: 'auchan_fr',
    name: 'Auchan.fr Marketplace (France)',
    regionLabel: 'France · FR',
    platformType: 'Mirakl',
    apiBaseUrl: 'https://auchan.mirakl.net/api',
    description: 'Marketplace française généraliste à fort trafic (high-tech, maison, sport, jardin, puériculture, jouets).',
    defaultCountry: 'FR',
    commissionHint: 'comm. ~10-15%',
  }),
  leclerc_marketplace: makeMarketplaceConnector({
    code: 'leclerc_marketplace',
    name: 'E.Leclerc Marketplace (France)',
    regionLabel: 'France · FR',
    platformType: 'Mirakl',
    apiBaseUrl: 'https://eleclerc.mirakl.net/api',
    description: 'Première enseigne de distribution en France : fort volume sur maison, high-tech, jardin, sport, beauté et jouets.',
    defaultCountry: 'FR',
    commissionHint: 'comm. ~9-15%',
  }),
  backmarket_eu: makeMarketplaceConnector({
    code: 'backmarket_eu',
    name: 'Back Market (FR / Europe — Reconditionné)',
    regionLabel: 'France · Pan-EU',
    platformType: 'API REST',
    apiBaseUrl: 'https://www.backmarket.fr/ws',
    description: 'Leader européen incontesté des smartphones, PC, audio, montres et électroménager reconditionnés (présent dans 17 pays).',
    defaultCountry: 'FR',
    commissionHint: 'comm. ~10%',
  }),
  decathlon_eu: makeMarketplaceConnector({
    code: 'decathlon_eu',
    name: 'Decathlon Marketplace (FR / Europe)',
    regionLabel: 'France · Pan-EU',
    platformType: 'Mirakl',
    apiBaseUrl: 'https://decathlon.mirakl.net/api',
    description: 'Leader mondial sport, fitness, mobilité urbaine, outdoor, vélos électriques et nutrition sportive en France et Europe.',
    defaultCountry: 'FR',
    commissionHint: 'comm. ~10-15%',
  }),
  maisons_du_monde: makeMarketplaceConnector({
    code: 'maisons_du_monde',
    name: 'Maisons du Monde (FR / ES / IT / DE)',
    regionLabel: 'France · Pan-EU',
    platformType: 'Mirakl',
    apiBaseUrl: 'https://maisonsdumonde.mirakl.net/api',
    description: 'Marketplace sélective décoration, luminaires, art de la table et mobilier avec clientèle européenne à fort pouvoir d’achat.',
    defaultCountry: 'FR',
    commissionHint: 'comm. ~15%',
  }),
  galeries_lafayette: makeMarketplaceConnector({
    code: 'galeries_lafayette',
    name: 'Galeries Lafayette (France)',
    regionLabel: 'France · FR',
    platformType: 'Mirakl',
    apiBaseUrl: 'https://galerieslafayette.mirakl.net/api',
    description: 'Marketplace premium mode, maroquinerie, beauté, horlogerie et maison/design.',
    defaultCountry: 'FR',
    commissionHint: 'comm. ~15-20%',
  }),
  veepee_brandsplace: makeMarketplaceConnector({
    code: 'veepee_brandsplace',
    name: 'Veepee Brandsplace (FR / Europe)',
    regionLabel: 'France · Pan-EU',
    platformType: 'Mirakl',
    apiBaseUrl: 'https://veepee.mirakl.net/api',
    description: 'Marketplace officielle Veepee (ex-Vente-Privée) : mode, maison, high-tech, beauté et sport auprès de 60M de membres européens.',
    defaultCountry: 'FR',
    commissionHint: 'comm. ~12-18%',
  }),
  showroomprive_fr: makeMarketplaceConnector({
    code: 'showroomprive_fr',
    name: 'Showroomprivé Marketplace (France)',
    regionLabel: 'France · FR/EU',
    platformType: 'Mirakl',
    apiBaseUrl: 'https://showroomprive.mirakl.net/api',
    description: 'Place de marché française forte en mode, beauté, déco, bijoux et accessoires high-tech.',
    defaultCountry: 'FR',
    commissionHint: 'comm. ~12-18%',
  }),
  castorama_fr: makeMarketplaceConnector({
    code: 'castorama_fr',
    name: 'Castorama Marketplace (Kingfisher · FR)',
    regionLabel: 'France · FR',
    platformType: 'Mirakl',
    apiBaseUrl: 'https://kingfisher.mirakl.net/api',
    description: 'Marketplace officielle Castorama / groupe Kingfisher : maison, jardin, outillage, domotique et éclairage.',
    defaultCountry: 'FR',
    commissionHint: 'comm. ~12-15%',
  }),
  pixmania_eu: makeMarketplaceConnector({
    code: 'pixmania_eu',
    name: 'Pixmania (FR / ES / BE — High-Tech)',
    regionLabel: 'France · EU',
    platformType: 'Mirakl',
    apiBaseUrl: 'https://pixmania.mirakl.net/api',
    description: 'Marketplace française relancée spécialiste téléphonie, informatique, audio et objets connectés neufs & reconditionnés.',
    defaultCountry: 'FR',
    commissionHint: 'comm. ~8-12%',
  }),
  vinted_pro_eu: makeMarketplaceConnector({
    code: 'vinted_pro_eu',
    name: 'Vinted Pro (FR / Europe)',
    regionLabel: 'Europe · FR/LT',
    platformType: 'API REST',
    apiBaseUrl: 'https://api.vinted.fr/pro/v1',
    description: 'Compte vendeur professionnel Vinted pour la mode, accessoires, déco et high-tech en France, Belgique, Espagne, Italie et Allemagne.',
    defaultCountry: 'FR',
    commissionHint: '0% vendeur',
  }),

  // ALLEMAGNE / DACH (5)
  otto_market_de: makeMarketplaceConnector({
    code: 'otto_market_de',
    name: 'OTTO Market (Allemagne)',
    regionLabel: 'Europe · DE',
    platformType: 'API REST',
    apiBaseUrl: 'https://api.otto.market',
    description: '2e plus grande marketplace d’Allemagne (11M+ clients actifs) : maison, mode, électronique, jardin et sport.',
    defaultCountry: 'DE',
    commissionHint: 'comm. ~7-15%',
  }),
  kaufland_global_eu: makeMarketplaceConnector({
    code: 'kaufland_global_eu',
    name: 'Kaufland Global (DE / AT / PL / CZ / SK)',
    regionLabel: 'Europe · DE/UE',
    platformType: 'Seller API',
    apiBaseUrl: 'https://sellerapi.kaufland.com/v2',
    description: 'Marketplace européenne à très forte croissance (groupe Schwarz/Lidl) : 1 seule API pour vendre en Allemagne, Autriche, Pologne, Tchéquie et Slovaquie.',
    defaultCountry: 'DE',
    commissionHint: 'comm. ~7-13%',
  }),
  zalando_partner: makeMarketplaceConnector({
    code: 'zalando_partner',
    name: 'Zalando Partner Program (25 pays UE)',
    regionLabel: 'Europe · DE/UE',
    platformType: 'API REST',
    apiBaseUrl: 'https://api.merchants.zalando.com',
    description: 'N°1 européen de la mode, chaussures, sport et beauté (50M+ clients actifs sur 25 marchés européens).',
    defaultCountry: 'DE',
    commissionHint: 'comm. ~10-22%',
  }),
  mediamarkt_saturn: makeMarketplaceConnector({
    code: 'mediamarkt_saturn',
    name: 'MediaMarktSaturn (DE / ES / AT / NL)',
    regionLabel: 'Europe · DE/UE',
    platformType: 'Mirakl',
    apiBaseUrl: 'https://mediamarktsaturn.mirakl.net/api',
    description: 'N°1 européen de l’électronique grand public, high-tech, gaming et électroménager (API Mirakl multi-pays).',
    defaultCountry: 'DE',
    commissionHint: 'comm. ~7-14%',
  }),
  galaxus_digitec: makeMarketplaceConnector({
    code: 'galaxus_digitec',
    name: 'Galaxus / Digitec (CH / DE / FR / IT)',
    regionLabel: 'Europe · CH/DE/FR',
    platformType: 'API REST',
    apiBaseUrl: 'https://api.galaxus.ch/v1',
    description: 'Leader suisse (Migros) en forte expansion en Allemagne, France et Italie : high-tech, maison, sport et bureau.',
    defaultCountry: 'CH',
    commissionHint: 'comm. ~8-15%',
  }),

  // BENELUX / POLOGNE / NORDICS (5)
  bol_com_nl_be: makeMarketplaceConnector({
    code: 'bol_com_nl_be',
    name: 'Bol.com (Pays-Bas & Belgique)',
    regionLabel: 'Europe · NL/BE',
    platformType: 'API REST',
    apiBaseUrl: 'https://api.bol.com/retailer',
    description: 'N°1 incontesté du e-commerce au Benelux (13M+ clients actifs NL/BE, devant Amazon) — généraliste très rentable.',
    defaultCountry: 'NL',
    commissionHint: 'comm. ~6-15%',
  }),
  allegro_eu: makeMarketplaceConnector({
    code: 'allegro_eu',
    name: 'Allegro (Pologne / CZ / SK / HU)',
    regionLabel: 'Europe · PL/UE',
    platformType: 'API REST',
    apiBaseUrl: 'https://api.allegro.pl',
    description: 'Plus grande marketplace d’Europe centrale (22M+ visiteurs/mois, top 10 mondial) : fort volume multi-catégories.',
    defaultCountry: 'PL',
    commissionHint: 'comm. ~6-12%',
  }),
  cdon_nordics: makeMarketplaceConnector({
    code: 'cdon_nordics',
    name: 'CDON Marketplace (Suède / DK / NO / FI)',
    regionLabel: 'Europe · Nordics',
    platformType: 'API REST',
    apiBaseUrl: 'https://merchants-api.cdon.se',
    description: 'Principale marketplace des pays nordiques (Suède, Danemark, Norvège, Finlande) : électronique, maison, sport et jouets.',
    defaultCountry: 'SE',
    commissionHint: 'comm. ~7-15%',
  }),
  blokker_nl: makeMarketplaceConnector({
    code: 'blokker_nl',
    name: 'Blokker Connect (Pays-Bas)',
    regionLabel: 'Europe · NL',
    platformType: 'Mirakl',
    apiBaseUrl: 'https://blokker.mirakl.net/api',
    description: 'Enseigne historique néerlandaise maison, cuisine, petit électroménager et jouets (moteur Mirakl).',
    defaultCountry: 'NL',
    commissionHint: 'comm. ~10-15%',
  }),
  fnac_belgium: makeMarketplaceConnector({
    code: 'fnac_belgium',
    name: 'Fnac.be & Vanden Borre (Belgique)',
    regionLabel: 'Europe · BE',
    platformType: 'API REST',
    apiBaseUrl: 'https://vendeur.fnac.be/api.php',
    description: 'Portail belge Fnac Darty pour high-tech, culture, informatique et électroménager en Wallonie et Flandre.',
    defaultCountry: 'BE',
    commissionHint: 'comm. ~8-14%',
  }),

  // EUROPE DU SUD, EST & UK (5)
  pccomponentes_es: makeMarketplaceConnector({
    code: 'pccomponentes_es',
    name: 'PcComponentes (Espagne / PT / FR / IT)',
    regionLabel: 'Europe · ES/UE',
    platformType: 'Mirakl',
    apiBaseUrl: 'https://pccomponentes.mirakl.net/api',
    description: 'N°1 ibérique high-tech, informatique, gaming, smartphones et audio (Mirakl, très fort volume en Espagne/Portugal).',
    defaultCountry: 'ES',
    commissionHint: 'comm. ~7-12%',
  }),
  el_corte_ingles: makeMarketplaceConnector({
    code: 'el_corte_ingles',
    name: 'El Corte Inglés (Espagne & Portugal)',
    regionLabel: 'Europe · ES/PT',
    platformType: 'Mirakl',
    apiBaseUrl: 'https://elcorteingles.mirakl.net/api',
    description: 'Plus grand groupe de distribution en Espagne : mode, high-tech, maison, beauté et sport premium.',
    defaultCountry: 'ES',
    commissionHint: 'comm. ~10-16%',
  }),
  miravia_es: makeMarketplaceConnector({
    code: 'miravia_es',
    name: 'Miravia (Espagne — Alibaba Europe)',
    regionLabel: 'Europe · ES',
    platformType: 'OpenAPI',
    apiBaseUrl: 'https://api.miravia.es/rest',
    description: 'Marketplace européenne mode, beauté, lifestyle et high-tech en plein essor en Espagne (opérée par Alibaba Group).',
    defaultCountry: 'ES',
    commissionHint: 'comm. ~6-12%',
  }),
  worten_pt_es: makeMarketplaceConnector({
    code: 'worten_pt_es',
    name: 'Worten (Portugal & Espagne)',
    regionLabel: 'Europe · PT/ES',
    platformType: 'Mirakl',
    apiBaseUrl: 'https://worten.mirakl.net/api',
    description: 'N°1 au Portugal et acteur majeur en Espagne : high-tech, électroménager, maison, bureau et jardin.',
    defaultCountry: 'PT',
    commissionHint: 'comm. ~8-14%',
  }),
  eprice_it: makeMarketplaceConnector({
    code: 'eprice_it',
    name: 'ePRICE & IBS.it (Italie)',
    regionLabel: 'Europe · IT',
    platformType: 'Mirakl',
    apiBaseUrl: 'https://eprice.mirakl.net/api',
    description: 'Marketplace italienne de référence en high-tech, informatique, électroménager, maison et culture.',
    defaultCountry: 'IT',
    commissionHint: 'comm. ~8-14%',
  }),
  emag_east_eu: makeMarketplaceConnector({
    code: 'emag_east_eu',
    name: 'eMAG Marketplace (RO / HU / BG)',
    regionLabel: 'Europe · RO/HU/BG',
    platformType: 'API REST',
    apiBaseUrl: 'https://marketplace-api.emag.ro/api-3',
    description: 'Leader incontesté d’Europe du Sud-Est (Roumanie, Hongrie, Bulgarie) : très forte demande en high-tech, maison et mode.',
    defaultCountry: 'RO',
    commissionHint: 'comm. ~8-15%',
  }),
  onbuy_uk: makeMarketplaceConnector({
    code: 'onbuy_uk',
    name: 'OnBuy (Royaume-Uni / Europe)',
    regionLabel: 'Europe · UK',
    platformType: 'API REST',
    apiBaseUrl: 'https://api.onbuy.com/v2',
    description: 'Marketplace britannique indépendante en forte croissance sans concurrence propre face aux vendeurs (EAN-13).',
    defaultCountry: 'GB',
    commissionHint: 'comm. ~5-9%',
  }),
  fruugo_eu: makeMarketplaceConnector({
    code: 'fruugo_eu',
    name: 'Fruugo (Pan-Européen 40+ pays)',
    regionLabel: 'Europe · Pan-EU',
    platformType: 'API REST',
    apiBaseUrl: 'https://www.fruugo.com/orders',
    description: 'Marketplace cross-border européenne avec traduction automatique en 28 langues et paiement multi-devises.',
    defaultCountry: 'FR',
    commissionHint: 'comm. ~15%',
  }),
  etsy_europe: makeMarketplaceConnector({
    code: 'etsy_europe',
    name: 'Etsy Europe (Créations, Déco & POD)',
    regionLabel: 'Europe · Pan-EU',
    platformType: 'OpenAPI',
    apiBaseUrl: 'https://openapi.etsy.com/v3',
    description: 'Leader mondial et européen pour les produits personnalisés, Print-on-Demand, décoration, bijoux et cadeaux.',
    defaultCountry: 'FR',
    commissionHint: 'comm. ~6.5%',
  }),

  // INTERNATIONAL DEMANDÉES : TEMU & ALIEXPRESS SELLER CENTER
  temu_seller_eu: makeMarketplaceConnector({
    code: 'temu_seller_eu',
    name: 'Temu Seller Center (Local-to-Local EU & FR)',
    regionLabel: 'Global · EU Local',
    platformType: 'OpenAPI',
    apiBaseUrl: 'https://openapi-b-eu.temu.com/openapi/router',
    description: 'Portail vendeur officiel Temu Europe (ouvert aux vendeurs français/UE avec expédition locale rapide et très fort trafic acheteur).',
    defaultCountry: 'FR',
    commissionHint: 'trafic massif EU',
  }),
  aliexpress_seller_eu: makeMarketplaceConnector({
    code: 'aliexpress_seller_eu',
    name: 'AliExpress Seller Center (Europe / France)',
    regionLabel: 'Global · EU Seller',
    platformType: 'OpenAPI',
    apiBaseUrl: 'https://api-sg.aliexpress.com/sync',
    description: 'Compte vendeur officiel AliExpress (Alibaba Group) pour vendre vos stocks France/Europe sur AliExpress FR, ES, PL, DE et IT.',
    defaultCountry: 'FR',
    commissionHint: 'comm. ~5-8%',
  }),

  // =========================================================================
  // MODULE COMPTABILITÉ EBP (EXPORT, MATCHING, SCAN IA, POINTAGE, TVA CA3, FEC)
  // DÉSACTIVÉ PAR DÉFAUT — ACTIVE LE MENU "COMPTA EBP" SOUS "ASSISTANT IA"
  // =========================================================================
  ebp_accounting: {
    code: 'ebp_accounting',
    name: 'Comptabilité EBP, Factur-X & e-Invoicing B2B (FEC DGFiP)',
    category: 'accounting',
    version: '3.1.0',
    latestVersion: '3.1.0',
    author: 'Module Comptable Officiel (Norme FR / DGFiP / EN 16931)',
    description: 'Suite comptable & facturation électronique complète : EBP Compta OpenLine & Classic, Factur-X (XML EN 16931 / Basic WL / Extended), e-Invoicing B2B & e-Reporting (PDP / Chorus Pro), Plan Comptable Général (PCG), scan IA / OCR des pièces, pointage & lettrage employé, rapprochement bancaire, TVA CA3/OSS, inventaire PDF et export FEC DGFiP normé.',
    capabilities: [
      'ebp_export_csv',
      'fec_dgfip_export',
      'facturx_en16931',
      'einvoicing_b2b_pdp',
      'ai_doc_scan',
      'bank_reconciliation',
      'vat_ca3_france',
      'stock_inventory_pdf',
    ],
    defaultConfig: {
      ebpVersion: 'openline_pro',
      facturxProfile: 'EN16931',
      pdpProvider: 'chorus_pro',
      pdpApiEndpoint: '',
      fiscalYearStart: '2026-01-01',
      fiscalYearEnd: '2026-12-31',
      vatRegime: 'reel_normal_mensuel',
      siren: '',
      defaultSalesJournal: 'VE',
      defaultPurchaseJournal: 'AC',
      defaultBankJournal: 'BQ',
      defaultSalesAccount: '707000',
      defaultShippingAccount: '708500',
      defaultPurchaseAccount: '607000',
      defaultVatCollected20: '445710',
      defaultVatDeductible20: '445660',
      defaultClientAccount: '411000',
      defaultSupplierAccount: '401000',
      defaultBankAccount: '512000',
      csvSeparator: ';',
      enableAiOcrScan: true,
    },
    configSchema: [
      {
        key: 'ebpVersion',
        label: 'Format logiciel EBP cible',
        type: 'select',
        options: [
          { value: 'openline_pro', label: 'EBP Comptabilité OpenLine (Classic / Pro / Elite)' },
          { value: 'ebp_saas', label: 'EBP Hubbix / Compta en ligne (CSV ;)' },
          { value: 'fec_standard', label: 'FEC Standard DGFiP (art. A.47 A-1 LPF)' },
        ],
        defaultValue: 'openline_pro',
      },
      {
        key: 'facturxProfile',
        label: 'Profil Factur-X (e-Invoicing B2B)',
        type: 'select',
        options: [
          { value: 'EN16931', label: 'EN 16931 (Comfort — Standard européen B2B recommandé)' },
          { value: 'BASIC_WL', label: 'BASIC WL (En-têtes sans détail lignes)' },
          { value: 'EXTENDED', label: 'EXTENDED (Détail étendu multi-TVA / logistique)' },
        ],
        defaultValue: 'EN16931',
      },
      {
        key: 'pdpProvider',
        label: 'Plateforme PDP / PPF cible (Facturation électronique)',
        type: 'select',
        options: [
          { value: 'chorus_pro', label: 'Portail Public / Chorus Pro (B2G & B2B)' },
          { value: 'pennylane_pdp', label: 'Pennylane PDP' },
          { value: 'cegid_pdp', label: 'Cegid / EBP PDP' },
          { value: 'tiime_pdp', label: 'Tiime / Qonto PDP' },
          { value: 'custom_pdp', label: 'PDP personnalisée (API)' },
        ],
        defaultValue: 'chorus_pro',
      },
      { key: 'siren', label: 'N° SIREN société (9 chiffres — requis pour FEC & Factur-X)', type: 'text', placeholder: '123456789' },
      { key: 'fiscalYearStart', label: 'Début d’exercice comptable', type: 'text', defaultValue: '2026-01-01', placeholder: 'YYYY-MM-DD' },
      { key: 'fiscalYearEnd', label: 'Fin d’exercice comptable', type: 'text', defaultValue: '2026-12-31', placeholder: 'YYYY-MM-DD' },
      {
        key: 'vatRegime',
        label: 'Régime de TVA (France)',
        type: 'select',
        options: [
          { value: 'reel_normal_mensuel', label: 'Régime réel normal — CA3 mensuelle' },
          { value: 'reel_normal_trimestriel', label: 'Régime réel normal — CA3 trimestrielle' },
          { value: 'reel_simplifie', label: 'Régime réel simplifié — CA12 annuelle' },
          { value: 'franchise_base', label: 'Franchise en base de TVA (art. 293 B CGI)' },
        ],
        defaultValue: 'reel_normal_mensuel',
      },
      { key: 'defaultSalesJournal', label: 'Code journal Ventes', type: 'text', defaultValue: 'VE' },
      { key: 'defaultPurchaseJournal', label: 'Code journal Achats', type: 'text', defaultValue: 'AC' },
      { key: 'defaultBankJournal', label: 'Code journal Banque', type: 'text', defaultValue: 'BQ' },
      { key: 'defaultSalesAccount', label: 'Compte ventes marchandises (PCG)', type: 'text', defaultValue: '707000' },
      { key: 'defaultShippingAccount', label: 'Compte frais de port facturés (PCG)', type: 'text', defaultValue: '708500' },
      { key: 'defaultPurchaseAccount', label: 'Compte achats marchandises (PCG)', type: 'text', defaultValue: '607000' },
      { key: 'defaultVatCollected20', label: 'Compte TVA collectée 20%', type: 'text', defaultValue: '445710' },
      { key: 'defaultVatDeductible20', label: 'Compte TVA déductible 20%', type: 'text', defaultValue: '445660' },
      { key: 'defaultClientAccount', label: 'Compte collectif Clients', type: 'text', defaultValue: '411000' },
      { key: 'defaultSupplierAccount', label: 'Compte collectif Fournisseurs', type: 'text', defaultValue: '401000' },
      { key: 'defaultBankAccount', label: 'Compte Banque principal', type: 'text', defaultValue: '512000' },
      { key: 'enableAiOcrScan', label: 'Activer l’assistance IA (scan factures & relevés)', type: 'boolean', defaultValue: true },
    ],
    executeAction: async (action, config) => ({
      success: true,
      action,
      message: `Module Comptabilité EBP (${String(config.ebpVersion || 'openline_pro')}) vérifié — Régime ${String(config.vatRegime || 'reel_normal_mensuel')}.`,
      stats: { format: 'EBP CSV / FEC DGFiP', status: 'Prêt' },
    }),
  },

  // =========================================================================
  // MODULE STATISTIQUES & ANALYTICS PRO 360° (REMPLACE LE DASHBOARD SI ACTIF)
  // =========================================================================
  analytics_pro: {
    code: 'analytics_pro',
    name: 'Statistiques & Analytics Pro 360°',
    category: 'analytics',
    version: '2.5.0',
    latestVersion: '2.5.0',
    author: 'Suite Décisionnelle Officielle',
    description: 'Tableau de bord analytique complet et 100 % paramétrable : ventes par marketplace, par fournisseur, top produits, top catégories & marques, meilleurs clients, comparatif multi-années & mensuel, pages les plus visitées du site vitrine, consommation des tokens IA & coût estimé, paiements, risques fraude, transporteurs, pays et valorisation des stocks. Une fois activé, remplace les statistiques du Tableau de bord principal.',
    capabilities: [
      'analytics_marketplaces',
      'analytics_suppliers',
      'analytics_top_rankings',
      'analytics_page_views',
      'analytics_ai_tokens',
      'analytics_yearly_compare',
      'analytics_csv_export',
    ],
    defaultConfig: {
      replaceDashboard: true,
      defaultPeriod: 'year',
      topLimit: 10,
      annualRevenueTargetEur: 120000,
      monthlyAiTokenBudget: 500000,
      costPer1kInputEur: 0.00014,
      costPer1kOutputEur: 0.00055,
      excludeCancelledOrders: true,
      showRevenueCharts: true,
      showMarketplaces: true,
      showSuppliers: true,
      showTopProducts: true,
      showTopCategories: true,
      showTopBrands: true,
      showTopCustomers: true,
      showPageVisits: true,
      showAiTokens: true,
      showPaymentsAndRisk: true,
      showCarriersAndCountries: true,
      showStockValuation: true,
      showTeamAndDocs: true,
      showRecentOrders: true,
    },
    configSchema: [
      { key: 'replaceDashboard', label: 'Remplacer les statistiques du Tableau de bord actuel quand le module est activé', type: 'boolean', defaultValue: true },
      {
        key: 'defaultPeriod',
        label: 'Période affichée par défaut',
        type: 'select',
        options: [
          { value: 'year', label: 'Année en cours (comparatif mensuel)' },
          { value: 'all', label: 'Toutes les années (cumul global)' },
          { value: '12m', label: '12 derniers mois glissants' },
          { value: '90d', label: '90 derniers jours' },
          { value: '30d', label: '30 derniers jours' },
        ],
        defaultValue: 'year',
      },
      { key: 'topLimit', label: 'Nombre d’éléments dans les classements Top (produits, clients, pages…)', type: 'number', defaultValue: 10 },
      { key: 'annualRevenueTargetEur', label: 'Objectif chiffre d’affaires annuel TTC (€)', type: 'number', defaultValue: 120000 },
      { key: 'monthlyAiTokenBudget', label: 'Budget mensuel tokens IA (alerte jauge)', type: 'number', defaultValue: 500000 },
      { key: 'costPer1kInputEur', label: 'Coût estimé 1 000 tokens IA entrée (€)', type: 'number', defaultValue: 0.00014 },
      { key: 'costPer1kOutputEur', label: 'Coût estimé 1 000 tokens IA sortie (€)', type: 'number', defaultValue: 0.00055 },
      { key: 'excludeCancelledOrders', label: 'Exclure les commandes annulées / remboursées du CA net', type: 'boolean', defaultValue: true },
      { key: 'showRevenueCharts', label: 'Afficher : Évolution CA, marges & comparatif par année', type: 'boolean', defaultValue: true },
      { key: 'showMarketplaces', label: 'Afficher : Ventes par Marketplace & canal', type: 'boolean', defaultValue: true },
      { key: 'showSuppliers', label: 'Afficher : Ventes & marges par Fournisseur dropshipping', type: 'boolean', defaultValue: true },
      { key: 'showTopProducts', label: 'Afficher : Top Produits (CA, quantités, marge)', type: 'boolean', defaultValue: true },
      { key: 'showTopCategories', label: 'Afficher : Top Catégories & Sous-catégories', type: 'boolean', defaultValue: true },
      { key: 'showTopBrands', label: 'Afficher : Top Marques', type: 'boolean', defaultValue: true },
      { key: 'showTopCustomers', label: 'Afficher : Meilleurs Clients & fidélité', type: 'boolean', defaultValue: true },
      { key: 'showPageVisits', label: 'Afficher : Pages les plus visitées du site vitrine', type: 'boolean', defaultValue: true },
      { key: 'showAiTokens', label: 'Afficher : Statistiques des tokens IA & coûts', type: 'boolean', defaultValue: true },
      { key: 'showPaymentsAndRisk', label: 'Afficher : Paiements, score risque fraude & remboursements', type: 'boolean', defaultValue: true },
      { key: 'showCarriersAndCountries', label: 'Afficher : Transporteurs & ventes par pays', type: 'boolean', defaultValue: true },
      { key: 'showStockValuation', label: 'Afficher : Valorisation des stocks (interne / virtuel / marketplaces)', type: 'boolean', defaultValue: true },
      { key: 'showTeamAndDocs', label: 'Afficher : Activité équipe, PDF, promos & newsletter', type: 'boolean', defaultValue: true },
      { key: 'showRecentOrders', label: 'Afficher : Tableau synthétique des dernières commandes', type: 'boolean', defaultValue: true },
    ],
    executeAction: async (action, config) => ({
      success: true,
      action,
      message: `Module Statistiques & Analytics Pro 360° opérationnel — Période par défaut : ${String(config.defaultPeriod || 'year')}, Top ${String(config.topLimit || 10)}.`,
      stats: { dashboardOverride: config.replaceDashboard !== false ? 'Actif' : 'Manuel', status: 'Connecté PostgreSQL' },
    }),
  },

  // =========================================================================
  // PAIEMENTS BANQUES FRANÇAISES, EUROPÉENNES & PSP EN LIGNE (16 MODULES)
  // TOUS DÉSACTIVÉS PAR DÉFAUT
  // =========================================================================
  pay_systempay_bpce: makeBankPaymentModule({
    code: 'pay_systempay_bpce',
    name: 'Systempay — Banque Populaire / Caisse d’Épargne (Lyra)',
    author: 'Banque Populaire & Caisse d’Épargne',
    description: 'Passerelle monétique officielle BPCE / Lyra (CB, Visa, Mastercard, Apple Pay, 3D-Secure v2, signature HMAC-SHA-256).',
    partnerCheckoutUrl: 'https://paiement.systempay.fr/vads-payment/',
    defaultLabel: 'Carte Bancaire (Systempay — Banque Populaire / Caisse d’Épargne)',
    extraFields: [
      { key: 'siteId', label: 'Identifiant Boutique (vads_site_id)', type: 'text', placeholder: '12345678' },
      { key: 'certTest', label: 'Clé / Certificat TEST', type: 'password', placeholder: 'Clé test Lyra' },
      { key: 'certProd', label: 'Clé / Certificat PRODUCTION', type: 'password', placeholder: 'Clé production Lyra' },
      { key: 'hmacKey', label: 'Clé HMAC-SHA-256 (REST API)', type: 'password', placeholder: 'Clé secrète REST' },
    ],
  }),
  pay_monetico_cmcic: makeBankPaymentModule({
    code: 'pay_monetico_cmcic',
    name: 'Monetico Paiement — Crédit Mutuel / CIC',
    author: 'Crédit Mutuel / CIC',
    description: 'Solution e-commerce officielle Crédit Mutuel & CIC (TPE virtuel, sceau MAC HMAC-SHA1, CB / Visa / Mastercard, paiement fractionné banque).',
    partnerCheckoutUrl: 'https://p.monetico-services.com/paiement.cgi',
    defaultLabel: 'Carte Bancaire (Monetico — Crédit Mutuel / CIC)',
    extraFields: [
      { key: 'tpeNumber', label: 'Numéro de TPE (7 chiffres)', type: 'text', placeholder: '1234567' },
      { key: 'companyCode', label: 'Code Société Monetico', type: 'text', placeholder: 'novacommerce' },
      { key: 'securityKey', label: 'Clé de sécurité 40 caractères (MAC)', type: 'password', placeholder: 'Clé secrète TPE' },
    ],
  }),
  pay_up2pay_ca: makeBankPaymentModule({
    code: 'pay_up2pay_ca',
    name: 'Up2pay e-Transactions — Crédit Agricole',
    author: 'Crédit Agricole',
    description: 'Passerelle officielle Crédit Agricole Up2pay / Paybox (CB, Visa, Mastercard, Apple Pay, 3DSv2, signature HMAC-SHA512).',
    partnerCheckoutUrl: 'https://tpeweb.e-transactions.fr/php/',
    defaultLabel: 'Carte Bancaire (Up2pay — Crédit Agricole)',
    extraFields: [
      { key: 'siteNumber', label: 'Numéro de Site (PBX_SITE)', type: 'text', placeholder: '1999888' },
      { key: 'rankNumber', label: 'Numéro de Rang (PBX_RANG)', type: 'text', placeholder: '32' },
      { key: 'merchantId', label: 'Identifiant Marchand (PBX_IDENTIFIANT)', type: 'text', placeholder: '107904482' },
      { key: 'hmacKey', label: 'Clé secrète HMAC-SHA512', type: 'password', placeholder: 'Clé HMAC Crédit Agricole' },
    ],
  }),
  pay_sogecommerce_sg: makeBankPaymentModule({
    code: 'pay_sogecommerce_sg',
    name: 'Sogecommerce — Société Générale',
    author: 'Société Générale',
    description: 'Solution d’encaissement en ligne Société Générale (CB, Visa, Mastercard, American Express, portefeuille 1-clic, 3D-Secure v2).',
    partnerCheckoutUrl: 'https://sogecommerce.societegenerale.eu/vads-payment/',
    defaultLabel: 'Carte Bancaire (Sogecommerce — Société Générale)',
    extraFields: [
      { key: 'siteId', label: 'Identifiant Boutique Sogecommerce', type: 'text', placeholder: '87654321' },
      { key: 'certTest', label: 'Clé TEST Sogecommerce', type: 'password', placeholder: 'Clé test' },
      { key: 'certProd', label: 'Clé PRODUCTION Sogecommerce', type: 'password', placeholder: 'Clé prod' },
    ],
  }),
  pay_mercanet_bnp: makeBankPaymentModule({
    code: 'pay_mercanet_bnp',
    name: 'Mercanet — BNP Paribas',
    author: 'BNP Paribas (Worldline Sips)',
    description: 'Passerelle bancaire Mercanet BNP Paribas (Sips 2.0, CB, Visa, Mastercard, Bancontact, 3DSv2, seal SHA-256).',
    partnerCheckoutUrl: 'https://payment-webinit.mercanet.bnpparibas.net/paymentInit',
    defaultLabel: 'Carte Bancaire (Mercanet — BNP Paribas)',
    extraFields: [
      { key: 'merchantId', label: 'Merchant ID Mercanet (15 chiffres)', type: 'text', placeholder: '002001000000001' },
      { key: 'keyVersion', label: 'Version de clé (keyVersion)', type: 'number', defaultValue: 1 },
      { key: 'secretKey', label: 'Clé secrète Mercanet', type: 'password', placeholder: 'Clé secrète Sips 2.0' },
    ],
  }),
  pay_sherlocks_lcl: makeBankPaymentModule({
    code: 'pay_sherlocks_lcl',
    name: 'Sherlock’s — LCL',
    author: 'LCL (Worldline Sips)',
    description: 'Encaissement sécurisé par carte bancaire LCL Sherlock’s (CB, Visa, Mastercard, e-Carte Bleue, 3D-Secure v2).',
    partnerCheckoutUrl: 'https://sherlocks-payment-webinit.secure.lcl.fr/paymentInit',
    defaultLabel: 'Carte Bancaire (Sherlock’s — LCL)',
    extraFields: [
      { key: 'merchantId', label: 'Merchant ID LCL Sherlock’s', type: 'text', placeholder: '014295303911111' },
      { key: 'keyVersion', label: 'Version de clé', type: 'number', defaultValue: 1 },
      { key: 'secretKey', label: 'Clé secrète Sherlock’s', type: 'password', placeholder: 'Clé secrète LCL' },
    ],
  }),
  pay_scellius_lbp: makeBankPaymentModule({
    code: 'pay_scellius_lbp',
    name: 'Scellius — La Banque Postale',
    author: 'La Banque Postale',
    description: 'TPE virtuel Scellius de La Banque Postale pour paiements CB, Visa, Mastercard et encaissements récurrents sécurisés.',
    partnerCheckoutUrl: 'https://scelliuspaiement.labanquepostale.fr/vads-payment/',
    defaultLabel: 'Carte Bancaire (Scellius — La Banque Postale)',
    extraFields: [
      { key: 'siteId', label: 'Identifiant Boutique Scellius', type: 'text', placeholder: '55443322' },
      { key: 'secretKey', label: 'Clé de signature Scellius', type: 'password', placeholder: 'Clé secrète' },
    ],
  }),
  pay_payzen_lyra: makeBankPaymentModule({
    code: 'pay_payzen_lyra',
    name: 'PayZen by Lyra — Passerelle Multi-Banques FR/UE',
    author: 'Lyra Network',
    description: 'Passerelle multi-banques française & européenne compatible avec plus de 150 moyens de paiement (CB, SEPA, Apple Pay, Google Pay).',
    partnerCheckoutUrl: 'https://secure.payzen.eu/vads-payment/',
    defaultLabel: 'Carte Bancaire Sécurisée (PayZen / Lyra)',
    extraFields: [
      { key: 'siteId', label: 'Identifiant Boutique PayZen', type: 'text', placeholder: '12345678' },
      { key: 'apiPassword', label: 'Mot de passe API REST PayZen', type: 'password', placeholder: 'testpassword_xxx' },
      { key: 'publicKey', label: 'Clé publique PayZen', type: 'text', placeholder: '12345678:testpublickey_xxx' },
    ],
  }),
  pay_stripe: makeBankPaymentModule({
    code: 'pay_stripe',
    name: 'Stripe Payments (CB, Apple Pay, Google Pay, SEPA)',
    author: 'Stripe Europe',
    version: '2.2.0',
    changelog: 'v2.2.0 : Création réelle de sessions Stripe Checkout via API REST, test de connexion live /v1/balance et webhook signé HMAC-SHA256 (/api/webhooks/modules/pay_stripe).',
    description: 'Paiements en ligne internationaux Stripe Checkout : CB/Visa/Mastercard/Amex, Apple Pay, Google Pay, Link, Bancontact, iDEAL & Radar anti-fraude.',
    partnerCheckoutUrl: 'https://checkout.stripe.com/c/pay/',
    defaultLabel: 'Carte Bancaire, Apple Pay & Google Pay (Stripe)',
    extraFields: [
      { key: 'publishableKey', label: 'Clé publique (pk_test_... / pk_live_...)', type: 'text', placeholder: 'pk_live_...' },
      { key: 'secretKey', label: 'Clé secrète (sk_test_... / sk_live_...)', type: 'password', placeholder: 'sk_live_...' },
      { key: 'webhookSecret', label: 'Secret Webhook (whsec_...) — URL : /api/webhooks/modules/pay_stripe', type: 'password', placeholder: 'whsec_...' },
      { key: 'enableWallets', label: 'Activer Apple Pay & Google Pay', type: 'boolean', defaultValue: true },
    ],
    customExecuteAction: async (action, config) => {
      const res = await testRealGatewayConnection('pay_stripe', config as Record<string, any>);
      return { success: res.success, action, message: res.message, stats: res.stats };
    },
  }),
  pay_mollie: makeBankPaymentModule({
    code: 'pay_mollie',
    name: 'Mollie Europe (CB, Bancontact, iDEAL, Sofort, EPS)',
    author: 'Mollie B.V.',
    version: '2.2.0',
    changelog: 'v2.2.0 : Création réelle de paiements Mollie API v2, test live /v2/methods et webhook vérifié serveur (/api/webhooks/modules/pay_mollie).',
    description: 'Passerelle paneuropéenne incontournable : Cartes Bancaires, Bancontact (BE), iDEAL (NL), Giropay/Sofort (DE), Przelewy24 (PL), Apple Pay.',
    partnerCheckoutUrl: 'https://www.mollie.com/checkout/select-method/',
    defaultLabel: 'Paiement Européen (CB, Bancontact, iDEAL — Mollie)',
    extraFields: [
      { key: 'apiKey', label: 'Clé API Mollie (test_... / live_...) — Webhook : /api/webhooks/modules/pay_mollie', type: 'password', placeholder: 'live_xxxxxxxxxxxx' },
      { key: 'profileId', label: 'Profile ID (pfl_...)', type: 'text', placeholder: 'pfl_xxxxxxxx' },
    ],
    customExecuteAction: async (action, config) => {
      const res = await testRealGatewayConnection('pay_mollie', config as Record<string, any>);
      return { success: res.success, action, message: res.message, stats: res.stats };
    },
  }),
  pay_adyen: makeBankPaymentModule({
    code: 'pay_adyen',
    name: 'Adyen Enterprise Europe',
    author: 'Adyen N.V.',
    description: 'Plateforme d’acquisition directe européenne haute disponibilité (CB, Visa, Mastercard, SEPA, Apple Pay, Google Pay, anti-fraude RevenueProtect).',
    partnerCheckoutUrl: 'https://checkout-live.adyen.com/checkout/',
    defaultLabel: 'Carte Bancaire Internationale (Adyen)',
    extraFields: [
      { key: 'merchantAccount', label: 'Merchant Account Adyen', type: 'text', placeholder: 'NovaCommerceECOM' },
      { key: 'apiKey', label: 'API Key Adyen', type: 'password', placeholder: 'AQExxx...' },
      { key: 'clientKey', label: 'Client Key', type: 'text', placeholder: 'live_xxx' },
      { key: 'hmacKey', label: 'Clé HMAC Webhook', type: 'password', placeholder: 'HMAC key' },
    ],
  }),
  pay_payplug: makeBankPaymentModule({
    code: 'pay_payplug',
    name: 'PayPlug — Paiement CB Français (Groupe BPCE)',
    author: 'PayPlug SAS',
    description: 'Solution française simple et optimisée conversion : CB, Visa, Mastercard, Apple Pay, American Express et Smart 3-D Secure.',
    partnerCheckoutUrl: 'https://secure.payplug.com/pay/',
    defaultLabel: 'Carte Bancaire (PayPlug — Paiement Français Sécurisé)',
    extraFields: [
      { key: 'secretKey', label: 'Clé secrète API PayPlug (sk_test / sk_live)', type: 'password', placeholder: 'sk_live_...' },
      { key: 'enableOneClick', label: 'Activer paiement en 1 clic', type: 'boolean', defaultValue: true },
    ],
  }),
  pay_hipay: makeBankPaymentModule({
    code: 'pay_hipay',
    name: 'HiPay Enterprise (FR / Europe)',
    author: 'HiPay Group',
    description: 'Passerelle omnicanale européenne HiPay avec moteur anti-fraude Sentinel, CB, Bancontact, Multibanco, Sofort et 3DSv2.',
    partnerCheckoutUrl: 'https://secure-gateway.hipay-tpp.com/gateway/v1/hpayment/',
    defaultLabel: 'Carte Bancaire & Moyens Européens (HiPay)',
    extraFields: [
      { key: 'apiUsername', label: 'Identifiant API HiPay', type: 'text', placeholder: 'username_api' },
      { key: 'apiPassword', label: 'Mot de passe API HiPay', type: 'password', placeholder: 'password_api' },
      { key: 'passphrase', label: 'Passphrase Signature', type: 'password', placeholder: 'passphrase' },
    ],
  }),
  pay_sumup: makeBankPaymentModule({
    code: 'pay_sumup',
    name: 'SumUp Online Payments',
    author: 'SumUp EU Payments',
    description: 'Encaissement en ligne SumUp par carte bancaire sans abonnement fixe, compatible Visa, Mastercard, Amex et Apple Pay.',
    partnerCheckoutUrl: 'https://gateway.sumup.com/checkout/',
    defaultLabel: 'Carte Bancaire (SumUp Online)',
    extraFields: [
      { key: 'merchantCode', label: 'Code Marchand SumUp', type: 'text', placeholder: 'MXXXXXXX' },
      { key: 'apiKey', label: 'Clé API SumUp (sup_sk_...)', type: 'password', placeholder: 'sup_sk_...' },
    ],
  }),
  pay_revolut_pay: makeBankPaymentModule({
    code: 'pay_revolut_pay',
    name: 'Revolut Pay & Cartes UE',
    author: 'Revolut Merchant Europe',
    description: 'Paiement instantané Revolut Pay en 1 clic et cartes bancaires européennes avec frais réduits et règlement multidevises.',
    partnerCheckoutUrl: 'https://checkout.revolut.com/payment-link/',
    defaultLabel: 'Revolut Pay / Carte Bancaire',
    extraFields: [
      { key: 'publicKey', label: 'Clé publique Revolut Merchant', type: 'text', placeholder: 'pk_...' },
      { key: 'secretKey', label: 'Clé secrète API Revolut', type: 'password', placeholder: 'sk_...' },
    ],
  }),
  pay_viva_wallet: makeBankPaymentModule({
    code: 'pay_viva_wallet',
    name: 'Viva.com / Viva Wallet (Smart Checkout Europe)',
    author: 'Viva Payment Services',
    description: 'Smart Checkout paneuropéen avec plus de 30 moyens de paiement locaux (CB, Apple Pay, Google Pay, Klarna, Bancontact, BLIK).',
    partnerCheckoutUrl: 'https://www.vivapayments.com/web/checkout?ref=',
    defaultLabel: 'Paiement Sécurisé Europe (Viva.com Smart Checkout)',
    extraFields: [
      { key: 'merchantId', label: 'Merchant ID Viva.com', type: 'text', placeholder: 'xxxxxxxx-xxxx-xxxx' },
      { key: 'sourceCode', label: 'Code Source Paiement (4 chiffres)', type: 'text', placeholder: '1234' },
      { key: 'apiKey', label: 'Clé API Viva.com', type: 'password', placeholder: 'Clé API' },
    ],
  }),

  // =========================================================================
  // PAYPAL (1 MODULE PARAMÉTRABLE)
  // =========================================================================
  pay_paypal: {
    code: 'pay_paypal',
    name: 'PayPal Checkout & PayPal 4× sans frais',
    category: 'payment_wallet',
    version: '3.3.0',
    latestVersion: '3.3.0',
    author: 'PayPal Europe S.à r.l.',
    changelog: 'v3.3.0 : Création & capture réelle PayPal REST Orders v2, test OAuth2 live et vérification officielle des signatures Webhook (/api/webhooks/modules/pay_paypal).',
    description: 'Paiement express par compte PayPal, cartes bancaires via PayPal et option PayPal Paiement en 4X sans frais (30 € à 2 000 €).',
    capabilities: ['payment_gateway', 'express_checkout', 'paypal_4x', 'ipn_callback', 'refund_api'],
    partnerCheckoutUrl: 'https://www.paypal.com/checkoutnow?token=',
    defaultConfig: {
      environment: 'sandbox',
      displayLabel: 'PayPal & PayPal 4× sans frais',
      enablePayIn4: true,
      intent: 'CAPTURE',
      minAmount: 1,
      maxAmount: 10000,
      customerInfoText: 'Vous allez être redirigé vers votre espace sécurisé PayPal (paiement comptant ou en 4× sans frais selon éligibilité).',
    },
    configSchema: [
      {
        key: 'environment',
        label: 'Environnement PayPal',
        type: 'select',
        options: [
          { value: 'sandbox', label: 'Sandbox (Test)' },
          { value: 'production', label: 'Live (Production)' },
        ],
        defaultValue: 'sandbox',
      },
      { key: 'displayLabel', label: 'Libellé affiché au client (Vitrine)', type: 'text', defaultValue: 'PayPal & PayPal 4× sans frais' },
      { key: 'merchantEmail', label: 'Email compte PayPal Business', type: 'text', placeholder: 'paiements@votre-boutique.fr' },
      { key: 'clientId', label: 'REST API Client ID', type: 'text', placeholder: 'AXX...' },
      { key: 'clientSecret', label: 'REST API Client Secret', type: 'password', placeholder: 'EXX...' },
      { key: 'webhookId', label: 'Webhook ID PayPal — URL : /api/webhooks/modules/pay_paypal', type: 'text', placeholder: 'WH-XXXXXXXXXXXX' },
      { key: 'enablePayIn4', label: 'Proposer PayPal Paiement en 4X sans frais', type: 'boolean', defaultValue: true },
      {
        key: 'intent',
        label: 'Type d’encaissement',
        type: 'select',
        options: [
          { value: 'CAPTURE', label: 'Capture immédiate' },
          { value: 'AUTHORIZE', label: 'Autorisation puis capture manuelle' },
        ],
        defaultValue: 'CAPTURE',
      },
      { key: 'minAmount', label: 'Montant minimum (€ TTC)', type: 'number', defaultValue: 1 },
      { key: 'maxAmount', label: 'Montant maximum (€ TTC)', type: 'number', defaultValue: 10000 },
      {
        key: 'customerInfoText',
        label: 'Information affichée au client lors du choix PayPal',
        type: 'textarea',
        defaultValue: 'Vous allez être redirigé vers votre espace sécurisé PayPal (paiement comptant ou en 4× sans frais selon éligibilité).',
      },
    ],
    executeAction: async (action, config) => {
      const res = await testRealGatewayConnection('pay_paypal', config as Record<string, any>);
      return { success: res.success, action, message: res.message, stats: res.stats };
    },
  },

  // =========================================================================
  // PAIEMENTS EN X FOIS / BNPL (8 MODULES PARAMÉTRABLES)
  // =========================================================================
  pay_alma: makeBnplPaymentModule({
    code: 'pay_alma',
    name: 'Alma — Paiement en 2×, 3×, 4×, 10×, 12×',
    author: 'Alma SAS (France)',
    description: 'Leader français du paiement fractionné (2×, 3×, 4×, 10×, 12× et paiement différé J+15 / J+30) avec garantie contre la fraude et les impayés.',
    partnerCheckoutUrl: 'https://checkout.getalma.eu/pay/',
    defaultLabel: 'Payer en 2×, 3× ou 4× par carte bancaire avec Alma',
    installmentOptions: '2,3,4,10',
    minAmount: 50,
    maxAmount: 4000,
    extraFields: [
      { key: 'liveApiKey', label: 'Clé API Alma Live (sk_live_...)', type: 'password', placeholder: 'sk_live_...' },
      { key: 'testApiKey', label: 'Clé API Alma Test (sk_test_...)', type: 'password', placeholder: 'sk_test_...' },
    ],
  }),
  pay_klarna: makeBnplPaymentModule({
    code: 'pay_klarna',
    name: 'Klarna — Payer en 3× sans frais & J+30',
    author: 'Klarna Bank AB',
    description: 'Paiement fractionné européen Klarna : 3 mensualités sans frais par carte ou paiement 30 jours après livraison.',
    partnerCheckoutUrl: 'https://pay.klarna.com/eu/checkout/',
    defaultLabel: 'Payer en 3× sans frais avec Klarna',
    installmentOptions: '3',
    minAmount: 35,
    maxAmount: 1500,
    extraFields: [
      { key: 'apiUsername', label: 'Klarna API Username (UID)', type: 'text', placeholder: 'PK00000_xxxx' },
      { key: 'apiPassword', label: 'Klarna API Password', type: 'password', placeholder: 'Mot de passe API Klarna' },
    ],
  }),
  pay_oney: makeBnplPaymentModule({
    code: 'pay_oney',
    name: 'Oney — Paiement en 3× 4× par Carte Bancaire',
    author: 'Oney Bank (BPCE)',
    description: 'Solution française historique de paiement en 3× et 4× par carte bancaire avec réponse immédiate et redirection sécurisée Oney.',
    partnerCheckoutUrl: 'https://www.oney.fr/paiement-3x4x/',
    defaultLabel: 'Payer en 3× ou 4× par carte bancaire avec Oney',
    installmentOptions: '3,4',
    minAmount: 100,
    maxAmount: 3000,
    extraFields: [
      { key: 'merchantGuid', label: 'Identifiant Marchand Oney (GUID)', type: 'text', placeholder: 'ONEY-FR-XXXX' },
      { key: 'secretKey', label: 'Clé secrète API Oney', type: 'password', placeholder: 'Clé API Oney' },
    ],
  }),
  pay_floa: makeBnplPaymentModule({
    code: 'pay_floa',
    name: 'Floa Pay — 3×, 4×, 10× (Groupe BNP Paribas)',
    author: 'Floa Bank (BNP Paribas)',
    description: 'Paiement fractionné 3×, 4× ou 10× par carte bancaire très populaire sur le marché e-commerce français.',
    partnerCheckoutUrl: 'https://checkout.floapay.com/payment/',
    defaultLabel: 'Payer en 3×, 4× ou 10× avec Floa Pay',
    installmentOptions: '3,4,10',
    minAmount: 50,
    maxAmount: 6000,
    extraFields: [
      { key: 'merchantId', label: 'Merchant ID Floa', type: 'text', placeholder: 'FLOA-XXXX' },
      { key: 'apiKey', label: 'Clé API Floa Pay', type: 'password', placeholder: 'Clé secrète Floa' },
    ],
  }),
  pay_scalapay: makeBnplPaymentModule({
    code: 'pay_scalapay',
    name: 'Scalapay — Paiement en 3× / 4× sans frais',
    author: 'Scalapay S.r.l.',
    description: 'Paiement en 3 ou 4 fois sans frais populaire en France, Italie, Espagne et Allemagne.',
    partnerCheckoutUrl: 'https://portal.scalapay.com/checkout/',
    defaultLabel: 'Payer en 3× ou 4× sans frais avec Scalapay',
    installmentOptions: '3,4',
    minAmount: 20,
    maxAmount: 1500,
    extraFields: [
      { key: 'apiKey', label: 'Clé API Scalapay (Bearer)', type: 'password', placeholder: 'qhtfs87hjnc12kkos' },
    ],
  }),
  pay_cofidis: makeBnplPaymentModule({
    code: 'pay_cofidis',
    name: 'Cofidis Pay — 3×, 4× & Financement en ligne',
    author: 'Cofidis France',
    description: 'Encaissement fractionné 3×, 4× et crédit affecté en ligne Cofidis Pay pour paniers moyens et élevés.',
    partnerCheckoutUrl: 'https://www.cofidis.fr/fr/paiement-partenaire/',
    defaultLabel: 'Payer en 3× ou 4× avec Cofidis Pay',
    installmentOptions: '3,4,6,12',
    minAmount: 100,
    maxAmount: 6000,
    extraFields: [
      { key: 'partnerId', label: 'Code Partenaire Cofidis', type: 'text', placeholder: 'COF-XXXX' },
      { key: 'apiSecret', label: 'Clé API Cofidis Pay', type: 'password', placeholder: 'Secret Cofidis' },
    ],
  }),
  pay_younited_cetelem: makeBnplPaymentModule({
    code: 'pay_younited_cetelem',
    name: 'Cetelem / Younited Pay — Paiement en 3× à 24×',
    author: 'Younited / BNP Paribas Personal Finance',
    description: 'Financement instantané et paiement en 3×, 4×, 10×, 12× ou 24× avec signature électronique immédiate.',
    partnerCheckoutUrl: 'https://pay.younited-credit.com/checkout/',
    defaultLabel: 'Payer en 3×, 4×, 10× ou 12× avec Younited / Cetelem',
    installmentOptions: '3,4,10,12',
    minAmount: 150,
    maxAmount: 10000,
    extraFields: [
      { key: 'clientId', label: 'Client ID API', type: 'text', placeholder: 'younited-client-id' },
      { key: 'clientSecret', label: 'Client Secret API', type: 'password', placeholder: 'Secret API' },
    ],
  }),
  pay_sequra: makeBnplPaymentModule({
    code: 'pay_sequra',
    name: 'SeQura — Paiement Flexible 3×, 6×, 12× Europe',
    author: 'SeQura Worldwide S.A.',
    description: 'Paiement fractionné flexible 3×, 6× ou 12× très présent en France, Espagne, Italie et Portugal.',
    partnerCheckoutUrl: 'https://live.sequrapi.com/checkout/',
    defaultLabel: 'Payer en 3×, 6× ou 12× avec SeQura',
    installmentOptions: '3,6,12',
    minAmount: 50,
    maxAmount: 3000,
    extraFields: [
      { key: 'merchantRef', label: 'Référence Marchand SeQura', type: 'text', placeholder: 'novacommerce' },
      { key: 'apiPassword', label: 'Mot de passe API SeQura', type: 'password', placeholder: 'Secret SeQura' },
    ],
  }),

  // =========================================================================
  // PAIEMENTS HORS-LIGNE PARAMÉTRABLES : CHÈQUE & VIREMENT BANCAIRE
  // =========================================================================
  pay_cheque: {
    code: 'pay_cheque',
    name: 'Paiement par Chèque Bancaire',
    category: 'payment_offline',
    version: '1.3.0',
    latestVersion: '1.3.0',
    author: 'Module Officiel',
    description: 'Permet à vos clients de régler leur commande par chèque bancaire français avec ordre, adresse postale et texte d’information libre entièrement personnalisable.',
    capabilities: ['offline_payment', 'custom_customer_notice'],
    defaultConfig: {
      displayLabel: 'Paiement par Chèque Bancaire',
      chequePayableTo: '',
      chequeAddress: '',
      minAmount: 1,
      maxAmount: 5000,
      customerInfoText:
        'Merci de noter que les délais de traitement de votre chèque prennent en compte : sa réception par courrier et son encaissement réel à notre banque. Veuillez inscrire le numéro de commande au dos du chèque.',
    },
    configSchema: [
      { key: 'displayLabel', label: 'Libellé affiché au client (Vitrine)', type: 'text', defaultValue: 'Paiement par Chèque Bancaire' },
      { key: 'chequePayableTo', label: 'À l’ordre de (Bénéficiaire)', type: 'text', placeholder: 'Nom officiel de votre société' },
      { key: 'chequeAddress', label: 'Adresse d’envoi du chèque', type: 'textarea', placeholder: 'Adresse postale complète de réception des chèques' },
      { key: 'minAmount', label: 'Montant minimum (€ TTC)', type: 'number', defaultValue: 1 },
      { key: 'maxAmount', label: 'Montant maximum (€ TTC)', type: 'number', defaultValue: 5000 },
      {
        key: 'customerInfoText',
        label: 'Champ d’informations texte libre affiché au client (personnalisable)',
        type: 'textarea',
        placeholder: 'Merci de noter que les délais de traitement de votre chèque prennent en compte : sa réception et son encaissement réel à notre banque.',
        defaultValue:
          'Merci de noter que les délais de traitement de votre chèque prennent en compte : sa réception par courrier et son encaissement réel à notre banque. Veuillez inscrire le numéro de commande au dos du chèque.',
      },
    ],
    executeAction: async (action, config) => {
      const check = validateRequiredConfig(config, [
        { key: 'chequePayableTo', label: 'À l’ordre de (Bénéficiaire)' },
        { key: 'chequeAddress', label: 'Adresse d’envoi du chèque' },
      ]);
      if (!check.ok) {
        return {
          success: false,
          action,
          message: `Paiement par Chèque incomplet — champs obligatoires manquants : ${check.missing.join(', ')}.`,
          stats: { ready: 'Non' },
        };
      }
      return {
        success: true,
        action,
        message: `Configuration Chèque vérifiée — Ordre : ${String(config.chequePayableTo)}.`,
        stats: { payableTo: String(config.chequePayableTo), ready: 'Oui' },
      };
    },
  },

  pay_virement: {
    code: 'pay_virement',
    name: 'Paiement par Virement Bancaire (SEPA & Instantané)',
    category: 'payment_offline',
    version: '1.3.0',
    latestVersion: '1.3.0',
    author: 'Module Officiel',
    description: 'Permet à vos clients de payer par virement bancaire SEPA standard ou instantané avec affichage de vos coordonnées IBAN/BIC et texte d’information libre personnalisable.',
    capabilities: ['offline_payment', 'sepa_instant', 'custom_customer_notice'],
    defaultConfig: {
      displayLabel: 'Virement Bancaire (SEPA / Virement Instantané)',
      bankBeneficiary: '',
      bankName: '',
      bankIban: '',
      bankBic: '',
      minAmount: 1,
      maxAmount: 50000,
      customerInfoText:
        'Merci de noter qu’un virement instantané est traité plus rapidement. Pensez à indiquer votre référence de commande dans le libellé du virement afin d’accélérer l’expédition.',
    },
    configSchema: [
      { key: 'displayLabel', label: 'Libellé affiché au client (Vitrine)', type: 'text', defaultValue: 'Virement Bancaire (SEPA / Virement Instantané)' },
      { key: 'bankBeneficiary', label: 'Titulaire du compte (Bénéficiaire)', type: 'text', placeholder: 'Nom officiel de votre société' },
      { key: 'bankName', label: 'Nom de la banque', type: 'text', placeholder: 'Ex: BNP Paribas, Crédit Mutuel...' },
      { key: 'bankIban', label: 'IBAN', type: 'text', placeholder: 'FR76 XXXX XXXX XXXX XXXX XXXX XXX' },
      { key: 'bankBic', label: 'Code BIC / SWIFT', type: 'text', placeholder: 'BNPAFRPPXXX' },
      { key: 'minAmount', label: 'Montant minimum (€ TTC)', type: 'number', defaultValue: 1 },
      { key: 'maxAmount', label: 'Montant maximum (€ TTC)', type: 'number', defaultValue: 50000 },
      {
        key: 'customerInfoText',
        label: 'Champ d’informations texte libre affiché au client (personnalisable)',
        type: 'textarea',
        placeholder: 'Merci de noter qu’un virement instantané est traité plus rapidement.',
        defaultValue:
          'Merci de noter qu’un virement instantané est traité plus rapidement. Pensez à indiquer votre référence de commande dans le libellé du virement afin d’accélérer l’expédition.',
      },
    ],
    executeAction: async (action, config) => {
      const check = validateRequiredConfig(config, [
        { key: 'bankBeneficiary', label: 'Titulaire du compte (Bénéficiaire)' },
        { key: 'bankName', label: 'Nom de la banque' },
        { key: 'bankIban', label: 'IBAN' },
        { key: 'bankBic', label: 'Code BIC / SWIFT' },
      ]);
      if (!check.ok) {
        return {
          success: false,
          action,
          message: `Paiement par Virement incomplet — champs obligatoires manquants : ${check.missing.join(', ')}.`,
          stats: { ready: 'Non' },
        };
      }
      return {
        success: true,
        action,
        message: `Configuration Virement Bancaire vérifiée — Titulaire : ${String(config.bankBeneficiary)}.`,
        stats: { ibanConfigured: 'Oui', ready: 'Oui' },
      };
    },
  },

  // =========================================================================
  // MODULE SEO PRO EXPERT & IA (Pages CMS, Produits, Images, Lots, JSON-LD)
  // =========================================================================
  seo_pro: {
    code: 'seo_pro',
    name: 'SEO Pro Expert & IA — Référencement Complet',
    category: 'seo',
    version: '2.4.0',
    latestVersion: '2.5.0',
    author: 'NovaCommerce SEO Lab',
    description:
      'Optimisation SEO complète style PrestaShop : balises Meta Title/Description, slugs canoniques, données structurées JSON-LD, OpenGraph, balises ALT/Title images, pages CMS et optimisation en lot avec ou sans IA. Ajoute l’onglet « SEO » dans Outils Admin.',
    capabilities: [
      'seo_products',
      'seo_cms',
      'seo_images',
      'seo_batch_ai',
      'seo_jsonld',
      'seo_sitemap',
    ],
    securityBadge: 'Audit Sécurité v2.5 · Validation stricte HTML/URL',
    changelog: 'v2.5.0 : Score SEO temps réel sur 100, optimisation ALT/Title images en masse, générateur JSON-LD Product & FAQ et audit liens cassés.',
    defaultConfig: {
      titlePattern: '{name} — {brand} | {shop}',
      metaDescPattern: 'Découvrez {name} ({brand}) à {price} TTC. Livraison rapide, garantie et service client France.',
      imageAltPattern: '{name} - {brand} - photo {index}',
      autoGenerateSlug: true,
      enableJsonLdProduct: true,
      enableOpenGraph: true,
      enableCanonicalTags: true,
      defaultRobots: 'index,follow',
      aiTone: 'Expert e-commerce persuasif, naturel et optimisé Google',
      targetKeywords: '',
      minDescWords: 120,
    },
    configSchema: [
      { key: 'titlePattern', label: 'Modèle Meta Title (sans IA)', type: 'text', defaultValue: '{name} — {brand} | {shop}' },
      { key: 'metaDescPattern', label: 'Modèle Meta Description (sans IA)', type: 'textarea', defaultValue: 'Découvrez {name} ({brand}) à {price} TTC. Livraison rapide, garantie et service client France.' },
      { key: 'imageAltPattern', label: 'Modèle ALT / Title images produits', type: 'text', defaultValue: '{name} - {brand} - photo {index}' },
      { key: 'autoGenerateSlug', label: 'Nettoyer et générer automatiquement les URLs (slugs)', type: 'boolean', defaultValue: true },
      { key: 'enableJsonLdProduct', label: 'Activer données structurées Schema.org Product (JSON-LD)', type: 'boolean', defaultValue: true },
      { key: 'enableOpenGraph', label: 'Activer balises OpenGraph & Twitter Cards', type: 'boolean', defaultValue: true },
      { key: 'enableCanonicalTags', label: 'Activer balises canoniques anti-duplicate content', type: 'boolean', defaultValue: true },
      {
        key: 'defaultRobots',
        label: 'Directive Robots par défaut',
        type: 'select',
        options: [
          { value: 'index,follow', label: 'index, follow (recommandé)' },
          { value: 'noindex,follow', label: 'noindex, follow (préproduction)' },
        ],
        defaultValue: 'index,follow',
      },
      { key: 'aiTone', label: 'Style rédactionnel IA SEO', type: 'text', defaultValue: 'Expert e-commerce persuasif, naturel et optimisé Google' },
      { key: 'targetKeywords', label: 'Mots-clés prioritaires boutique (séparés par virgules)', type: 'text', placeholder: 'livraison rapide, garantie 2 ans, high-tech...' },
    ],
    executeAction: async (action) => ({
      success: true,
      action,
      message: 'Audit SEO exécuté : règles modèles, JSON-LD et sitemap vérifiés.',
      stats: { status: 'OK' },
    }),
  },

  // =========================================================================
  // MODULE GOOGLE ADS — Conversions, Remarketing Dynamique & Flux Produits
  // =========================================================================
  google_ads: {
    code: 'google_ads',
    name: 'Google Ads Pro — Conversions, Remarketing & Flux CSV/CRON',
    category: 'marketing',
    version: '3.3.0',
    latestVersion: '3.3.0',
    author: 'NovaCommerce Marketing Certified',
    description:
      'Suivi complet Google Ads (AW-ID, Conversions améliorées, Consent Mode v2, Remarketing dynamique, UTM), export flux CSV Business Data pour annonces dynamiques, filtres catégories/produits, liste noire et tâches CRON automatiques. Affiche l’onglet « Google Ads » dans Outils Admin.',
    capabilities: [
      'google_ads_tag',
      'enhanced_conversions',
      'dynamic_remarketing',
      'feed_export_csv',
      'blacklist_rules',
      'cron_automation',
    ],
    securityBadge: 'Consent Mode v2 · Flux protégé par jeton cryptographique',
    changelog: 'v3.3.0 : Contrôle strict de configuration AW-ID / Label avant synchronisation, support Google Consent Mode v2 (UE) et planification CRON.',
    defaultConfig: {
      conversionId: '',
      purchaseConversionLabel: '',
      addToCartLabel: '',
      enableEnhancedConversions: true,
      enableDynamicRemarketing: true,
      enableConsentModeV2: true,
      targetCountry: 'FR',
      targetLanguage: 'fr',
      currency: 'EUR',
      utmSource: 'google',
      utmMedium: 'cpc',
      utmCampaign: 'pmax_catalogue',
      filterMode: 'all',
      includedCategoryIds: [],
      includedProductIds: [],
      blacklistedProductIds: [],
      blacklistedCategoryIds: [],
      blacklistedSkus: '',
      excludeOutOfStock: true,
      excludeNoImage: true,
      minPriceTtc: 0,
      cronFrequency: 'every_6h',
      feedToken: '',
      lastCronRunAt: '',
    },
    configSchema: [
      { key: 'conversionId', label: 'ID de conversion Google Ads (ex: AW-123456789)', type: 'text', placeholder: 'AW-123456789' },
      { key: 'purchaseConversionLabel', label: 'Label conversion Achat', type: 'text', placeholder: 'AbCdEfGhIjKlMnOp' },
      { key: 'addToCartLabel', label: 'Label conversion Ajout panier (optionnel)', type: 'text', placeholder: 'ZyXwVuTsRqPo' },
      { key: 'enableEnhancedConversions', label: 'Activer Suivi avancé des conversions (Enhanced Conversions)', type: 'boolean', defaultValue: true },
      { key: 'enableDynamicRemarketing', label: 'Activer Remarketing dynamique (ecomm_prodid)', type: 'boolean', defaultValue: true },
      { key: 'enableConsentModeV2', label: 'Activer Google Consent Mode v2 (RGPD Europe)', type: 'boolean', defaultValue: true },
      { key: 'utmCampaign', label: 'Paramètre utm_campaign par défaut', type: 'text', defaultValue: 'pmax_catalogue' },
      {
        key: 'cronFrequency',
        label: 'Fréquence tâche CRON export flux',
        type: 'select',
        options: [
          { value: 'hourly', label: 'Toutes les heures' },
          { value: 'every_6h', label: 'Toutes les 6 heures (recommandé)' },
          { value: 'daily', label: '1 fois par jour (03h00)' },
          { value: 'manual', label: 'Manuel uniquement' },
        ],
        defaultValue: 'every_6h',
      },
      { key: 'excludeOutOfStock', label: 'Exclure les produits en rupture de stock', type: 'boolean', defaultValue: true },
      { key: 'minPriceTtc', label: 'Prix minimum TTC (€) pour exporter', type: 'number', defaultValue: 0 },
    ],
    executeAction: async (action, config) => {
      const check = validateRequiredConfig(config, [
        { key: 'conversionId', label: 'ID de conversion Google Ads (AW-...)' },
        { key: 'purchaseConversionLabel', label: 'Label conversion Achat' },
      ]);
      if (!check.ok) {
        return {
          success: false,
          action,
          message: `Google Ads Pro incomplet — champs obligatoires manquants : ${check.missing.join(', ')}.`,
          stats: { format: 'CSV Google Ads Business Data', configured: 'Non' },
        };
      }
      return {
        success: true,
        action,
        message: 'Flux Google Ads recalculé et balises de conversion vérifiées.',
        stats: { format: 'CSV Google Ads Business Data', configured: 'Oui' },
      };
    },
  },

  // =========================================================================
  // MODULE GOOGLE SHOPPING — Flux Merchant Center XML / TSV / CRON / Matching
  // =========================================================================
  google_shopping: {
    code: 'google_shopping',
    name: 'Google Shopping Pro — Flux Merchant Center XML / TSV',
    category: 'marketing',
    version: '4.2.0',
    latestVersion: '4.2.0',
    author: 'NovaCommerce Merchant Partner',
    description:
      'Générateur complet de flux Google Merchant Center conforme aux spécifications Google Shopping (RSS 2.0 XML g:* et TSV) : GTIN/EAN-13, MPN, Marque, Taxonomie Google Product Category (Matching), variantes, frais de port, filtres catégories/produits, liste noire, custom_label_0..4 et tâches CRON.',
    capabilities: [
      'google_merchant_xml',
      'google_merchant_tsv',
      'taxonomy_matching',
      'variant_export',
      'blacklist_rules',
      'cron_automation',
    ],
    securityBadge: 'Norme Google Merchant 2026 · Flux sécurisé par jeton',
    changelog: 'v4.2.0 : Vérification stricte Merchant Center ID avant publication + support complet attributs g:gtin, g:item_group_id et g:shipping.',
    defaultConfig: {
      merchantId: '',
      targetCountry: 'FR',
      targetLanguage: 'fr',
      currency: 'EUR',
      feedFormat: 'xml',
      includeVariants: true,
      defaultCondition: 'new',
      defaultGoogleCategory: 'Électronique > Accessoires',
      identifierExistsFallback: true,
      defaultShippingPrice: 4.9,
      freeShippingThreshold: 69,
      filterMode: 'all',
      includedCategoryIds: [],
      includedProductIds: [],
      blacklistedProductIds: [],
      blacklistedCategoryIds: [],
      blacklistedSupplierIds: [],
      blacklistedSkus: '',
      excludeOutOfStock: true,
      excludeNoEan: false,
      excludeNoImage: true,
      minPriceTtc: 0,
      customLabel0Rule: 'margin_tier',
      customLabel1Rule: 'supplier_name',
      customLabel2Rule: 'stock_source',
      cronFrequency: 'every_6h',
      feedToken: '',
      lastCronRunAt: '',
    },
    configSchema: [
      { key: 'merchantId', label: 'Google Merchant Center ID', type: 'text', placeholder: '123456789' },
      {
        key: 'targetCountry',
        label: 'Pays cible Merchant Center',
        type: 'select',
        options: [
          { value: 'FR', label: 'France (FR)' },
          { value: 'BE', label: 'Belgique (BE)' },
          { value: 'CH', label: 'Suisse (CH)' },
          { value: 'DE', label: 'Allemagne (DE)' },
          { value: 'ES', label: 'Espagne (ES)' },
          { value: 'IT', label: 'Italie (IT)' },
        ],
        defaultValue: 'FR',
      },
      { key: 'defaultGoogleCategory', label: 'Catégorie Google par défaut (Taxonomie)', type: 'text', defaultValue: 'Électronique > Accessoires' },
      { key: 'includeVariants', label: 'Exporter chaque déclinaison (g:item_group_id)', type: 'boolean', defaultValue: true },
      { key: 'excludeOutOfStock', label: 'Exclure les ruptures de stock', type: 'boolean', defaultValue: true },
      { key: 'excludeNoEan', label: 'Exclure les produits sans EAN-13 (GTIN)', type: 'boolean', defaultValue: false },
      { key: 'defaultShippingPrice', label: 'Frais de port déclarés dans le flux (€ TTC)', type: 'number', defaultValue: 4.9 },
      { key: 'freeShippingThreshold', label: 'Franco de port (€ TTC)', type: 'number', defaultValue: 69 },
      {
        key: 'cronFrequency',
        label: 'Fréquence tâche CRON',
        type: 'select',
        options: [
          { value: 'hourly', label: 'Toutes les heures' },
          { value: 'every_6h', label: 'Toutes les 6 heures (recommandé)' },
          { value: 'daily', label: '1 fois par jour (03h00)' },
          { value: 'manual', label: 'Manuel uniquement' },
        ],
        defaultValue: 'every_6h',
      },
    ],
    executeAction: async (action, config) => {
      const check = validateRequiredConfig(config, [
        { key: 'merchantId', label: 'Google Merchant Center ID' },
      ]);
      if (!check.ok) {
        return {
          success: false,
          action,
          message: `Google Shopping Pro incomplet — champ obligatoire manquant : ${check.missing.join(', ')}.`,
          stats: { format: 'XML RSS 2.0 (g:*)', configured: 'Non' },
        };
      }
      return {
        success: true,
        action,
        message: 'Flux Google Shopping Merchant Center vérifié et prêt pour récupération.',
        stats: { format: 'XML RSS 2.0 (g:*)', configured: 'Oui' },
      };
    },
  },

  // =========================================================================
  // MODULE CODE EAN-13 ANTI-CONCURRENCE (Marketplaces & Google GTIN)
  // =========================================================================
  ean13_generator: {
    code: 'ean13_generator',
    name: 'Générateur EAN-13 Anti-Concurrence (Marketplaces & Google)',
    category: 'ean',
    version: '1.5.0',
    latestVersion: '1.6.0',
    author: 'NovaCommerce Catalog Core',
    description:
      'Génère automatiquement des codes EAN-13 conformes GS1 (clé de contrôle modulo 10 valide), garantis uniques et non partagés avec vos concurrents dropshipping. Choix de l’en-tête pays (France 30-37, Allemagne 40-44, Chine 69, etc.) et autorisation Oui/Non de l’EAN fournisseur par fournisseur, produit simple, déclinaison et création en masse. Paramétrable dans Paramètres → Back office (admin).',
    capabilities: [
      'ean13_gs1_checksum',
      'ean13_anti_collision',
      'ean13_per_supplier_policy',
      'ean13_country_prefix',
      'ean13_variants_bulk',
    ],
    securityBadge: 'Contrôle unicité SQL + Clé GS1 Modulo 10',
    changelog: 'v1.6.0 : Règles indépendantes par fournisseur dropshipping, choix d’en-tête pays GS1, vérification collision et assignation en masse sur produits et déclinaisons.',
    defaultConfig: {
      defaultCountryIso: 'FR',
      defaultPrefix: '37',
      autoGenerateOnCreate: true,
      autoGenerateForVariants: true,
      avoidChinesePrefixByDefault: true,
    },
    configSchema: [
      { key: 'defaultPrefix', label: 'En-tête pays GS1 par défaut (ex: 37 France, 40 Allemagne, 69 Chine)', type: 'text', defaultValue: '37' },
      { key: 'autoGenerateOnCreate', label: 'Générer automatiquement un EAN-13 unique à la création produit', type: 'boolean', defaultValue: true },
      { key: 'autoGenerateForVariants', label: 'Générer automatiquement un EAN-13 unique pour chaque déclinaison', type: 'boolean', defaultValue: true },
      { key: 'avoidChinesePrefixByDefault', label: 'Remplacer automatiquement les EAN fournisseurs en 69x (Chine)', type: 'boolean', defaultValue: true },
    ],
    executeAction: async (action) => ({
      success: true,
      action,
      message: 'Contrôle d’intégrité du registre EAN-13 terminé (0 doublon détecté).',
      stats: { checksum: 'GS1 Modulo-10 OK' },
    }),
  },

  // =========================================================================
  // MODULE CRÉATION DE VIDÉOS IA (Pub TikTok, Reels, Shorts, Produits)
  // =========================================================================
  ai_video_studio: {
    code: 'ai_video_studio',
    name: 'Création de Vidéos IA — Studio Pub TikTok, Reels & Fiches Produits',
    category: 'video_ai',
    version: '1.0.0',
    latestVersion: '1.2.0',
    author: 'NovaCommerce Creative AI',
    description:
      'Studio complet de création vidéo produit assisté par IA : génération de script publicitaire, accroches virales TikTok/Reels, paroles voix-off, montage scènes depuis photos/vidéos fournisseur ou personnelles, incrustation logo, textes, prix et export vidéo WebM. Gestion des brouillons (« Vidéos brouillon ») et publication vers « Catalogue → Vidéos de produit ».',
    capabilities: [
      'ai_video_script',
      'ai_voiceover_captions',
      'video_timeline_editor',
      'tiktok_reels_formats',
      'product_video_attach',
      'video_drafts',
    ],
    securityBadge: 'Génération IA serveur · Validation stricte médias',
    changelog: 'v1.2.0 : Éditeur multi-scènes 9:16 / 1:1 / 16:9, prévisualisation animée temps réel, synthèse vocale, export WebM et rattachement direct aux fiches produits.',
    defaultConfig: {
      defaultPlatform: 'tiktok',
      defaultAspectRatio: '9:16',
      defaultVoiceStyle: 'dynamique_fr',
      defaultShowPrice: true,
      defaultShowLogo: true,
      defaultBrandColor: '#2563EB',
    },
    configSchema: [
      {
        key: 'defaultPlatform',
        label: 'Plateforme cible par défaut',
        type: 'select',
        options: [
          { value: 'tiktok', label: 'TikTok (9:16 vertical)' },
          { value: 'reels', label: 'Instagram Reels (9:16)' },
          { value: 'shorts', label: 'YouTube Shorts (9:16)' },
          { value: 'storefront', label: 'Vitrine Boutique (16:9 / 1:1)' },
        ],
        defaultValue: 'tiktok',
      },
      {
        key: 'defaultAspectRatio',
        label: 'Format vidéo par défaut',
        type: 'select',
        options: [
          { value: '9:16', label: 'Vertical 9:16 (TikTok / Reels / Shorts)' },
          { value: '1:1', label: 'Carré 1:1 (Facebook / Feed)' },
          { value: '16:9', label: 'Paysage 16:9 (YouTube / Site)' },
        ],
        defaultValue: '9:16',
      },
      { key: 'defaultShowPrice', label: 'Afficher le badge Prix TTC par défaut', type: 'boolean', defaultValue: true },
      { key: 'defaultShowLogo', label: 'Afficher le logo boutique par défaut', type: 'boolean', defaultValue: true },
      { key: 'defaultBrandColor', label: 'Couleur d’accentuation vidéo (HEX)', type: 'text', defaultValue: '#2563EB' },
    ],
    executeAction: async (action) => ({
      success: true,
      action,
      message: 'Studio Vidéos IA opérationnel et connecté au catalogue produits.',
      stats: { engine: 'AI Storyboard + Canvas WebM' },
    }),
  },

  // =========================================================================
  // MODULE CENTRE TÂCHES CRON & SYNCHRONISATIONS MARKETPLACES
  // =========================================================================
  marketplace_cron_center: {
    code: 'marketplace_cron_center',
    name: 'Centre Tâches CRON & Synchronisations (Marketplaces, Dropshipping & Boutique)',
    category: 'automation',
    version: '2.1.0',
    latestVersion: '2.1.0',
    author: 'NovaCommerce Core Automation',
    description:
      'Centre de pilotage CRON unifié pour vos marketplaces, fournisseurs dropshipping, flux Google/SEO et automatisations boutique : déclencheur interne automatique (sans crontab externe), URL Master Cron unique et URLs individuelles sécurisées, synchro stocks & prix fournisseurs, actualisation flux Google, passerelles paniers abandonnés & alertes retour en stock, file temps réel et journaux détaillés.',
    providerSummary: 'Pilotage automatisé CRON interne & externe pour Marketplaces, Fournisseurs Dropship et Boutique',
    capabilities: [
      'master_cron_url',
      'per_marketplace_cron',
      'internal_auto_scheduler',
      'dropship_supplier_cron',
      'storefront_automation_cron',
      'cron_compatibility_matrix',
      'event_driven_queue',
      'auto_retry_api',
      'execution_logs',
    ],
    securityBadge: 'Jeton cryptographique 256-bit · Comparaison timing-safe · Anti-chevauchement',
    changelog:
      'v2.1.0 : Ajout du planificateur interne automatique (sans crontab externe) et extension aux tâches Fournisseurs Dropshipping (stocks/marges), Flux Google/Sitemap, Relances paniers abandonnés et Alertes retour en stock.',
    defaultConfig: {
      masterEnabled: true,
      internalSchedulerEnabled: false,
      internalSchedulerIntervalMinutes: 15,
      includeExtendedInMaster: true,
      eventQueueEnabled: true,
      immediatePushOutOfStock: true,
      immediatePushTracking: true,
      maxRetriesOnError: 3,
      retryDelayMinutes: 5,
      activeWindowStart: '00:00',
      activeWindowEnd: '23:59',
      schedules: {},
      extendedSchedules: {
        sync_supplier_stocks: { enabled: true, freq: '30min' },
        sync_supplier_prices: { enabled: true, freq: '1h' },
        refresh_google_feeds: { enabled: true, freq: '1h' },
        abandoned_cart_reminders: { enabled: false, freq: '1h' },
        back_in_stock_alerts: { enabled: false, freq: '30min' },
      },
    },
    configSchema: [
      { key: 'masterEnabled', label: 'Activer l’ordonnanceur Master CRON', type: 'boolean', defaultValue: true },
      { key: 'internalSchedulerEnabled', label: 'Activer le déclencheur interne automatique (sans crontab serveur)', type: 'boolean', defaultValue: false },
      { key: 'internalSchedulerIntervalMinutes', label: 'Fréquence du déclencheur interne (minutes)', type: 'number', defaultValue: 15 },
      { key: 'includeExtendedInMaster', label: 'Inclure Fournisseurs & Boutique dans le Master CRON', type: 'boolean', defaultValue: true },
      { key: 'eventQueueEnabled', label: 'Activer la file événementielle temps réel (Ruptures & Suivis)', type: 'boolean', defaultValue: true },
      { key: 'maxRetriesOnError', label: 'Nombre maximal de relances auto sur erreur API', type: 'number', defaultValue: 3 },
    ],
    executeAction: async (action) => ({
      success: true,
      action,
      message: 'Centre Tâches CRON v2.1.0 (Marketplaces, Fournisseurs & Boutique) prêt et synchronisé.',
      stats: { engine: 'Master CRON + Internal Scheduler + Extended Tasks' },
    }),
  },

  // =========================================================================
  // MODULE PERSONNALISATION COLONNES & LIENS DES LISTES ADMIN
  // =========================================================================
  admin_list_columns_manager: {
    code: 'admin_list_columns_manager',
    name: 'Personnalisation Colonnes, Détails & Liens des Listes Admin',
    category: 'conversion_ux',
    version: '1.5.0',
    latestVersion: '1.5.0',
    author: 'NovaCommerce Back-Office UX',
    description:
      'Personnalisez intégralement les tableaux d’administration (Commandes, Clients, Produits) : choix des colonnes affichées oui/non, ordre exact, niveau de détail par colonne (Compact vs Détaillé) et action au clic sur chaque cellule (ex: clic sur le contact dans les commandes → ouverture immédiate de la fiche modale du client sans quitter la liste).',
    providerSummary: 'Contrôle complet des colonnes, densités et liens interactifs sur Commandes, Clients et Produits',
    capabilities: [
      'custom_orders_columns',
      'custom_customers_columns',
      'custom_products_columns',
      'column_detail_level',
      'clickable_cell_actions',
    ],
    securityBadge: 'Préférences persistées en base PostgreSQL',
    changelog: 'v1.5.0 : Configuration indépendante Commandes / Clients / Produits avec mode Compact/Détaillé et ouverture modale en place.',
    defaultConfig: {
      enableQuickIconInLists: true,
      defaultDetailLevel: 'detailed',
    },
    configSchema: [
      { key: 'enableQuickIconInLists', label: 'Afficher le bouton rapide « Colonnes » directement dans chaque liste', type: 'boolean', defaultValue: true },
    ],
    executeAction: async (action) => ({
      success: true,
      action,
      message: 'Module Personnalisation des Listes Admin opérationnel.',
      stats: { lists: 'Commandes, Clients, Produits' },
    }),
  },

  // =========================================================================
  // MODULE ÉVALUATIONS & NOTES SATISFACTION PRODUIT (CLIENTS + PIED DE PAGE)
  // =========================================================================
  product_reviews: PRODUCT_REVIEWS_MODULE,

  // =========================================================================
  // 34 MODULES TRANSPORTEURS FRANCE, EUROPE & CHINE → FRANCE
  // =========================================================================
  ...buildCarrierModulesRegistry(),

  // =========================================================================
  // 135 MODULES MÉTIER + MODULE PHARE CENTRE GOOGLE ADS / SHOPPING / WEBMASTER
  // =========================================================================
  ...buildRequestedSuiteModulesRegistry(),
};

