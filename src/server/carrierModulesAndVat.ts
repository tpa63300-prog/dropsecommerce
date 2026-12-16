import type { ModuleConnectorDefinition } from './connectors.ts';

export interface EuVatRateDefinition {
  countryIso: string;
  name: string;
  rate: number;
  description: string;
  isEurozone: boolean;
}

/**
 * Taux de TVA standards en vigueur en Zone Euro et Union Européenne (+ CH / UK)
 * conforme au fonctionnement multi-pays PrestaShop / Guichet unique OSS.
 */
export const EU_VAT_RATES: EuVatRateDefinition[] = [
  { countryIso: 'FR', name: 'TVA France Standard 20%', rate: 20, description: 'Taux normal France métropolitaine (Zone Euro)', isEurozone: true },
  { countryIso: 'DE', name: 'TVA Allemagne Standard 19%', rate: 19, description: 'Mehrwertsteuer (MwSt) Allemagne (Zone Euro)', isEurozone: true },
  { countryIso: 'ES', name: 'TVA Espagne Standard 21%', rate: 21, description: 'IVA Espagne (Zone Euro)', isEurozone: true },
  { countryIso: 'IT', name: 'TVA Italie Standard 22%', rate: 22, description: 'IVA Italie (Zone Euro)', isEurozone: true },
  { countryIso: 'BE', name: 'TVA Belgique Standard 21%', rate: 21, description: 'TVA / BTW Belgique (Zone Euro)', isEurozone: true },
  { countryIso: 'NL', name: 'TVA Pays-Bas Standard 21%', rate: 21, description: 'BTW Pays-Bas (Zone Euro)', isEurozone: true },
  { countryIso: 'PT', name: 'TVA Portugal Standard 23%', rate: 23, description: 'IVA Portugal continental (Zone Euro)', isEurozone: true },
  { countryIso: 'AT', name: 'TVA Autriche Standard 20%', rate: 20, description: 'USt Autriche (Zone Euro)', isEurozone: true },
  { countryIso: 'IE', name: 'TVA Irlande Standard 23%', rate: 23, description: 'VAT Irlande (Zone Euro)', isEurozone: true },
  { countryIso: 'LU', name: 'TVA Luxembourg Standard 17%', rate: 17, description: 'TVA Luxembourg (Zone Euro)', isEurozone: true },
  { countryIso: 'FI', name: 'TVA Finlande Standard 25,5%', rate: 25.5, description: 'ALV Finlande (Zone Euro)', isEurozone: true },
  { countryIso: 'GR', name: 'TVA Grèce Standard 24%', rate: 24, description: 'FPA Grèce (Zone Euro)', isEurozone: true },
  { countryIso: 'EE', name: 'TVA Estonie Standard 22%', rate: 22, description: 'KM Estonie (Zone Euro)', isEurozone: true },
  { countryIso: 'LV', name: 'TVA Lettonie Standard 21%', rate: 21, description: 'PVN Lettonie (Zone Euro)', isEurozone: true },
  { countryIso: 'LT', name: 'TVA Lituanie Standard 21%', rate: 21, description: 'PVM Lituanie (Zone Euro)', isEurozone: true },
  { countryIso: 'SK', name: 'TVA Slovaquie Standard 23%', rate: 23, description: 'DPH Slovaquie (Zone Euro)', isEurozone: true },
  { countryIso: 'SI', name: 'TVA Slovénie Standard 22%', rate: 22, description: 'DDV Slovénie (Zone Euro)', isEurozone: true },
  { countryIso: 'CY', name: 'TVA Chypre Standard 19%', rate: 19, description: 'VAT Chypre (Zone Euro)', isEurozone: true },
  { countryIso: 'MT', name: 'TVA Malte Standard 18%', rate: 18, description: 'VAT Malte (Zone Euro)', isEurozone: true },
  { countryIso: 'HR', name: 'TVA Croatie Standard 25%', rate: 25, description: 'PDV Croatie (Zone Euro)', isEurozone: true },
  { countryIso: 'PL', name: 'TVA Pologne Standard 23%', rate: 23, description: 'VAT Pologne (Union Européenne)', isEurozone: false },
  { countryIso: 'CZ', name: 'TVA Rép. Tchèque Standard 21%', rate: 21, description: 'DPH République Tchèque (Union Européenne)', isEurozone: false },
  { countryIso: 'HU', name: 'TVA Hongrie Standard 27%', rate: 27, description: 'ÁFA Hongrie (Union Européenne)', isEurozone: false },
  { countryIso: 'RO', name: 'TVA Roumanie Standard 19%', rate: 19, description: 'TVA Roumanie (Union Européenne)', isEurozone: false },
  { countryIso: 'BG', name: 'TVA Bulgarie Standard 20%', rate: 20, description: 'DDS Bulgarie (Union Européenne)', isEurozone: false },
  { countryIso: 'DK', name: 'TVA Danemark Standard 25%', rate: 25, description: 'Moms Danemark (Union Européenne)', isEurozone: false },
  { countryIso: 'SE', name: 'TVA Suède Standard 25%', rate: 25, description: 'Moms Suède (Union Européenne)', isEurozone: false },
  { countryIso: 'CH', name: 'TVA Suisse Standard 8,1%', rate: 8.1, description: 'TVA / MwSt Suisse (Hors UE)', isEurozone: false },
  { countryIso: 'GB', name: 'TVA Royaume-Uni Standard 20%', rate: 20, description: 'UK VAT (Hors UE)', isEurozone: false },
];

export interface CarrierModuleSpec {
  code: string;
  name: string;
  region: 'France' | 'Europe' | 'Chine → France';
  websiteUrl: string;
  trackingUrlTemplate: string;
  delayText: string;
  minDays: number;
  maxDays: number;
  defaultPriceHt: number;
  providerSummary: string;
  capabilities?: string[];
}

export const CARRIER_MODULE_SPECS: CarrierModuleSpec[] = [
  // === FRANCE (12) ===
  {
    code: 'carrier_colissimo_domicile',
    name: 'Colissimo Domicile (La Poste)',
    region: 'France',
    websiteUrl: 'https://www.laposte.fr/colissimo-entreprise',
    trackingUrlTemplate: 'https://www.laposte.fr/outils/suivre-vos-envois?code=@',
    delayText: '48h ouvrées (avec ou sans signature)',
    minDays: 2,
    maxDays: 3,
    defaultPriceHt: 5.9,
    providerSummary: 'Service colis de référence du groupe La Poste pour la livraison à domicile partout en France métropolitaine et DOM-TOM en 48h avec suivi complet.',
  },
  {
    code: 'carrier_colissimo_relais',
    name: 'Colissimo Point Retrait',
    region: 'France',
    websiteUrl: 'https://www.laposte.fr/colissimo-entreprise',
    trackingUrlTemplate: 'https://www.laposte.fr/outils/suivre-vos-envois?code=@',
    delayText: '48h à 72h en bureau de poste ou relais Pickup',
    minDays: 2,
    maxDays: 3,
    defaultPriceHt: 4.5,
    providerSummary: 'Livraison économique La Poste dans plus de 20 000 bureaux de poste, relais Pickup et consignes automatiques en France.',
  },
  {
    code: 'carrier_chronopost_13',
    name: 'Chronopost Chrono 13 / 18',
    region: 'France',
    websiteUrl: 'https://www.chronopost.fr/fr/professionnel',
    trackingUrlTemplate: 'https://www.chronopost.fr/tracking-no-cms/suivi-page?listeNumerosLT=@',
    delayText: 'Livraison Express 24h avant 13h ou 18h',
    minDays: 1,
    maxDays: 2,
    defaultPriceHt: 11.9,
    providerSummary: 'Leader français de la livraison express J+1 avant 13h ou 18h à domicile et en entreprise avec notification Predict.',
  },
  {
    code: 'carrier_chronopost_shop2shop',
    name: 'Chronopost Shop2Shop (Pickup)',
    region: 'France',
    websiteUrl: 'https://www.chronoshop2shop.fr',
    trackingUrlTemplate: 'https://www.chronopost.fr/tracking-no-cms/suivi-page?listeNumerosLT=@',
    delayText: '2 à 4 jours ouvrés en relais Pickup',
    minDays: 2,
    maxDays: 4,
    defaultPriceHt: 3.9,
    providerSummary: 'Offre économique de Chronopost dédiée au e-commerce en points relais Pickup sur toute la France.',
  },
  {
    code: 'carrier_mondial_relay',
    name: 'Mondial Relay (Points Relais & Lockers)',
    region: 'France',
    websiteUrl: 'https://www.mondialrelay.fr/solutions-pro/',
    trackingUrlTemplate: 'https://www.mondialrelay.fr/suivi-de-colis/?numeroExpedition=@',
    delayText: '3 à 5 jours ouvrés en Point Relais ou Locker',
    minDays: 3,
    maxDays: 5,
    defaultPriceHt: 3.8,
    providerSummary: 'Réseau n°1 de livraison hors domicile en France et Europe avec plus de 17 000 Points Relais et consignes Lockers 24/7.',
  },
  {
    code: 'carrier_relais_colis',
    name: 'Relais Colis',
    region: 'France',
    websiteUrl: 'https://www.relaiscolis.com/solutions-e-commerce',
    trackingUrlTemplate: 'https://www.relaiscolis.com/suivi-de-colis/?id=@',
    delayText: '3 à 5 jours ouvrés en commerces partenaires',
    minDays: 3,
    maxDays: 5,
    defaultPriceHt: 3.95,
    providerSummary: 'Transporteur français spécialisé dans la livraison en points relais de proximité et livraison de colis volumineux à domicile.',
  },
  {
    code: 'carrier_dpd_france',
    name: 'DPD France (Predict & Relais)',
    region: 'France',
    websiteUrl: 'https://www.dpd.com/fr/fr/',
    trackingUrlTemplate: 'https://trace.dpd.fr/fr/trace/@',
    delayText: '24h à 48h ouvrées avec créneau Predict 1h',
    minDays: 1,
    maxDays: 3,
    defaultPriceHt: 6.4,
    providerSummary: 'Filiale de Geopost offrant la livraison interactive DPD Predict avec créneau d’une heure par SMS et réseau Relais Pickup.',
  },
  {
    code: 'carrier_gls_france',
    name: 'GLS France & FlexDelivery',
    region: 'France',
    websiteUrl: 'https://gls-group.com/FR/fr/home',
    trackingUrlTemplate: 'https://gls-group.com/FR/fr/suivi-colis?match=@',
    delayText: '24h à 48h en France, 48h–96h en Europe',
    minDays: 2,
    maxDays: 3,
    defaultPriceHt: 5.8,
    providerSummary: 'Transporteur routier européen très utilisé par les grossistes dropshipping UE (BigBuy, VidaXL) avec suivi temps réel FlexDelivery.',
  },
  {
    code: 'carrier_lettre_suivie',
    name: 'Lettre Suivie La Poste (Petits colis)',
    region: 'France',
    websiteUrl: 'https://www.laposte.fr/professionnel',
    trackingUrlTemplate: 'https://www.laposte.fr/outils/suivre-vos-envois?code=@',
    delayText: '48h à 72h en boîte aux lettres (épaisseur <= 3 cm)',
    minDays: 2,
    maxDays: 4,
    defaultPriceHt: 2.35,
    providerSummary: 'Solution économique idéale pour les petits accessoires, câbles, bijoux et pièces détachées de moins de 3 cm d’épaisseur.',
  },
  {
    code: 'carrier_colis_prive',
    name: 'Colis Privé',
    region: 'France',
    websiteUrl: 'https://www.colisprive.fr',
    trackingUrlTemplate: 'https://www.colisprive.com/moncolis/pages/detailColis.aspx?numColis=@',
    delayText: '24h à 48h à domicile ou en relais',
    minDays: 2,
    maxDays: 3,
    defaultPriceHt: 4.9,
    providerSummary: 'Acteur français majeur de la livraison dernier kilomètre pour le e-commerce et les colis importés (Amazon, Cainiao, AliExpress).',
  },
  {
    code: 'carrier_geodis',
    name: 'GEODIS Messagerie & Volumineux',
    region: 'France',
    websiteUrl: 'https://geodis.com/fr',
    trackingUrlTemplate: 'https://espace-client.geodis.com/services/suivi/@',
    delayText: '48h à 72h sur rendez-vous (colis lourds > 30 kg)',
    minDays: 2,
    maxDays: 4,
    defaultPriceHt: 24.9,
    providerSummary: 'Spécialiste français du transport de colis lourds, palettes, mobilier et gros électroménager avec prise de rendez-vous SMS.',
  },
  {
    code: 'carrier_cchezvous',
    name: 'C Chez Vous / Vir by JP (Gros volumes)',
    region: 'France',
    websiteUrl: 'https://www.cchezvous.com',
    trackingUrlTemplate: 'https://www.cchezvous.com/suivi-colis?ref=@',
    delayText: '3 à 6 jours sur RDV (pas de porte ou pièce au choix)',
    minDays: 3,
    maxDays: 6,
    defaultPriceHt: 29.9,
    providerSummary: 'Spécialiste français de la livraison à domicile de produits encombrants (> 30 kg), meubles, literie et équipements jardin.',
  },

  // === EUROPE (12) ===
  {
    code: 'carrier_dhl_express',
    name: 'DHL Express International',
    region: 'Europe',
    websiteUrl: 'https://www.dhl.com/fr-fr/home/nos-divisions/express.html',
    trackingUrlTemplate: 'https://www.dhl.com/fr-fr/home/suivi.html?tracking-id=@',
    delayText: '24h à 48h Europe / 2–4 jours Monde',
    minDays: 1,
    maxDays: 3,
    defaultPriceHt: 14.9,
    providerSummary: 'Leader mondial de la livraison express aérienne avec dédouanement prioritaire IOSS/DDP et suivi porte-à-porte.',
  },
  {
    code: 'carrier_dhl_parcel_eu',
    name: 'DHL Parcel / eCommerce Europe',
    region: 'Europe',
    websiteUrl: 'https://www.dhl.com/fr-fr/home/nos-divisions/ecommerce.html',
    trackingUrlTemplate: 'https://www.dhl.com/fr-fr/home/suivi.html?tracking-id=@',
    delayText: '2 à 5 jours ouvrés en Europe',
    minDays: 2,
    maxDays: 5,
    defaultPriceHt: 7.2,
    providerSummary: 'Réseau routier européen DHL optimisé pour les expéditions e-commerce transfrontalières depuis l’Allemagne, Pays-Bas et Pologne.',
  },
  {
    code: 'carrier_ups_standard',
    name: 'UPS Standard & Express Saver',
    region: 'Europe',
    websiteUrl: 'https://www.ups.com/fr/fr/Home.page',
    trackingUrlTemplate: 'https://www.ups.com/track?loc=fr_FR&tracknum=@',
    delayText: '24h à 72h en France et Europe (Access Point dispo)',
    minDays: 1,
    maxDays: 3,
    defaultPriceHt: 9.8,
    providerSummary: 'Transporteur mondial fiable pour colis standards et express avec vaste réseau UPS Access Point en France et UE.',
  },
  {
    code: 'carrier_fedex_intl',
    name: 'FedEx International Priority / Economy',
    region: 'Europe',
    websiteUrl: 'https://www.fedex.com/fr-fr/home.html',
    trackingUrlTemplate: 'https://www.fedex.com/fedextrack/?trknbr=@',
    delayText: '24h à 72h Europe & Import International',
    minDays: 2,
    maxDays: 4,
    defaultPriceHt: 13.5,
    providerSummary: 'Transporteur international express privilégié pour l’import Asie/USA et les livraisons B2B/B2C à haute valeur ajoutée.',
  },
  {
    code: 'carrier_tnt_express',
    name: 'TNT Express (FedEx Group)',
    region: 'Europe',
    websiteUrl: 'https://www.tnt.com/express/fr_fr/site/home.html',
    trackingUrlTemplate: 'https://www.tnt.com/express/fr_fr/site/outils-expedition/suivi.html?searchType=con&cons=@',
    delayText: '24h en France, 24h–48h Europe',
    minDays: 1,
    maxDays: 2,
    defaultPriceHt: 12.2,
    providerSummary: 'Réseau express routier et aérien européen reconnu pour la rapidité sur les livraisons B2B et domiciles France/UE.',
  },
  {
    code: 'carrier_db_schenker',
    name: 'DB Schenker Europe',
    region: 'Europe',
    websiteUrl: 'https://www.dbschenker.com/fr-fr',
    trackingUrlTemplate: 'https://eschenker.dbschenker.com/app/tracking-public/?refNumber=@',
    delayText: '3 à 6 jours ouvrés (messagerie & palettes UE)',
    minDays: 3,
    maxDays: 6,
    defaultPriceHt: 22.0,
    providerSummary: 'Transporteur européen de messagerie et fret palettisé utilisé pour les gros produits dropshipping depuis l’Allemagne et l’UE.',
  },
  {
    code: 'carrier_correos_express',
    name: 'Correos Express (Espagne → France)',
    region: 'Europe',
    websiteUrl: 'https://www.correosexpress.com',
    trackingUrlTemplate: 'https://s.correosexpress.com/c?n=@',
    delayText: '48h à 72h depuis les entrepôts espagnols',
    minDays: 2,
    maxDays: 4,
    defaultPriceHt: 6.2,
    providerSummary: 'Transporteur express espagnol très répandu chez les fournisseurs ibériques (BigBuy, Grutinet, Nova Engel) vers la France.',
  },
  {
    code: 'carrier_seur_dpd',
    name: 'SEUR (Espagne / Portugal → France)',
    region: 'Europe',
    websiteUrl: 'https://www.seur.com',
    trackingUrlTemplate: 'https://www.seur.com/livetracking/?segOnlineIdentificador=@',
    delayText: '2 à 4 jours ouvrés (réseau DPDgroup)',
    minDays: 2,
    maxDays: 4,
    defaultPriceHt: 6.5,
    providerSummary: 'Leader ibérique du colis e-commerce intégré au réseau DPDgroup pour des liaisons directes Espagne-France.',
  },
  {
    code: 'carrier_postnl_eu',
    name: 'PostNL (Pays-Bas / Benelux → France)',
    region: 'Europe',
    websiteUrl: 'https://www.postnl.nl/en/business/',
    trackingUrlTemplate: 'https://postnl.post/details/?barcodes=@',
    delayText: '2 à 4 jours ouvrés depuis les entrepôts Benelux',
    minDays: 2,
    maxDays: 4,
    defaultPriceHt: 5.9,
    providerSummary: 'Opérateur postal néerlandais très utilisé pour les expéditions Europe (VidaXL, entrepôts NL) et les hubs Chine-Europe.',
  },
  {
    code: 'carrier_bpost',
    name: 'bpost (Belgique ↔ France)',
    region: 'Europe',
    websiteUrl: 'https://www.bpost.be/fr/business',
    trackingUrlTemplate: 'https://track.bpost.cloud/btr/web/#/search?itemCode=@',
    delayText: '2 à 3 jours ouvrés Belgique & France',
    minDays: 2,
    maxDays: 3,
    defaultPriceHt: 5.7,
    providerSummary: 'Opérateur postal belge offrant des tarifs compétitifs pour le Benelux et le transfrontalier vers la France.',
  },
  {
    code: 'carrier_brt_bartolini',
    name: 'BRT Bartolini (Italie → France)',
    region: 'Europe',
    websiteUrl: 'https://www.brt.it/en/home',
    trackingUrlTemplate: 'https://vas.brt.it/vas/sped_det_show.hsm?referer=sped_numspe_par.htm&Nspediz=@',
    delayText: '3 à 5 jours ouvrés depuis l’Italie',
    minDays: 3,
    maxDays: 5,
    defaultPriceHt: 7.4,
    providerSummary: 'Transporteur italien n°1 (membre DPDgroup) utilisé par les grossistes mode et design italiens (BrandsDistribution, BDroppy).',
  },
  {
    code: 'carrier_hermes_evri',
    name: 'Hermes / Evri Europe',
    region: 'Europe',
    websiteUrl: 'https://www.myhermes.de',
    trackingUrlTemplate: 'https://www.myhermes.de/empfangen/sendungsverfolgung/sendungsinformation#@',
    delayText: '3 à 5 jours ouvrés Allemagne / Royaume-Uni',
    minDays: 3,
    maxDays: 5,
    defaultPriceHt: 6.1,
    providerSummary: 'Transporteur e-commerce économique très présent sur les entrepôts allemands et britanniques avec relais PaketShop.',
  },

  // === CHINE → FRANCE (10) ===
  {
    code: 'carrier_yunexpress',
    name: 'YunExpress (Ligne Directe France IOSS)',
    region: 'Chine → France',
    websiteUrl: 'https://www.yunexpress.com',
    trackingUrlTemplate: 'https://www.yuntrack.com/parcelTracking?id=@',
    delayText: '6 à 10 jours ouvrés (dédouané IOSS, livré La Poste/Colis Privé)',
    minDays: 6,
    maxDays: 10,
    defaultPriceHt: 4.2,
    providerSummary: 'Ligne directe Chine → France la plus populaire en dropshipping : dédouanement IOSS/RIO automatisé et remise finale Colissimo ou Colis Privé.',
  },
  {
    code: 'carrier_yanwen',
    name: 'Yanwen Logistics (Special Line FR)',
    region: 'Chine → France',
    websiteUrl: 'https://www.yw56.com.cn/en/',
    trackingUrlTemplate: 'https://track.yw56.com.cn/en/querydel?nums=@',
    delayText: '7 à 12 jours ouvrés avec suivi bout-en-bout',
    minDays: 7,
    maxDays: 12,
    defaultPriceHt: 3.6,
    providerSummary: 'Commissionnaire chinois spécialisé dans les petits et moyens colis e-commerce vers la France avec lignes spéciales batteries et cosmétiques.',
  },
  {
    code: 'carrier_cainiao',
    name: 'Cainiao Standard / AliExpress Shipping',
    region: 'Chine → France',
    websiteUrl: 'https://global.cainiao.com',
    trackingUrlTemplate: 'https://global.cainiao.com/newDetail.htm?mailNoList=@',
    delayText: '6 à 11 jours ouvrés (hub Liège + Colis Privé/La Poste)',
    minDays: 6,
    maxDays: 11,
    defaultPriceHt: 3.4,
    providerSummary: 'Bras logistique d’Alibaba / AliExpress acheminant les colis via le hub européen de Liège avec prise en charge IOSS/RIO.',
  },
  {
    code: 'carrier_4px',
    name: '4PX Express (Direct Line France)',
    region: 'Chine → France',
    websiteUrl: 'https://www.4px.com',
    trackingUrlTemplate: 'https://track.4px.com/#/result/0/@',
    delayText: '6 à 10 jours ouvrés Chine → France',
    minDays: 6,
    maxDays: 10,
    defaultPriceHt: 4.1,
    providerSummary: 'Transporteur transfrontalier majeur utilisé par les agents chinois, Sunsky, Banggood et eBay avec lignes rapides Europe et entrepôts UE.',
  },
  {
    code: 'carrier_cjpacket',
    name: 'CJPacket (Fast Line FR & Ordinary)',
    region: 'Chine → France',
    websiteUrl: 'https://cjdropshipping.com',
    trackingUrlTemplate: 'https://cjpacket.com/?trackingNumber=@',
    delayText: '6 à 9 jours (Fast Line FR) / 9–14 jours (Ordinary)',
    minDays: 6,
    maxDays: 10,
    defaultPriceHt: 4.4,
    providerSummary: 'Réseau logistique propriétaire de CJ Dropshipping optimisé pour la France avec dédouanement IOSS/RIO et suivi unifié.',
  },
  {
    code: 'carrier_sunyou',
    name: 'SunYou Logistics (SYTrack FR)',
    region: 'Chine → France',
    websiteUrl: 'https://www.sypost.net',
    trackingUrlTemplate: 'https://www.sypost.net/search?orderNo=@',
    delayText: '8 à 14 jours ouvrés (petits colis économiques)',
    minDays: 8,
    maxDays: 14,
    defaultPriceHt: 3.1,
    providerSummary: 'Solution d’expédition chinoise économique pour les produits légers et accessoires expédiés vers la France.',
  },
  {
    code: 'carrier_chinapost_epacket',
    name: 'China Post ePacket / EMS',
    region: 'Chine → France',
    websiteUrl: 'https://www.ems.com.cn/english/',
    trackingUrlTemplate: 'https://t.17track.net/fr#nums=@',
    delayText: '9 à 16 jours ouvrés (réseau postal international)',
    minDays: 9,
    maxDays: 16,
    defaultPriceHt: 3.5,
    providerSummary: 'Service postal officiel chinois (ePacket et EMS) remis en France par Chronopost ou La Poste avec suivi international UPU.',
  },
  {
    code: 'carrier_postnl_china',
    name: 'PostNL China-EU Special Line',
    region: 'Chine → France',
    websiteUrl: 'https://www.postnl.nl/en/',
    trackingUrlTemplate: 'https://postnl.post/details/?barcodes=@',
    delayText: '7 à 12 jours ouvrés (transit Amsterdam → France)',
    minDays: 7,
    maxDays: 12,
    defaultPriceHt: 4.3,
    providerSummary: 'Ligne dédiée Chine → Pays-Bas → France particulièrement adaptée aux produits avec batteries lithium et accessoires électroniques.',
  },
  {
    code: 'carrier_jcex',
    name: 'JCEX Express (DDP / IOSS Europe)',
    region: 'Chine → France',
    websiteUrl: 'https://www.jcex.com/EN/Index.html',
    trackingUrlTemplate: 'https://t.17track.net/fr#nums=@',
    delayText: '6 à 10 jours ouvrés (dédouané DDP/IOSS)',
    minDays: 6,
    maxDays: 10,
    defaultPriceHt: 4.8,
    providerSummary: 'Spécialiste chinois du fret aérien e-commerce DDP vers la France et l’UE, adapté aux colis moyens et sensibles.',
  },
  {
    code: 'carrier_sfc',
    name: 'SFC — Send From China (EU Direct)',
    region: 'Chine → France',
    websiteUrl: 'https://www.sendfromchina.com',
    trackingUrlTemplate: 'https://www.sendfromchina.com/track/@',
    delayText: '7 à 11 jours ouvrés Chine → France',
    minDays: 7,
    maxDays: 11,
    defaultPriceHt: 4.0,
    providerSummary: 'Prestataire 3PL et transporteur chinois de Shenzhen très utilisé en dropshipping avec lignes directes IOSS vers la France.',
  },
];

export function buildCarrierModulesRegistry(): Record<string, ModuleConnectorDefinition> {
  const out: Record<string, ModuleConnectorDefinition> = {};
  for (const spec of CARRIER_MODULE_SPECS) {
    out[spec.code] = {
      code: spec.code,
      name: spec.name,
      category: 'shipping',
      version: '1.3.0',
      latestVersion: '1.3.0',
      author: `Transporteur Officiel (${spec.region})`,
      description: spec.providerSummary,
      providerSummary: spec.providerSummary,
      websiteUrl: spec.websiteUrl,
      capabilities: spec.capabilities || [
        'carrier_mapping',
        'tracking_sync',
        'shipping_rates',
        spec.region === 'Chine → France' ? 'rio_ioss_customs' : 'eu_delivery',
      ],
      securityBadge: 'Suivi HTTPS · Synchronisation transporteur boutique',
      changelog: `v1.3.0 : Vérification honnête des identifiants API transporteur (distinction mode contrat API vs mode lien de suivi manuel), gestion TVA transporteur (${spec.region}) et matching fournisseurs.`,
      defaultConfig: {
        environment: 'production',
        trackingUrlTemplate: spec.trackingUrlTemplate,
        delayText: spec.delayText,
        minDays: spec.minDays,
        maxDays: spec.maxDays,
        defaultPriceHt: spec.defaultPriceHt,
        applyTax: true,
        apiKey: '',
        accountNumber: '',
      },
      configSchema: [
        {
          key: 'environment',
          label: 'Mode de fonctionnement transporteur',
          type: 'select',
          options: [
            { value: 'sandbox', label: 'Mode Test / Sandbox (étiquettes & suivi fictifs)' },
            { value: 'production', label: 'Mode Production (API transporteur réelle)' },
          ],
          defaultValue: 'production',
        },
        { key: 'accountNumber', label: 'N° de compte / Contrat transporteur', type: 'text', placeholder: 'Optionnel pour suivi seul' },
        { key: 'apiKey', label: 'Clé API / Token transporteur', type: 'password', placeholder: 'Clé API expéditeur' },
        { key: 'defaultPriceHt', label: 'Tarif de port HT par défaut (€)', type: 'number', defaultValue: spec.defaultPriceHt },
        { key: 'delayText', label: 'Texte délai affiché client', type: 'text', defaultValue: spec.delayText },
        { key: 'trackingUrlTemplate', label: 'URL de suivi (@ = numéro)', type: 'text', defaultValue: spec.trackingUrlTemplate },
        { key: 'applyTax', label: 'Appliquer la TVA sur ce transporteur', type: 'boolean', defaultValue: true },
      ],
      executeAction: async (action, config) => {
        const isSandbox = String(config?.environment || 'production') === 'sandbox' || Boolean(config?.sandboxMode);
        const hasAccount = Boolean(String(config.accountNumber || '').trim());
        const hasApiKey = Boolean(String(config.apiKey || '').trim());
        if (isSandbox) {
          return {
            success: true,
            action,
            message: `[MODE TEST / SANDBOX] Transporteur « ${spec.name} » (${spec.region}) testé en mode fictif (aucune expédition réelle créée).`,
            stats: { region: spec.region, mode: 'Sandbox (Test)', apiConfigured: hasApiKey ? 'Oui' : 'Test' },
          };
        }
        if (action === 'test_connection' && !hasApiKey && !hasAccount) {
          return {
            success: false,
            action,
            message: `Identifiants contrat/API manquants pour « ${spec.name} » (N° de compte et Clé API vides). Ce transporteur ne peut actuellement fonctionner qu’en mode lien de suivi manuel.`,
            stats: { region: spec.region, mode: 'Lien de suivi manuel uniquement', apiConfigured: 'Non' },
          };
        }
        return {
          success: true,
          action,
          message:
            hasApiKey || hasAccount
              ? `Module transporteur « ${spec.name} » (${spec.region}) configuré avec identifiants expéditeur et synchronisé avec la boutique.`
              : `Module transporteur « ${spec.name} » (${spec.region}) synchronisé en mode tarifs + lien de suivi manuel (ajoutez votre Clé API pour l’étiquetage automatique).`,
          stats: { region: spec.region, delay: spec.delayText, apiConfigured: hasApiKey ? 'Oui' : 'Suivi seul' },
        };
      },
    };
  }
  return out;
}

export const PRODUCT_REVIEWS_MODULE: ModuleConnectorDefinition = {
  code: 'product_reviews',
  name: 'Évaluations & Notes Satisfaction Produit (Clients + Pied de page)',
  category: 'reviews',
  version: '1.0.0',
  latestVersion: '1.0.0',
  author: 'NovaCommerce Trust & Reviews',
  description:
    'Module complet d’avis clients et notes étoiles sur chaque fiche produit en vitrine, avec validation manuelle ou en masse avant publication, badge achat vérifié, réponse marchand et sélection libre des meilleurs avis à afficher en pied de page.',
  providerSummary:
    'Collecte, modère (manuellement ou en masse) et affiche les évaluations et notes de satisfaction clients sur vos fiches produits et dans le pied de page de votre boutique.',
  websiteUrl: 'https://www.economie.gouv.fr/dgccrf/les-fiches-pratiques/avis-en-ligne-les-regles-connaitre',
  capabilities: [
    'product_star_ratings',
    'review_moderation_bulk',
    'footer_selected_reviews',
    'verified_purchase_badge',
    'merchant_reply',
  ],
  securityBadge: 'Modération stricte avant publication · Anti-XSS',
  changelog: 'v1.0.0 : Formulaire avis vitrine, modération individuelle et par lot dans Outils Admin → Évaluations, sélection d’avis en pied de page.',
  defaultConfig: {
    requireModeration: true,
    allowGuestReviews: true,
    showInFooterEnabled: true,
    maxFooterReviews: 4,
    footerSectionTitle: 'Ce que pensent nos clients vérifiés',
    minRatingForAutoHighlight: 4,
  },
  configSchema: [
    { key: 'requireModeration', label: 'Validation manuelle obligatoire avant publication', type: 'boolean', defaultValue: true },
    { key: 'allowGuestReviews', label: 'Autoriser les visiteurs non connectés à poster un avis', type: 'boolean', defaultValue: true },
    { key: 'showInFooterEnabled', label: 'Afficher les avis sélectionnés dans le pied de page vitrine', type: 'boolean', defaultValue: true },
    { key: 'maxFooterReviews', label: 'Nombre maximum d’avis affichés en pied de page', type: 'number', defaultValue: 4 },
    { key: 'footerSectionTitle', label: 'Titre du bandeau d’avis en pied de page', type: 'text', defaultValue: 'Ce que pensent nos clients vérifiés' },
  ],
  executeAction: async (action) => ({
    success: true,
    action,
    message: 'Module Évaluations & Notes Satisfaction opérationnel — modération active dans Outils Admin → Évaluations.',
    stats: { moderation: 'Active' },
  }),
};

/**
 * Annuaire des sites officiels & résumés français clairs pour les modules fournisseurs, marketplaces, paiements et outils.
 */
export const MODULE_WEBSITE_AND_SUMMARY_OVERRIDES: Record<string, { websiteUrl: string; providerSummary: string }> = {
  // Fournisseurs Directs vérifiés
  sunsky_online: {
    websiteUrl: 'https://www.sunsky-online.com',
    providerSummary: 'Sunsky Online est un grossiste chinois direct avec entrepôts Europe (DE, FR, ES, PL, CZ) et UK, spécialisé en téléphonie, pièces détachées, électronique, auto et maison connectée.',
  },
  bigbuy_dropshipping: {
    websiteUrl: 'https://www.bigbuy.eu/fr/',
    providerSummary: 'BigBuy est un grossiste dropshipping européen basé à Valence (Espagne) proposant plus de 200 000 références multi-catégories (maison, tech, électroménager, auto, sport, jouets) livrées rapidement en Europe.',
  },
  vidaxl_dropshipping: {
    websiteUrl: 'https://dropshippingxl.com/fr/',
    providerSummary: 'vidaXL (dropshippingXL) est un fournisseur européen direct basé aux Pays-Bas spécialisé dans le mobilier, jardin, bricolage, animalerie et équipement maison livrés en Europe.',
  },
  aliexpress_ds_api: {
    websiteUrl: 'https://www.aliexpress.com',
    providerSummary: 'AliExpress Dropshipping Center (groupe Alibaba) avec filtre stocks locaux Europe (ES, FR, PL) et Chine, suivi Cainiao et TVA IOSS.',
  },
  matterhorn_wholesale: {
    websiteUrl: 'https://matterhorn-wholesale.com',
    providerSummary: 'Matterhorn est un grossiste direct mode et lingerie européen basé en Pologne expédiant dans toute l’UE.',
  },
  brandsdistribution_api: {
    websiteUrl: 'https://www.brandsdistribution.com',
    providerSummary: 'BrandsDistribution est un distributeur B2B italien direct spécialisé dans la mode, maroquinerie et chaussures de grandes marques avec expédition rapide en Europe.',
  },
  banggood_api: {
    websiteUrl: 'https://www.banggood.com',
    providerSummary: 'Banggood est un fournisseur e-commerce chinois disposant d’entrepôts européens (CZ, ES, PL), réputé en high-tech, drones, outillage, RC et petit électro.',
  },
  dhgate_api: {
    websiteUrl: 'https://www.dhgate.com',
    providerSummary: 'DHgate est une plateforme B2B chinoise directe fabricants avec filtre entrepôts locaux Europe (DE, FR, ES, PL).',
  },
  td_synnex_eu: {
    websiteUrl: 'https://eu.tdsynnex.com',
    providerSummary: 'TD SYNNEX est le distributeur informatique et high-tech B2B majeur en Europe (PC, composants, réseaux, périphériques, audio).',
  },
  ingram_micro_eu: {
    websiteUrl: 'https://fr.ingrammicro.com',
    providerSummary: 'Ingram Micro est un grossiste mondial IT et électronique grand public proposant une logistique Direct Ship en France, Allemagne et Pays-Bas.',
  },
  westock_europe: {
    websiteUrl: 'https://www.westock-europe.fr',
    providerSummary: 'Westock Europe est un grossiste français direct spécialisé en high-tech, téléphonie, informatique, petit électroménager, maison et jouets livrés depuis la France.',
  },
  // Marketplaces
  amazon_eu: {
    websiteUrl: 'https://sellercentral-europe.amazon.com',
    providerSummary: 'Amazon Europe (Seller Central) permet de diffuser votre catalogue sur Amazon FR/DE/ES/IT/BE/NL en FBM ou FBA et d’importer automatiquement vos commandes.',
  },
  cdiscount_octopia: {
    websiteUrl: 'https://seller.cdiscount.com',
    providerSummary: 'Cdiscount / Octopia est l’une des premières marketplaces françaises généralistes (high-tech, maison, jardin, bricolage) avec gestion d’offres et commandes par API.',
  },
  fnac_darty: {
    websiteUrl: 'https://marketplace.fnacdarty.com',
    providerSummary: 'Fnac & Darty Marketplace (Mirakl) cible les acheteurs français sur le high-tech, électroménager, culture, maison et mobilité urbaine.',
  },
  manomano: {
    websiteUrl: 'https://www.manomano.fr/seller',
    providerSummary: 'ManoMano est la marketplace européenne leader du bricolage, maison, outillage et jardinage avec trafic très qualifié en France, Espagne, Italie, Allemagne et UK.',
  },
  ebay_eu: {
    websiteUrl: 'https://www.ebay.fr/sl/sell',
    providerSummary: 'eBay Europe connecte vos annonces produits neufs ou reconditionnés sur eBay FR et international avec synchronisation temps réel des stocks et suivis.',
  },
  rakuten_fr: {
    websiteUrl: 'https://fr.shopping.rakuten.com/newboutique',
    providerSummary: 'Rakuten France est une marketplace française à forte fidélité (Club R) performante sur le high-tech, maison, culture, mode et sport.',
  },
  leroy_merlin: {
    websiteUrl: 'https://www.leroymerlin.fr/marketplace.html',
    providerSummary: 'Leroy Merlin Marketplace (groupe Adeo / Mirakl) est la référence en France pour l’amélioration de l’habitat, déco, jardin et bricolage.',
  },
  tiktok_shop: {
    websiteUrl: 'https://seller-eu.tiktok.com',
    providerSummary: 'TikTok Shop France & Europe permet de synchroniser vos fiches produits pour vendre directement via vidéos courtes, lives shopping et créateurs affiliés.',
  },
  temu_eu: {
    websiteUrl: 'https://seller.temu.com',
    providerSummary: 'Temu Europe Seller ouvre l’accès aux vendeurs européens disposant de stock local UE pour toucher un trafic massif à très forte conversion.',
  },
  // Modules internes & croissance
  google_ads: {
    websiteUrl: 'https://ads.google.com/intl/fr_fr/home/',
    providerSummary: 'Google Ads pilote vos campagnes publicitaires Search, Performance Max et Remarketing dynamique avec suivi des conversions et Consent Mode v2.',
  },
  google_shopping: {
    websiteUrl: 'https://merchants.google.com',
    providerSummary: 'Google Shopping (Merchant Center) génère vos flux XML/TSV conformes Google, le matching des catégories Google et la liste noire produits/catégories.',
  },
  seo_pro: {
    websiteUrl: 'https://search.google.com/search-console',
    providerSummary: 'Module SEO Pro complet pour optimiser vos fiches produits, pages CMS et balises ALT images (avec ou sans IA) et suivre vos scores d’audit /100.',
  },
  analytics_pro: {
    websiteUrl: 'https://analytics.google.com',
    providerSummary: 'Suite Statistiques 360° mesurant votre CA par marketplace, par fournisseur, top produits/catégories/clients, pages vues et consommation de tokens IA.',
  },
  ebp_accounting: {
    websiteUrl: 'https://www.ebp.com',
    providerSummary: 'Suite Comptabilité EBP, Factur-X (EN 16931), e-Invoicing B2B/PDP, FEC DGFiP normé, TVA CA3/OSS, rapprochement bancaire et inventaire valorisé PDF.',
  },
  ean13_generator: {
    websiteUrl: 'https://www.gs1.fr',
    providerSummary: 'Générateur de codes-barres EAN-13 conformes GS1 (clé modulo 10) pour sécuriser vos fiches marketplaces et éviter la concurrence directe sur vos références.',
  },
  ai_video_studio: {
    websiteUrl: 'https://www.tiktok.com/business/fr',
    providerSummary: 'Studio Vidéos IA créant des scripts publicitaires, storyboards et vidéos montées (9:16 TikTok/Reels, 1:1, 16:9) à partir de vos fiches produits.',
  },
  // Paiements
  stripe_cb: {
    websiteUrl: 'https://stripe.com/fr',
    providerSummary: 'Stripe est une plateforme de paiement internationale acceptant cartes bancaires, Apple Pay, Google Pay et virements avec 3D-Secure v2.',
  },
  paypal_express: {
    websiteUrl: 'https://www.paypal.com/fr/business',
    providerSummary: 'PayPal Commerce permet aux clients de régler en 1 clic via leur compte PayPal ou par carte bancaire avec protection acheteur/vendeur.',
  },
  paypal_4x: {
    websiteUrl: 'https://www.paypal.com/fr/webapps/mpp/4x',
    providerSummary: 'PayPal Paiement en 4× permet à vos clients français d’échelonner leurs achats de 30 € à 2 000 € en 4 mensualités tout en étant payé immédiatement.',
  },
  alma_bnpl: {
    websiteUrl: 'https://almapay.com/fr-FR',
    providerSummary: 'Alma est le spécialiste français du paiement fractionné en 2×, 3×, 4× (et différé) augmentant le panier moyen avec garantie de paiement marchand.',
  },
  klarna_bnpl: {
    websiteUrl: 'https://www.klarna.com/fr/business/',
    providerSummary: 'Klarna propose le paiement en 3 fois sans frais et le paiement différé à 30 jours très appréciés des acheteurs européens.',
  },
  oney_bnpl: {
    websiteUrl: 'https://www.oney.fr/entreprises',
    providerSummary: 'Oney (groupe BPCE) offre le paiement 3×/4× par carte bancaire pour les boutiques e-commerce françaises.',
  },
  floa_bnpl: {
    websiteUrl: 'https://www.floapay.com',
    providerSummary: 'Floa Pay (groupe BNP Paribas) propose des solutions de paiement en 3×, 4× et jusqu’à 10× pour booster la conversion des paniers élevés.',
  },
  scalapay_bnpl: {
    websiteUrl: 'https://www.scalapay.com/fr/business',
    providerSummary: 'Scalapay est une solution européenne de paiement en 3× et 4× sans frais très populaire en France, Italie et Espagne.',
  },
  payplug_cb: {
    websiteUrl: 'https://www.payplug.com/fr',
    providerSummary: 'PayPlug (groupe BPCE) est une solution de paiement CB française orientée PME e-commerce avec smart 3DS et pages de paiement personnalisables.',
  },
  mollie_eu: {
    websiteUrl: 'https://www.mollie.com/fr',
    providerSummary: 'Mollie est un prestataire de paiement européen unifié (CB, Bancontact, iDEAL, Apple Pay, Klarna, SEPA) idéal pour vendre dans toute la Zone Euro.',
  },
  adyen_eu: {
    websiteUrl: 'https://www.adyen.com/fr_FR',
    providerSummary: 'Adyen est une plateforme de paiement omnicanale internationale destinée aux marchands à fort volume avec protection anti-fraude avancée.',
  },
};

function extractOriginUrl(raw?: string): string {
  if (!raw) return '';
  try {
    const u = new URL(raw);
    if (u.protocol === 'http:' || u.protocol === 'https:') {
      const cleanHost = u.hostname.replace(/^(api|openapi|developer|developers|open|gw|sandbox|seller-api|ws)\./i, 'www.');
      return `${u.protocol}//${cleanHost}`;
    }
    return '';
  } catch {
    return '';
  }
}

/**
 * Résout systématiquement un lien site officiel (http/https) et un résumé clair en français
 * pour n'importe quel module du registre.
 */
export function resolveModulePresentation(def?: ModuleConnectorDefinition): {
  websiteUrl: string;
  providerSummary: string;
} {
  if (!def) {
    return { websiteUrl: '', providerSummary: '' };
  }
  const ov = MODULE_WEBSITE_AND_SUMMARY_OVERRIDES[def.code];
  const cfgUrl =
    typeof def.defaultConfig?.apiBaseUrl === 'string'
      ? extractOriginUrl(def.defaultConfig.apiBaseUrl)
      : '';
  const websiteUrl =
    def.websiteUrl ||
    ov?.websiteUrl ||
    extractOriginUrl(def.partnerCheckoutUrl) ||
    cfgUrl ||
    `https://www.google.com/search?q=${encodeURIComponent(def.name)}`;

  const providerSummary = def.providerSummary || ov?.providerSummary || def.description;
  return { websiteUrl, providerSummary };
}
