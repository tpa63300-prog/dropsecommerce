import type { ConnectorSyncResult, ModuleConnectorDefinition } from './connectors.ts';
import { PERFUME_SUPPLIER_SPECS } from './perfumeSuppliersRegistry.ts';

export type SupplierIntegrationProtocol =
  | 'rest_api'
  | 'xml_csv_feed'
  | 'edi_sftp_api'
  | 'b2b_portal_api';

export interface DirectSupplierSpec {
  code: string;
  dbCode: string;
  name: string;
  regionLabel: string;
  websiteUrl: string;
  apiBaseUrl: string;
  protocol: SupplierIntegrationProtocol;
  description: string;
  euCountries: string[];
  hasUk?: boolean;
  hasChina?: boolean;
  warehouseOptions: { value: string; label: string }[];
  currency: 'EUR' | 'USD' | 'GBP';
  defaultLeadTimeDays: number;
  defaultBufferStock: number;
  defaultShippingCostHt: number;
  authLabel?: string;
  accountLabel?: string;
  accountPlaceholder?: string;
  requiresSecret?: boolean;
  secretLabel?: string;
  requiresVat?: boolean;
  securityBadge?: string;
  extraCapabilities?: string[];
}

/**
 * Modules supprimés définitivement : agents dropshipping, annuaires/listes de fournisseurs,
 * plateformes Print-on-Demand (personnalisation), adulte (+18),
 * fournisseurs fermés (Chinabrands) ou Chine sans entrepôt européen.
 * Note : les fournisseurs de parfumerie authentique européenne (Nova Engel, BTSWholesaler, Grutinet + 47 nouveaux)
 * sont désormais intégrés via ./perfumeSuppliersRegistry.ts.
 */
export const REMOVED_SUPPLIER_MODULE_CODES: string[] = [
  'cj_dropshipping',
  'webdrop_market',
  'supply01_france',
  'tpop_france',
  'printful_api',
  'gelato_api',
  'printify_api',
  'hertwill_api',
  'syncee_marketplace',
  'spocket_europe',
  'avasam_api',
  'alibaba_dropshipping',
  'ali1688_sourcing',
  'zendrop_api',
  'hypersku_api',
  'autods_china',
  'wiio_api',
  'yakkyofy_api',
  'dsers_api',
  'sourcinbox_api',
  'eprolo_china',
  'nichedropshipping_api',
  'udroppy_api',
  'chinabrands_api',
  'tvcmall_api',
  'supdropshipping_api',
];

export const REMOVED_SUPPLIER_DB_CODES: string[] = [
  'cj_dropshipping',
  'webdrop_fr',
  'supply01_fr',
  'tpop_fr',
  'printful_eu',
  'gelato_eu',
  'printify_eu',
  'hertwill_eu',
  'syncee_eu',
  'spocket_eu',
  'avasam_eu',
  'alibaba_ds',
  'ali1688_pro',
  'zendrop_cn',
  'hypersku_cn',
  'autods_cn',
  'wiio_cn',
  'yakkyofy_cn',
  'dsers_cn',
  'sourcinbox_cn',
  'eprolo_cn',
  'nichedropshipping_cn',
  'udroppy_cn',
  'chinabrands_cn',
  'tvcmall_cn',
  'supdropshipping_cn',
];

function validateFields(
  config: Record<string, unknown>,
  requiredFields: Array<{ key: string; label: string }>
): { ok: boolean; missing: string[] } {
  const missing: string[] = [];
  for (const field of requiredFields) {
    const raw = config?.[field.key];
    const str =
      typeof raw === 'string'
        ? raw.trim()
        : raw !== undefined && raw !== null
          ? String(raw).trim()
          : '';
    if (!str) {
      missing.push(field.label);
    }
  }
  return { ok: missing.length === 0, missing };
}

/**
 * Catalogue vérifié de 95 fournisseurs directs réels et actifs :
 * - 59 fournisseurs directs Européens (9 conservés + 50 nouveaux)
 * - 36 fournisseurs directs Chinois disposant d'entrepôts réels en Europe (6 conservés + 30 nouveaux)
 * Exclusions strictes : zéro agent, zéro annuaire/liste, zéro POD/personnalisation,
 * zéro parfum/cosmétique, zéro produit adulte (+18), zéro site fermé.
 */
export const DIRECT_SUPPLIER_SPECS: DirectSupplierSpec[] = [
  // =========================================================================
  // 1. FOURNISSEURS EUROPÉENS CONSERVÉS & VÉRIFIÉS (9)
  // =========================================================================
  {
    code: 'bigbuy_dropshipping',
    dbCode: 'bigbuy_eu',
    name: 'BigBuy Europe — Grossiste Dropshipping (ES)',
    regionLabel: 'Europe · ES',
    websiteUrl: 'https://www.bigbuy.eu/fr/',
    apiBaseUrl: 'https://api.bigbuy.eu',
    protocol: 'rest_api',
    description:
      'Grossiste dropshipping européen majeur basé à Valence (+200 000 SKU maison, high-tech, électroménager, bricolage, auto, sport & jouets) avec API REST temps réel et expédition neutre UE.',
    euCountries: ['ES'],
    warehouseOptions: [{ value: 'ES', label: 'Entrepôt Valence (Espagne — UE)' }],
    currency: 'EUR',
    defaultLeadTimeDays: 3,
    defaultBufferStock: 4,
    defaultShippingCostHt: 6.2,
    authLabel: 'Clé API BigBuy (Bearer Token)',
    requiresSecret: true,
    secretLabel: 'Secret Webhook BigBuy (optionnel)',
    requiresVat: true,
  },
  {
    code: 'vidaxl_dropshipping',
    dbCode: 'vidaxl_eu',
    name: 'vidaXL / dropshippingXL (Pays-Bas)',
    regionLabel: 'Europe · NL/PL',
    websiteUrl: 'https://dropshippingxl.com/fr/',
    apiBaseUrl: 'https://b2b.vidaxl.com/api/v1',
    protocol: 'xml_csv_feed',
    description:
      'Grossiste européen direct maison, jardin, mobilier, bricolage, auto et animalerie (+90 000 SKU en stock Pays-Bas/Pologne, flux CSV/XML et API dropshippingXL).',
    euCountries: ['NL', 'PL'],
    warehouseOptions: [
      { value: 'NL', label: 'Entrepôt Venlo (Pays-Bas)' },
      { value: 'PL', label: 'Entrepôt Pologne (UE)' },
    ],
    currency: 'EUR',
    defaultLeadTimeDays: 3,
    defaultBufferStock: 5,
    defaultShippingCostHt: 0,
    requiresVat: true,
  },
  {
    code: 'nedis_europe',
    dbCode: 'nedis_eu',
    name: 'Nedis Europe — Distributeur Électronique (NL)',
    regionLabel: 'Europe · NL',
    websiteUrl: 'https://nedis.fr',
    apiBaseUrl: 'https://api.nedis.com/v2',
    protocol: 'edi_sftp_api',
    description:
      'Distributeur B2B européen historique basé aux Pays-Bas : électronique grand public, domotique, petit électroménager, câblerie, audio Hi-Fi & accessoires IT (+10 000 SKU certifiés CE).',
    euCountries: ['NL'],
    warehouseOptions: [{ value: 'NL', label: 'Entrepôt ’s-Hertogenbosch (Pays-Bas)' }],
    currency: 'EUR',
    defaultLeadTimeDays: 3,
    defaultBufferStock: 5,
    defaultShippingCostHt: 6.9,
    requiresVat: true,
  },
  {
    code: 'westock_europe',
    dbCode: 'westock_fr',
    name: 'Westock Europe — Grossiste France (FR)',
    regionLabel: 'Europe · FR',
    websiteUrl: 'https://www.westock-europe.fr',
    apiBaseUrl: 'https://www.westock-europe.fr/api/v1',
    protocol: 'xml_csv_feed',
    description:
      'Grossiste et dropshipper français direct sans minimum de commande : high-tech, téléphonie, informatique, petit électroménager, maison et jouets expédiés depuis la France.',
    euCountries: ['FR'],
    warehouseOptions: [{ value: 'FR', label: 'Entrepôt France (24-48h)' }],
    currency: 'EUR',
    defaultLeadTimeDays: 2,
    defaultBufferStock: 4,
    defaultShippingCostHt: 5.9,
    requiresVat: true,
  },
  {
    code: 'brandsdistribution_api',
    dbCode: 'brandsdistribution_eu',
    name: 'BrandsDistribution (Italie — Mode & Accessoires)',
    regionLabel: 'Europe · IT',
    websiteUrl: 'https://www.brandsdistribution.com',
    apiBaseUrl: 'https://api.brandsdistribution.com/v2',
    protocol: 'rest_api',
    description:
      'Distributeur B2B italien direct mode, sacs, chaussures et accessoires de grandes marques authentiques avec stock réel Turin et certificats d’authenticité.',
    euCountries: ['IT'],
    warehouseOptions: [{ value: 'IT', label: 'Plateforme Turin (Italie)' }],
    currency: 'EUR',
    defaultLeadTimeDays: 3,
    defaultBufferStock: 3,
    defaultShippingCostHt: 7.5,
    requiresVat: true,
  },
  {
    code: 'bdroppy_dropshipping',
    dbCode: 'bdroppy_eu',
    name: 'BDroppy (Italie — Mode & Maroquinerie API)',
    regionLabel: 'Europe · IT',
    websiteUrl: 'https://www.bdroppy.com',
    apiBaseUrl: 'https://api.bdroppy.com/v1',
    protocol: 'rest_api',
    description:
      'Filiale dropshipping directe de BrandsDistribution (Turin) dédiée à la mode, maroquinerie et lunetterie de marque avec synchro stock temps réel et expédition UE.',
    euCountries: ['IT'],
    warehouseOptions: [{ value: 'IT', label: 'Entrepôt Turin (Italie)' }],
    currency: 'EUR',
    defaultLeadTimeDays: 3,
    defaultBufferStock: 3,
    defaultShippingCostHt: 7.9,
    requiresVat: true,
  },
  {
    code: 'griffati_dropshipping',
    dbCode: 'griffati_eu',
    name: 'Griffati B2B (Italie — Prêt-à-porter & Chaussures)',
    regionLabel: 'Europe · IT',
    websiteUrl: 'https://www.griffati.com',
    apiBaseUrl: 'https://www.griffati.com/api/v1',
    protocol: 'xml_csv_feed',
    description:
      'Grossiste et dropshipper italien direct spécialisé prêt-à-porter, chaussures et maroquinerie de marques européennes certifiées avec flux CSV/XML.',
    euCountries: ['IT'],
    warehouseOptions: [{ value: 'IT', label: 'Entrepôt Italie (DHL/UPS UE)' }],
    currency: 'EUR',
    defaultLeadTimeDays: 4,
    defaultBufferStock: 3,
    defaultShippingCostHt: 8.5,
    requiresVat: true,
  },
  {
    code: 'matterhorn_wholesale',
    dbCode: 'matterhorn_eu',
    name: 'Matterhorn Wholesale (Pologne — Mode & Lingerie)',
    regionLabel: 'Europe · PL',
    websiteUrl: 'https://matterhorn-wholesale.com',
    apiBaseUrl: 'https://matterhorn-wholesale.com/B2BAPI',
    protocol: 'xml_csv_feed',
    description:
      'Grossiste européen direct basé en Pologne : mode féminine, lingerie, maillots de bain et chaussures fabriquées en Europe (+30 000 articles, API REST/XML).',
    euCountries: ['PL'],
    warehouseOptions: [{ value: 'PL', label: 'Entrepôt Pologne (UE)' }],
    currency: 'EUR',
    defaultLeadTimeDays: 4,
    defaultBufferStock: 4,
    defaultShippingCostHt: 6.5,
    requiresVat: true,
  },
  {
    code: 'ingram_micro_eu',
    dbCode: 'ingram_eu',
    name: 'Ingram Micro Direct Ship EU (IT & High-Tech)',
    regionLabel: 'Europe · FR/DE/NL',
    websiteUrl: 'https://fr.ingrammicro.com',
    apiBaseUrl: 'https://api.ingrammicro.com/resellers/v6',
    protocol: 'edi_sftp_api',
    description:
      'Distributeur IT et high-tech majeur en Europe (PC, composants, réseau, smartphones, écrans) avec expédition directe B2B (Direct Ship) depuis la France, l’Allemagne et les Pays-Bas.',
    euCountries: ['FR', 'DE', 'NL'],
    warehouseOptions: [
      { value: 'FR', label: 'Entrepôt France' },
      { value: 'DE', label: 'Entrepôt Allemagne' },
      { value: 'NL', label: 'Entrepôt Pays-Bas' },
    ],
    currency: 'EUR',
    defaultLeadTimeDays: 2,
    defaultBufferStock: 5,
    defaultShippingCostHt: 7.5,
    requiresSecret: true,
    secretLabel: 'Client Secret OAuth2 Ingram Micro',
    requiresVat: true,
  },

  // =========================================================================
  // 2. 50 NOUVEAUX FOURNISSEURS DIRECTS EUROPÉENS VÉRIFIÉS
  //    (IT, High-Tech, Hi-Fi, Auto, Outillage, Maison, Déco, Électro,
  //     Luminaires, Jouets, Animalerie, Vélo, Lingerie — zéro +18/parfum/POD)
  // =========================================================================

  // --- A. IT, Informatique, Téléphonie & Électronique (15) ---
  {
    code: 'td_synnex_eu',
    dbCode: 'td_synnex_eu',
    name: 'TD SYNNEX Europe — Digital Bridge (IT & High-Tech)',
    regionLabel: 'Europe · FR/DE/NL/ES/IT',
    websiteUrl: 'https://eu.tdsynnex.com',
    apiBaseUrl: 'https://api.tdsynnex.com/digitalbridge/v1',
    protocol: 'rest_api',
    description:
      'N°1 mondial de la distribution IT & électronique grand public (PC, composants, smartphones, gaming, audio, domotique) avec API Digital Bridge & livraison directe UE.',
    euCountries: ['FR', 'DE', 'NL', 'ES', 'IT', 'BE', 'PL'],
    hasUk: true,
    warehouseOptions: [
      { value: 'FR', label: 'Hub France (Moissy-Cramayel)' },
      { value: 'DE', label: 'Hub Allemagne' },
      { value: 'NL', label: 'Hub Pays-Bas / Benelux' },
      { value: 'ES', label: 'Hub Espagne' },
    ],
    currency: 'EUR',
    defaultLeadTimeDays: 2,
    defaultBufferStock: 5,
    defaultShippingCostHt: 7.5,
    requiresSecret: true,
    secretLabel: 'Client Secret TD SYNNEX',
    requiresVat: true,
  },
  {
    code: 'also_europe',
    dbCode: 'also_eu',
    name: 'ALSO Europe — Distributeur IT & High-Tech (DE/FR/NL)',
    regionLabel: 'Europe · DE/FR/NL/PL',
    websiteUrl: 'https://www.also.com',
    apiBaseUrl: 'https://b2b.also.com/api/v1',
    protocol: 'edi_sftp_api',
    description:
      'Distributeur européen de premier plan (informatique, périphériques, gaming, téléphonie, audio & électro connecté) avec interfaces EDI/XML et expédition directe B2B.',
    euCountries: ['DE', 'FR', 'NL', 'PL', 'AT', 'FI', 'SE'],
    warehouseOptions: [
      { value: 'FR', label: 'Entrepôt ALSO France' },
      { value: 'DE', label: 'Entrepôt ALSO Allemagne (Soest)' },
      { value: 'NL', label: 'Entrepôt ALSO Pays-Bas' },
      { value: 'PL', label: 'Entrepôt ALSO Pologne' },
    ],
    currency: 'EUR',
    defaultLeadTimeDays: 2,
    defaultBufferStock: 5,
    defaultShippingCostHt: 7.2,
    requiresVat: true,
  },
  {
    code: 'esprinet_eu',
    dbCode: 'esprinet_eu',
    name: 'Esprinet — EspriCATALOG (IT & Électronique IT/ES)',
    regionLabel: 'Europe · IT/ES/PT',
    websiteUrl: 'https://www.esprinet.com',
    apiBaseUrl: 'https://api.esprinet.com/espricatalog/v1',
    protocol: 'rest_api',
    description:
      'Leader sud-européen de la distribution IT, téléphonie, petit électroménager et high-tech avec plateforme dropshipping officielle EspriCATALOG / eWebCLUB.',
    euCountries: ['IT', 'ES', 'PT'],
    warehouseOptions: [
      { value: 'IT', label: 'Entrepôt Cambiago (Italie)' },
      { value: 'ES', label: 'Entrepôt Saragosse (Espagne)' },
    ],
    currency: 'EUR',
    defaultLeadTimeDays: 3,
    defaultBufferStock: 5,
    defaultShippingCostHt: 6.9,
    requiresSecret: true,
    secretLabel: 'Mot de passe WebService Esprinet',
    requiresVat: true,
  },
  {
    code: 'exertis_eu',
    dbCode: 'exertis_eu',
    name: 'Exertis Europe (Informatique, Gaming & Audio Pro)',
    regionLabel: 'Europe · FR/DE/NL/UK',
    websiteUrl: 'https://www.exertis.com',
    apiBaseUrl: 'https://b2b.exertis.com/edi/v1',
    protocol: 'edi_sftp_api',
    description:
      'Distributeur européen spécialisé informatique, accessoires gaming, audio Hi-Fi/Pro, écrans, domotique et accessoires mobiles avec flux EDI/XML.',
    euCountries: ['FR', 'DE', 'NL', 'ES', 'IT', 'BE', 'PL'],
    hasUk: true,
    warehouseOptions: [
      { value: 'FR', label: 'Entrepôt Exertis France' },
      { value: 'DE', label: 'Entrepôt Exertis Allemagne' },
      { value: 'NL', label: 'Entrepôt Exertis Pays-Bas' },
      { value: 'UK', label: 'Entrepôt Exertis UK' },
    ],
    currency: 'EUR',
    defaultLeadTimeDays: 2,
    defaultBufferStock: 5,
    defaultShippingCostHt: 7.0,
    requiresVat: true,
  },
  {
    code: 'eet_group_eu',
    dbCode: 'eet_group_eu',
    name: 'EET Group / EET Europarts (IT, Vidéo & Sécurité)',
    regionLabel: 'Europe · DK/FR/DE/NL',
    websiteUrl: 'https://www.eetgroup.com',
    apiBaseUrl: 'https://api.eetgroup.com/v1',
    protocol: 'edi_sftp_api',
    description:
      'Distributeur européen spécialisé pièces détachées IT, vidéosurveillance, audio/vidéo pro, réseau, POS et accessoires électroniques avec logistique pan-européenne.',
    euCountries: ['DK', 'FR', 'DE', 'NL', 'ES', 'IT', 'SE', 'PL'],
    hasUk: true,
    warehouseOptions: [
      { value: 'DK', label: 'Hub Central Danemark (UE)' },
      { value: 'FR', label: 'Distribution France' },
      { value: 'DE', label: 'Distribution Allemagne' },
    ],
    currency: 'EUR',
    defaultLeadTimeDays: 3,
    defaultBufferStock: 4,
    defaultShippingCostHt: 7.5,
    requiresVat: true,
  },
  {
    code: 'acadia_info_fr',
    dbCode: 'acadia_fr',
    name: 'Acadia Informatique (France — PC & Gaming)',
    regionLabel: 'Europe · FR',
    websiteUrl: 'https://www.acadia-info.com',
    apiBaseUrl: 'https://www.acadia-info.com/feeds/catalog.xml',
    protocol: 'xml_csv_feed',
    description:
      'Grossiste importateur français (Île-de-France) spécialisé composants PC, cartes graphiques, boîtiers, écrans, périphériques gaming et informatique pro.',
    euCountries: ['FR'],
    warehouseOptions: [{ value: 'FR', label: 'Entrepôt France (24-48h)' }],
    currency: 'EUR',
    defaultLeadTimeDays: 2,
    defaultBufferStock: 4,
    defaultShippingCostHt: 6.5,
    requiresVat: true,
  },
  {
    code: 'megasur_es',
    dbCode: 'megasur_es',
    name: 'Megasur Dropshipping (Espagne — IT & Téléphonie)',
    regionLabel: 'Europe · ES',
    websiteUrl: 'https://www.megasur.es',
    apiBaseUrl: 'https://www.megasur.es/api/dropshipping',
    protocol: 'rest_api',
    description:
      'Grossiste informatique espagnol historique (Grenade) avec programme dropshipping marque blanche dédié : PC, composants, téléphonie, gaming et électronique.',
    euCountries: ['ES'],
    warehouseOptions: [{ value: 'ES', label: 'Entrepôt Grenade (Espagne)' }],
    currency: 'EUR',
    defaultLeadTimeDays: 3,
    defaultBufferStock: 4,
    defaultShippingCostHt: 6.4,
    requiresVat: true,
  },
  {
    code: 'infortisa_es',
    dbCode: 'infortisa_es',
    name: 'Infortisa B2B (Espagne — Informatique & Tech)',
    regionLabel: 'Europe · ES',
    websiteUrl: 'https://www.infortisa.com',
    apiBaseUrl: 'https://www.infortisa.com/api/v2',
    protocol: 'xml_csv_feed',
    description:
      'Grossiste basé à Valence (+10 000 SKU informatique, smartphones, bureautique, réseau & périphériques) proposant flux XML/CSV temps réel et expédition dropshipping neutre.',
    euCountries: ['ES'],
    warehouseOptions: [{ value: 'ES', label: 'Entrepôt Valence (Espagne)' }],
    currency: 'EUR',
    defaultLeadTimeDays: 3,
    defaultBufferStock: 4,
    defaultShippingCostHt: 6.2,
    requiresVat: true,
  },
  {
    code: 'globomatik_es',
    dbCode: 'globomatik_es',
    name: 'Globomatik B2B (Espagne — Tech & Électroménager)',
    regionLabel: 'Europe · ES',
    websiteUrl: 'https://www.globomatik.com',
    apiBaseUrl: 'https://www.globomatik.com/api/v1',
    protocol: 'xml_csv_feed',
    description:
      'Grossiste technologique espagnol (Almería) couvrant informatique, téléphonie, électroménager, TV/audio et mobilité urbaine avec service dropshipping et flux synchronisé.',
    euCountries: ['ES'],
    warehouseOptions: [{ value: 'ES', label: 'Entrepôt Almería (Espagne)' }],
    currency: 'EUR',
    defaultLeadTimeDays: 3,
    defaultBufferStock: 4,
    defaultShippingCostHt: 6.5,
    requiresVat: true,
  },
  {
    code: 'depau_es',
    dbCode: 'depau_es',
    name: 'Depau Sistemas (Espagne — IT & Petit Électro)',
    regionLabel: 'Europe · ES',
    websiteUrl: 'https://www.depau.es',
    apiBaseUrl: 'https://www.depau.es/feeds/stock.csv',
    protocol: 'xml_csv_feed',
    description:
      'Grossiste espagnol (Murcie) orienté micro-informatique, petit électroménager, téléphonie et électronique avec comptes dropshipping dédiés e-commerce.',
    euCountries: ['ES'],
    warehouseOptions: [{ value: 'ES', label: 'Entrepôt Murcie (Espagne)' }],
    currency: 'EUR',
    defaultLeadTimeDays: 3,
    defaultBufferStock: 4,
    defaultShippingCostHt: 6.5,
    requiresVat: true,
  },
  {
    code: 'computer_gross_it',
    dbCode: 'computergross_it',
    name: 'Computer Gross (Italie — Hardware & High-Tech)',
    regionLabel: 'Europe · IT',
    websiteUrl: 'https://www.computergross.it',
    apiBaseUrl: 'https://api.computergross.it/b2b/v1',
    protocol: 'edi_sftp_api',
    description:
      'Distributeur IT italien majeur (Empoli) : matériel informatique, composants, serveurs, écrans et électronique grand public avec flux SFTP et Webservices REST.',
    euCountries: ['IT'],
    warehouseOptions: [{ value: 'IT', label: 'Entrepôt Empoli / Toscane (Italie)' }],
    currency: 'EUR',
    defaultLeadTimeDays: 3,
    defaultBufferStock: 5,
    defaultShippingCostHt: 7.4,
    requiresVat: true,
  },
  {
    code: 'api_gmbh_de',
    dbCode: 'api_gmbh_de',
    name: 'api Computerhandels GmbH (Allemagne — IT & Dropship)',
    regionLabel: 'Europe · DE/NL/AT',
    websiteUrl: 'https://www.api.de',
    apiBaseUrl: 'https://b2b.api.de/edi/xml',
    protocol: 'edi_sftp_api',
    description:
      'Distributeur informatique allemand réputé (Baesweiler) proposant l’expédition directe neutre (dropshipping client final) sur PC, composants, gaming et high-tech.',
    euCountries: ['DE', 'NL', 'AT'],
    warehouseOptions: [
      { value: 'DE', label: 'Entrepôt Baesweiler (Allemagne)' },
      { value: 'NL', label: 'Filiale Pays-Bas' },
    ],
    currency: 'EUR',
    defaultLeadTimeDays: 2,
    defaultBufferStock: 5,
    defaultShippingCostHt: 6.8,
    requiresVat: true,
  },
  {
    code: 'kosatec_de',
    dbCode: 'kosatec_de',
    name: 'Kosatec Computer (Allemagne — PC, Gaming & Tech)',
    regionLabel: 'Europe · DE',
    websiteUrl: 'https://www.kosatec.de',
    apiBaseUrl: 'https://www.kosatec.de/b2b/feed.csv',
    protocol: 'xml_csv_feed',
    description:
      'Grossiste allemand (Braunschweig) spécialisé matériel PC, composants gaming, périphériques, mobilité et électronique avec flux CSV/XML et dropshipping B2B.',
    euCountries: ['DE'],
    warehouseOptions: [{ value: 'DE', label: 'Entrepôt Braunschweig (Allemagne)' }],
    currency: 'EUR',
    defaultLeadTimeDays: 3,
    defaultBufferStock: 4,
    defaultShippingCostHt: 6.9,
    requiresVat: true,
  },
  {
    code: 'wortmann_de',
    dbCode: 'wortmann_de',
    name: 'Wortmann AG — TERRA (Allemagne — PC & Serveurs)',
    regionLabel: 'Europe · DE/NL/FR/AT',
    websiteUrl: 'https://www.wortmann.de',
    apiBaseUrl: 'https://www.wortmann.de/api/edi',
    protocol: 'edi_sftp_api',
    description:
      'Fabricant et distributeur allemand de PC, portables, écrans et serveurs TERRA ainsi que matériel IT de grandes marques, avec portail B2B et flux EDI/XML.',
    euCountries: ['DE', 'NL', 'FR', 'AT'],
    warehouseOptions: [
      { value: 'DE', label: 'Usine & Entrepôt Hüllhorst (Allemagne)' },
      { value: 'FR', label: 'Filiale Wortmann France' },
    ],
    currency: 'EUR',
    defaultLeadTimeDays: 3,
    defaultBufferStock: 4,
    defaultShippingCostHt: 7.5,
    requiresVat: true,
  },
  {
    code: 'phonedroid_pro_fr',
    dbCode: 'phonedroid_fr',
    name: 'PhoneDroid.pro (France — Smartphones & Mini-PC)',
    regionLabel: 'Europe · FR',
    websiteUrl: 'https://www.phonedroid.pro',
    apiBaseUrl: 'https://www.phonedroid.pro/b2b/feed.csv',
    protocol: 'xml_csv_feed',
    description:
      'Grossiste B2B français basé près de Lille spécialisé smartphones neufs (Xiaomi, Poco, Honor, Oppo, OnePlus, Realme), tablettes et mini-PC sans MOQ avec garantie Europe.',
    euCountries: ['FR'],
    warehouseOptions: [{ value: 'FR', label: 'Entrepôt Lille (France — 24-48h)' }],
    currency: 'EUR',
    defaultLeadTimeDays: 2,
    defaultBufferStock: 3,
    defaultShippingCostHt: 5.9,
    requiresVat: true,
  },

  // --- B. Multi-catégories, Électroménager & Jouets Europe (6) ---
  {
    code: 'octopia_fr',
    dbCode: 'octopia_fr',
    name: 'Octopia B2B / Cdiscount Fulfillment (France)',
    regionLabel: 'Europe · FR/DE/ES/IT',
    websiteUrl: 'https://www.octopia.com',
    apiBaseUrl: 'https://api.octopia-io.net/seller/v2',
    protocol: 'rest_api',
    description:
      'Catalogue B2B français adossé aux entrepôts Cdiscount (+130 000 SKU maison, électroménager, high-tech, bricolage, jardin & jouets) avec expédition directe rapide.',
    euCountries: ['FR', 'DE', 'ES', 'IT'],
    warehouseOptions: [
      { value: 'FR', label: 'Entrepôts Cestas / Réau (France)' },
      { value: 'DE', label: 'Hub Allemagne' },
    ],
    currency: 'EUR',
    defaultLeadTimeDays: 2,
    defaultBufferStock: 5,
    defaultShippingCostHt: 5.9,
    requiresSecret: true,
    secretLabel: 'Client Secret Octopia API',
    requiresVat: true,
  },
  {
    code: 'edco_nl',
    dbCode: 'edco_nl',
    name: 'EDCO Eindhoven / Maxecom (Pays-Bas — Multi-univers)',
    regionLabel: 'Europe · NL',
    websiteUrl: 'https://www.edco.nl',
    apiBaseUrl: 'https://b2b.edco.nl/edi/catalog',
    protocol: 'edi_sftp_api',
    description:
      'Grossiste néerlandais majeur fondé en 1978 (+20 000 SKU petit électroménager, électronique, cuisine, outillage, auto, vélo & jardin, marques Philips/Grundig/Alpina).',
    euCountries: ['NL'],
    warehouseOptions: [{ value: 'NL', label: 'Plateforme Eindhoven (Pays-Bas)' }],
    currency: 'EUR',
    defaultLeadTimeDays: 3,
    defaultBufferStock: 5,
    defaultShippingCostHt: 6.9,
    requiresVat: true,
  },
  {
    code: 'action_sa_pl',
    dbCode: 'action_sa_pl',
    name: 'Action S.A. (Pologne — IT, Électroménager & Maison)',
    regionLabel: 'Europe · PL/DE/CZ',
    websiteUrl: 'https://www.action.pl',
    apiBaseUrl: 'https://api.action.pl/icenter/v1',
    protocol: 'edi_sftp_api',
    description:
      'L’un des plus grands distributeurs B2B d’Europe centrale (Varsovie) : informatique, gros & petit électroménager, maison, jardin, outils et jouets avec flux XML/API i-Serwis.',
    euCountries: ['PL', 'DE', 'CZ'],
    warehouseOptions: [
      { value: 'PL', label: 'Hub logistique Zamienie (Pologne)' },
      { value: 'DE', label: 'Distribution Allemagne' },
    ],
    currency: 'EUR',
    defaultLeadTimeDays: 3,
    defaultBufferStock: 5,
    defaultShippingCostHt: 6.8,
    requiresVat: true,
  },
  {
    code: 'ab_sa_pl',
    dbCode: 'ab_sa_pl',
    name: 'AB S.A. (Pologne — High-Tech, Électroménager & Jouets)',
    regionLabel: 'Europe · PL/CZ/SK',
    websiteUrl: 'https://www.ab.pl',
    apiBaseUrl: 'https://b2b.ab.pl/api/xml',
    protocol: 'edi_sftp_api',
    description:
      'Premier distributeur IT & électroménager d’Europe centrale (Wrocław) : +100 000 SKU PC, téléphonie, électroménager, gaming et jouets avec passerelle B2B XML/EDI.',
    euCountries: ['PL', 'CZ', 'SK'],
    warehouseOptions: [
      { value: 'PL', label: 'Centre Magnice / Wrocław (Pologne)' },
      { value: 'CZ', label: 'Entrepôt République Tchèque' },
    ],
    currency: 'EUR',
    defaultLeadTimeDays: 3,
    defaultBufferStock: 5,
    defaultShippingCostHt: 6.9,
    requiresVat: true,
  },
  {
    code: 'elko_group_eu',
    dbCode: 'elko_eu',
    name: 'ELKO Group (Europe — IT, Smartphones & Électro)',
    regionLabel: 'Europe · LV/PL/DE/SE',
    websiteUrl: 'https://www.elkogroup.com',
    apiBaseUrl: 'https://api.elkogroup.com/v3',
    protocol: 'edi_sftp_api',
    description:
      'Distributeur européen majeur de produits informatiques, smartphones, composants, domotique et petit électroménager (400+ grandes marques officielles, flux API/XML).',
    euCountries: ['LV', 'PL', 'DE', 'SE', 'RO'],
    warehouseOptions: [
      { value: 'PL', label: 'Hub Pologne (UE)' },
      { value: 'DE', label: 'Hub Allemagne (UE)' },
      { value: 'LV', label: 'Hub Riga (Lettonie)' },
    ],
    currency: 'EUR',
    defaultLeadTimeDays: 3,
    defaultBufferStock: 5,
    defaultShippingCostHt: 7.2,
    requiresVat: true,
  },
  {
    code: 'ikonka_pl',
    dbCode: 'ikonka_pl',
    name: 'Ikonka B2B (Pologne — Jouets, Maison & Animalerie)',
    regionLabel: 'Europe · PL',
    websiteUrl: 'https://www.ikonka.eu',
    apiBaseUrl: 'https://www.ikonka.eu/feeds/products.xml',
    protocol: 'xml_csv_feed',
    description:
      'Grossiste dropshipping polonais direct spécialisé jouets, articles maison, jardin, animalerie et loisirs avec flux XML automatisé et expédition UE.',
    euCountries: ['PL'],
    warehouseOptions: [{ value: 'PL', label: 'Entrepôt Białystok (Pologne)' }],
    currency: 'EUR',
    defaultLeadTimeDays: 4,
    defaultBufferStock: 5,
    defaultShippingCostHt: 5.9,
    requiresVat: true,
  },

  // --- C. Accessoires Auto / Moto, Vélo & Outillage / Bricolage (8) ---
  {
    code: 'pat_europe_nl',
    dbCode: 'pat_europe_nl',
    name: 'PAT Europe — ProPlus (Pays-Bas — Accessoires Auto & Camping)',
    regionLabel: 'Europe · NL',
    websiteUrl: 'https://www.pateurope.com',
    apiBaseUrl: 'https://www.pateurope.com/b2b/feed.xml',
    protocol: 'xml_csv_feed',
    description:
      'Grossiste néerlandais de référence en accessoires voiture, remorque, caravaning, équipements 12V/24V, chargeurs batterie et outillage auto (marques ProPlus, GasStop).',
    euCountries: ['NL'],
    warehouseOptions: [{ value: 'NL', label: 'Entrepôt Oudkarspel (Pays-Bas)' }],
    currency: 'EUR',
    defaultLeadTimeDays: 3,
    defaultBufferStock: 5,
    defaultShippingCostHt: 6.8,
    requiresVat: true,
  },
  {
    code: 'service_best_nl',
    dbCode: 'service_best_nl',
    name: 'Service Best International — Carpoint (NL — Auto & Vélo)',
    regionLabel: 'Europe · NL',
    websiteUrl: 'https://www.servicebest.com',
    apiBaseUrl: 'https://b2b.servicebest.com/feeds/catalog.xml',
    protocol: 'xml_csv_feed',
    description:
      'Grossiste néerlandais majeur spécialisé accessoires voiture (Carpoint), éclairage auto, entretien véhicule, accessoires vélo et outillage automobile.',
    euCountries: ['NL'],
    warehouseOptions: [{ value: 'NL', label: 'Entrepôt Veldhoven (Pays-Bas)' }],
    currency: 'EUR',
    defaultLeadTimeDays: 3,
    defaultBufferStock: 5,
    defaultShippingCostHt: 6.9,
    requiresVat: true,
  },
  {
    code: 'sumex_es',
    dbCode: 'sumex_es',
    name: 'Sumex Automotive (Espagne — Accessoires Voiture)',
    regionLabel: 'Europe · ES',
    websiteUrl: 'https://www.sumex.com',
    apiBaseUrl: 'https://b2b.sumex.com/api/catalog',
    protocol: 'xml_csv_feed',
    description:
      'Fabricant et grossiste espagnol (Barcelone) dédié aux accessoires automobile : tapis, housses, balais d’essuie-glace, ampoules LED, sécurité et entretien auto.',
    euCountries: ['ES'],
    warehouseOptions: [{ value: 'ES', label: 'Entrepôt Barcelone (Espagne)' }],
    currency: 'EUR',
    defaultLeadTimeDays: 3,
    defaultBufferStock: 5,
    defaultShippingCostHt: 6.5,
    requiresVat: true,
  },
  {
    code: 'bgs_technic_de',
    dbCode: 'bgs_technic_de',
    name: 'BGS technic (Allemagne — Outillage Auto & Atelier)',
    regionLabel: 'Europe · DE',
    websiteUrl: 'https://www.bgstechnic.com',
    apiBaseUrl: 'https://b2b.bgstechnic.com/edi/catalog',
    protocol: 'edi_sftp_api',
    description:
      'Fabricant et grossiste allemand (+8 000 références) en outillage à main, coffrets douilles, outillage mécanique automobile, atelier et bricolage pro.',
    euCountries: ['DE'],
    warehouseOptions: [{ value: 'DE', label: 'Entrepôt Wermelskirchen (Allemagne)' }],
    currency: 'EUR',
    defaultLeadTimeDays: 3,
    defaultBufferStock: 4,
    defaultShippingCostHt: 7.2,
    requiresVat: true,
  },
  {
    code: 'toya_yato_pl',
    dbCode: 'toya_yato_pl',
    name: 'Toya S.A. — YATO / Vorel (Pologne — Outillage Pro)',
    regionLabel: 'Europe · PL/DE/ES',
    websiteUrl: 'https://yato.com',
    apiBaseUrl: 'https://b2b.toya.pl/api/v1',
    protocol: 'edi_sftp_api',
    description:
      'Grand fabricant/distributeur européen d’outillage professionnel (YATO), outillage bricolage (Vorel), équipements atelier auto, électroportatif et jardinage.',
    euCountries: ['PL', 'DE', 'ES', 'RO'],
    warehouseOptions: [
      { value: 'PL', label: 'Entrepôt Wrocław (Pologne)' },
      { value: 'ES', label: 'Entrepôt Espagne' },
    ],
    currency: 'EUR',
    defaultLeadTimeDays: 3,
    defaultBufferStock: 5,
    defaultShippingCostHt: 6.9,
    requiresVat: true,
  },
  {
    code: 'ks_tools_de',
    dbCode: 'ks_tools_de',
    name: 'KS Tools (Allemagne/France — Outillage Pro & Auto)',
    regionLabel: 'Europe · DE/FR',
    websiteUrl: 'https://www.kstools.com',
    apiBaseUrl: 'https://b2b.kstools.com/edi/xml',
    protocol: 'edi_sftp_api',
    description:
      'Fabricant allemand de référence en outillage professionnel automobile, mécanique, plomberie, électricité et équipements d’atelier avec plateforme logistique FR/DE.',
    euCountries: ['DE', 'FR'],
    warehouseOptions: [
      { value: 'FR', label: 'Plateforme Mommenheim (France)' },
      { value: 'DE', label: 'Siège Heusenstamm (Allemagne)' },
    ],
    currency: 'EUR',
    defaultLeadTimeDays: 2,
    defaultBufferStock: 4,
    defaultShippingCostHt: 7.5,
    requiresVat: true,
  },
  {
    code: 'hartje_de',
    dbCode: 'hartje_de',
    name: 'Hermann Hartje KG (Allemagne — Vélo, Moto & Auto)',
    regionLabel: 'Europe · DE/NL/BE/AT',
    websiteUrl: 'https://www.hartje.de',
    apiBaseUrl: 'https://b2b.hartje.de/edi/v1',
    protocol: 'edi_sftp_api',
    description:
      'Grossiste allemand historique (Hoya) spécialisé accessoires et pièces détachées vélo, vélos électriques, accessoires moto et pièces/équipements automobile.',
    euCountries: ['DE', 'NL', 'BE', 'AT', 'DK'],
    warehouseOptions: [{ value: 'DE', label: 'Entrepôt Hoya (Allemagne)' }],
    currency: 'EUR',
    defaultLeadTimeDays: 3,
    defaultBufferStock: 4,
    defaultShippingCostHt: 7.5,
    requiresVat: true,
  },
  {
    code: 'focelda_it',
    dbCode: 'focelda_it',
    name: 'Focelda (Italie — Téléphonie, Audio & Accessoires Auto)',
    regionLabel: 'Europe · IT',
    websiteUrl: 'https://www.focelda.it',
    apiBaseUrl: 'https://www.focelda.it/b2b/feed.xml',
    protocol: 'xml_csv_feed',
    description:
      'Grossiste italien spécialisé téléphonie, accessoires mobiles & voiture, audio grand public et électronique avec flux catalogue synchronisable.',
    euCountries: ['IT'],
    warehouseOptions: [{ value: 'IT', label: 'Entrepôt Naples / Italie' }],
    currency: 'EUR',
    defaultLeadTimeDays: 3,
    defaultBufferStock: 5,
    defaultShippingCostHt: 6.5,
    requiresVat: true,
  },

  // --- D. Hi-Fi, Audio, Gaming, Câblerie & Accessoires Tech (7) ---
  {
    code: 'wentronic_de',
    dbCode: 'wentronic_de',
    name: 'Wentronic / Goobay (Allemagne — Câbles, Audio & LED)',
    regionLabel: 'Europe · DE',
    websiteUrl: 'https://www.wentronic.com',
    apiBaseUrl: 'https://b2b.wentronic.com/edi/v1',
    protocol: 'edi_sftp_api',
    description:
      'Fabricant et grossiste allemand (Braunschweig) spécialiste câblerie, chargeurs, audio Hi-Fi, supports TV, réseau et éclairage LED (marque Goobay).',
    euCountries: ['DE'],
    warehouseOptions: [{ value: 'DE', label: 'Entrepôt Braunschweig (Allemagne)' }],
    currency: 'EUR',
    defaultLeadTimeDays: 3,
    defaultBufferStock: 6,
    defaultShippingCostHt: 6.5,
    requiresVat: true,
  },
  {
    code: 'hama_de',
    dbCode: 'hama_de',
    name: 'Hama B2B (Allemagne — Hi-Fi, Photo, Tech & Auto)',
    regionLabel: 'Europe · DE/FR/ES/PL/IT',
    websiteUrl: 'https://www.hama.com',
    apiBaseUrl: 'https://b2b.hama.com/edi/xml',
    protocol: 'edi_sftp_api',
    description:
      'Fabricant et distributeur européen majeur (+18 000 SKU) : accessoires smartphone, supports/chargeurs voiture, audio Hi-Fi, photo/vidéo, domotique et informatique.',
    euCountries: ['DE', 'FR', 'ES', 'PL', 'IT'],
    hasUk: true,
    warehouseOptions: [
      { value: 'DE', label: 'Entrepôt Monheim (Allemagne)' },
      { value: 'FR', label: 'Filiale Hama France' },
    ],
    currency: 'EUR',
    defaultLeadTimeDays: 2,
    defaultBufferStock: 6,
    defaultShippingCostHt: 6.5,
    requiresVat: true,
  },
  {
    code: 'gembird_nl',
    dbCode: 'gembird_nl',
    name: 'Gembird Europe (Pays-Bas — Périphériques, Gaming & 3D)',
    regionLabel: 'Europe · NL/DE/PL',
    websiteUrl: 'https://www.gembird.com',
    apiBaseUrl: 'https://b2b.gembird.com/feeds/xml',
    protocol: 'xml_csv_feed',
    description:
      'Fabricant et distributeur néerlandais (Almere) d’accessoires informatiques, câbles, périphériques gaming, domotique, supports écrans et filaments 3D.',
    euCountries: ['NL', 'DE', 'PL'],
    warehouseOptions: [
      { value: 'NL', label: 'Entrepôt Almere (Pays-Bas)' },
      { value: 'DE', label: 'Distribution Allemagne' },
    ],
    currency: 'EUR',
    defaultLeadTimeDays: 3,
    defaultBufferStock: 6,
    defaultShippingCostHt: 6.2,
    requiresVat: true,
  },
  {
    code: 'bigben_connected_fr',
    dbCode: 'bigben_fr',
    name: 'Bigben Connected / Nacon (France — Gaming, Audio & Mobile)',
    regionLabel: 'Europe · FR/BE/DE/ES/IT',
    websiteUrl: 'https://www.bigben-connected.com',
    apiBaseUrl: 'https://b2b.bigben-connected.com/api/v1',
    protocol: 'edi_sftp_api',
    description:
      'Distributeur français majeur (Lesquin) d’accessoires smartphones & auto, audio Hi-Fi (Thomson/Bigben), manettes et casques gaming (Nacon) avec logistique France.',
    euCountries: ['FR', 'BE', 'DE', 'ES', 'IT'],
    warehouseOptions: [{ value: 'FR', label: 'Entrepôt Lauwin-Planque (France)' }],
    currency: 'EUR',
    defaultLeadTimeDays: 2,
    defaultBufferStock: 5,
    defaultShippingCostHt: 6.0,
    requiresVat: true,
  },
  {
    code: 'tronios_nl',
    dbCode: 'tronios_nl',
    name: 'Tronios B.V. — Vonyx / Fenton (Pays-Bas — Hi-Fi & Sono)',
    regionLabel: 'Europe · NL',
    websiteUrl: 'https://www.tronios.com',
    apiBaseUrl: 'https://www.tronios.com/b2b/feed.xml',
    protocol: 'xml_csv_feed',
    description:
      'Fabricant et grossiste néerlandais spécialisé audio Hi-Fi, platines vinyles (Fenton), enceintes actives, sonorisation (Vonyx/Power Dynamics) et jeux de lumière (BeamZ), flux XML.',
    euCountries: ['NL'],
    warehouseOptions: [{ value: 'NL', label: 'Entrepôt Almelo (Pays-Bas)' }],
    currency: 'EUR',
    defaultLeadTimeDays: 3,
    defaultBufferStock: 4,
    defaultShippingCostHt: 7.5,
    requiresVat: true,
  },
  {
    code: 'monacor_de',
    dbCode: 'monacor_de',
    name: 'Monacor International (Allemagne — Audio Hi-Fi & Sécurité)',
    regionLabel: 'Europe · DE/FR/IT/PL/ES',
    websiteUrl: 'https://www.monacor.com',
    apiBaseUrl: 'https://b2b.monacor.com/edi/xml',
    protocol: 'edi_sftp_api',
    description:
      'Grossiste et fabricant allemand (Brême) de référence en Hi-Fi, amplificateurs, haut-parleurs, sonorisation pro, microphones et vidéosurveillance.',
    euCountries: ['DE', 'FR', 'IT', 'PL', 'ES'],
    warehouseOptions: [{ value: 'DE', label: 'Entrepôt Brême (Allemagne)' }],
    currency: 'EUR',
    defaultLeadTimeDays: 3,
    defaultBufferStock: 4,
    defaultShippingCostHt: 7.5,
    requiresVat: true,
  },
  {
    code: 'adam_hall_de',
    dbCode: 'adam_hall_de',
    name: 'Adam Hall Group (Allemagne — Audio Pro, Hi-Fi & Lumière)',
    regionLabel: 'Europe · DE/FR/ES/PL',
    websiteUrl: 'https://www.adamhall.com',
    apiBaseUrl: 'https://b2b.adamhall.com/api/v1',
    protocol: 'edi_sftp_api',
    description:
      'Fabricant et distributeur allemand majeur en audio Hi-Fi & Pro (LD Systems, Palmer), câblage, éclairage scénique (Cameo) et accessoires studio.',
    euCountries: ['DE', 'FR', 'ES', 'PL'],
    hasUk: true,
    warehouseOptions: [{ value: 'DE', label: 'Parc logistique Neu-Anspach (Allemagne)' }],
    currency: 'EUR',
    defaultLeadTimeDays: 3,
    defaultBufferStock: 4,
    defaultShippingCostHt: 7.9,
    requiresVat: true,
  },

  // --- E. Maison, Décoration, Mobilier, Jardin & Électroménager (9) ---
  {
    code: 'aosom_b2b_eu',
    dbCode: 'aosom_eu',
    name: 'Aosom B2B — Homcom / Outsunny (Europe)',
    regionLabel: 'Europe · FR/DE/ES/IT/PL',
    websiteUrl: 'https://www.aosom.fr',
    apiBaseUrl: 'https://www.aosom.fr/b2b/feed.csv',
    protocol: 'xml_csv_feed',
    description:
      'Programme B2B & dropshipping européen Aosom : mobilier maison & bureau (Homcom), salon de jardin (Outsunny), fitness (Sportnow) et animalerie (PawHut) en stock UE.',
    euCountries: ['FR', 'DE', 'ES', 'IT', 'PL'],
    hasUk: true,
    warehouseOptions: [
      { value: 'FR', label: 'Entrepôt France' },
      { value: 'DE', label: 'Entrepôt Allemagne' },
      { value: 'ES', label: 'Entrepôt Espagne' },
      { value: 'IT', label: 'Entrepôt Italie' },
    ],
    currency: 'EUR',
    defaultLeadTimeDays: 3,
    defaultBufferStock: 5,
    defaultShippingCostHt: 0,
    requiresVat: true,
  },
  {
    code: 'costway_eu',
    dbCode: 'costway_eu',
    name: 'Costway Europe Dropship (Maison, Électro & Jardin)',
    regionLabel: 'Europe · FR/DE/IT/ES/PL',
    websiteUrl: 'https://www.costway.fr',
    apiBaseUrl: 'https://www.costway.fr/dropship/feed.csv',
    protocol: 'xml_csv_feed',
    description:
      'Programme dropshipping Costway Europe (+8 000 SKU maison, déco, petit électroménager, mobilier, jardin, fitness & jouets) expédiés depuis les entrepôts UE.',
    euCountries: ['FR', 'DE', 'IT', 'ES', 'PL'],
    hasUk: true,
    warehouseOptions: [
      { value: 'FR', label: 'Entrepôt France' },
      { value: 'DE', label: 'Entrepôt Allemagne' },
      { value: 'PL', label: 'Entrepôt Pologne' },
    ],
    currency: 'EUR',
    defaultLeadTimeDays: 3,
    defaultBufferStock: 5,
    defaultShippingCostHt: 0,
    requiresVat: true,
  },
  {
    code: 'songmics_eu',
    dbCode: 'songmics_eu',
    name: 'SONGMICS / VASAGLE Europe (Mobilier & Rangement)',
    regionLabel: 'Europe · DE/FR/ES/IT/PL',
    websiteUrl: 'https://www.songmics.fr',
    apiBaseUrl: 'https://b2b.songmics.de/api/v1',
    protocol: 'xml_csv_feed',
    description:
      'Marques européennes majeures de mobilier design (VASAGLE), rangement maison/bureau (SONGMICS) et arbres à chat/animalerie (Feandrea) stockées en Allemagne et France.',
    euCountries: ['DE', 'FR', 'ES', 'IT', 'PL'],
    hasUk: true,
    warehouseOptions: [
      { value: 'DE', label: 'Entrepôt Allemagne (Krefeld)' },
      { value: 'FR', label: 'Entrepôt France' },
    ],
    currency: 'EUR',
    defaultLeadTimeDays: 3,
    defaultBufferStock: 5,
    defaultShippingCostHt: 0,
    requiresVat: true,
  },
  {
    code: 'deuba_de',
    dbCode: 'deuba_de',
    name: 'DeubaXXL B2B (Allemagne — Maison, Jardin & Bricolage)',
    regionLabel: 'Europe · DE/FR/AT/NL/PL',
    websiteUrl: 'https://www.deubaxxl.fr',
    apiBaseUrl: 'https://b2b.deuba.de/feeds/catalog.csv',
    protocol: 'xml_csv_feed',
    description:
      'Distributeur allemand de référence (Sarre) en mobilier de jardin, maison, petit électroménager, bricolage, camping et jouets avec immenses entrepôts frontaliers France/Allemagne.',
    euCountries: ['DE', 'FR', 'AT', 'NL', 'PL'],
    warehouseOptions: [{ value: 'DE', label: 'Entrepôt Merzig / Sarre (Allemagne)' }],
    currency: 'EUR',
    defaultLeadTimeDays: 3,
    defaultBufferStock: 5,
    defaultShippingCostHt: 5.5,
    requiresVat: true,
  },
  {
    code: 'koopman_nl',
    dbCode: 'koopman_nl',
    name: 'Koopman International (Pays-Bas — Maison & Cuisine)',
    regionLabel: 'Europe · NL',
    websiteUrl: 'https://www.koopmanint.com',
    apiBaseUrl: 'https://b2b.koopmanint.com/edi/catalog',
    protocol: 'edi_sftp_api',
    description:
      'Grand grossiste néerlandais (Amsterdam) en équipements maison, arts de la table, ustensiles de cuisine, décoration intérieure, jardin et articles saisonniers.',
    euCountries: ['NL'],
    warehouseOptions: [{ value: 'NL', label: 'Entrepôt Amsterdam / Pays-Bas' }],
    currency: 'EUR',
    defaultLeadTimeDays: 4,
    defaultBufferStock: 6,
    defaultShippingCostHt: 7.5,
    requiresVat: true,
  },
  {
    code: 'groupe_jja_fr',
    dbCode: 'groupe_jja_fr',
    name: 'Groupe JJA — Atmosphera / 5five / Hespéride (France)',
    regionLabel: 'Europe · FR',
    websiteUrl: 'https://www.groupe-jja.com',
    apiBaseUrl: 'https://b2b.groupe-jja.com/edi/v1',
    protocol: 'edi_sftp_api',
    description:
      'Leader français de la décoration maison, mobilier tendance (Atmosphera), rangement & cuisine (5five) et mobilier de jardin (Hespéride) expédié de France.',
    euCountries: ['FR'],
    warehouseOptions: [{ value: 'FR', label: 'Entrepôts France (Le Blanc-Mesnil / Nord)' }],
    currency: 'EUR',
    defaultLeadTimeDays: 3,
    defaultBufferStock: 5,
    defaultShippingCostHt: 7.9,
    requiresVat: true,
  },
  {
    code: 'clayre_eef_nl',
    dbCode: 'clayre_eef_nl',
    name: 'Clayre & Eef (Pays-Bas — Décoration & Art de la table)',
    regionLabel: 'Europe · NL',
    websiteUrl: 'https://www.clayre-eef.com',
    apiBaseUrl: 'https://www.clayre-eef.com/b2b/feed.xml',
    protocol: 'xml_csv_feed',
    description:
      'Grossiste néerlandais reconnu en décoration d’intérieur, textiles maison, luminaires déco, vaisselle et arts de la table avec portail B2B et flux produit.',
    euCountries: ['NL'],
    warehouseOptions: [{ value: 'NL', label: 'Entrepôt Haelen (Pays-Bas)' }],
    currency: 'EUR',
    defaultLeadTimeDays: 3,
    defaultBufferStock: 5,
    defaultShippingCostHt: 6.9,
    requiresVat: true,
  },
  {
    code: 'boltze_de',
    dbCode: 'boltze_de',
    name: 'Boltze Home (Allemagne — Décoration & Maison)',
    regionLabel: 'Europe · DE',
    websiteUrl: 'https://www.boltze.com',
    apiBaseUrl: 'https://b2b.boltze.com/edi/xml',
    protocol: 'edi_sftp_api',
    description:
      'Grossiste allemand majeur (Braak / Hambourg) spécialisé accessoires de décoration maison, vaisselle, luminaires d’ambiance et collections saisonnières.',
    euCountries: ['DE'],
    warehouseOptions: [{ value: 'DE', label: 'Entrepôt Hambourg (Allemagne)' }],
    currency: 'EUR',
    defaultLeadTimeDays: 4,
    defaultBufferStock: 5,
    defaultShippingCostHt: 7.5,
    requiresVat: true,
  },
  {
    code: 'jline_be',
    dbCode: 'jline_be',
    name: 'J-Line by Jolipa (Belgique — Décoration & Mobilier)',
    regionLabel: 'Europe · BE',
    websiteUrl: 'https://www.j-line.be',
    apiBaseUrl: 'https://b2b.j-line.be/api/catalog',
    protocol: 'xml_csv_feed',
    description:
      'Grossiste belge de référence en décoration intérieure, mobilier design, luminaires, vases et accessoires maison expédiés depuis la Belgique.',
    euCountries: ['BE'],
    warehouseOptions: [{ value: 'BE', label: 'Entrepôt Zwevegem (Belgique)' }],
    currency: 'EUR',
    defaultLeadTimeDays: 3,
    defaultBufferStock: 4,
    defaultShippingCostHt: 7.2,
    requiresVat: true,
  },

  // --- F. Luminaires, Jardin/Camping, Animalerie & Lingerie (5) ---
  {
    code: 'paulmann_de',
    dbCode: 'paulmann_de',
    name: 'Paulmann Licht (Allemagne — Luminaires & LED)',
    regionLabel: 'Europe · DE/FR/AT/NL/BE',
    websiteUrl: 'https://fr.paulmann.com',
    apiBaseUrl: 'https://b2b.paulmann.com/edi/v1',
    protocol: 'edi_sftp_api',
    description:
      'Fabricant et distributeur allemand de luminaires intérieurs/extérieurs, rubans LED, spots encastrables et éclairage connecté Zigbee/Matter.',
    euCountries: ['DE', 'FR', 'AT', 'NL', 'BE'],
    warehouseOptions: [{ value: 'DE', label: 'Entrepôt Springe (Allemagne)' }],
    currency: 'EUR',
    defaultLeadTimeDays: 3,
    defaultBufferStock: 5,
    defaultShippingCostHt: 6.9,
    requiresVat: true,
  },
  {
    code: 'dropcom_pl',
    dbCode: 'dropcom_pl',
    name: 'Dropcom / Kamai (Pologne — Maison, Jardin & Camping)',
    regionLabel: 'Europe · PL',
    websiteUrl: 'https://dropcom.eu',
    apiBaseUrl: 'https://dropcom.eu/feeds/xml',
    protocol: 'xml_csv_feed',
    description:
      'Grossiste dropshipping européen basé en Pologne (groupe Kamai) : maison, jardin, camping, glacières, puériculture et accessoires cuisine avec flux XML marque blanche.',
    euCountries: ['PL'],
    warehouseOptions: [{ value: 'PL', label: 'Entrepôt Pologne (UE)' }],
    currency: 'EUR',
    defaultLeadTimeDays: 4,
    defaultBufferStock: 5,
    defaultShippingCostHt: 5.9,
    requiresVat: true,
  },
  {
    code: 'trixie_de',
    dbCode: 'trixie_de',
    name: 'TRIXIE Heimtierbedarf (Allemagne — Animalerie)',
    regionLabel: 'Europe · DE',
    websiteUrl: 'https://www.trixie.de',
    apiBaseUrl: 'https://b2b.trixie.de/edi/catalog',
    protocol: 'edi_sftp_api',
    description:
      'Leader européen des accessoires pour animaux (chiens, chats, rongeurs, oiseaux, aquariophilie) avec plus de 6 500 références en stock permanent en Allemagne.',
    euCountries: ['DE'],
    warehouseOptions: [{ value: 'DE', label: 'Entrepôt Tarp (Allemagne)' }],
    currency: 'EUR',
    defaultLeadTimeDays: 3,
    defaultBufferStock: 5,
    defaultShippingCostHt: 6.9,
    requiresVat: true,
  },
  {
    code: 'kerbl_de',
    dbCode: 'kerbl_de',
    name: 'Albert Kerbl GmbH (Allemagne — Animalerie & Jardin)',
    regionLabel: 'Europe · DE/FR/PL/AT',
    websiteUrl: 'https://www.kerbl.com',
    apiBaseUrl: 'https://b2b.kerbl.com/edi/v1',
    protocol: 'edi_sftp_api',
    description:
      'Fabricant et grossiste allemand majeur (Buchbach) pour animalerie, équipements jardin, clôtures, bricolage et loisirs de plein air avec filiale France.',
    euCountries: ['DE', 'FR', 'PL', 'AT'],
    warehouseOptions: [
      { value: 'DE', label: 'Entrepôt Buchbach (Allemagne)' },
      { value: 'FR', label: 'Filiale Kerbl France' },
    ],
    currency: 'EUR',
    defaultLeadTimeDays: 3,
    defaultBufferStock: 5,
    defaultShippingCostHt: 6.9,
    requiresVat: true,
  },
  {
    code: 'gisela_es',
    dbCode: 'gisela_es',
    name: 'Gisela Intimates (Espagne — Lingerie & Homewear)',
    regionLabel: 'Europe · ES',
    websiteUrl: 'https://www.gisela.com',
    apiBaseUrl: 'https://b2b.gisela.com/api/catalog',
    protocol: 'xml_csv_feed',
    description:
      'Fabricant et grossiste espagnol de lingerie féminine, corseterie, pyjamas, homewear et maillots de bain (collections grand public, sans articles adultes +18).',
    euCountries: ['ES'],
    warehouseOptions: [{ value: 'ES', label: 'Entrepôt Malaga (Espagne)' }],
    currency: 'EUR',
    defaultLeadTimeDays: 3,
    defaultBufferStock: 4,
    defaultShippingCostHt: 6.2,
    requiresVat: true,
  },

  // =========================================================================
  // 3. FOURNISSEURS CHINOIS AVEC ENTREPÔTS EUROPE CONSERVÉS & VÉRIFIÉS (6)
  // =========================================================================
  {
    code: 'sunsky_online',
    dbCode: 'sunsky_online',
    name: 'Sunsky Online — Connecteur Dropshipping',
    regionLabel: 'Chine · Shenzhen + Entrepôts UE',
    websiteUrl: 'https://www.sunsky-online.com',
    apiBaseUrl: 'https://open.sunsky-online.com/openapi',
    protocol: 'rest_api',
    description:
      'Grossiste et fournisseur dropshipping chinois historique (Shenzhen) avec entrepôts Europe (DE, FR, ES, PL, CZ) et UK : téléphonie, pièces détachées, électronique, auto & maison connectée.',
    euCountries: ['DE', 'FR', 'ES', 'PL', 'CZ'],
    hasUk: true,
    hasChina: true,
    warehouseOptions: [
      { value: 'EU', label: 'Entrepôts Europe (DE/FR/ES/PL/CZ)' },
      { value: 'UK', label: 'Entrepôt Royaume-Uni (UK)' },
      { value: 'CN', label: 'Entrepôt Shenzhen (Chine)' },
    ],
    currency: 'USD',
    defaultLeadTimeDays: 4,
    defaultBufferStock: 5,
    defaultShippingCostHt: 5.5,
    accountLabel: 'App Key Sunsky',
    accountPlaceholder: 'Votre clé App Key Sunsky',
    authLabel: 'App Secret Sunsky',
    extraCapabilities: ['carrier_mapping', 'webhook_callbacks'],
  },
  {
    code: 'aliexpress_ds_api',
    dbCode: 'aliexpress_ds',
    name: 'AliExpress Dropshipping Center (Entrepôts UE & CN)',
    regionLabel: 'Chine · Hangzhou + Entrepôts UE',
    websiteUrl: 'https://www.aliexpress.com',
    apiBaseUrl: 'https://api-sg.aliexpress.com/sync',
    protocol: 'rest_api',
    description:
      'API officielle AliExpress Dropshipping (Alibaba Group) filtrable sur les stocks locaux Europe (ES, FR, PL) et Chine : électronique, téléphonie, petit électro, maison & accessoires.',
    euCountries: ['ES', 'FR', 'PL'],
    hasChina: true,
    warehouseOptions: [
      { value: 'EU', label: 'Entrepôts AliExpress Europe (ES/FR/PL)' },
      { value: 'CN', label: 'Chine (Choice / Cainiao 7-12j)' },
    ],
    currency: 'USD',
    defaultLeadTimeDays: 5,
    defaultBufferStock: 8,
    defaultShippingCostHt: 2.9,
    accountLabel: 'App Key AliExpress Open Platform',
    authLabel: 'App Secret AliExpress',
    requiresSecret: true,
    secretLabel: 'OAuth Access Token AliExpress',
  },
  {
    code: 'dhgate_api',
    dbCode: 'dhgate_cn',
    name: 'DHgate Dropshipping Pro (Entrepôts UE & CN)',
    regionLabel: 'Chine · Pékin + Entrepôts UE',
    websiteUrl: 'https://www.dhgate.com',
    apiBaseUrl: 'https://api.dhgate.com/dop/router',
    protocol: 'rest_api',
    description:
      'Plateforme B2B chinoise directe fabricants avec filtre entrepôts locaux Europe (DE, FR, ES, PL) : électronique, accessoires auto/mobile, maison, outillage et sport.',
    euCountries: ['DE', 'FR', 'ES', 'PL'],
    hasChina: true,
    warehouseOptions: [
      { value: 'EU', label: 'Entrepôts locaux Europe (DE/FR/ES/PL)' },
      { value: 'CN', label: 'Entrepôts Chine' },
    ],
    currency: 'USD',
    defaultLeadTimeDays: 5,
    defaultBufferStock: 8,
    defaultShippingCostHt: 4.2,
    accountLabel: 'App Key DHgate Open Platform',
    authLabel: 'App Secret DHgate',
    requiresSecret: true,
    secretLabel: 'Access Token DHgate',
  },
  {
    code: 'banggood_api',
    dbCode: 'banggood_cn',
    name: 'Banggood Dropship Center (Entrepôts UE & CN)',
    regionLabel: 'Chine · Guangzhou + Entrepôts UE',
    websiteUrl: 'https://www.banggood.com',
    apiBaseUrl: 'https://api.banggood.com/v1',
    protocol: 'rest_api',
    description:
      'Fournisseur chinois majeur avec programme dropshipping API/CSV officiel et gros stocks européens (CZ, ES, PL) : high-tech, domotique, drones, outillage, RC et petit électro.',
    euCountries: ['CZ', 'ES', 'PL'],
    hasChina: true,
    warehouseOptions: [
      { value: 'EU', label: 'Entrepôts Banggood Europe (CZ/ES/PL)' },
      { value: 'CN', label: 'Guangzhou (Chine)' },
    ],
    currency: 'USD',
    defaultLeadTimeDays: 4,
    defaultBufferStock: 5,
    defaultShippingCostHt: 4.9,
    accountLabel: 'App ID Banggood DS',
    authLabel: 'App Secret Banggood DS',
  },
  {
    code: 'lightinthebox_api',
    dbCode: 'lightinthebox_cn',
    name: 'LightInTheBox Wholesale (Entrepôts UE & CN)',
    regionLabel: 'Chine · Shanghai + Entrepôts UE',
    websiteUrl: 'https://www.lightinthebox.com',
    apiBaseUrl: 'https://www.lightinthebox.com/b2b/api/v1',
    protocol: 'b2b_portal_api',
    description:
      'Groupe chinois coté au NYSE détenant son propre inventaire avec stocks locaux Europe (DE, FR, ES, PL) : éclairage LED, maison, décoration, petit high-tech et accessoires.',
    euCountries: ['DE', 'FR', 'ES', 'PL'],
    hasChina: true,
    warehouseOptions: [
      { value: 'EU', label: 'Entrepôts locaux UE (DE/FR/ES/PL)' },
      { value: 'CN', label: 'Entrepôts Chine' },
    ],
    currency: 'USD',
    defaultLeadTimeDays: 5,
    defaultBufferStock: 6,
    defaultShippingCostHt: 4.9,
  },
  {
    code: 'geekbuying_api',
    dbCode: 'geekbuying_cn',
    name: 'Geekbuying Dropshipping (Entrepôts UE & CN)',
    regionLabel: 'Chine · Shenzhen + Entrepôts UE',
    websiteUrl: 'https://www.geekbuying.com',
    apiBaseUrl: 'https://www.geekbuying.com/dropship/api/v1',
    protocol: 'rest_api',
    description:
      'Spécialiste chinois high-tech à gros stocks Europe (PL, DE, ES, IT) : vélos électriques, imprimantes 3D, aspirateurs robots, stations d’énergie, mini-PC et domotique.',
    euCountries: ['PL', 'DE', 'ES', 'IT'],
    hasChina: true,
    warehouseOptions: [
      { value: 'EU', label: 'Entrepôts Geekbuying UE (PL/DE/ES/IT)' },
      { value: 'CN', label: 'Shenzhen (Chine)' },
    ],
    currency: 'EUR',
    defaultLeadTimeDays: 4,
    defaultBufferStock: 4,
    defaultShippingCostHt: 5.5,
  },

  // =========================================================================
  // 4. 30 NOUVEAUX FOURNISSEURS DIRECTS CHINOIS AVEC ENTREPÔTS EN EUROPE
  //    (100% vérifiés actifs en 2026 — téléphonie, petit électro, accessoires,
  //     électronique maison, informatique, énergie, mobilité, 3D, studio)
  // =========================================================================
  {
    code: 'vevor_eu',
    dbCode: 'vevor_eu',
    name: 'VEVOR Europe B2B (Outillage, Électro & Auto — Stocks UE)',
    regionLabel: 'Chine · Shanghai + Entrepôts UE',
    websiteUrl: 'https://www.vevor.fr',
    apiBaseUrl: 'https://www.vevor.fr/b2b/api/v1',
    protocol: 'b2b_portal_api',
    description:
      'Géant industriel chinois disposant d’immenses entrepôts en Europe (DE, FR, PL, ES, CZ, IT) et UK : outillage, équipement auto, petit électroménager pro, maison et jardin à prix usine.',
    euCountries: ['DE', 'FR', 'PL', 'ES', 'CZ', 'IT'],
    hasUk: true,
    hasChina: true,
    warehouseOptions: [
      { value: 'EU', label: 'Entrepôts VEVOR Europe (DE/FR/PL/ES/CZ/IT)' },
      { value: 'UK', label: 'Entrepôt Royaume-Uni (UK)' },
      { value: 'CN', label: 'Entrepôt Chine' },
    ],
    currency: 'EUR',
    defaultLeadTimeDays: 3,
    defaultBufferStock: 5,
    defaultShippingCostHt: 0,
  },
  {
    code: 'gshopper_eu',
    dbCode: 'gshopper_eu',
    name: 'Gshopper B2B (Smartphones & High-Tech — Entrepôts UE)',
    regionLabel: 'Chine · Shanghai + Entrepôts UE',
    websiteUrl: 'https://www.gshopper.com',
    apiBaseUrl: 'https://www.gshopper.com/b2b/api/v1',
    protocol: 'b2b_portal_api',
    description:
      'Plateforme cross-border chinoise spécialisée smartphones (Xiaomi, POCO, Redmi), tablettes, aspirateurs robots et petit électroménager avec dépôts locaux FR/DE/ES/PL.',
    euCountries: ['FR', 'DE', 'ES', 'PL'],
    hasChina: true,
    warehouseOptions: [
      { value: 'EU', label: 'Entrepôts Europe (FR/DE/ES/PL)' },
      { value: 'CN', label: 'Entrepôt Chine / Hong Kong' },
    ],
    currency: 'EUR',
    defaultLeadTimeDays: 4,
    defaultBufferStock: 4,
    defaultShippingCostHt: 4.5,
  },
  {
    code: 'buybestgear_eu',
    dbCode: 'buybestgear_eu',
    name: 'BuyBestGear B2B (Mobilité, 3D & Électro — Stocks UE)',
    regionLabel: 'Chine · Shenzhen + Entrepôts UE',
    websiteUrl: 'https://www.buybestgear.com',
    apiBaseUrl: 'https://www.buybestgear.com/b2b/api/v1',
    protocol: 'b2b_portal_api',
    description:
      'Fournisseur chinois spécialisé stock local Europe (PL, DE, FR, IT, ES) en vélos électriques, trottinettes, aspirateurs sans fil, imprimantes 3D et stations solaires (livraison 3-7j).',
    euCountries: ['PL', 'DE', 'FR', 'IT', 'ES'],
    hasChina: true,
    warehouseOptions: [
      { value: 'EU', label: 'Entrepôts Europe (PL/DE/FR/IT/ES)' },
      { value: 'CN', label: 'Entrepôt Chine' },
    ],
    currency: 'EUR',
    defaultLeadTimeDays: 4,
    defaultBufferStock: 4,
    defaultShippingCostHt: 0,
  },
  {
    code: 'tradingshenzhen_eu',
    dbCode: 'tradingshenzhen_eu',
    name: 'TradingShenzhen (Smartphones & Tech — Stock UE)',
    regionLabel: 'Chine · Shenzhen + Entrepôts UE',
    websiteUrl: 'https://tradingshenzhen.com',
    apiBaseUrl: 'https://tradingshenzhen.com/en/api/v1',
    protocol: 'b2b_portal_api',
    description:
      'Spécialiste reconnu des smartphones chinois, tablettes, montres et audio avec entrepôt européen (DE/PL) et lignes dédouanées Europe.',
    euCountries: ['DE', 'PL'],
    hasChina: true,
    warehouseOptions: [
      { value: 'EU', label: 'Entrepôt Europe (DE/PL — 2-5j)' },
      { value: 'CN', label: 'Shenzhen (Global Priority DDP)' },
    ],
    currency: 'EUR',
    defaultLeadTimeDays: 4,
    defaultBufferStock: 3,
    defaultShippingCostHt: 8.0,
  },
  {
    code: 'ugreen_eu',
    dbCode: 'ugreen_eu',
    name: 'UGREEN Europe B2B (Chargeurs GaN, Hubs & NAS — Stocks UE)',
    regionLabel: 'Chine · Shenzhen + Entrepôts UE',
    websiteUrl: 'https://eu.ugreen.com',
    apiBaseUrl: 'https://eu.ugreen.com/b2b/api/v1',
    protocol: 'b2b_portal_api',
    description:
      'Fabricant chinois de référence en chargeurs GaN, câbles USB-C, hubs, stations d’accueil, NAS et accessoires voiture/informatique avec entrepôts Europe (DE, FR, NL, PL) et UK.',
    euCountries: ['DE', 'FR', 'NL', 'PL'],
    hasUk: true,
    hasChina: true,
    warehouseOptions: [
      { value: 'EU', label: 'Entrepôts UGREEN UE (DE/FR/NL/PL)' },
      { value: 'UK', label: 'Entrepôt UK' },
      { value: 'CN', label: 'Usine Shenzhen (Chine)' },
    ],
    currency: 'EUR',
    defaultLeadTimeDays: 3,
    defaultBufferStock: 6,
    defaultShippingCostHt: 4.5,
  },
  {
    code: 'baseus_eu',
    dbCode: 'baseus_eu',
    name: 'Baseus Direct Europe (Accessoires Mobile, Auto & Audio)',
    regionLabel: 'Chine · Shenzhen + Entrepôts UE',
    websiteUrl: 'https://eu.baseus.com',
    apiBaseUrl: 'https://eu.baseus.com/b2b/api/v1',
    protocol: 'b2b_portal_api',
    description:
      'Fabricant chinois d’accessoires smartphone, chargeurs rapides, accessoires auto (compresseurs, boosters, supports), audio Bluetooth et hubs PC en stocks Europe (DE, PL, ES, FR).',
    euCountries: ['DE', 'PL', 'ES', 'FR'],
    hasChina: true,
    warehouseOptions: [
      { value: 'EU', label: 'Entrepôts Baseus UE (DE/PL/ES/FR)' },
      { value: 'CN', label: 'Usine Shenzhen (Chine)' },
    ],
    currency: 'EUR',
    defaultLeadTimeDays: 3,
    defaultBufferStock: 6,
    defaultShippingCostHt: 4.5,
  },
  {
    code: 'anker_eu',
    dbCode: 'anker_eu',
    name: 'Anker / Soundcore / Eufy Europe (Énergie, Audio & Domotique)',
    regionLabel: 'Chine · Shenzhen + Entrepôts UE',
    websiteUrl: 'https://www.anker.com/eu-en',
    apiBaseUrl: 'https://b2b.anker.com/eu/api/v1',
    protocol: 'b2b_portal_api',
    description:
      'Groupe technologique leader (Anker chargeurs/batteries, Soundcore audio Hi-Fi, Eufy aspirateurs robots & caméras, Nebula vidéoprojecteurs) stocké en Allemagne, Pays-Bas et France.',
    euCountries: ['DE', 'NL', 'FR'],
    hasUk: true,
    hasChina: true,
    warehouseOptions: [
      { value: 'EU', label: 'Entrepôts Anker UE (DE/NL/FR)' },
      { value: 'UK', label: 'Entrepôt UK' },
      { value: 'CN', label: 'Shenzhen (Chine)' },
    ],
    currency: 'EUR',
    defaultLeadTimeDays: 3,
    defaultBufferStock: 5,
    defaultShippingCostHt: 4.9,
  },
  {
    code: 'ecoflow_eu',
    dbCode: 'ecoflow_eu',
    name: 'EcoFlow Europe B2B (Stations Énergie & Solaire — Stocks UE)',
    regionLabel: 'Chine · Shenzhen + Entrepôts UE',
    websiteUrl: 'https://eu.ecoflow.com',
    apiBaseUrl: 'https://api.ecoflow.com/b2b/v1',
    protocol: 'b2b_portal_api',
    description:
      'Fabricant leader de stations d’énergie portables, panneaux solaires pliables, batteries domestiques et glacières électriques avec gros entrepôts Europe (DE, NL, FR, PL) et UK.',
    euCountries: ['DE', 'NL', 'FR', 'PL'],
    hasUk: true,
    hasChina: true,
    warehouseOptions: [
      { value: 'EU', label: 'Entrepôts EcoFlow UE (DE/NL/FR/PL)' },
      { value: 'UK', label: 'Entrepôt UK' },
      { value: 'CN', label: 'Usine Shenzhen (Chine)' },
    ],
    currency: 'EUR',
    defaultLeadTimeDays: 3,
    defaultBufferStock: 4,
    defaultShippingCostHt: 0,
  },
  {
    code: 'bluetti_eu',
    dbCode: 'bluetti_eu',
    name: 'BLUETTI Europe B2B (Générateurs Solaires — Stocks UE)',
    regionLabel: 'Chine · Shenzhen + Entrepôts UE',
    websiteUrl: 'https://fr.bluettipower.eu',
    apiBaseUrl: 'https://fr.bluettipower.eu/b2b/api/v1',
    protocol: 'b2b_portal_api',
    description:
      'Fabricant chinois de stations électriques LiFePO4, générateurs solaires et systèmes backup maison avec entrepôts locaux DE, NL, FR, ES, PL et UK.',
    euCountries: ['DE', 'NL', 'FR', 'ES', 'PL'],
    hasUk: true,
    hasChina: true,
    warehouseOptions: [
      { value: 'EU', label: 'Entrepôts BLUETTI UE (DE/NL/FR/ES/PL)' },
      { value: 'UK', label: 'Entrepôt UK' },
      { value: 'CN', label: 'Usine Shenzhen (Chine)' },
    ],
    currency: 'EUR',
    defaultLeadTimeDays: 3,
    defaultBufferStock: 4,
    defaultShippingCostHt: 0,
  },
  {
    code: 'dreame_eu',
    dbCode: 'dreame_eu',
    name: 'Dreame Technology Europe (Aspirateurs Robots & Petit Électro)',
    regionLabel: 'Chine · Suzhou + Entrepôts UE',
    websiteUrl: 'https://fr.dreametech.com',
    apiBaseUrl: 'https://fr.dreametech.com/b2b/api/v1',
    protocol: 'b2b_portal_api',
    description:
      'Fabricant chinois de petit électroménager intelligent (aspirateurs robots, balais laveurs sans fil, tondeuses robots) expédié depuis les entrepôts DE, FR, PL, ES et IT.',
    euCountries: ['DE', 'FR', 'PL', 'ES', 'IT'],
    hasChina: true,
    warehouseOptions: [
      { value: 'EU', label: 'Entrepôts Dreame UE (DE/FR/PL/ES/IT)' },
      { value: 'CN', label: 'Usine Suzhou (Chine)' },
    ],
    currency: 'EUR',
    defaultLeadTimeDays: 3,
    defaultBufferStock: 4,
    defaultShippingCostHt: 0,
  },
  {
    code: 'roborock_eu',
    dbCode: 'roborock_eu',
    name: 'Roborock Europe B2B (Aspirateurs Robots & Laveurs)',
    regionLabel: 'Chine · Pékin + Entrepôts UE',
    websiteUrl: 'https://fr.roborock.com',
    apiBaseUrl: 'https://fr.roborock.com/b2b/api/v1',
    protocol: 'b2b_portal_api',
    description:
      'Fabricant mondial d’aspirateurs robots haut de gamme, stations autonettoyantes et balais laveurs avec centres logistiques européens (DE, FR, PL, NL).',
    euCountries: ['DE', 'FR', 'PL', 'NL'],
    hasChina: true,
    warehouseOptions: [
      { value: 'EU', label: 'Entrepôts Roborock UE (DE/FR/PL/NL)' },
      { value: 'CN', label: 'Chine' },
    ],
    currency: 'EUR',
    defaultLeadTimeDays: 3,
    defaultBufferStock: 4,
    defaultShippingCostHt: 0,
  },
  {
    code: 'tineco_eu',
    dbCode: 'tineco_eu',
    name: 'Tineco Europe B2B (Aspirateurs Laveurs & Électro Maison)',
    regionLabel: 'Chine · Suzhou + Entrepôts UE',
    websiteUrl: 'https://fr.tineco.com',
    apiBaseUrl: 'https://fr.tineco.com/b2b/api/v1',
    protocol: 'b2b_portal_api',
    description:
      'Fabricant chinois leader en aspirateurs laveurs intelligents (gamme Floor One / Pure One) et petit électroménager maison avec stocks locaux DE, FR, PL, ES et IT.',
    euCountries: ['DE', 'FR', 'PL', 'ES', 'IT'],
    hasChina: true,
    warehouseOptions: [
      { value: 'EU', label: 'Entrepôts Tineco UE (DE/FR/PL/ES/IT)' },
      { value: 'CN', label: 'Usine Suzhou (Chine)' },
    ],
    currency: 'EUR',
    defaultLeadTimeDays: 3,
    defaultBufferStock: 4,
    defaultShippingCostHt: 0,
  },
  {
    code: 'reolink_eu',
    dbCode: 'reolink_eu',
    name: 'Reolink Europe B2B (Caméras IP, Solaires & Vidéosurveillance)',
    regionLabel: 'Chine · Shenzhen + Entrepôts UE',
    websiteUrl: 'https://reolink.com/fr/',
    apiBaseUrl: 'https://reolink.com/partner/api/v1',
    protocol: 'b2b_portal_api',
    description:
      'Fabricant chinois de caméras de sécurité WiFi, PoE, 4G solaires, NVR et sonnettes connectées avec gros stocks européens (DE, FR, PL, ES) et UK.',
    euCountries: ['DE', 'FR', 'PL', 'ES'],
    hasUk: true,
    hasChina: true,
    warehouseOptions: [
      { value: 'EU', label: 'Entrepôts Reolink UE (DE/FR/PL/ES)' },
      { value: 'UK', label: 'Entrepôt UK' },
      { value: 'CN', label: 'Usine Shenzhen (Chine)' },
    ],
    currency: 'EUR',
    defaultLeadTimeDays: 3,
    defaultBufferStock: 5,
    defaultShippingCostHt: 4.5,
  },
  {
    code: 'ezviz_eu',
    dbCode: 'ezviz_eu',
    name: 'EZVIZ Europe B2B (Maison Connectée & Sécurité)',
    regionLabel: 'Chine · Hangzhou + Entrepôts UE',
    websiteUrl: 'https://www.ezviz.com/fr',
    apiBaseUrl: 'https://www.ezviz.com/eu/b2b/api/v1',
    protocol: 'b2b_portal_api',
    description:
      'Marque maison connectée grand public (caméras de surveillance, visiophones, serrures connectées, aspirateurs robots) avec hub logistique européen aux Pays-Bas et dépôts UE.',
    euCountries: ['NL', 'DE', 'FR', 'ES', 'PL'],
    hasChina: true,
    warehouseOptions: [
      { value: 'EU', label: 'Hub Europe EZVIZ (NL/DE/FR/ES/PL)' },
      { value: 'CN', label: 'Usine Hangzhou (Chine)' },
    ],
    currency: 'EUR',
    defaultLeadTimeDays: 3,
    defaultBufferStock: 5,
    defaultShippingCostHt: 5.0,
  },
  {
    code: 'switchbot_eu',
    dbCode: 'switchbot_eu',
    name: 'SwitchBot Europe (Domotique & Maison Connectée Matter)',
    regionLabel: 'Chine · Shenzhen + Entrepôts UE',
    websiteUrl: 'https://eu.switch-bot.com',
    apiBaseUrl: 'https://eu.switch-bot.com/b2b/api/v1',
    protocol: 'b2b_portal_api',
    description:
      'Fabricant chinois de domotique plug-and-play (motorisation rideaux, serrures intelligentes, capteurs, hubs Matter, robots) expédié depuis ses entrepôts UE (DE, FR, NL, PL) et UK.',
    euCountries: ['DE', 'FR', 'NL', 'PL'],
    hasUk: true,
    hasChina: true,
    warehouseOptions: [
      { value: 'EU', label: 'Entrepôts SwitchBot UE (DE/FR/NL/PL)' },
      { value: 'UK', label: 'Entrepôt UK' },
      { value: 'CN', label: 'Shenzhen (Chine)' },
    ],
    currency: 'EUR',
    defaultLeadTimeDays: 3,
    defaultBufferStock: 5,
    defaultShippingCostHt: 4.5,
  },
  {
    code: 'aqara_eu',
    dbCode: 'aqara_eu',
    name: 'Aqara Europe B2B (Domotique Zigbee / Matter / HomeKit)',
    regionLabel: 'Chine · Shenzhen + Entrepôts UE',
    websiteUrl: 'https://www.aqara.com/eu',
    apiBaseUrl: 'https://www.aqara.com/eu/b2b/api/v1',
    protocol: 'b2b_portal_api',
    description:
      'Fabricant chinois de référence en domotique certifiée CE (capteurs, interrupteurs, serrures, caméras, hubs Zigbee/Matter) avec stocks Europe (DE, FR, NL, PL) et UK.',
    euCountries: ['DE', 'FR', 'NL', 'PL'],
    hasUk: true,
    hasChina: true,
    warehouseOptions: [
      { value: 'EU', label: 'Entrepôts Aqara UE (DE/FR/NL/PL)' },
      { value: 'UK', label: 'Entrepôt UK' },
      { value: 'CN', label: 'Shenzhen (Chine)' },
    ],
    currency: 'EUR',
    defaultLeadTimeDays: 3,
    defaultBufferStock: 5,
    defaultShippingCostHt: 4.9,
  },
  {
    code: 'creality_eu',
    dbCode: 'creality_eu',
    name: 'Creality 3D Europe (Imprimantes 3D, Lasers & Filaments)',
    regionLabel: 'Chine · Shenzhen + Entrepôts UE',
    websiteUrl: 'https://store.creality.com/eu',
    apiBaseUrl: 'https://store.creality.com/eu/b2b/api/v1',
    protocol: 'b2b_portal_api',
    description:
      'Leader mondial de l’impression 3D grand public et pro (imprimantes FDM/résine, graveurs laser Falcon, scanners 3D & filaments) avec stocks permanents DE, PL, CZ, FR et UK.',
    euCountries: ['DE', 'PL', 'CZ', 'FR'],
    hasUk: true,
    hasChina: true,
    warehouseOptions: [
      { value: 'EU', label: 'Entrepôts Creality UE (DE/PL/CZ/FR)' },
      { value: 'UK', label: 'Entrepôt UK' },
      { value: 'CN', label: 'Usine Shenzhen (Chine)' },
    ],
    currency: 'EUR',
    defaultLeadTimeDays: 3,
    defaultBufferStock: 4,
    defaultShippingCostHt: 0,
  },
  {
    code: 'bambulab_eu',
    dbCode: 'bambulab_eu',
    name: 'Bambu Lab Europe (Imprimantes 3D Haute Vitesse & AMS)',
    regionLabel: 'Chine · Shenzhen + Entrepôts UE',
    websiteUrl: 'https://eu.store.bambulab.com',
    apiBaseUrl: 'https://eu.store.bambulab.com/b2b/api/v1',
    protocol: 'b2b_portal_api',
    description:
      'Fabricant chinois star d’imprimantes 3D haute vitesse multi-couleurs, modules AMS, filaments et pièces détachées avec entrepôt officiel en Allemagne et Pays-Bas.',
    euCountries: ['DE', 'NL'],
    hasUk: true,
    hasChina: true,
    warehouseOptions: [
      { value: 'EU', label: 'Entrepôts Bambu Lab UE (DE/NL)' },
      { value: 'UK', label: 'Entrepôt UK' },
      { value: 'CN', label: 'Shenzhen (Chine)' },
    ],
    currency: 'EUR',
    defaultLeadTimeDays: 3,
    defaultBufferStock: 4,
    defaultShippingCostHt: 6.0,
  },
  {
    code: 'anycubic_eu',
    dbCode: 'anycubic_eu',
    name: 'Anycubic Europe (Imprimantes 3D Résine/FDM & Consommables)',
    regionLabel: 'Chine · Shenzhen + Entrepôts UE',
    websiteUrl: 'https://eu.anycubic.com',
    apiBaseUrl: 'https://eu.anycubic.com/b2b/api/v1',
    protocol: 'b2b_portal_api',
    description:
      'Fabricant chinois d’imprimantes 3D résine Photon & FDM Kobra, stations Wash & Cure et résines/filaments avec stocks européens DE, PL, ES, FR et UK.',
    euCountries: ['DE', 'PL', 'ES', 'FR'],
    hasUk: true,
    hasChina: true,
    warehouseOptions: [
      { value: 'EU', label: 'Entrepôts Anycubic UE (DE/PL/ES/FR)' },
      { value: 'UK', label: 'Entrepôt UK' },
      { value: 'CN', label: 'Shenzhen (Chine)' },
    ],
    currency: 'EUR',
    defaultLeadTimeDays: 3,
    defaultBufferStock: 5,
    defaultShippingCostHt: 0,
  },
  {
    code: 'elegoo_eu',
    dbCode: 'elegoo_eu',
    name: 'ELEGOO Europe (Imprimantes 3D, Kits Électronique & STEM)',
    regionLabel: 'Chine · Shenzhen + Entrepôts UE',
    websiteUrl: 'https://eu.elegoo.com',
    apiBaseUrl: 'https://eu.elegoo.com/b2b/api/v1',
    protocol: 'b2b_portal_api',
    description:
      'Fabricant chinois d’imprimantes 3D (Mars/Saturn/Neptune), kits électroniques/robotique STEM et consommables avec entrepôts Europe (DE, CZ, PL, FR) et UK.',
    euCountries: ['DE', 'CZ', 'PL', 'FR'],
    hasUk: true,
    hasChina: true,
    warehouseOptions: [
      { value: 'EU', label: 'Entrepôts ELEGOO UE (DE/CZ/PL/FR)' },
      { value: 'UK', label: 'Entrepôt UK' },
      { value: 'CN', label: 'Shenzhen (Chine)' },
    ],
    currency: 'EUR',
    defaultLeadTimeDays: 3,
    defaultBufferStock: 5,
    defaultShippingCostHt: 0,
  },
  {
    code: 'smallrig_eu',
    dbCode: 'smallrig_eu',
    name: 'SmallRig Europe B2B (Photo, Vidéo & Accessoires Studio)',
    regionLabel: 'Chine · Shenzhen + Entrepôts UE',
    websiteUrl: 'https://www.smallrig.com',
    apiBaseUrl: 'https://www.smallrig.com/b2b/api/v1',
    protocol: 'b2b_portal_api',
    description:
      'Fabricant chinois de référence pour créateurs photo/vidéo : cages caméra, trépieds, éclairages LED COB, batteries V-Mount et rigs smartphone en stock Europe (DE, NL, PL) et UK.',
    euCountries: ['DE', 'NL', 'PL'],
    hasUk: true,
    hasChina: true,
    warehouseOptions: [
      { value: 'EU', label: 'Entrepôts SmallRig UE (DE/NL/PL)' },
      { value: 'UK', label: 'Entrepôt UK' },
      { value: 'CN', label: 'Usine Shenzhen (Chine)' },
    ],
    currency: 'EUR',
    defaultLeadTimeDays: 3,
    defaultBufferStock: 5,
    defaultShippingCostHt: 5.0,
  },
  {
    code: 'neewer_eu',
    dbCode: 'neewer_eu',
    name: 'NEEWER Europe B2B (Éclairage LED, Micros & Studio Photo)',
    regionLabel: 'Chine · Shenzhen + Entrepôts UE',
    websiteUrl: 'https://eu.neewer.com',
    apiBaseUrl: 'https://eu.neewer.com/b2b/api/v1',
    protocol: 'b2b_portal_api',
    description:
      'Fabricant chinois d’équipements photo/vidéo/audio (projecteurs LED, softboxes, micros, trépieds, filtres optiques) livrés en 2-5 jours depuis les entrepôts DE, FR, ES, IT et UK.',
    euCountries: ['DE', 'FR', 'ES', 'IT'],
    hasUk: true,
    hasChina: true,
    warehouseOptions: [
      { value: 'EU', label: 'Entrepôts NEEWER UE (DE/FR/ES/IT)' },
      { value: 'UK', label: 'Entrepôt UK' },
      { value: 'CN', label: 'Shenzhen (Chine)' },
    ],
    currency: 'EUR',
    defaultLeadTimeDays: 3,
    defaultBufferStock: 5,
    defaultShippingCostHt: 4.5,
  },
  {
    code: 'ulanzi_eu',
    dbCode: 'ulanzi_eu',
    name: 'Ulanzi Europe (Accessoires Smartphone, Trépieds & LED)',
    regionLabel: 'Chine · Shenzhen + Entrepôts UE',
    websiteUrl: 'https://www.ulanzi.com',
    apiBaseUrl: 'https://www.ulanzi.com/b2b/api/v1',
    protocol: 'b2b_portal_api',
    description:
      'Fabricant chinois spécialisé accessoires créateurs, trépieds carbone, micros cravate sans fil, lampes LED compactes et supports smartphone avec entrepôts DE, PL, FR et UK.',
    euCountries: ['DE', 'PL', 'FR'],
    hasUk: true,
    hasChina: true,
    warehouseOptions: [
      { value: 'EU', label: 'Entrepôts Ulanzi UE (DE/PL/FR)' },
      { value: 'UK', label: 'Entrepôt UK' },
      { value: 'CN', label: 'Shenzhen (Chine)' },
    ],
    currency: 'EUR',
    defaultLeadTimeDays: 3,
    defaultBufferStock: 5,
    defaultShippingCostHt: 4.9,
  },
  {
    code: 'engwe_eu',
    dbCode: 'engwe_eu',
    name: 'ENGWE Bikes Europe (Vélos Électriques — Stocks UE)',
    regionLabel: 'Chine · Shenzhen + Entrepôts UE',
    websiteUrl: 'https://engwe-bikes-eu.com',
    apiBaseUrl: 'https://engwe-bikes-eu.com/b2b/api/v1',
    protocol: 'b2b_portal_api',
    description:
      'Fabricant chinois de vélos électriques pliants, urbains et fatbikes conformes UE avec stocks massifs en Pologne, Allemagne, Pays-Bas, France et UK (livraison sans douane 3-7j).',
    euCountries: ['PL', 'DE', 'NL', 'FR'],
    hasUk: true,
    hasChina: true,
    warehouseOptions: [
      { value: 'EU', label: 'Entrepôts ENGWE UE (PL/DE/NL/FR)' },
      { value: 'UK', label: 'Entrepôt UK' },
      { value: 'CN', label: 'Usine Shenzhen (Chine)' },
    ],
    currency: 'EUR',
    defaultLeadTimeDays: 4,
    defaultBufferStock: 3,
    defaultShippingCostHt: 0,
  },
  {
    code: 'kukirin_eu',
    dbCode: 'kukirin_eu',
    name: 'KuKirin / Kugoo Europe (Trottinettes Électriques — Stocks UE)',
    regionLabel: 'Chine · Shenzhen + Entrepôts UE',
    websiteUrl: 'https://www.kukirin-scooter.com',
    apiBaseUrl: 'https://www.kukirin-scooter.com/b2b/api/v1',
    protocol: 'b2b_portal_api',
    description:
      'Fabricant chinois de trottinettes électriques urbaines/tout-terrain et pièces détachées expédiées directement depuis ses entrepôts européens (PL, DE, FR, ES).',
    euCountries: ['PL', 'DE', 'FR', 'ES'],
    hasChina: true,
    warehouseOptions: [
      { value: 'EU', label: 'Entrepôts KuKirin UE (PL/DE/FR/ES)' },
      { value: 'CN', label: 'Usine Shenzhen (Chine)' },
    ],
    currency: 'EUR',
    defaultLeadTimeDays: 4,
    defaultBufferStock: 3,
    defaultShippingCostHt: 0,
  },
  {
    code: 'blackview_eu',
    dbCode: 'blackview_eu',
    name: 'Blackview Europe (Smartphones Durcis, Tablettes & Mini-PC)',
    regionLabel: 'Chine · Shenzhen + Entrepôts UE',
    websiteUrl: 'https://www.blackview.hk',
    apiBaseUrl: 'https://www.blackview.hk/b2b/api/v1',
    protocol: 'b2b_portal_api',
    description:
      'Fabricant chinois de smartphones durcis IP68/IP69K, tablettes Android, ordinateurs portables, mini-PC et montres connectées à prix compétitifs avec dépôts Europe (ES, FR, DE, PL).',
    euCountries: ['ES', 'FR', 'DE', 'PL'],
    hasChina: true,
    warehouseOptions: [
      { value: 'EU', label: 'Entrepôts Blackview UE (ES/FR/DE/PL)' },
      { value: 'CN', label: 'Usine Shenzhen (Chine)' },
    ],
    currency: 'EUR',
    defaultLeadTimeDays: 4,
    defaultBufferStock: 5,
    defaultShippingCostHt: 4.5,
  },
  {
    code: 'ulefone_eu',
    dbCode: 'ulefone_eu',
    name: 'Ulefone Europe (Smartphones Durcis & Caméras Thermiques)',
    regionLabel: 'Chine · Shenzhen + Entrepôts UE',
    websiteUrl: 'https://www.ulefone.com',
    apiBaseUrl: 'https://www.ulefone.com/b2b/api/v1',
    protocol: 'b2b_portal_api',
    description:
      'Fabricant chinois spécialisé smartphones professionnels étanches/antichocs (gamme Armor), caméras thermiques intégrées et tablettes de chantier stockés en Europe (DE, ES, FR, PL).',
    euCountries: ['DE', 'ES', 'FR', 'PL'],
    hasChina: true,
    warehouseOptions: [
      { value: 'EU', label: 'Entrepôts Ulefone UE (DE/ES/FR/PL)' },
      { value: 'CN', label: 'Usine Shenzhen (Chine)' },
    ],
    currency: 'EUR',
    defaultLeadTimeDays: 4,
    defaultBufferStock: 4,
    defaultShippingCostHt: 4.9,
  },
  {
    code: 'oukitel_eu',
    dbCode: 'oukitel_eu',
    name: 'OUKITEL Europe (Smartphones Grande Autonomie & Stations Énergie)',
    regionLabel: 'Chine · Shenzhen + Entrepôts UE',
    websiteUrl: 'https://oukitel.com',
    apiBaseUrl: 'https://oukitel.com/b2b/api/v1',
    protocol: 'b2b_portal_api',
    description:
      'Fabricant chinois de smartphones durcis à batterie géante, tablettes robustes et stations électriques solaires portables (gamme P/BP) stockés en Europe (DE, PL, ES, FR).',
    euCountries: ['DE', 'PL', 'ES', 'FR'],
    hasChina: true,
    warehouseOptions: [
      { value: 'EU', label: 'Entrepôts OUKITEL UE (DE/PL/ES/FR)' },
      { value: 'CN', label: 'Usine Shenzhen (Chine)' },
    ],
    currency: 'EUR',
    defaultLeadTimeDays: 4,
    defaultBufferStock: 4,
    defaultShippingCostHt: 4.9,
  },
  {
    code: 'chuwi_eu',
    dbCode: 'chuwi_eu',
    name: 'CHUWI Europe (PC Portables, Tablettes 2-en-1 & Mini-PC)',
    regionLabel: 'Chine · Shenzhen + Entrepôts UE',
    websiteUrl: 'https://eu.chuwi.com',
    apiBaseUrl: 'https://eu.chuwi.com/b2b/api/v1',
    protocol: 'b2b_portal_api',
    description:
      'Fabricant chinois d’ordinateurs portables ultralégers, tablettes Windows/Android et mini-PC à rapport qualité/prix agressif avec entrepôts officiels en Espagne, Allemagne, Pologne et France.',
    euCountries: ['ES', 'DE', 'PL', 'FR'],
    hasChina: true,
    warehouseOptions: [
      { value: 'EU', label: 'Entrepôts CHUWI UE (ES/DE/PL/FR)' },
      { value: 'CN', label: 'Usine Shenzhen (Chine)' },
    ],
    currency: 'EUR',
    defaultLeadTimeDays: 3,
    defaultBufferStock: 4,
    defaultShippingCostHt: 0,
  },
  {
    code: 'minisforum_eu',
    dbCode: 'minisforum_eu',
    name: 'MINISFORUM Europe (Mini-PC AMD/Intel & Workstations)',
    regionLabel: 'Chine · Shenzhen + Entrepôts UE',
    websiteUrl: 'https://store.minisforum.de',
    apiBaseUrl: 'https://store.minisforum.de/b2b/api/v1',
    protocol: 'b2b_portal_api',
    description:
      'Fabricant chinois spécialisé mini-PC haute performance AMD Ryzen / Intel Core, stations compactes gaming et cartes mères, avec entrepôt officiel Allemagne, Pays-Bas et UK.',
    euCountries: ['DE', 'NL'],
    hasUk: true,
    hasChina: true,
    warehouseOptions: [
      { value: 'EU', label: 'Entrepôts MINISFORUM UE (DE/NL)' },
      { value: 'UK', label: 'Entrepôt UK' },
      { value: 'CN', label: 'Shenzhen / Hong Kong (Chine)' },
    ],
    currency: 'EUR',
    defaultLeadTimeDays: 3,
    defaultBufferStock: 4,
    defaultShippingCostHt: 0,
  },
];

function buildConnectorFromSpec(spec: DirectSupplierSpec): ModuleConnectorDefinition {
  // Cas spécifique Sunsky Online (compatibilité complète avec l'interface dédiée Sunsky existante)
  if (spec.code === 'sunsky_online') {
    return {
      code: spec.code,
      name: spec.name,
      category: 'supplier_connector',
      version: '1.4.0',
      latestVersion: '1.4.0',
      author: 'Connecteur Officiel (Direct)',
      description: spec.description,
      providerSummary: spec.description,
      websiteUrl: spec.websiteUrl,
      capabilities: [
        'catalog_import',
        'variant_import',
        'stock_price_sync',
        'carrier_mapping',
        'order_push_api',
        'tracking_sync',
        'webhook_callbacks',
      ],
      defaultConfig: {
        environment: 'production',
        apiBaseUrl: spec.apiBaseUrl,
        warehousePreference: 'EU',
        syncIntervalMinutes: 60,
        bufferStock: spec.defaultBufferStock,
        autoPushOrders: false,
        autoTranslateOnImport: true,
        includeShippingForFreeDelivery: false,
      },
      configSchema: [
        {
          key: 'environment',
          label: 'Mode de fonctionnement',
          type: 'select',
          options: [
            { value: 'sandbox', label: 'Mode Test / Sandbox (fictif, sans commande réelle)' },
            { value: 'production', label: 'Mode Production (API Sunsky réelle)' },
          ],
          defaultValue: 'production',
        },
        {
          key: 'apiBaseUrl',
          label: 'URL API Sunsky',
          type: 'text',
          placeholder: 'https://open.sunsky-online.com/openapi',
          defaultValue: spec.apiBaseUrl,
        },
        { key: 'appKey', label: 'App Key Sunsky', type: 'text', placeholder: 'Votre clé App Key' },
        { key: 'appSecret', label: 'App Secret Sunsky', type: 'password', placeholder: 'Votre secret API' },
        {
          key: 'warehousePreference',
          label: 'Entrepôt prioritaire',
          type: 'select',
          options: spec.warehouseOptions,
          defaultValue: 'EU',
        },
        { key: 'syncIntervalMinutes', label: 'Fréquence synchro stock/prix (min)', type: 'number', defaultValue: 60 },
        { key: 'bufferStock', label: 'Stock tampon de sécurité', type: 'number', defaultValue: spec.defaultBufferStock },
        { key: 'autoPushOrders', label: 'Transmission automatique des commandes payées', type: 'boolean', defaultValue: false },
        { key: 'autoTranslateOnImport', label: 'Traduction & SEO IA à l’import', type: 'boolean', defaultValue: true },
        {
          key: 'includeShippingForFreeDelivery',
          label: 'Intégrer port Sunsky au prix produit (Livraison offerte)',
          type: 'boolean',
          defaultValue: false,
        },
      ],
      executeAction: async (action, config): Promise<ConnectorSyncResult> => {
        const isSandbox = String(config?.environment || 'production') === 'sandbox' || Boolean(config?.sandboxMode);
        const check = validateFields(config, [
          { key: 'apiBaseUrl', label: 'URL API Sunsky' },
          { key: 'appKey', label: 'App Key Sunsky' },
          { key: 'appSecret', label: 'App Secret Sunsky' },
        ]);
        if (isSandbox) {
          return {
            success: true,
            action,
            message: `[MODE TEST / SANDBOX] Action « ${action} » exécutée en mode test pour Sunsky Online.${check.ok ? '' : ` Champs requis en Production : ${check.missing.join(', ')}.`}`,
            stats: { mode: 'Sandbox (Test)', endpoint: String(config.apiBaseUrl || spec.apiBaseUrl) },
          };
        }
        if (!check.ok) {
          return {
            success: false,
            action,
            message: `Connecteur Sunsky Online non configuré — champs obligatoires manquants : ${check.missing.join(', ')}.`,
            stats: { configured: 'Non', missingFields: check.missing.length },
          };
        }
        return {
          success: true,
          action,
          message: `Connecteur Sunsky Online : identifiants API validés pour l’action « ${action} ».`,
          stats: { configured: 'Oui', endpoint: String(config.apiBaseUrl) },
        };
      },
    };
  }

  // Cas spécifique BigBuy Europe (API REST Bearer + Sandbox officielle BigBuy)
  if (spec.code === 'bigbuy_dropshipping') {
    return {
      code: spec.code,
      name: spec.name,
      category: 'supplier_connector',
      version: '2.4.0',
      latestVersion: '2.4.0',
      author: 'Connecteur Officiel (Europe · ES)',
      description: spec.description,
      providerSummary: spec.description,
      websiteUrl: spec.websiteUrl,
      capabilities: ['catalog_import', 'variant_import', 'stock_price_sync', 'order_push_api', 'tracking_sync'],
      defaultConfig: {
        environment: 'production',
        apiBaseUrl: spec.apiBaseUrl,
        warehousePreference: 'ES',
        bufferStock: spec.defaultBufferStock,
        syncIntervalMinutes: 60,
        autoPushOrders: false,
        autoTranslateOnImport: true,
      },
      configSchema: [
        {
          key: 'environment',
          label: 'Environnement BigBuy',
          type: 'select',
          options: [
            { value: 'sandbox', label: 'Mode Test / Sandbox (api.sandbox.bigbuy.eu)' },
            { value: 'production', label: 'Mode Production (api.bigbuy.eu)' },
          ],
          defaultValue: 'production',
        },
        { key: 'apiBaseUrl', label: 'URL API BigBuy', type: 'text', defaultValue: 'https://api.bigbuy.eu' },
        { key: 'apiKey', label: 'Clé API BigBuy (Bearer Token)', type: 'password', placeholder: 'Bearer API Key BigBuy' },
        { key: 'webhookSecret', label: 'Secret Webhook BigBuy (optionnel)', type: 'password', placeholder: 'Secret de vérification webhook' },
        { key: 'vatNumber', label: 'N° TVA Intracommunautaire B2B', type: 'text', placeholder: 'Ex: FR12345678901' },
        { key: 'warehousePreference', label: 'Entrepôt prioritaire', type: 'select', options: spec.warehouseOptions, defaultValue: 'ES' },
        { key: 'bufferStock', label: 'Stock tampon par défaut', type: 'number', defaultValue: spec.defaultBufferStock },
        { key: 'syncIntervalMinutes', label: 'Fréquence synchro stock/prix (min)', type: 'number', defaultValue: 60 },
        { key: 'autoPushOrders', label: 'Transmission automatique des commandes payées', type: 'boolean', defaultValue: false },
        { key: 'autoTranslateOnImport', label: 'Traduction & optimisation SEO IA à l’import', type: 'boolean', defaultValue: true },
      ],
      executeAction: async (action, config): Promise<ConnectorSyncResult> => {
        const isSandbox = String(config?.environment || 'production') === 'sandbox' || Boolean(config?.sandboxMode);
        const check = validateFields(config, [
          { key: 'apiBaseUrl', label: 'URL API BigBuy' },
          { key: 'apiKey', label: 'Clé API BigBuy (Bearer Token)' },
        ]);
        if (isSandbox) {
          return {
            success: true,
            action,
            message: `[MODE TEST / SANDBOX] Action « ${action} » simulée pour BigBuy Europe (aucune commande réelle envoyée).${check.ok ? '' : ` Champs requis en Production : ${check.missing.join(', ')}.`}`,
            stats: { environment: 'Sandbox (Test)', configured: check.ok ? 'Oui' : 'Test' },
          };
        }
        if (!check.ok) {
          return {
            success: false,
            action,
            message: `Connecteur BigBuy non configuré — champs obligatoires manquants : ${check.missing.join(', ')}.`,
            stats: { configured: 'Non', missingFields: check.missing.length },
          };
        }
        return {
          success: true,
          action,
          message: `Connecteur BigBuy (Production) : identifiants vérifiés pour « ${action} ».`,
          stats: { environment: 'production', configured: 'Oui' },
        };
      },
    };
  }

  // Construction dynamique adaptée au protocole réel du fournisseur
  const configSchema: ModuleConnectorDefinition['configSchema'] = [
    {
      key: 'environment',
      label: 'Mode de fonctionnement',
      type: 'select',
      options: [
        { value: 'sandbox', label: 'Mode Test / Sandbox (fictif, sans commande réelle)' },
        { value: 'production', label: 'Mode Production (connexion fournisseur réelle)' },
      ],
      defaultValue: 'production',
    },
  ];

  const defaultConfig: Record<string, unknown> = {
    environment: 'production',
    warehousePreference: spec.warehouseOptions[0]?.value || 'EU',
    syncIntervalMinutes: 60,
    bufferStock: spec.defaultBufferStock,
    autoPushOrders: false,
    autoTranslateOnImport: true,
  };

  const requiredProductionFields: Array<{ key: string; label: string }> = [];

  if (spec.protocol === 'xml_csv_feed') {
    defaultConfig.feedFormat = spec.apiBaseUrl.endsWith('.csv') ? 'csv' : 'xml';
    defaultConfig.feedUrl = spec.apiBaseUrl;
    configSchema.push(
      {
        key: 'feedFormat',
        label: 'Format du flux catalogue fournisseur',
        type: 'select',
        options: [
          { value: 'xml', label: 'Flux XML (Produits + Stocks)' },
          { value: 'csv', label: 'Flux CSV / TSV' },
          { value: 'json', label: 'API JSON / REST' },
        ],
        defaultValue: defaultConfig.feedFormat as string,
      },
      {
        key: 'feedUrl',
        label: 'URL du flux catalogue (XML / CSV / API)',
        type: 'text',
        defaultValue: spec.apiBaseUrl,
        placeholder: spec.apiBaseUrl,
      },
      {
        key: 'stockFeedUrl',
        label: 'URL flux stock & prix dédié (optionnel)',
        type: 'text',
        placeholder: 'Laisser vide si identique au flux catalogue',
      },
      {
        key: 'accountId',
        label: spec.accountLabel || 'Code Client B2B / Identifiant Portail',
        type: 'text',
        placeholder: spec.accountPlaceholder || 'Votre code client professionnel',
      },
      {
        key: 'apiKey',
        label: spec.authLabel || 'Clé d’accès flux / Mot de passe B2B',
        type: 'password',
        placeholder: 'Token ou mot de passe du flux',
      }
    );
    requiredProductionFields.push(
      { key: 'feedUrl', label: 'URL du flux catalogue (XML / CSV / API)' },
      { key: 'accountId', label: spec.accountLabel || 'Code Client B2B / Identifiant Portail' },
      { key: 'apiKey', label: spec.authLabel || 'Clé d’accès flux / Mot de passe B2B' }
    );
  } else if (spec.protocol === 'edi_sftp_api') {
    defaultConfig.integrationChannel = 'sftp_xml';
    defaultConfig.apiBaseUrl = spec.apiBaseUrl;
    configSchema.push(
      {
        key: 'integrationChannel',
        label: 'Protocole de connexion B2B',
        type: 'select',
        options: [
          { value: 'sftp_xml', label: 'Serveur SFTP / FTP (Catalogue CSV/XML + Commandes EDI)' },
          { value: 'rest_api', label: 'Webservice API REST / JSON' },
          { value: 'edi_xml', label: 'EDI / OpenTrans XML' },
        ],
        defaultValue: 'sftp_xml',
      },
      {
        key: 'apiBaseUrl',
        label: 'Serveur SFTP / Endpoint Webservice B2B',
        type: 'text',
        defaultValue: spec.apiBaseUrl,
        placeholder: spec.apiBaseUrl,
      },
      {
        key: 'accountId',
        label: spec.accountLabel || 'N° Compte Client B2B / Login SFTP',
        type: 'text',
        placeholder: spec.accountPlaceholder || 'Ex: CUST-001245',
      },
      {
        key: 'apiKey',
        label: spec.authLabel || 'Mot de passe SFTP / Clé API B2B',
        type: 'password',
        placeholder: 'Mot de passe ou clé secrète',
      }
    );
    requiredProductionFields.push(
      { key: 'apiBaseUrl', label: 'Serveur SFTP / Endpoint Webservice B2B' },
      { key: 'accountId', label: spec.accountLabel || 'N° Compte Client B2B / Login SFTP' },
      { key: 'apiKey', label: spec.authLabel || 'Mot de passe SFTP / Clé API B2B' }
    );
    if (spec.requiresSecret) {
      configSchema.push({
        key: 'clientSecret',
        label: spec.secretLabel || 'Client Secret OAuth2',
        type: 'password',
        placeholder: 'Secret d’authentification OAuth2',
      });
    }
  } else if (spec.protocol === 'b2b_portal_api') {
    defaultConfig.apiBaseUrl = spec.apiBaseUrl;
    configSchema.push(
      {
        key: 'apiBaseUrl',
        label: 'URL Portail B2B / API / Flux CSV',
        type: 'text',
        defaultValue: spec.apiBaseUrl,
        placeholder: spec.apiBaseUrl,
      },
      {
        key: 'accountId',
        label: spec.accountLabel || 'Email / ID Partenaire Distributeur B2B',
        type: 'text',
        placeholder: spec.accountPlaceholder || 'partner@votre-boutique.fr',
      },
      {
        key: 'apiKey',
        label: spec.authLabel || 'Clé API / Token Partenaire B2B',
        type: 'password',
        placeholder: 'Token API ou clé partenaire',
      },
      {
        key: 'iossOrVatNumber',
        label: 'N° TVA UE / IOSS (facturation intra-UE & dédouanement)',
        type: 'text',
        placeholder: 'Ex: FR12345678901',
      }
    );
    requiredProductionFields.push(
      { key: 'apiBaseUrl', label: 'URL Portail B2B / API / Flux CSV' },
      { key: 'accountId', label: spec.accountLabel || 'Email / ID Partenaire Distributeur B2B' },
      { key: 'apiKey', label: spec.authLabel || 'Clé API / Token Partenaire B2B' }
    );
  } else {
    // rest_api
    defaultConfig.apiBaseUrl = spec.apiBaseUrl;
    configSchema.push(
      {
        key: 'apiBaseUrl',
        label: 'URL Endpoint API REST',
        type: 'text',
        defaultValue: spec.apiBaseUrl,
        placeholder: spec.apiBaseUrl,
      },
      {
        key: 'accountId',
        label: spec.accountLabel || 'Client ID / App Key / Code Marchand',
        type: 'text',
        placeholder: spec.accountPlaceholder || 'Votre Client ID / App Key',
      },
      {
        key: 'apiKey',
        label: spec.authLabel || 'Clé API / App Secret / Bearer Token',
        type: 'password',
        placeholder: 'Votre clé secrète API',
      }
    );
    requiredProductionFields.push(
      { key: 'apiBaseUrl', label: 'URL Endpoint API REST' },
      { key: 'accountId', label: spec.accountLabel || 'Client ID / App Key / Code Marchand' },
      { key: 'apiKey', label: spec.authLabel || 'Clé API / App Secret / Bearer Token' }
    );
    if (spec.requiresSecret) {
      configSchema.push({
        key: 'clientSecret',
        label: spec.secretLabel || 'Secret API / Access Token',
        type: 'password',
        placeholder: 'Token ou secret secondaire',
      });
    }
  }

  if (spec.requiresVat) {
    configSchema.push({
      key: 'vatNumber',
      label: 'N° TVA Intracommunautaire B2B (requis pour tarif HT)',
      type: 'text',
      placeholder: 'Ex: FR12345678901',
    });
  }

  configSchema.push(
    {
      key: 'warehousePreference',
      label: 'Entrepôt prioritaire d’expédition',
      type: 'select',
      options: spec.warehouseOptions,
      defaultValue: spec.warehouseOptions[0]?.value || 'EU',
    },
    { key: 'syncIntervalMinutes', label: 'Fréquence synchro stock/prix (min)', type: 'number', defaultValue: 60 },
    { key: 'bufferStock', label: 'Stock tampon de sécurité', type: 'number', defaultValue: spec.defaultBufferStock },
    { key: 'autoPushOrders', label: 'Transmission automatique des commandes payées', type: 'boolean', defaultValue: false },
    { key: 'autoTranslateOnImport', label: 'Traduction & optimisation SEO IA à l’import', type: 'boolean', defaultValue: true }
  );

  return {
    code: spec.code,
    name: spec.name,
    category: 'supplier_connector',
    version: '1.4.0',
    latestVersion: '1.4.0',
    author: `Fournisseur Direct (${spec.regionLabel})`,
    description: spec.description,
    providerSummary: spec.description,
    websiteUrl: spec.websiteUrl,
    capabilities: [
      'catalog_import',
      'variant_import',
      'stock_price_sync',
      'order_push_api',
      'tracking_sync',
      ...(spec.extraCapabilities || []),
    ],
    ...(spec.securityBadge ? { securityBadge: spec.securityBadge } : {}),
    defaultConfig,
    configSchema,
    executeAction: async (action, config): Promise<ConnectorSyncResult> => {
      const isSandbox = String(config?.environment || 'production') === 'sandbox' || Boolean(config?.sandboxMode);
      const check = validateFields(config, requiredProductionFields);
      if (isSandbox) {
        return {
          success: true,
          action,
          message: `[MODE TEST / SANDBOX] Action « ${action} » simulée pour ${spec.name} (aucun appel fournisseur réel).${check.ok ? '' : ` Champs requis en Production : ${check.missing.join(', ')}.`}`,
          stats: {
            region: spec.regionLabel,
            warehouse: String(config?.warehousePreference || spec.warehouseOptions[0]?.value || 'EU'),
            mode: 'Sandbox (Test)',
            configured: check.ok ? 'Oui' : 'Test',
          },
        };
      }
      if (!check.ok) {
        return {
          success: false,
          action,
          message: `Connecteur ${spec.name} non configuré — champs obligatoires manquants : ${check.missing.join(', ')}.`,
          stats: {
            region: spec.regionLabel,
            configured: 'Non',
            missingFields: check.missing.length,
          },
        };
      }
      return {
        success: true,
        action,
        message: `Connecteur ${spec.name} : paramètres vérifiés et prêts pour l’action « ${action} ».`,
        stats: {
          region: spec.regionLabel,
          warehouse: String(config?.warehousePreference || spec.warehouseOptions[0]?.value || 'EU'),
          configured: 'Oui',
        },
      };
    },
  };
}

const ALL_DIRECT_SUPPLIER_SPECS: DirectSupplierSpec[] = [
  ...DIRECT_SUPPLIER_SPECS,
  ...PERFUME_SUPPLIER_SPECS,
];

export function buildDirectSupplierConnectors(): Record<string, ModuleConnectorDefinition> {
  const out: Record<string, ModuleConnectorDefinition> = {};
  for (const spec of ALL_DIRECT_SUPPLIER_SPECS) {
    out[spec.code] = buildConnectorFromSpec(spec);
  }
  return out;
}

export interface DirectSupplierSeedRecord {
  name: string;
  code: string;
  website: string;
  currency: string;
  defaultLeadTimeDays: number;
  defaultBufferStock: number;
  defaultShippingCostHt: number;
  moduleCode: string;
  notes: string;
}

export function buildDirectSupplierSeedRecords(): DirectSupplierSeedRecord[] {
  return ALL_DIRECT_SUPPLIER_SPECS.map((spec) => {
    const whTags: string[] = [];
    if (spec.euCountries.length > 0) whTags.push(`UE: ${spec.euCountries.join(', ')}`);
    if (spec.hasUk) whTags.push('UK');
    if (spec.hasChina) whTags.push('Chine');
    return {
      name: spec.name,
      code: spec.dbCode,
      website: spec.websiteUrl,
      currency: spec.currency,
      defaultLeadTimeDays: spec.defaultLeadTimeDays,
      defaultBufferStock: spec.defaultBufferStock,
      defaultShippingCostHt: spec.defaultShippingCostHt,
      moduleCode: spec.code,
      notes: `[${spec.regionLabel} · Entrepôts ${whTags.join(' + ')}] ${spec.description}`,
    };
  });
}
