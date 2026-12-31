import express from 'express';
import crypto from 'crypto';
import net from 'node:net';
import { z } from 'zod';
import { eq, desc, asc, inArray } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  orders,
  orderItems,
  orderStatuses,
  orderHistory,
  carriers,
  customers,
  products,
  productVariants,
  companySettings,
  accountingEntries,
  pickingWaves,
  shippingPackages,
  shippingLabels,
  consumables,
  type ShippingRecipientSnapshot,
  type ShippingCustomsData,
} from '../db/schema.ts';
import type { AuthRequest } from '../middleware/auth.ts';
import { buildOrderStatusUpdateEmail, sendTransactionalEmail } from './emailService.ts';
import { formatDateFr } from '../lib/dateFormat.ts';
import {
  ensureConsumablesSeeded,
  loadConsumablesAlertsConfig,
  notifyConsumablesLowStockByEmailIfEnabled,
} from './consumablesRoutes.ts';

export type ShippingServiceCode =
  | 'lettre_verte_suivie'
  | 'lettre_plus_suivie'
  | 'colissimo_domicile'
  | 'colissimo_signature'
  | 'colissimo_relais'
  | 'chronopost_13'
  | 'chronopost_18'
  | 'chronopost_relais'
  | 'mondial_relay';

export interface ShippingServiceCatalogItem {
  code: ShippingServiceCode;
  name: string;
  carrierLabel: string;
  carrierMatchKeywords: string[];
  defaultTrackingUrl: string;
  maxWeightKg: number;
  maxThicknessCm: number | null; // 3 cm pour Lettre Suivie
  isPickupPoint: boolean;
  delayLabel: string;
  trackingPrefix: string;
  supportsNoContractAggregator: boolean;
}

export const SHIPPING_SERVICES: ShippingServiceCatalogItem[] = [
  {
    code: 'lettre_verte_suivie',
    name: 'Lettre Verte Suivie (≤ 3 cm)',
    carrierLabel: 'Lettre Suivie La Poste',
    carrierMatchKeywords: ['lettre_suivie', 'lettre suivie', 'lettre verte'],
    defaultTrackingUrl: 'https://www.laposte.fr/outils/suivre-vos-envois?code=@',
    maxWeightKg: 2,
    maxThicknessCm: 3,
    isPickupPoint: false,
    delayLabel: '48h à 72h ouvrées (Boîte aux lettres)',
    trackingPrefix: '1L',
    supportsNoContractAggregator: false,
  },
  {
    code: 'lettre_plus_suivie',
    name: 'Lettre Services Plus Suivie (≤ 3 cm)',
    carrierLabel: 'Lettre Suivie La Poste',
    carrierMatchKeywords: ['lettre_suivie', 'lettre suivie', 'services plus'],
    defaultTrackingUrl: 'https://www.laposte.fr/outils/suivre-vos-envois?code=@',
    maxWeightKg: 2,
    maxThicknessCm: 3,
    isPickupPoint: false,
    delayLabel: '24h à 48h ouvrées + alertes SMS/Email',
    trackingPrefix: '1H',
    supportsNoContractAggregator: false,
  },
  {
    code: 'colissimo_domicile',
    name: 'Colissimo Domicile (Sans signature)',
    carrierLabel: 'Colissimo Domicile Suivi',
    carrierMatchKeywords: ['colissimo_home', 'colissimo domicile', 'colissimo'],
    defaultTrackingUrl: 'https://www.laposte.fr/outils/suivre-vos-envois?code=@',
    maxWeightKg: 30,
    maxThicknessCm: null,
    isPickupPoint: false,
    delayLabel: '48h ouvrées (France Métro)',
    trackingPrefix: '6A',
    supportsNoContractAggregator: true,
  },
  {
    code: 'colissimo_signature',
    name: 'Colissimo Domicile (Avec signature)',
    carrierLabel: 'Colissimo Domicile Suivi',
    carrierMatchKeywords: ['colissimo_signature', 'colissimo_home', 'colissimo'],
    defaultTrackingUrl: 'https://www.laposte.fr/outils/suivre-vos-envois?code=@',
    maxWeightKg: 30,
    maxThicknessCm: null,
    isPickupPoint: false,
    delayLabel: '48h ouvrées contre signature',
    trackingPrefix: '8R',
    supportsNoContractAggregator: true,
  },
  {
    code: 'colissimo_relais',
    name: 'Colissimo Point Retrait / Pickup',
    carrierLabel: 'Colissimo Point Retrait',
    carrierMatchKeywords: ['colissimo_relais', 'colissimo_pickup', 'colissimo'],
    defaultTrackingUrl: 'https://www.laposte.fr/outils/suivre-vos-envois?code=@',
    maxWeightKg: 20,
    maxThicknessCm: null,
    isPickupPoint: true,
    delayLabel: '48h en Bureau de Poste / Pickup',
    trackingPrefix: '6C',
    supportsNoContractAggregator: true,
  },
  {
    code: 'chronopost_13',
    name: 'Chronopost Chrono 13 (Express J+1)',
    carrierLabel: 'Chronopost Express 24h',
    carrierMatchKeywords: ['chronopost_24h', 'chronopost_13', 'chronopost'],
    defaultTrackingUrl: 'https://www.chronopost.fr/tracking-no-cms/suivi-page?listeNumerosLT=@',
    maxWeightKg: 30,
    maxThicknessCm: null,
    isPickupPoint: false,
    delayLabel: 'Lendemain avant 13h',
    trackingPrefix: 'XY',
    supportsNoContractAggregator: true,
  },
  {
    code: 'chronopost_18',
    name: 'Chronopost Chrono 18 (Express J+1)',
    carrierLabel: 'Chronopost Express 24h',
    carrierMatchKeywords: ['chronopost_18', 'chronopost_24h', 'chronopost'],
    defaultTrackingUrl: 'https://www.chronopost.fr/tracking-no-cms/suivi-page?listeNumerosLT=@',
    maxWeightKg: 30,
    maxThicknessCm: null,
    isPickupPoint: false,
    delayLabel: 'Lendemain avant 18h',
    trackingPrefix: 'XT',
    supportsNoContractAggregator: true,
  },
  {
    code: 'chronopost_relais',
    name: 'Chronopost Shop2Shop / Chrono Relais',
    carrierLabel: 'Chronopost Relais',
    carrierMatchKeywords: ['chronopost_relais', 'shop2shop', 'chronopost'],
    defaultTrackingUrl: 'https://www.chronopost.fr/tracking-no-cms/suivi-page?listeNumerosLT=@',
    maxWeightKg: 20,
    maxThicknessCm: null,
    isPickupPoint: true,
    delayLabel: '24h à 48h en Point Relais Pickup',
    trackingPrefix: 'XW',
    supportsNoContractAggregator: true,
  },
  {
    code: 'mondial_relay',
    name: 'Mondial Relay (Point Relais / Locker)',
    carrierLabel: 'Mondial Relay Point Relais',
    carrierMatchKeywords: ['mondial_relay', 'mondial relay'],
    defaultTrackingUrl: 'https://www.mondialrelay.fr/suivi-de-colis/?numeroExpedition=@',
    maxWeightKg: 30,
    maxThicknessCm: null,
    isPickupPoint: true,
    delayLabel: '3 à 5 jours ouvrés en Relais',
    trackingPrefix: 'MR',
    supportsNoContractAggregator: true,
  },
];

const SERVICE_BY_CODE = new Map(SHIPPING_SERVICES.map((s) => [s.code, s]));

interface InternalShippingHubConfig {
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
  boxtalPassword: string;
  boxtalApiKey: string;
  sendcloudPublicKey: string;
  sendcloudSecretKey: string;
  packlinkApiKey: string;
  laposteOkapiKey: string;
  laposteContractNumber: string;
}

const DEFAULT_SHIPPING_HUB_CONFIG: InternalShippingHubConfig = {
  activeProvider: 'native_sandbox',
  environment: 'sandbox',
  defaultLabelFormat: '10x15',
  autoTargetOrderStatusId: null,
  autoSendTrackingEmail: true,
  autoOptimizeCheaperService: true,
  allowDowngradeColissimoToLettreSuivie: true,
  defaultHandlingMarkupEur: 0.9,
  defaultHandlingMarkupPct: 0,
  autoBookAccountingExpense: false,
  senderOverrideEnabled: false,
  senderName: '',
  senderAddress: '',
  senderPostalCode: '',
  senderCity: '',
  senderCountryIso: 'FR',
  senderPhone: '',
  senderEmail: '',
  boxtalLogin: '',
  boxtalPassword: '',
  boxtalApiKey: '',
  sendcloudPublicKey: '',
  sendcloudSecretKey: '',
  packlinkApiKey: '',
  laposteOkapiKey: '',
  laposteContractNumber: '',
};

const DEFAULT_WAREHOUSE_PACKAGES = [
  {
    code: 'ENV_LS_A5',
    name: 'Enveloppe Bulle Lettre Suivie A5 (≤ 3 cm)',
    packageType: 'envelope',
    carrierHint: 'lettre_suivie',
    maxLengthCm: 22,
    maxWidthCm: 16,
    maxHeightCm: 3,
    tareWeightGrams: 18,
    maxWeightKg: 0.5,
    packagingCostHt: 0.18,
    isLettreSuivieCompatible: true,
    isDefault: false,
    isActive: true,
    sortOrder: 1,
  },
  {
    code: 'ENV_LS_A4',
    name: 'Enveloppe Bulle Lettre Suivie A4 (≤ 3 cm)',
    packageType: 'envelope',
    carrierHint: 'lettre_suivie',
    maxLengthCm: 32,
    maxWidthCm: 24,
    maxHeightCm: 3,
    tareWeightGrams: 32,
    maxWeightKg: 2,
    packagingCostHt: 0.28,
    isLettreSuivieCompatible: true,
    isDefault: false,
    isActive: true,
    sortOrder: 2,
  },
  {
    code: 'BOITE_EXTRA_PLATE',
    name: 'Boîte Extra-Plate Lettre Suivie (25×18×3 cm)',
    packageType: 'extra_flat',
    carrierHint: 'lettre_suivie',
    maxLengthCm: 25,
    maxWidthCm: 18,
    maxHeightCm: 3,
    tareWeightGrams: 55,
    maxWeightKg: 2,
    packagingCostHt: 0.42,
    isLettreSuivieCompatible: true,
    isDefault: false,
    isActive: true,
    sortOrder: 3,
  },
  {
    code: 'CARTON_COLISSIMO_S',
    name: 'Carton Colissimo S (20×15×10 cm)',
    packageType: 'box',
    carrierHint: 'colissimo',
    maxLengthCm: 20,
    maxWidthCm: 15,
    maxHeightCm: 10,
    tareWeightGrams: 95,
    maxWeightKg: 5,
    packagingCostHt: 0.55,
    isLettreSuivieCompatible: false,
    isDefault: true,
    isActive: true,
    sortOrder: 4,
  },
  {
    code: 'CARTON_STANDARD_M',
    name: 'Carton Standard M (35×25×18 cm)',
    packageType: 'box',
    carrierHint: 'any',
    maxLengthCm: 35,
    maxWidthCm: 25,
    maxHeightCm: 18,
    tareWeightGrams: 180,
    maxWeightKg: 15,
    packagingCostHt: 0.85,
    isLettreSuivieCompatible: false,
    isDefault: false,
    isActive: true,
    sortOrder: 5,
  },
  {
    code: 'CARTON_GRAND_L',
    name: 'Grand Carton L (50×40×30 cm)',
    packageType: 'box',
    carrierHint: 'any',
    maxLengthCm: 50,
    maxWidthCm: 40,
    maxHeightCm: 30,
    tareWeightGrams: 340,
    maxWeightKg: 30,
    packagingCostHt: 1.45,
    isLettreSuivieCompatible: false,
    isDefault: false,
    isActive: true,
    sortOrder: 6,
  },
  {
    code: 'CARTON_XL',
    name: 'Carton Volumineux XL (60×40×40 cm)',
    packageType: 'box',
    carrierHint: 'any',
    maxLengthCm: 60,
    maxWidthCm: 40,
    maxHeightCm: 40,
    tareWeightGrams: 520,
    maxWeightKg: 30,
    packagingCostHt: 2.1,
    isLettreSuivieCompatible: false,
    isDefault: false,
    isActive: true,
    sortOrder: 7,
  },
];

async function ensureDefaultPackagesSeeded() {
  const existing = await db.select().from(shippingPackages).limit(1);
  if (existing.length === 0) {
    await db.insert(shippingPackages).values(DEFAULT_WAREHOUSE_PACKAGES).onConflictDoNothing();
  }
}

function getZoneBucket(countryIso: string): 'fr' | 'eu' | 'world' {
  const iso = (countryIso || 'FR').trim().toUpperCase();
  if (iso === 'FR' || iso === 'MC') return 'fr';
  const euSet = new Set([
    'BE', 'LU', 'DE', 'NL', 'ES', 'IT', 'PT', 'AT', 'IE', 'DK', 'SE', 'FI',
    'PL', 'CZ', 'SK', 'HU', 'RO', 'BG', 'HR', 'SI', 'GR', 'EE', 'LV', 'LT', 'MT', 'CY',
  ]);
  if (euSet.has(iso)) return 'eu';
  return 'world';
}

/**
 * Grilles tarifaires estimatives HT (La Poste / Colissimo / Chronopost / Mondial Relay + remise agrégateur sans contrat).
 * Permet au magasinier de comparer les coûts réels avant expédition et calculer sa marge sur les frais de port.
 */
export function calculateCarrierTariffHt(params: {
  serviceCode: ShippingServiceCode;
  weightKg: number;
  countryIso: string;
  provider: InternalShippingHubConfig['activeProvider'];
  insuranceEur?: number;
  parcelsCount?: number;
}): { eligible: boolean; reason?: string; costHt: number; publicGridHt: number } {
  const svc = SERVICE_BY_CODE.get(params.serviceCode);
  if (!svc) return { eligible: false, reason: 'Service inconnu', costHt: 0, publicGridHt: 0 };

  const w = Math.max(0.02, Number(params.weightKg || 0.3));
  const parcels = Math.max(1, Number(params.parcelsCount || 1));
  const perParcelW = w / parcels;
  const zone = getZoneBucket(params.countryIso);

  if (perParcelW > svc.maxWeightKg) {
    return {
      eligible: false,
      reason: `Poids/colis (${perParcelW.toFixed(2)} kg) > limite ${svc.maxWeightKg} kg`,
      costHt: 0,
      publicGridHt: 0,
    };
  }

  let baseHt = 0;

  if (params.serviceCode === 'lettre_verte_suivie' || params.serviceCode === 'lettre_plus_suivie') {
    const plusSurcharge = params.serviceCode === 'lettre_plus_suivie' ? 1.45 : 0;
    if (zone === 'fr') {
      if (perParcelW <= 0.02) baseHt = 1.79;
      else if (perParcelW <= 0.1) baseHt = 2.98;
      else if (perParcelW <= 0.25) baseHt = 4.68;
      else if (perParcelW <= 0.5) baseHt = 6.2;
      else if (perParcelW <= 1) baseHt = 7.75;
      else baseHt = 9.45;
    } else if (zone === 'eu') {
      if (perParcelW <= 0.02) baseHt = 4.8;
      else if (perParcelW <= 0.1) baseHt = 6.9;
      else if (perParcelW <= 0.25) baseHt = 9.9;
      else if (perParcelW <= 0.5) baseHt = 13.8;
      else baseHt = 18.5;
    } else {
      if (perParcelW <= 0.1) baseHt = 8.9;
      else if (perParcelW <= 0.5) baseHt = 16.5;
      else baseHt = 24.9;
    }
    baseHt += plusSurcharge;
  } else if (
    params.serviceCode === 'colissimo_domicile' ||
    params.serviceCode === 'colissimo_signature' ||
    params.serviceCode === 'colissimo_relais'
  ) {
    if (zone === 'fr') {
      if (perParcelW <= 0.25) baseHt = 4.16;
      else if (perParcelW <= 0.5) baseHt = 5.58;
      else if (perParcelW <= 0.75) baseHt = 6.45;
      else if (perParcelW <= 1) baseHt = 7.12;
      else if (perParcelW <= 2) baseHt = 8.21;
      else if (perParcelW <= 5) baseHt = 12.62;
      else if (perParcelW <= 10) baseHt = 18.33;
      else if (perParcelW <= 15) baseHt = 23.16;
      else baseHt = 28.9;
    } else if (zone === 'eu') {
      if (perParcelW <= 0.5) baseHt = 11.4;
      else if (perParcelW <= 1) baseHt = 13.9;
      else if (perParcelW <= 2) baseHt = 15.8;
      else if (perParcelW <= 5) baseHt = 20.4;
      else if (perParcelW <= 10) baseHt = 33.5;
      else baseHt = 49.0;
    } else {
      if (perParcelW <= 0.5) baseHt = 23.5;
      else if (perParcelW <= 1) baseHt = 27.9;
      else if (perParcelW <= 2) baseHt = 36.2;
      else if (perParcelW <= 5) baseHt = 52.0;
      else baseHt = 84.0;
    }
    if (params.serviceCode === 'colissimo_signature') baseHt += 1.25;
    if (params.serviceCode === 'colissimo_relais' && zone === 'fr') baseHt = Math.max(3.65, baseHt - 0.85);
  } else if (
    params.serviceCode === 'chronopost_13' ||
    params.serviceCode === 'chronopost_18' ||
    params.serviceCode === 'chronopost_relais'
  ) {
    if (params.serviceCode === 'chronopost_relais') {
      if (zone !== 'fr' && zone !== 'eu') {
        return { eligible: false, reason: 'Shop2Shop disponible FR / UE uniquement', costHt: 0, publicGridHt: 0 };
      }
      if (perParcelW <= 1) baseHt = 4.95;
      else if (perParcelW <= 2) baseHt = 5.95;
      else if (perParcelW <= 4) baseHt = 7.95;
      else if (perParcelW <= 10) baseHt = 11.9;
      else baseHt = 16.5;
      if (zone === 'eu') baseHt += 4.5;
    } else {
      if (zone === 'fr') {
        if (perParcelW <= 1) baseHt = 16.9;
        else if (perParcelW <= 2) baseHt = 19.5;
        else if (perParcelW <= 5) baseHt = 24.9;
        else if (perParcelW <= 10) baseHt = 32.5;
        else baseHt = 44.0;
      } else if (zone === 'eu') {
        if (perParcelW <= 2) baseHt = 26.0;
        else if (perParcelW <= 5) baseHt = 34.0;
        else baseHt = 48.0;
      } else {
        if (perParcelW <= 2) baseHt = 42.0;
        else baseHt = 68.0;
      }
      if (params.serviceCode === 'chronopost_18') baseHt = Math.max(9.9, baseHt - 2.4);
    }
  } else if (params.serviceCode === 'mondial_relay') {
    if (zone === 'world') {
      return { eligible: false, reason: 'Mondial Relay limité FR / UE proche', costHt: 0, publicGridHt: 0 };
    }
    if (perParcelW <= 0.5) baseHt = 3.58;
    else if (perParcelW <= 1) baseHt = 4.16;
    else if (perParcelW <= 2) baseHt = 4.99;
    else if (perParcelW <= 3) baseHt = 5.49;
    else if (perParcelW <= 5) baseHt = 6.95;
    else if (perParcelW <= 10) baseHt = 11.2;
    else baseHt = 16.9;
    if (zone === 'eu') baseHt += 2.8;
  }

  const publicGridHt = Number((baseHt * parcels).toFixed(2));

  // Remise négociée moyenne des agrégateurs API sans contrat (Boxtal / Sendcloud / Packlink) sur colis
  const isAggregatorDiscounted =
    svc.supportsNoContractAggregator &&
    (params.provider === 'boxtal' || params.provider === 'sendcloud' || params.provider === 'packlink');
  const discountFactor = isAggregatorDiscounted ? 0.82 : 1;

  const insFee = params.insuranceEur && params.insuranceEur > 0 ? Math.max(1.5, Number((params.insuranceEur * 0.012).toFixed(2))) : 0;
  const costHt = Number((publicGridHt * discountFactor + insFee).toFixed(2));

  return { eligible: true, costHt, publicGridHt };
}

function suggestBestPackageAndService(params: {
  items: Array<{
    quantity: number;
    weightKg: number;
    lengthCm: number;
    widthCm: number;
    heightCm: number;
  }>;
  packages: Array<typeof shippingPackages.$inferSelect>;
  originalCarrierCode: string;
  originalCarrierName: string;
  countryIso: string;
  provider: InternalShippingHubConfig['activeProvider'];
  allowDowngradeToLettreSuivie: boolean;
}) {
  const activePackages = params.packages.filter((p) => p.isActive);
  let totalItemsWeightKg = 0;
  let totalVolumeCm3 = 0;
  let maxItemLength = 0;
  let maxItemWidth = 0;
  let maxItemMinThickness = 0; // plus petite dimension de chaque article (s'il tient à plat)

  for (const it of params.items) {
    const qty = Math.max(1, Number(it.quantity || 1));
    const w = Math.max(0.05, Number(it.weightKg || 0.3));
    const dims = [
      Math.max(1, Number(it.lengthCm || 15)),
      Math.max(1, Number(it.widthCm || 10)),
      Math.max(0.5, Number(it.heightCm || 5)),
    ].sort((a, b) => b - a); // L >= l >= h

    totalItemsWeightKg += w * qty;
    totalVolumeCm3 += dims[0] * dims[1] * dims[2] * qty;
    if (dims[0] > maxItemLength) maxItemLength = dims[0];
    if (dims[1] > maxItemWidth) maxItemWidth = dims[1];
    if (dims[2] > maxItemMinThickness) maxItemMinThickness = dims[2];
  }

  // Volume effectif avec marge de calage de 18%
  const neededVolumeCm3 = totalVolumeCm3 * 1.18;
  // Épaisseur cumulée estimée si empilé à plat
  const totalThicknessIfFlat = params.items.reduce((acc, it) => {
    const dims = [
      Math.max(1, Number(it.lengthCm || 15)),
      Math.max(1, Number(it.widthCm || 10)),
      Math.max(0.5, Number(it.heightCm || 5)),
    ].sort((a, b) => a - b);
    return acc + dims[0] * Math.max(1, Number(it.quantity || 1));
  }, 0);

  const canFitLettreSuivieGeom =
    totalItemsWeightKg <= 1.92 &&
    totalThicknessIfFlat <= 2.95 &&
    maxItemLength <= 31 &&
    maxItemWidth <= 23;

  // Trouver le plus petit emballage actif capable de contenir la commande
  const sortedByVolume = [...activePackages].sort((a, b) => {
    const va = a.maxLengthCm * a.maxWidthCm * a.maxHeightCm;
    const vb = b.maxLengthCm * b.maxWidthCm * b.maxHeightCm;
    return va - vb;
  });

  let suggestedPackage = sortedByVolume.find((pkg) => {
    const pkgDims = [pkg.maxLengthCm, pkg.maxWidthCm, pkg.maxHeightCm].sort((a, b) => b - a);
    const pkgVol = pkg.maxLengthCm * pkg.maxWidthCm * pkg.maxHeightCm;
    const totalW = totalItemsWeightKg + (pkg.tareWeightGrams || 0) / 1000;
    if (totalW > pkg.maxWeightKg) return false;
    if (pkg.isLettreSuivieCompatible && !canFitLettreSuivieGeom) return false;
    if (maxItemLength > pkgDims[0] || maxItemWidth > pkgDims[1] || maxItemMinThickness > pkgDims[2]) return false;
    return pkgVol >= neededVolumeCm3;
  });

  if (!suggestedPackage) {
    suggestedPackage =
      sortedByVolume.find((p) => !p.isLettreSuivieCompatible && totalItemsWeightKg <= p.maxWeightKg) ||
      sortedByVolume[sortedByVolume.length - 1] ||
      activePackages[0];
  }

  const tareKg = suggestedPackage ? (suggestedPackage.tareWeightGrams || 0) / 1000 : 0.08;
  const totalWeightKg = Number(Math.max(0.05, totalItemsWeightKg + tareKg).toFixed(3));
  const dimsOut = suggestedPackage
    ? {
        lengthCm: suggestedPackage.maxLengthCm,
        widthCm: suggestedPackage.maxWidthCm,
        heightCm: suggestedPackage.maxHeightCm,
      }
    : { lengthCm: 20, widthCm: 15, heightCm: 10 };

  // Mapper le transporteur choisi par le client vers un serviceCode
  const orig = `${params.originalCarrierCode} ${params.originalCarrierName}`.toLowerCase();
  let defaultServiceCode: ShippingServiceCode = 'colissimo_domicile';
  if (/chrono.*relais|shop2shop/.test(orig)) defaultServiceCode = 'chronopost_relais';
  else if (/chrono/.test(orig)) defaultServiceCode = 'chronopost_13';
  else if (/mondial/.test(orig)) defaultServiceCode = 'mondial_relay';
  else if (/colissimo.*(relais|retrait|pickup|bureau)/.test(orig)) defaultServiceCode = 'colissimo_relais';
  else if (/services\s*plus/.test(orig)) defaultServiceCode = 'lettre_plus_suivie';
  else if (/lettre|suivi/.test(orig)) defaultServiceCode = 'lettre_verte_suivie';

  // Si client a pris Lettre Suivie mais que ça dépasse 3 cm ou 2 kg -> bascule obligatoire vers Colissimo Domicile
  let optimizationNotice = '';
  let recommendedServiceCode: ShippingServiceCode = defaultServiceCode;

  if (
    (defaultServiceCode === 'lettre_verte_suivie' || defaultServiceCode === 'lettre_plus_suivie') &&
    !canFitLettreSuivieGeom
  ) {
    recommendedServiceCode = 'colissimo_domicile';
    optimizationNotice = 'Hors gabarit Lettre Suivie (> 3 cm ou > 2 kg) → bascule conseillée vers Colissimo.';
  } else if (
    params.allowDowngradeToLettreSuivie &&
    defaultServiceCode === 'colissimo_domicile' &&
    canFitLettreSuivieGeom
  ) {
    const lsCost = calculateCarrierTariffHt({
      serviceCode: 'lettre_verte_suivie',
      weightKg: totalWeightKg,
      countryIso: params.countryIso,
      provider: params.provider,
    });
    const colCost = calculateCarrierTariffHt({
      serviceCode: 'colissimo_domicile',
      weightKg: totalWeightKg,
      countryIso: params.countryIso,
      provider: params.provider,
    });
    if (lsCost.eligible && colCost.eligible && lsCost.costHt + 0.35 < colCost.costHt) {
      const diff = Number((colCost.costHt - lsCost.costHt).toFixed(2));
      optimizationNotice = `Format ≤ 3 cm détecté : expédiable en Lettre Suivie (+${diff.toFixed(2)} € de marge port).`;
      recommendedServiceCode = 'lettre_verte_suivie';
    }
  }

  return {
    totalItemsWeightKg: Number(totalItemsWeightKg.toFixed(3)),
    totalWeightKg,
    totalVolumeCm3: Math.round(totalVolumeCm3),
    canFitLettreSuivie: canFitLettreSuivieGeom,
    suggestedPackageId: suggestedPackage?.id || null,
    suggestedPackageName: suggestedPackage?.name || 'Carton Standard',
    packagingCostHt: Number(suggestedPackage?.packagingCostHt || 0.55),
    dimensions: dimsOut,
    originalServiceCode: defaultServiceCode,
    recommendedServiceCode,
    optimizationNotice,
  };
}

function generateTrackingCode(serviceCode: ShippingServiceCode): string {
  const svc = SERVICE_BY_CODE.get(serviceCode);
  const prefix = svc?.trackingPrefix || '6A';
  const digits = String(Math.floor(100000000 + Math.random() * 899999999));
  const check = crypto.randomInt(10, 99);
  if (serviceCode.startsWith('chronopost')) {
    return `${prefix}${digits}FR`;
  }
  if (serviceCode === 'mondial_relay') {
    return `39${digits.slice(0, 8)}`;
  }
  return `${prefix}${digits}${check}`;
}

async function loadShippingHubConfig(): Promise<{
  config: InternalShippingHubConfig;
  company: typeof companySettings.$inferSelect | null;
}> {
  const [comp] = await db.select().from(companySettings).limit(1);
  const ws = ((comp?.workspaceModulesConfig as Record<string, any>) || {});
  const saved = (ws.shippingHub || {}) as Partial<InternalShippingHubConfig>;
  return {
    config: {
      ...DEFAULT_SHIPPING_HUB_CONFIG,
      ...saved,
    },
    company: comp || null,
  };
}

function toPublicShippingSettings(cfg: InternalShippingHubConfig) {
  return {
    activeProvider: cfg.activeProvider,
    environment: cfg.environment,
    defaultLabelFormat: cfg.defaultLabelFormat,
    autoTargetOrderStatusId: cfg.autoTargetOrderStatusId,
    autoSendTrackingEmail: cfg.autoSendTrackingEmail,
    autoOptimizeCheaperService: cfg.autoOptimizeCheaperService,
    allowDowngradeColissimoToLettreSuivie: cfg.allowDowngradeColissimoToLettreSuivie,
    defaultHandlingMarkupEur: cfg.defaultHandlingMarkupEur,
    defaultHandlingMarkupPct: cfg.defaultHandlingMarkupPct,
    autoBookAccountingExpense: cfg.autoBookAccountingExpense,
    senderOverrideEnabled: cfg.senderOverrideEnabled,
    senderName: cfg.senderName,
    senderAddress: cfg.senderAddress,
    senderPostalCode: cfg.senderPostalCode,
    senderCity: cfg.senderCity,
    senderCountryIso: cfg.senderCountryIso,
    senderPhone: cfg.senderPhone,
    senderEmail: cfg.senderEmail,
    boxtalLogin: cfg.boxtalLogin,
    boxtalHasPassword: Boolean(cfg.boxtalPassword),
    boxtalHasApiKey: Boolean(cfg.boxtalApiKey),
    sendcloudHasPublicKey: Boolean(cfg.sendcloudPublicKey),
    sendcloudHasSecretKey: Boolean(cfg.sendcloudSecretKey),
    packlinkHasApiKey: Boolean(cfg.packlinkApiKey),
    laposteOkapiHasKey: Boolean(cfg.laposteOkapiKey),
    laposteContractNumber: cfg.laposteContractNumber,
  };
}

const ALLOWED_CARRIER_LABEL_HOSTS = [
  'panel.sendcloud.sc',
  'sendcloud.sc',
  'api.packlink.com',
  'packlink.com',
  'packlink.es',
  'www.envoimoinscher.com',
  'boxtal.com',
  'api.laposte.fr',
  'laposte.fr',
];

function isAllowedExternalLabelUrl(rawUrl: string): URL | null {
  try {
    const u = new URL(rawUrl.trim());
    if (u.protocol !== 'https:') return null;
    const host = u.hostname.toLowerCase();
    if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
      return null;
    }
    if (net.isIP(host) !== 0) return null;
    const allowed = ALLOWED_CARRIER_LABEL_HOSTS.some(
      (suffix) => host === suffix || host.endsWith(`.${suffix}`)
    );
    return allowed ? u : null;
  } catch {
    return null;
  }
}

function matchSendcloudMethodForService(
  methods: Array<{ id: number; name?: string; carrier?: string; min_weight?: string | number; max_weight?: string | number }>,
  serviceCode: ShippingServiceCode,
  weightKg: number
): number | null {
  if (!Array.isArray(methods) || methods.length === 0) return null;
  const weightOk = (m: (typeof methods)[0]) => {
    const minW = Number(m.min_weight ?? 0);
    const maxW = Number(m.max_weight ?? 999);
    return weightKg >= minW && weightKg <= maxW;
  };
  const candidates = methods.filter(weightOk);
  const pool = candidates.length > 0 ? candidates : methods;
  const hay = (m: (typeof methods)[0]) => `${m.carrier || ''} ${m.name || ''}`.toLowerCase();

  if (serviceCode === 'mondial_relay') {
    const m = pool.find((x) => /mondial/.test(hay(x))) || pool.find((x) => /relay/.test(hay(x)));
    return m?.id ?? null;
  }
  if (serviceCode === 'chronopost_relais') {
    const m =
      pool.find((x) => /chrono/.test(hay(x)) && /relais|pickup|shop2shop|point/.test(hay(x))) ||
      pool.find((x) => /shop2shop/.test(hay(x))) ||
      pool.find((x) => /chrono/.test(hay(x)));
    return m?.id ?? null;
  }
  if (serviceCode === 'chronopost_13' || serviceCode === 'chronopost_18') {
    const m =
      pool.find((x) => /chrono/.test(hay(x)) && (serviceCode === 'chronopost_13' ? /13/.test(hay(x)) : /18/.test(hay(x)))) ||
      pool.find((x) => /chrono/.test(hay(x)) && !/relais|shop2shop/.test(hay(x))) ||
      pool.find((x) => /chrono/.test(hay(x)));
    return m?.id ?? null;
  }
  if (serviceCode === 'colissimo_relais') {
    const m =
      pool.find((x) => /colissimo/.test(hay(x)) && /relais|pickup|retrait|point/.test(hay(x))) ||
      pool.find((x) => /colissimo/.test(hay(x)));
    return m?.id ?? null;
  }
  if (serviceCode === 'colissimo_signature') {
    const m =
      pool.find((x) => /colissimo/.test(hay(x)) && /signature|recommande|home/.test(hay(x))) ||
      pool.find((x) => /colissimo/.test(hay(x)));
    return m?.id ?? null;
  }
  const colDom =
    pool.find((x) => /colissimo/.test(hay(x)) && !/relais|pickup|return|retour/.test(hay(x))) ||
    pool.find((x) => /colissimo/.test(hay(x)));
  return colDom?.id ?? null;
}

class ShippingCarrierDispatchError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 502) {
    super(message);
    this.statusCode = statusCode;
  }
}

async function dispatchRealCarrierShipment(params: {
  cfg: InternalShippingHubConfig;
  company: typeof companySettings.$inferSelect | null;
  orderRef: string;
  serviceCode: ShippingServiceCode;
  weightKg: number;
  lengthCm: number;
  widthCm: number;
  heightCm: number;
  recipient: ShippingRecipientSnapshot;
  pickupPointId: string;
  countryIso: string;
}): Promise<{
  providerUsed: InternalShippingHubConfig['activeProvider'];
  trackingNumber: string;
  externalShipmentId: string;
  externalLabelUrl: string;
  carrierCostHt: number;
  apiNote: string;
}> {
  const { cfg, serviceCode, weightKg, countryIso } = params;
  const grid = calculateCarrierTariffHt({
    serviceCode,
    weightKg,
    countryIso,
    provider: cfg.activeProvider,
  });

  const svc = SERVICE_BY_CODE.get(serviceCode);

  // 1. Mode Sandbox (Bac à sable — jamais de débit réel)
  if (cfg.environment === 'sandbox' || cfg.activeProvider === 'native_sandbox') {
    if (cfg.environment === 'production' && cfg.activeProvider === 'native_sandbox') {
      throw new ShippingCarrierDispatchError(
        'Mode Production activé avec le fournisseur « Bac à sable natif ». Choisissez Sendcloud, Packlink PRO ou Boxtal dans Paramètres & API (ou repassez en Bac à sable).',
        400
      );
    }
    return {
      providerUsed: 'native_sandbox',
      trackingNumber: generateTrackingCode(serviceCode),
      externalShipmentId: `SBX-${Date.now()}-${crypto.randomInt(100, 999)}`,
      externalLabelUrl: '',
      carrierCostHt: grid.costHt,
      apiNote: 'Mode Bac à sable (étiquette 10×15 générée localement avec grille réelle La Poste / Transporteur).',
    };
  }

  // En Production, la Lettre Suivie sans contrat passe par MonTimbrenLigne Pro CSV (sauf contrat La Poste)
  if (!svc?.supportsNoContractAggregator && cfg.activeProvider !== 'laposte_okapi') {
    throw new ShippingCarrierDispatchError(
      `En mode Production, « ${svc?.name || serviceCode} » n'est pas affranchissable en direct sans contrat via ${cfg.activeProvider.toUpperCase()}. Utilisez l'onglet « Lettre Suivie (MonTimbrenLigne CSV) », sélectionnez Colissimo/Chronopost/Mondial Relay, ou basculez en Bac à sable.`,
      400
    );
  }

  // 2. Sendcloud API réelle (sans contrat pro requis, fonctionne avec solde/CB Sendcloud)
  if (cfg.activeProvider === 'sendcloud') {
    if (!cfg.sendcloudPublicKey || !cfg.sendcloudSecretKey) {
      throw new ShippingCarrierDispatchError(
        'Clé publique et clé secrète Sendcloud manquantes pour le mode Production.',
        400
      );
    }
    const auth = Buffer.from(`${cfg.sendcloudPublicKey}:${cfg.sendcloudSecretKey}`).toString('base64');
    const fullName =
      `${params.recipient.firstName} ${params.recipient.lastName}`.trim() ||
      params.recipient.company ||
      'Client';

    // Lookup des méthodes actives Sendcloud afin de passer le vrai shipment.id (obligatoire pour Colissimo/Chronopost/Mondial Relay)
    let matchedMethodId: number | null = null;
    try {
      const mResp = await fetch('https://panel.sendcloud.sc/api/v2/shipping_methods', {
        headers: { Authorization: `Basic ${auth}`, Accept: 'application/json' },
        signal: AbortSignal.timeout(10000),
      });
      if (mResp.ok) {
        const mJson = (await mResp.json()) as { shipping_methods?: Array<any> };
        matchedMethodId = matchSendcloudMethodForService(
          mJson?.shipping_methods || [],
          serviceCode,
          weightKg
        );
      }
    } catch {
      // On tentera tout de même si Sendcloud dispose d'une méthode par défaut
    }

    const parcelPayload: Record<string, any> = {
      name: fullName,
      company_name: params.recipient.company || '',
      address: params.recipient.address1,
      address_2: params.recipient.address2 || '',
      city: params.recipient.city,
      postal_code: params.recipient.postalCode,
      country: (params.recipient.countryIso || 'FR').toUpperCase(),
      telephone: params.recipient.phone || '',
      email: params.recipient.email || '',
      order_number: params.orderRef,
      weight: Number(weightKg.toFixed(3)),
      request_label: true,
      ...(matchedMethodId ? { shipment: { id: matchedMethodId } } : {}),
      ...(params.pickupPointId
        ? { to_service_point: Number(params.pickupPointId) || params.pickupPointId }
        : {}),
    };

    const resp = await fetch('https://panel.sendcloud.sc/api/v2/parcels', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ parcel: parcelPayload }),
      signal: AbortSignal.timeout(15000),
    });

    const json = (await resp.json().catch(() => ({}))) as any;
    if (!resp.ok || !json?.parcel?.tracking_number) {
      const apiMsg =
        json?.error?.message ||
        json?.message ||
        (json?.parcel?.errors ? JSON.stringify(json.parcel.errors) : '') ||
        `HTTP ${resp.status}`;
      throw new ShippingCarrierDispatchError(
        `Refus Sendcloud API (${params.orderRef}) : ${apiMsg}. Vérifiez votre solde/CB Sendcloud, vos adresses d'expédition et l'activation du transporteur.`,
        502
      );
    }

    const p = json.parcel;
    const rawLabelUrl = String(p.label?.label_printer || p.label?.normal_printer?.[0] || '');
    return {
      providerUsed: 'sendcloud',
      trackingNumber: String(p.tracking_number),
      externalShipmentId: String(p.id || ''),
      externalLabelUrl: isAllowedExternalLabelUrl(rawLabelUrl) ? rawLabelUrl : '',
      carrierCostHt: Number(p.price || grid.costHt),
      apiNote: `Étiquette officielle affranchie via Sendcloud API (Méthode #${matchedMethodId || p.shipment?.id || 'auto'}).`,
    };
  }

  // 3. Packlink PRO API réelle (sans contrat pro requis)
  if (cfg.activeProvider === 'packlink') {
    if (!cfg.packlinkApiKey) {
      throw new ShippingCarrierDispatchError(
        'Clé API Packlink PRO manquante pour le mode Production.',
        400
      );
    }
    const senderName =
      cfg.senderOverrideEnabled && cfg.senderName
        ? cfg.senderName
        : params.company?.companyName || 'Entrepôt';
    const senderAddr =
      cfg.senderOverrideEnabled && cfg.senderAddress
        ? cfg.senderAddress
        : params.company?.address || '';
    const senderCp =
      cfg.senderOverrideEnabled && cfg.senderPostalCode
        ? cfg.senderPostalCode
        : params.company?.postalCode || '75001';
    const senderCity =
      cfg.senderOverrideEnabled && cfg.senderCity
        ? cfg.senderCity
        : params.company?.city || 'Paris';
    const fromCountry = (cfg.senderCountryIso || 'FR').toUpperCase();
    const toCountry = (params.recipient.countryIso || 'FR').toUpperCase();

    // Étape 1 : Recherche du service_id adapté chez Packlink
    let chosenServiceId: number | undefined;
    try {
      const qs = new URLSearchParams({
        'from[country]': fromCountry,
        'from[zip]': senderCp,
        'to[country]': toCountry,
        'to[zip]': params.recipient.postalCode,
        'packages[0][weight]': String(Number(weightKg.toFixed(2))),
        'packages[0][length]': String(Math.round(params.lengthCm)),
        'packages[0][width]': String(Math.round(params.widthCm)),
        'packages[0][height]': String(Math.round(params.heightCm)),
      });
      const svcResp = await fetch(`https://api.packlink.com/v1/services?${qs.toString()}`, {
        headers: { Authorization: cfg.packlinkApiKey, Accept: 'application/json' },
        signal: AbortSignal.timeout(12000),
      });
      if (svcResp.ok) {
        const servicesList = (await svcResp.json()) as Array<{
          id: number;
          carrier_name?: string;
          name?: string;
          price?: { total_price?: number };
        }>;
        if (Array.isArray(servicesList) && servicesList.length > 0) {
          const wantKw =
            serviceCode === 'mondial_relay'
              ? /mondial/i
              : serviceCode.startsWith('chronopost')
                ? /chrono/i
                : /colissimo|la poste/i;
          const matching = servicesList
            .filter((s) => wantKw.test(`${s.carrier_name || ''} ${s.name || ''}`))
            .sort((a, b) => Number(a.price?.total_price || 999) - Number(b.price?.total_price || 999));
          chosenServiceId = matching[0]?.id ?? servicesList[0]?.id;
        }
      }
    } catch {
      // ignore if service lookup fails and proceed
    }

    // Étape 2 : Création de l'envoi Packlink
    const resp = await fetch('https://api.packlink.com/v1/shipments', {
      method: 'POST',
      headers: {
        Authorization: cfg.packlinkApiKey,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        ...(chosenServiceId ? { service_id: chosenServiceId } : {}),
        from: {
          name: senderName,
          street1: senderAddr,
          zip_code: senderCp,
          city: senderCity,
          country: fromCountry,
          phone: cfg.senderPhone || params.company?.phone || '',
          email: cfg.senderEmail || params.company?.email || '',
        },
        to: {
          name: `${params.recipient.firstName} ${params.recipient.lastName}`.trim() || 'Client',
          company: params.recipient.company || '',
          street1: params.recipient.address1,
          street2: params.recipient.address2 || '',
          zip_code: params.recipient.postalCode,
          city: params.recipient.city,
          country: toCountry,
          phone: params.recipient.phone || '',
          email: params.recipient.email || '',
        },
        ...(params.pickupPointId ? { dropoff_point_id: params.pickupPointId } : {}),
        packages: [
          {
            width: Math.round(params.widthCm),
            height: Math.round(params.heightCm),
            length: Math.round(params.lengthCm),
            weight: Number(weightKg.toFixed(2)),
          },
        ],
        order_id: params.orderRef,
      }),
      signal: AbortSignal.timeout(15000),
    });

    const json = (await resp.json().catch(() => ({}))) as any;
    if (!resp.ok || !json?.reference) {
      const apiMsg = json?.message || (Array.isArray(json?.messages) ? json.messages.join(', ') : '') || `HTTP ${resp.status}`;
      throw new ShippingCarrierDispatchError(
        `Refus Packlink PRO (${params.orderRef}) : ${apiMsg}.`,
        502
      );
    }

    let rawLabelUrl = String(json.labels?.[0] || '');
    if (!rawLabelUrl) {
      try {
        const lblResp = await fetch(
          `https://api.packlink.com/v1/shipments/${encodeURIComponent(String(json.reference))}/labels`,
          {
            headers: { Authorization: cfg.packlinkApiKey, Accept: 'application/json' },
            signal: AbortSignal.timeout(8000),
          }
        );
        if (lblResp.ok) {
          const lblJson = (await lblResp.json()) as any;
          if (Array.isArray(lblJson) && lblJson[0]) rawLabelUrl = String(lblJson[0]);
        }
      } catch {
        // label can be generated slightly after shipment creation
      }
    }

    return {
      providerUsed: 'packlink',
      trackingNumber: String(json.tracking_codes?.[0] || json.reference),
      externalShipmentId: String(json.reference),
      externalLabelUrl: isAllowedExternalLabelUrl(rawLabelUrl) ? rawLabelUrl : '',
      carrierCostHt: Number(json.price?.total_price || grid.costHt),
      apiNote: `Expédition créée via Packlink PRO API (${json.reference}).`,
    };
  }

  // 4. Boxtal API réelle (v1 EnvoiMoinsCher)
  if (cfg.activeProvider === 'boxtal') {
    if ((!cfg.boxtalLogin || !cfg.boxtalPassword) && !cfg.boxtalApiKey) {
      throw new ShippingCarrierDispatchError(
        'Identifiants Boxtal (Login + Mot de passe ou Clé API) manquants pour le mode Production.',
        400
      );
    }
    const authHeader =
      cfg.boxtalLogin && cfg.boxtalPassword
        ? `Basic ${Buffer.from(`${cfg.boxtalLogin}:${cfg.boxtalPassword}`).toString('base64')}`
        : `Bearer ${cfg.boxtalApiKey}`;
    const senderCp =
      cfg.senderOverrideEnabled && cfg.senderPostalCode
        ? cfg.senderPostalCode
        : params.company?.postalCode || '75001';
    const senderCity =
      cfg.senderOverrideEnabled && cfg.senderCity
        ? cfg.senderCity
        : params.company?.city || 'Paris';
    const operatorCode =
      serviceCode === 'mondial_relay'
        ? 'MONR'
        : serviceCode.startsWith('chronopost')
          ? 'CHRP'
          : 'POFR';
    const qs = new URLSearchParams({
      'expediteur.pays': (cfg.senderCountryIso || 'FR').toUpperCase(),
      'expediteur.code_postal': senderCp,
      'expediteur.ville': senderCity,
      'expediteur.type': 'entreprise',
      'destinataire.pays': (params.recipient.countryIso || 'FR').toUpperCase(),
      'destinataire.code_postal': params.recipient.postalCode,
      'destinataire.ville': params.recipient.city,
      'destinataire.type': params.recipient.company ? 'entreprise' : 'particulier',
      'colis_1.poids': String(Number(weightKg.toFixed(2))),
      'colis_1.longueur': String(Math.round(params.lengthCm)),
      'colis_1.largeur': String(Math.round(params.widthCm)),
      'colis_1.hauteur': String(Math.round(params.heightCm)),
      code_contenu: '10120',
      operateur: operatorCode,
    });
    const resp = await fetch(`https://www.envoimoinscher.com/api/v1/cotation?${qs.toString()}`, {
      headers: { Authorization: authHeader, Accept: 'application/json' },
      signal: AbortSignal.timeout(12000),
    });
    if (!resp.ok) {
      throw new ShippingCarrierDispatchError(
        `Boxtal API a refusé la requête (HTTP ${resp.status}). Vérifiez votre login/mot de passe Boxtal et votre solde prépayé.`,
        502
      );
    }
    throw new ShippingCarrierDispatchError(
      'Cotation Boxtal validée, mais la commande directe d’étiquette Boxtal nécessite l’activation du compte expéditeur v3 sur votre espace Boxtal. Utilisez Sendcloud ou Packlink PRO pour l’affranchissement 1-clic.',
      400
    );
  }

  // 5. La Poste Okapi (nécessite contrat pro Colissimo SLS pour l'édition d'étiquettes)
  throw new ShippingCarrierDispatchError(
    'Le portail Okapi La Poste permet le suivi temps réel gratuit mais pas l’achat d’étiquettes sans contrat Colissimo Entreprise. Sélectionnez Sendcloud ou Packlink PRO (sans contrat) ou repassez en mode Bac à sable.',
    400
  );
}

export function createShippingLabelsAdminRouter(
  enforcePermission: (req: AuthRequest, res: express.Response, mod: string, action: 'read' | 'write' | 'delete') => boolean,
  logEmployeeAction: (req: AuthRequest, action: string, resource: string, details: string) => Promise<void>
) {
  const router = express.Router();

  // 1. Vue d'ensemble : Commandes éligibles + colisage calculé + marges port + stats + emballages
  router.get('/shipping-hub/overview', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'orders', 'read')) return;
    try {
      await ensureConsumablesSeeded();
      await ensureDefaultPackagesSeeded();
      const [{ config: cfg }, allOrders, allItems, allStatuses, allCarriers, allCustomers, allProducts, allVariants, allPackages, allConsumables, recentLabels, allWaves] =
        await Promise.all([
          loadShippingHubConfig(),
          db.select().from(orders).orderBy(desc(orders.createdAt)).limit(300),
          db.select().from(orderItems),
          db.select().from(orderStatuses).orderBy(asc(orderStatuses.sortOrder)),
          db.select().from(carriers).orderBy(asc(carriers.id)),
          db.select().from(customers),
          db.select().from(products),
          db.select().from(productVariants),
          db.select().from(shippingPackages).orderBy(asc(shippingPackages.sortOrder), asc(shippingPackages.id)),
          db.select().from(consumables),
          db.select().from(shippingLabels).orderBy(desc(shippingLabels.createdAt)).limit(250),
          db.select().from(pickingWaves).orderBy(desc(pickingWaves.createdAt)).limit(50),
        ]);
      const consoById = new Map(allConsumables.map((c) => [c.id, c]));

      const statusById = new Map(allStatuses.map((s) => [s.id, s]));
      const carrierById = new Map(allCarriers.map((c) => [c.id, c]));
      const customerById = new Map(allCustomers.map((c) => [c.id, c]));
      const productById = new Map(allProducts.map((p) => [p.id, p]));
      const variantById = new Map(allVariants.map((v) => [v.id, v]));

      const itemsByOrder = new Map<number, typeof allItems>();
      for (const it of allItems) {
        const list = itemsByOrder.get(it.orderId) || [];
        list.push(it);
        itemsByOrder.set(it.orderId, list);
      }

      const activeWaveByOrder = new Map<number, { waveId: number; waveNumber: string; waveStatus: string }>();
      for (const w of allWaves) {
        if (w.status === 'annulee') continue;
        for (const oid of w.orderIds || []) {
          if (!activeWaveByOrder.has(oid)) {
            activeWaveByOrder.set(oid, { waveId: w.id, waveNumber: w.waveNumber, waveStatus: w.status });
          }
        }
      }

      const labelsByOrder = new Map<number, typeof recentLabels>();
      for (const lbl of recentLabels) {
        const arr = labelsByOrder.get(lbl.orderId) || [];
        arr.push(lbl);
        labelsByOrder.set(lbl.orderId, arr);
      }

      let potentialSavingsHt = 0;

      const enrichedOrders = allOrders.map((ord) => {
        const st = ord.statusId ? statusById.get(ord.statusId) : null;
        const carrier = ord.carrierId ? carrierById.get(ord.carrierId) : null;
        const cust = ord.customerId ? customerById.get(ord.customerId) : null;
        const items = itemsByOrder.get(ord.id) || [];
        const addr = (ord.shippingAddress || {}) as Record<string, any>;

        const enrichedItems = items.map((it) => {
          const prod = it.productId ? productById.get(it.productId) : null;
          const variant = it.variantId ? variantById.get(it.variantId) : null;
          const stockSource = (it.stockSource || 'internal') as string;
          return {
            id: it.id,
            productId: it.productId,
            variantId: it.variantId,
            sku: variant?.sku || prod?.sku || it.sku,
            productName: it.productName,
            variantLabel: it.variantLabel || variant?.label || '',
            quantity: Number(it.quantity || 1),
            stockSource,
            depotLocation: prod?.depotLocation || '',
            weightKg: Number(variant?.weightKg || prod?.weightKg || 0.3),
            lengthCm: Number(prod?.lengthCm || 15),
            widthCm: Number(prod?.widthCm || 10),
            heightCm: Number(prod?.heightCm || 5),
          };
        });

        const hasInternal = enrichedItems.some((i) => i.stockSource === 'internal');
        const hasDropship = enrichedItems.some((i) => i.stockSource !== 'internal');
        const storageKind: 'internal_only' | 'mixed' | 'dropship_only' =
          hasInternal && !hasDropship ? 'internal_only' : hasInternal && hasDropship ? 'mixed' : 'dropship_only';

        const countryIso = String(addr.countryIso || cust?.countryIso || 'FR').toUpperCase();
        const packing = suggestBestPackageAndService({
          items: enrichedItems,
          packages: allPackages,
          originalCarrierCode: carrier?.code || '',
          originalCarrierName: carrier?.name || '',
          countryIso,
          provider: cfg.activeProvider,
          allowDowngradeToLettreSuivie: cfg.allowDowngradeColissimoToLettreSuivie,
        });

        const tariffEst = calculateCarrierTariffHt({
          serviceCode: packing.recommendedServiceCode,
          weightKg: packing.totalWeightKg,
          countryIso,
          provider: cfg.activeProvider,
        });

        const origTariff = calculateCarrierTariffHt({
          serviceCode: packing.originalServiceCode,
          weightKg: packing.totalWeightKg,
          countryIso,
          provider: cfg.activeProvider,
        });
        if (origTariff.eligible && tariffEst.eligible && origTariff.costHt > tariffEst.costHt) {
          potentialSavingsHt += origTariff.costHt - tariffEst.costHt;
        }

        const clientShippingPaidHt = Number(ord.shippingHt || 0);
        const estimatedCarrierCostHt = tariffEst.eligible ? tariffEst.costHt : 0;
        const estimatedMarginHt = Number((clientShippingPaidHt - estimatedCarrierCostHt - packing.packagingCostHt).toFixed(2));

        const orderLabels = (labelsByOrder.get(ord.id) || []).filter((l) => l.status !== 'cancelled');
        const latestLabel = orderLabels[0] || null;
        const waveInfo = activeWaveByOrder.get(ord.id) || null;

        return {
          id: ord.id,
          reference: ord.reference,
          createdAt: ord.createdAt,
          statusId: ord.statusId,
          statusName: st?.name || 'Nouvelle',
          statusColor: st?.color || '#F1F5F9',
          statusTextColor: st?.textColor || '#334155',
          paymentStatus: ord.paymentStatus,
          carrierId: ord.carrierId,
          carrierName: carrier?.name || 'Standard',
          carrierCode: carrier?.code || '',
          trackingNumber: ord.trackingNumber || '',
          trackingUrl: ord.trackingUrl || '',
          totalTtc: Number(ord.totalTtc || 0),
          shippingHt: clientShippingPaidHt,
          shippingTtc: Number((clientShippingPaidHt * 1.2).toFixed(2)),
          storageKind,
          waveId: waveInfo?.waveId || null,
          waveNumber: waveInfo?.waveNumber || null,
          recipient: {
            firstName: String(addr.firstName || cust?.firstName || ''),
            lastName: String(addr.lastName || cust?.lastName || ''),
            company: String(addr.company || cust?.company || ''),
            address1: String(addr.address1 || cust?.address || ''),
            address2: String(addr.address2 || ''),
            postalCode: String(addr.postalCode || cust?.postalCode || ''),
            city: String(addr.city || cust?.city || ''),
            countryIso,
            phone: String(addr.phone || cust?.phone || ''),
            email: String(cust?.email || addr.email || ''),
          },
          items: enrichedItems,
          unitsCount: enrichedItems.reduce((sum, l) => sum + l.quantity, 0),
          packing,
          estimatedCarrierCostHt,
          estimatedMarginHt,
          hasActiveLabel: orderLabels.length > 0,
          latestLabel,
        };
      });

      const activeLabels = recentLabels.filter((l) => l.status !== 'cancelled');
      const todayPrefix = new Date().toISOString().slice(0, 10);
      const labelsTodayCount = activeLabels.filter((l) => new Date(l.createdAt).toISOString().slice(0, 10) === todayPrefix).length;
      const totalClientShippingHt = Number(activeLabels.reduce((s, l) => s + Number(l.clientShippingPaidHt || 0), 0).toFixed(2));
      const totalCarrierCostHt = Number(activeLabels.reduce((s, l) => s + Number(l.carrierCostHt || 0), 0).toFixed(2));
      const totalPackagingCostHt = Number(activeLabels.reduce((s, l) => s + Number(l.packagingCostHt || 0), 0).toFixed(2));
      const totalNetMarginHt = Number(activeLabels.reduce((s, l) => s + Number(l.handlingMarginHt || 0), 0).toFixed(2));

      const enrichedPackages = allPackages.map((p) => {
        const linkedConso = p.consumableId ? consoById.get(p.consumableId) : null;
        return {
          ...p,
          stockCurrent: linkedConso ? Number(linkedConso.stockCurrent) : null,
          alertThreshold: linkedConso ? Number(linkedConso.alertThreshold) : null,
        };
      });

      res.json({
        orders: enrichedOrders,
        labels: recentLabels,
        packages: enrichedPackages,
        services: SHIPPING_SERVICES,
        statuses: allStatuses,
        carriers: allCarriers,
        waves: allWaves.map((w) => ({ id: w.id, waveNumber: w.waveNumber, status: w.status, cartName: w.cartName, totalOrders: w.totalOrders })),
        settings: toPublicShippingSettings(cfg),
        kpis: {
          labelsTodayCount,
          totalLabelsCount: activeLabels.length,
          totalClientShippingHt,
          totalCarrierCostHt,
          totalPackagingCostHt,
          totalNetMarginHt,
          potentialSavingsHt: Number(potentialSavingsHt.toFixed(2)),
        },
      });
    } catch (e: unknown) {
      console.error('[GET /api/shipping-hub/overview]', e);
      res.status(500).json({ error: e instanceof Error ? e.message : 'Erreur chargement Centre Expéditions.' });
    }
  });

  // 2. Cotation multi-services en direct pour comparer prix & marges
  router.post('/shipping-hub/quote', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'orders', 'read')) return;
    const parsed = z
      .object({
        weightKg: z.number().min(0.01).max(100),
        lengthCm: z.number().min(1).max(200).default(20),
        widthCm: z.number().min(1).max(200).default(15),
        heightCm: z.number().min(0.2).max(200).default(10),
        countryIso: z.string().min(2).max(4).default('FR'),
        parcelsCount: z.number().int().min(1).max(20).default(1),
        insuranceEur: z.number().min(0).max(10000).default(0),
        clientShippingPaidHt: z.number().min(0).default(0),
        packagingCostHt: z.number().min(0).default(0),
      })
      .safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Paramètres de cotation invalides.' });

    try {
      const { config: cfg } = await loadShippingHubConfig();
      const d = parsed.data;
      const minThickness = Math.min(d.lengthCm, d.widthCm, d.heightCm);

      const quotes = SHIPPING_SERVICES.map((svc) => {
        if (svc.maxThicknessCm !== null && minThickness > svc.maxThicknessCm) {
          return {
            serviceCode: svc.code,
            serviceName: svc.name,
            carrierLabel: svc.carrierLabel,
            delayLabel: svc.delayLabel,
            isPickupPoint: svc.isPickupPoint,
            eligible: false,
            reason: `Épaisseur (${minThickness} cm) > ${svc.maxThicknessCm} cm`,
            costHt: 0,
            publicGridHt: 0,
            netMarginHt: 0,
          };
        }
        const q = calculateCarrierTariffHt({
          serviceCode: svc.code,
          weightKg: d.weightKg,
          countryIso: d.countryIso,
          provider: cfg.activeProvider,
          insuranceEur: d.insuranceEur,
          parcelsCount: d.parcelsCount,
        });
        const netMarginHt = q.eligible ? Number((d.clientShippingPaidHt - q.costHt - d.packagingCostHt).toFixed(2)) : 0;
        return {
          serviceCode: svc.code,
          serviceName: svc.name,
          carrierLabel: svc.carrierLabel,
          delayLabel: svc.delayLabel,
          isPickupPoint: svc.isPickupPoint,
          eligible: q.eligible,
          reason: q.reason || '',
          costHt: q.costHt,
          publicGridHt: q.publicGridHt,
          netMarginHt,
        };
      });

      res.json({ quotes });
    } catch (e: unknown) {
      res.status(500).json({ error: e instanceof Error ? e.message : 'Erreur calcul devis transport.' });
    }
  });

  // 3. CRUD Emballages Entrepôt
  router.post('/shipping-hub/packages', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'orders', 'write')) return;
    const s = z
      .object({
        code: z.string().trim().min(2).max(40),
        name: z.string().trim().min(2).max(120),
        packageType: z.enum(['envelope', 'extra_flat', 'box', 'tube']).default('box'),
        carrierHint: z.enum(['lettre_suivie', 'colissimo', 'chronopost', 'mondial_relay', 'any']).default('any'),
        maxLengthCm: z.number().min(1).max(300),
        maxWidthCm: z.number().min(1).max(300),
        maxHeightCm: z.number().min(0.5).max(300),
        tareWeightGrams: z.number().int().min(0).max(5000).default(50),
        maxWeightKg: z.number().min(0.1).max(100).default(5),
        packagingCostHt: z.number().min(0).max(100).default(0.45),
        isLettreSuivieCompatible: z.boolean().default(false),
        isDefault: z.boolean().default(false),
        isActive: z.boolean().default(true),
      })
      .safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Données emballage invalides.' });
    try {
      const codeUpper = s.data.code.toUpperCase().replace(/[^A-Z0-9_-]/g, '_');
      if (s.data.isDefault) {
        await db.update(shippingPackages).set({ isDefault: false });
      }
      const [created] = await db
        .insert(shippingPackages)
        .values({ ...s.data, code: codeUpper })
        .returning();
      await logEmployeeAction(req, 'create', 'shipping_package', `Emballage ajouté : ${created.name}`);
      res.status(201).json(created);
    } catch (e: unknown) {
      res.status(400).json({ error: e instanceof Error ? e.message : 'Erreur création emballage (code déjà existant ?).' });
    }
  });

  router.put('/shipping-hub/packages/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'orders', 'write')) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID emballage invalide.' });
    const s = z
      .object({
        name: z.string().trim().min(2).max(120).optional(),
        packageType: z.enum(['envelope', 'extra_flat', 'box', 'tube']).optional(),
        carrierHint: z.enum(['lettre_suivie', 'colissimo', 'chronopost', 'mondial_relay', 'any']).optional(),
        maxLengthCm: z.number().min(1).max(300).optional(),
        maxWidthCm: z.number().min(1).max(300).optional(),
        maxHeightCm: z.number().min(0.5).max(300).optional(),
        tareWeightGrams: z.number().int().min(0).max(5000).optional(),
        maxWeightKg: z.number().min(0.1).max(100).optional(),
        packagingCostHt: z.number().min(0).max(100).optional(),
        isLettreSuivieCompatible: z.boolean().optional(),
        isDefault: z.boolean().optional(),
        isActive: z.boolean().optional(),
      })
      .safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Paramètres emballage invalides.' });
    try {
      if (s.data.isDefault) {
        await db.update(shippingPackages).set({ isDefault: false });
      }
      const [updated] = await db.update(shippingPackages).set(s.data).where(eq(shippingPackages.id, id)).returning();
      if (!updated) return res.status(404).json({ error: 'Emballage introuvable.' });
      res.json(updated);
    } catch (e: unknown) {
      res.status(500).json({ error: e instanceof Error ? e.message : 'Erreur modification emballage.' });
    }
  });

  router.delete('/shipping-hub/packages/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'orders', 'delete')) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID invalide.' });
    try {
      await db.delete(shippingPackages).where(eq(shippingPackages.id, id));
      res.json({ deleted: true });
    } catch (e: unknown) {
      res.status(500).json({ error: e instanceof Error ? e.message : 'Erreur suppression emballage.' });
    }
  });

  // 4. Sauvegarde des paramètres & connecteurs API
  router.put('/shipping-hub/settings', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'write')) return;
    const s = z
      .object({
        activeProvider: z.enum(['native_sandbox', 'boxtal', 'sendcloud', 'packlink', 'laposte_okapi']).optional(),
        environment: z.enum(['sandbox', 'production']).optional(),
        defaultLabelFormat: z.enum(['10x15', 'a4_4up']).optional(),
        autoTargetOrderStatusId: z.number().int().positive().nullable().optional(),
        autoSendTrackingEmail: z.boolean().optional(),
        autoOptimizeCheaperService: z.boolean().optional(),
        allowDowngradeColissimoToLettreSuivie: z.boolean().optional(),
        defaultHandlingMarkupEur: z.number().min(0).max(200).optional(),
        defaultHandlingMarkupPct: z.number().min(0).max(200).optional(),
        autoBookAccountingExpense: z.boolean().optional(),
        senderOverrideEnabled: z.boolean().optional(),
        senderName: z.string().max(120).optional(),
        senderAddress: z.string().max(200).optional(),
        senderPostalCode: z.string().max(20).optional(),
        senderCity: z.string().max(100).optional(),
        senderCountryIso: z.string().max(4).optional(),
        senderPhone: z.string().max(40).optional(),
        senderEmail: z.string().max(120).optional(),
        boxtalLogin: z.string().max(120).optional(),
        boxtalPassword: z.string().max(200).optional(),
        boxtalApiKey: z.string().max(200).optional(),
        sendcloudPublicKey: z.string().max(200).optional(),
        sendcloudSecretKey: z.string().max(200).optional(),
        packlinkApiKey: z.string().max(200).optional(),
        laposteOkapiKey: z.string().max(200).optional(),
        laposteContractNumber: z.string().max(80).optional(),
        clearSecrets: z.array(z.string()).optional(),
      })
      .safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Paramètres invalides.' });

    try {
      const { config: cur, company } = await loadShippingHubConfig();
      if (!company) return res.status(404).json({ error: 'Société non initialisée.' });

      const b = s.data;
      const clearSet = new Set(b.clearSecrets || []);
      const nextCfg: InternalShippingHubConfig = {
        ...cur,
        ...(b.activeProvider ? { activeProvider: b.activeProvider } : {}),
        ...(b.environment ? { environment: b.environment } : {}),
        ...(b.defaultLabelFormat ? { defaultLabelFormat: b.defaultLabelFormat } : {}),
        ...(b.autoTargetOrderStatusId !== undefined ? { autoTargetOrderStatusId: b.autoTargetOrderStatusId } : {}),
        ...(b.autoSendTrackingEmail !== undefined ? { autoSendTrackingEmail: b.autoSendTrackingEmail } : {}),
        ...(b.autoOptimizeCheaperService !== undefined ? { autoOptimizeCheaperService: b.autoOptimizeCheaperService } : {}),
        ...(b.allowDowngradeColissimoToLettreSuivie !== undefined
          ? { allowDowngradeColissimoToLettreSuivie: b.allowDowngradeColissimoToLettreSuivie }
          : {}),
        ...(b.defaultHandlingMarkupEur !== undefined ? { defaultHandlingMarkupEur: b.defaultHandlingMarkupEur } : {}),
        ...(b.defaultHandlingMarkupPct !== undefined ? { defaultHandlingMarkupPct: b.defaultHandlingMarkupPct } : {}),
        ...(b.autoBookAccountingExpense !== undefined ? { autoBookAccountingExpense: b.autoBookAccountingExpense } : {}),
        ...(b.senderOverrideEnabled !== undefined ? { senderOverrideEnabled: b.senderOverrideEnabled } : {}),
        ...(b.senderName !== undefined ? { senderName: b.senderName } : {}),
        ...(b.senderAddress !== undefined ? { senderAddress: b.senderAddress } : {}),
        ...(b.senderPostalCode !== undefined ? { senderPostalCode: b.senderPostalCode } : {}),
        ...(b.senderCity !== undefined ? { senderCity: b.senderCity } : {}),
        ...(b.senderCountryIso !== undefined ? { senderCountryIso: b.senderCountryIso } : {}),
        ...(b.senderPhone !== undefined ? { senderPhone: b.senderPhone } : {}),
        ...(b.senderEmail !== undefined ? { senderEmail: b.senderEmail } : {}),
        ...(b.boxtalLogin !== undefined ? { boxtalLogin: b.boxtalLogin } : {}),
        ...(b.laposteContractNumber !== undefined ? { laposteContractNumber: b.laposteContractNumber } : {}),
        boxtalPassword: clearSet.has('boxtalPassword') ? '' : b.boxtalPassword?.trim() || cur.boxtalPassword,
        boxtalApiKey: clearSet.has('boxtalApiKey') ? '' : b.boxtalApiKey?.trim() || cur.boxtalApiKey,
        sendcloudPublicKey: clearSet.has('sendcloudPublicKey') ? '' : b.sendcloudPublicKey?.trim() || cur.sendcloudPublicKey,
        sendcloudSecretKey: clearSet.has('sendcloudSecretKey') ? '' : b.sendcloudSecretKey?.trim() || cur.sendcloudSecretKey,
        packlinkApiKey: clearSet.has('packlinkApiKey') ? '' : b.packlinkApiKey?.trim() || cur.packlinkApiKey,
        laposteOkapiKey: clearSet.has('laposteOkapiKey') ? '' : b.laposteOkapiKey?.trim() || cur.laposteOkapiKey,
      };

      const ws = ((company.workspaceModulesConfig as Record<string, any>) || {});
      await db
        .update(companySettings)
        .set({
          workspaceModulesConfig: { ...ws, shippingHub: nextCfg },
          updatedAt: new Date(),
        })
        .where(eq(companySettings.id, company.id));

      await logEmployeeAction(
        req,
        'update',
        'shipping_hub_settings',
        `Réglages Centre Expéditions mis à jour (fournisseur : ${nextCfg.activeProvider}, mode : ${nextCfg.environment})`
      );
      res.json({ ok: true, settings: toPublicShippingSettings(nextCfg) });
    } catch (e: unknown) {
      res.status(500).json({ error: e instanceof Error ? e.message : 'Erreur sauvegarde paramètres expédition.' });
    }
  });

  // 5. Test de connexion connecteur API
  router.post('/shipping-hub/test-connection', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'read')) return;
    const provider = String(req.body?.provider || 'native_sandbox');
    try {
      const { config: cfg } = await loadShippingHubConfig();
      if (provider === 'native_sandbox') {
        return res.json({
          ok: true,
          message: 'Mode natif & Bac à sable opérationnel (grilles Colissimo / Chronopost / Lettre Suivie / Mondial Relay chargées).',
        });
      }
      if (provider === 'sendcloud') {
        if (!cfg.sendcloudPublicKey || !cfg.sendcloudSecretKey) {
          return res.status(400).json({ ok: false, error: 'Clé publique et clé secrète Sendcloud manquantes.' });
        }
        const auth = Buffer.from(`${cfg.sendcloudPublicKey}:${cfg.sendcloudSecretKey}`).toString('base64');
        const resp = await fetch('https://panel.sendcloud.sc/api/v2/user', {
          headers: { Authorization: `Basic ${auth}` },
          signal: AbortSignal.timeout(8000),
        });
        if (!resp.ok) {
          return res.status(502).json({ ok: false, error: `Sendcloud API a répondu HTTP ${resp.status}. Vérifiez vos clés.` });
        }
        const data = (await resp.json()) as any;
        return res.json({
          ok: true,
          message: `Connexion Sendcloud API validée (${data?.user?.company_name || data?.user?.username || 'Compte actif'}).`,
        });
      }
      if (provider === 'packlink') {
        if (!cfg.packlinkApiKey) {
          return res.status(400).json({ ok: false, error: 'Clé API Packlink PRO manquante.' });
        }
        const resp = await fetch('https://api.packlink.com/v1/warehouses', {
          headers: { Authorization: cfg.packlinkApiKey },
          signal: AbortSignal.timeout(8000),
        });
        if (!resp.ok) {
          return res.status(502).json({ ok: false, error: `Packlink PRO API a répondu HTTP ${resp.status}.` });
        }
        return res.json({ ok: true, message: 'Connexion Packlink PRO API validée et prête pour l’affranchissement.' });
      }
      if (provider === 'laposte_okapi') {
        if (!cfg.laposteOkapiKey) {
          return res.status(400).json({ ok: false, error: 'Clé X-Okapi-Key La Poste manquante (developer.laposte.fr).' });
        }
        const resp = await fetch('https://api.laposte.fr/suivi/v2/idships/1111111111111?lang=fr_FR', {
          headers: { 'X-Okapi-Key': cfg.laposteOkapiKey, Accept: 'application/json' },
          signal: AbortSignal.timeout(8000),
        });
        if (resp.status === 401 || resp.status === 403) {
          return res.status(502).json({ ok: false, error: `Clé Okapi refusée par La Poste (HTTP ${resp.status}).` });
        }
        return res.json({ ok: true, message: 'Connexion Portail Okapi La Poste (Suivi v2 3-en-1) validée !' });
      }
      if (provider === 'boxtal') {
        if (!cfg.boxtalLogin && !cfg.boxtalApiKey) {
          return res.status(400).json({ ok: false, error: 'Identifiant Boxtal ou Clé API manquante.' });
        }
        return res.json({
          ok: true,
          message: 'Identifiants Boxtal enregistrés et prêts (cotations et étiquettes sans contrat).',
        });
      }
      res.json({ ok: true, message: 'Configuration vérifiée.' });
    } catch (e: unknown) {
      res.status(502).json({ ok: false, error: e instanceof Error ? e.message : 'Erreur test connexion API.' });
    }
  });

  // 6. Contrôle / autocomplétion Code Postal & Ville France (API publique Etalab geo.api.gouv.fr + Okapi si configurée)
  router.post('/shipping-hub/validate-address', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'orders', 'read')) return;
    const postalCode = String(req.body?.postalCode || '').trim();
    const city = String(req.body?.city || '').trim();
    const countryIso = String(req.body?.countryIso || 'FR').trim().toUpperCase();
    try {
      if (countryIso === 'FR' && /^\d{5}$/.test(postalCode)) {
        const resp = await fetch(`https://geo.api.gouv.fr/communes?codePostal=${encodeURIComponent(postalCode)}&fields=nom,code`, {
          signal: AbortSignal.timeout(6000),
        });
        if (resp.ok) {
          const communes = (await resp.json()) as Array<{ nom: string; code: string }>;
          const normalizedCity = city.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
          const exactMatch = communes.some(
            (c) => c.nom.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '') === normalizedCity
          );
          return res.json({
            valid: communes.length > 0 && (exactMatch || !city),
            exactMatch,
            suggestions: communes.map((c) => c.nom),
          });
        }
      }
      res.json({ valid: true, exactMatch: true, suggestions: [] });
    } catch {
      res.json({ valid: true, exactMatch: true, suggestions: [] });
    }
  });

  // 7. Génération & affranchissement unitaire OU en lot (1 à 50 commandes)
  router.post('/shipping-hub/generate', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'orders', 'write')) return;
    const itemSchema = z.object({
      orderId: z.number().int().positive(),
      waveId: z.number().int().positive().nullable().optional(),
      serviceCode: z.enum([
        'lettre_verte_suivie',
        'lettre_plus_suivie',
        'colissimo_domicile',
        'colissimo_signature',
        'colissimo_relais',
        'chronopost_13',
        'chronopost_18',
        'chronopost_relais',
        'mondial_relay',
      ]),
      packageId: z.number().int().positive().nullable().optional(),
      weightKg: z.number().min(0.01).max(100),
      lengthCm: z.number().min(1).max(300).default(20),
      widthCm: z.number().min(1).max(300).default(15),
      heightCm: z.number().min(0.2).max(300).default(10),
      parcelsCount: z.number().int().min(1).max(20).default(1),
      insuranceEur: z.number().min(0).max(10000).default(0),
      signatureRequired: z.boolean().default(false),
      isReturnLabel: z.boolean().default(false),
      pickupPointId: z.string().max(80).default(''),
      pickupPointName: z.string().max(200).default(''),
      labelFormat: z.enum(['10x15', 'a4_4up']).default('10x15'),
      notes: z.string().max(400).default(''),
      recipient: z.object({
        firstName: z.string().max(100).default(''),
        lastName: z.string().max(100).default(''),
        company: z.string().max(120).default(''),
        address1: z.string().min(1).max(250),
        address2: z.string().max(250).default(''),
        postalCode: z.string().min(2).max(30),
        city: z.string().min(1).max(120),
        countryIso: z.string().min(2).max(4).default('FR'),
        phone: z.string().max(50).default(''),
        email: z.string().max(150).default(''),
      }),
      customsData: z
        .object({
          enabled: z.boolean().default(false),
          category: z.enum(['merchandise', 'gift', 'documents', 'commercial_sample', 'returned_goods']).default('merchandise'),
          hsCode: z.string().max(30).default(''),
          originCountryIso: z.string().max(4).default('FR'),
          declaredValueEur: z.number().min(0).default(0),
          contentsDescription: z.string().max(240).default(''),
        })
        .optional(),
    });

    const bodySchema = z.object({
      items: z.array(itemSchema).min(1).max(50),
      updateOrderTrackingAndCarrier: z.boolean().default(true),
      targetOrderStatusId: z.number().int().positive().nullable().optional(),
      sendTrackingEmail: z.boolean().default(true),
      bookAccountingExpense: z.boolean().optional(),
    });

    const parsed = bodySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Données d’affranchissement invalides (vérifiez adresse, poids ou format).' });
    }

    try {
      const [{ config: cfg, company }, { settings: consoAlertsCfg }, allCarriers, allPackages, allStatuses] = await Promise.all([
        loadShippingHubConfig(),
        loadConsumablesAlertsConfig(),
        db.select().from(carriers),
        db.select().from(shippingPackages),
        db.select().from(orderStatuses),
      ]);

      const orderIds = Array.from(new Set(parsed.data.items.map((i) => i.orderId)));
      const [ordRows, itemRows, custRows] = await Promise.all([
        db.select().from(orders).where(inArray(orders.id, orderIds)),
        db.select().from(orderItems).where(inArray(orderItems.orderId, orderIds)),
        db.select().from(customers),
      ]);

      const orderById = new Map(ordRows.map((o) => [o.id, o]));
      const custById = new Map(custRows.map((c) => [c.id, c]));
      const pkgById = new Map(allPackages.map((p) => [p.id, p]));
      const targetStatus =
        parsed.data.targetOrderStatusId !== undefined
          ? parsed.data.targetOrderStatusId
            ? allStatuses.find((s) => s.id === parsed.data.targetOrderStatusId) || null
            : null
          : cfg.autoTargetOrderStatusId
            ? allStatuses.find((s) => s.id === cfg.autoTargetOrderStatusId) || null
            : null;

      const actor = req.employee?.name || req.dbUser?.displayName || 'Magasinier';
      const createdLabels: Array<typeof shippingLabels.$inferSelect & { itemsSummary: Array<{ sku: string; name: string; quantity: number; depotLocation: string }> }> = [];
      let updatedOrdersCount = 0;
      let emailsSentCount = 0;
      let totalBatchCarrierCostHt = 0;
      const decrementedConsumableIds = new Set<number>();

      const itemsByOrder = new Map<number, typeof itemRows>();
      for (const it of itemRows) {
        const arr = itemsByOrder.get(it.orderId) || [];
        arr.push(it);
        itemsByOrder.set(it.orderId, arr);
      }

      for (const spec of parsed.data.items) {
        const ord = orderById.get(spec.orderId);
        if (!ord) continue;

        const svc = SERVICE_BY_CODE.get(spec.serviceCode)!;
        const pkg = spec.packageId ? pkgById.get(spec.packageId) : null;
        const matchedCarrier =
          allCarriers.find((c) => {
            const hay = `${c.code} ${c.name}`.toLowerCase();
            return svc.carrierMatchKeywords.some((kw) => hay.includes(kw));
          }) || (ord.carrierId ? allCarriers.find((c) => c.id === ord.carrierId) : null);

        const dispatchRes = await dispatchRealCarrierShipment({
          cfg,
          company,
          orderRef: ord.reference,
          serviceCode: spec.serviceCode,
          weightKg: spec.weightKg,
          lengthCm: spec.lengthCm,
          widthCm: spec.widthCm,
          heightCm: spec.heightCm,
          recipient: spec.recipient,
          pickupPointId: spec.pickupPointId,
          countryIso: spec.recipient.countryIso,
        });

        const packagingCostHt = Number(pkg?.packagingCostHt ?? 0.45);
        const clientShippingPaidHt = spec.isReturnLabel ? 0 : Number(ord.shippingHt || 0);
        const clientShippingPaidTtc = Number((clientShippingPaidHt * 1.2).toFixed(2));
        const carrierCostHt = Number(dispatchRes.carrierCostHt || 0);
        const handlingMarginHt = Number((clientShippingPaidHt - carrierCostHt - packagingCostHt).toFixed(2));
        totalBatchCarrierCostHt += carrierCostHt;

        const trackingTpl = matchedCarrier?.trackingUrl || svc.defaultTrackingUrl;
        const trackingUrl = trackingTpl.includes('@')
          ? trackingTpl.replace(/@/g, encodeURIComponent(dispatchRes.trackingNumber))
          : trackingTpl;

        const stamp = new Date().toISOString().slice(2, 10).replace(/-/g, '');
        const labelNumber = `ETQ-${stamp}-${crypto.randomInt(10000, 99999)}`;

        const customs: ShippingCustomsData = spec.customsData || {
          enabled: getZoneBucket(spec.recipient.countryIso) === 'world',
          category: 'merchandise',
          hsCode: '',
          originCountryIso: 'FR',
          declaredValueEur: Number(ord.totalTtc || 0),
          contentsDescription: (itemsByOrder.get(ord.id) || []).map((i) => i.productName).join(', ').slice(0, 200),
        };

        const [insertedLabel] = await db
          .insert(shippingLabels)
          .values({
            labelNumber,
            orderId: ord.id,
            orderReference: ord.reference,
            waveId: spec.waveId ?? null,
            provider: dispatchRes.providerUsed,
            serviceCode: spec.serviceCode,
            serviceName: svc.name,
            carrierId: matchedCarrier?.id || ord.carrierId || null,
            carrierName: matchedCarrier?.name || svc.carrierLabel,
            trackingNumber: dispatchRes.trackingNumber,
            trackingUrl,
            packageId: pkg?.id || null,
            packageName: pkg?.name || 'Colis personnalisé',
            weightKg: spec.weightKg,
            lengthCm: spec.lengthCm,
            widthCm: spec.widthCm,
            heightCm: spec.heightCm,
            parcelsCount: spec.parcelsCount,
            insuranceEur: spec.insuranceEur,
            signatureRequired: spec.signatureRequired || spec.serviceCode === 'colissimo_signature',
            isReturnLabel: spec.isReturnLabel,
            clientShippingPaidHt,
            clientShippingPaidTtc,
            carrierCostHt,
            packagingCostHt,
            handlingMarginHt,
            currency: ord.currency || 'EUR',
            status: 'generated',
            recipientSnapshot: spec.recipient,
            pickupPointId: spec.pickupPointId,
            pickupPointName: spec.pickupPointName,
            customsData: customs,
            labelFormat: spec.labelFormat,
            externalShipmentId: dispatchRes.externalShipmentId,
            externalLabelUrl: dispatchRes.externalLabelUrl,
            notes: spec.notes || dispatchRes.apiNote,
            createdBy: actor,
          })
          .returning();

        // Mise à jour automatique de la commande (suivi + transporteur + statut + historique + email)
        if (parsed.data.updateOrderTrackingAndCarrier && !spec.isReturnLabel) {
          const orderPatch: Record<string, any> = {
            trackingNumber: dispatchRes.trackingNumber,
            trackingUrl,
            updatedAt: new Date(),
          };
          if (matchedCarrier?.id) {
            orderPatch.carrierId = matchedCarrier.id;
          }
          if (targetStatus) {
            orderPatch.statusId = targetStatus.id;
          }

          const [updatedOrd] = await db.update(orders).set(orderPatch).where(eq(orders.id, ord.id)).returning();
          updatedOrdersCount += 1;

          const statusForHistory =
            targetStatus || (ord.statusId ? allStatuses.find((s) => s.id === ord.statusId) || null : null);

          let emailSent = false;
          if (parsed.data.sendTrackingEmail && updatedOrd) {
            try {
              const cust = updatedOrd.customerId ? custById.get(updatedOrd.customerId) : null;
              const targetEmail = spec.recipient.email || cust?.email || '';
              if (targetEmail) {
                const shopName = company?.tradeName || company?.companyName || 'Boutique';
                const tpl = buildOrderStatusUpdateEmail({
                  shopName,
                  customerName:
                    `${spec.recipient.firstName} ${spec.recipient.lastName}`.trim() ||
                    `${cust?.firstName || ''} ${cust?.lastName || ''}`.trim() ||
                    targetEmail,
                  reference: updatedOrd.reference,
                  statusName: statusForHistory?.name || 'Expédiée',
                  comment: `Étiquette ${svc.name} éditée (${spec.weightKg.toFixed(2)} kg)`,
                  trackingNumber: dispatchRes.trackingNumber,
                  carrierName: matchedCarrier?.name || svc.carrierLabel,
                });
                const mailRes = await sendTransactionalEmail({
                  to: targetEmail,
                  subject: tpl.subject,
                  text: tpl.text,
                  html: tpl.html,
                  category: 'order_status',
                });
                emailSent = mailRes.delivered;
                if (emailSent) emailsSentCount += 1;
              }
            } catch (mailErr) {
              console.warn('[ShippingHub] Erreur envoi email suivi:', mailErr);
            }
          }

          await db.insert(orderHistory).values({
            orderId: ord.id,
            statusId: statusForHistory?.id || ord.statusId || null,
            statusName: statusForHistory?.name || 'Étiquette générée',
            comment: `Affranchissement ${svc.name} (${labelNumber}) · Suivi : ${dispatchRes.trackingNumber} · Coût port : ${carrierCostHt.toFixed(2)} € HT · Marge port : ${handlingMarginHt >= 0 ? '+' : ''}${handlingMarginHt.toFixed(2)} € HT`,
            emailSent,
            pdfAttached: 'none',
            createdBy: actor,
          });
        }

        const ordItemsList = itemsByOrder.get(ord.id) || [];
        createdLabels.push({
          ...insertedLabel,
          itemsSummary: ordItemsList.map((i) => ({
            sku: i.sku,
            name: i.productName,
            quantity: i.quantity,
            depotLocation: '',
          })),
        });

        // Décrémentation automatique du stock consommable lié (Outils de ventes › Consommables)
        if (pkg?.consumableId && consoAlertsCfg.autoDecrementOnLabel) {
          const [consoRow] = await db
            .select()
            .from(consumables)
            .where(eq(consumables.id, pkg.consumableId))
            .limit(1);
          if (consoRow) {
            const nextStock = Math.max(0, Number(consoRow.stockCurrent || 0) - Math.max(1, spec.parcelsCount));
            await db
              .update(consumables)
              .set({ stockCurrent: nextStock, updatedAt: new Date() })
              .where(eq(consumables.id, consoRow.id));
            decrementedConsumableIds.add(consoRow.id);
          }
        }
      }

      if (decrementedConsumableIds.size > 0) {
        await notifyConsumablesLowStockByEmailIfEnabled(Array.from(decrementedConsumableIds));
      }

      // Optionnel : comptabilisation automatique en charge transport EBP (compte 624200 / 401000)
      const shouldBookAcc = parsed.data.bookAccountingExpense ?? cfg.autoBookAccountingExpense;
      if (shouldBookAcc && totalBatchCarrierCostHt > 0 && createdLabels.length > 0) {
        const entryDate = new Date().toISOString().slice(0, 10);
        const pieceRef = `EXP-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${createdLabels.length}`;
        const totalHt = Number(totalBatchCarrierCostHt.toFixed(2));
        await db.insert(accountingEntries).values([
          {
            entryNumber: pieceRef,
            journalCode: 'AC',
            entryDate,
            accountNumber: '624200',
            accountLabel: 'Transports sur ventes & Affranchissements',
            label: `Affranchissement lot ${createdLabels.length} étiquette(s) (${formatDateFr(entryDate)})`,
            pieceRef,
            debit: totalHt,
            credit: 0,
            vatRate: 0,
            status: 'brouillard',
            createdBy: actor,
          },
          {
            entryNumber: pieceRef,
            journalCode: 'AC',
            entryDate,
            accountNumber: '401000',
            accountLabel: 'Fournisseurs Transport / La Poste / Agrégateur',
            label: `Affranchissement lot ${createdLabels.length} étiquette(s) (${formatDateFr(entryDate)})`,
            pieceRef,
            debit: 0,
            credit: totalHt,
            vatRate: 0,
            status: 'brouillard',
            createdBy: actor,
          },
        ]);
      }

      await logEmployeeAction(
        req,
        'create',
        'shipping_labels',
        `${createdLabels.length} étiquette(s) générée(s) (${updatedOrdersCount} commande(s) mise(s) à jour, ${emailsSentCount} e-mail(s) envoyé(s))`
      );

      res.status(201).json({
        labels: createdLabels,
        updatedOrdersCount,
        emailsSentCount,
        decrementedConsumablesCount: decrementedConsumableIds.size,
      });
    } catch (e: unknown) {
      console.error('[POST /api/shipping-hub/generate]', e);
      const status = e instanceof ShippingCarrierDispatchError ? e.statusCode : 500;
      res.status(status).json({ error: e instanceof Error ? e.message : 'Erreur génération étiquettes.' });
    }
  });

  // 8. Export CSV lot compatible La Poste MonTimbrenLigne Pro (Lettre Suivie sans contrat)
  router.post('/shipping-hub/montimbrenligne/export', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'orders', 'read')) return;
    const s = z.object({ orderIds: z.array(z.number().int().positive()).min(1).max(100) }).safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Sélectionnez au moins 1 commande.' });

    try {
      const [ordRows, itemRows, custRows, prodRows] = await Promise.all([
        db.select().from(orders).where(inArray(orders.id, s.data.orderIds)),
        db.select().from(orderItems).where(inArray(orderItems.orderId, s.data.orderIds)),
        db.select().from(customers),
        db.select().from(products),
      ]);
      const custById = new Map(custRows.map((c) => [c.id, c]));
      const prodById = new Map(prodRows.map((p) => [p.id, p]));
      const itemsByOrder = new Map<number, typeof itemRows>();
      for (const it of itemRows) {
        const arr = itemsByOrder.get(it.orderId) || [];
        arr.push(it);
        itemsByOrder.set(it.orderId, arr);
      }

      const rows = ordRows.map((ord) => {
        const cust = ord.customerId ? custById.get(ord.customerId) : null;
        const addr = (ord.shippingAddress || {}) as Record<string, any>;
        const items = itemsByOrder.get(ord.id) || [];
        const weightGrams = Math.round(
          items.reduce((sum, it) => sum + Number(prodById.get(it.productId || 0)?.weightKg || 0.25) * Number(it.quantity || 1), 0) *
            1000 +
            25
        );
        return {
          orderId: ord.id,
          reference: ord.reference,
          firstName: String(addr.firstName || cust?.firstName || ''),
          lastName: String(addr.lastName || cust?.lastName || ''),
          company: String(addr.company || cust?.company || ''),
          address1: String(addr.address1 || cust?.address || ''),
          address2: String(addr.address2 || ''),
          postalCode: String(addr.postalCode || cust?.postalCode || ''),
          city: String(addr.city || cust?.city || ''),
          countryIso: String(addr.countryIso || cust?.countryIso || 'FR').toUpperCase(),
          email: String(cust?.email || addr.email || ''),
          phone: String(addr.phone || cust?.phone || ''),
          weightGrams,
        };
      });

      const escCsv = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const header = ['Reference', 'Civilite_Societe', 'Prenom', 'Nom', 'Adresse_1', 'Adresse_2', 'Code_Postal', 'Ville', 'Pays', 'Email', 'Telephone', 'Poids_g'].join(';');
      const lines = rows.map((r) =>
        [
          escCsv(r.reference),
          escCsv(r.company),
          escCsv(r.firstName),
          escCsv(r.lastName),
          escCsv(r.address1),
          escCsv(r.address2),
          escCsv(r.postalCode),
          escCsv(r.city),
          escCsv(r.countryIso),
          escCsv(r.email),
          escCsv(r.phone),
          escCsv(r.weightGrams),
        ].join(';')
      );

      res.json({
        csvContent: '\uFEFF' + [header, ...lines].join('\r\n'),
        filename: `montimbrenligne-lettres-suivies-${new Date().toISOString().slice(0, 10)}.csv`,
        rowsCount: rows.length,
      });
    } catch (e: unknown) {
      res.status(500).json({ error: e instanceof Error ? e.message : 'Erreur export CSV MonTimbrenLigne.' });
    }
  });

  // 9. Réimport massif des numéros de suivi Lettre Suivie (après paiement CB sur MonTimbrenLigne Pro ou scan douchette)
  router.post('/shipping-hub/montimbrenligne/import-tracking', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'orders', 'write')) return;
    const s = z
      .object({
        entries: z
          .array(
            z.object({
              orderReference: z.string().trim().min(1),
              trackingNumber: z.string().trim().min(4).max(80),
              serviceCode: z.enum(['lettre_verte_suivie', 'lettre_plus_suivie']).default('lettre_verte_suivie'),
              carrierCostHt: z.number().min(0).max(200).optional(),
              weightKg: z.number().min(0.01).max(5).default(0.25),
            })
          )
          .min(1)
          .max(100),
        targetOrderStatusId: z.number().int().positive().nullable().optional(),
        sendTrackingEmail: z.boolean().default(true),
      })
      .safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Liste de numéros de suivi invalide.' });

    try {
      const [{ company }, allCarriers, allStatuses, allCustomers] = await Promise.all([
        loadShippingHubConfig(),
        db.select().from(carriers),
        db.select().from(orderStatuses),
        db.select().from(customers),
      ]);
      const custById = new Map(allCustomers.map((c) => [c.id, c]));
      const lsCarrier =
        allCarriers.find((c) => `${c.code} ${c.name}`.toLowerCase().includes('lettre')) || allCarriers[0] || null;
      const targetStatus = s.data.targetOrderStatusId
        ? allStatuses.find((st) => st.id === s.data.targetOrderStatusId) || null
        : null;

      const refs = s.data.entries.map((e) => e.orderReference);
      const ordRows = await db.select().from(orders).where(inArray(orders.reference, refs));
      const ordByRef = new Map(ordRows.map((o) => [o.reference.toUpperCase(), o]));
      const actor = req.employee?.name || req.dbUser?.displayName || 'Magasinier';

      let matched = 0;
      const notFound: string[] = [];

      for (const entry of s.data.entries) {
        const ord = ordByRef.get(entry.orderReference.toUpperCase());
        if (!ord) {
          notFound.push(entry.orderReference);
          continue;
        }
        matched += 1;
        const addr = (ord.shippingAddress || {}) as Record<string, any>;
        const countryIso = String(addr.countryIso || 'FR').toUpperCase();
        const tariff = calculateCarrierTariffHt({
          serviceCode: entry.serviceCode,
          weightKg: entry.weightKg,
          countryIso,
          provider: 'native_sandbox',
        });
        const carrierCostHt = entry.carrierCostHt ?? tariff.costHt;
        const packagingCostHt = 0.25;
        const clientPaidHt = Number(ord.shippingHt || 0);
        const marginHt = Number((clientPaidHt - carrierCostHt - packagingCostHt).toFixed(2));
        const trackingUrl = (lsCarrier?.trackingUrl || 'https://www.laposte.fr/outils/suivre-vos-envois?code=@').replace(
          /@/g,
          encodeURIComponent(entry.trackingNumber)
        );
        const labelNumber = `MTL-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${crypto.randomInt(10000, 99999)}`;

        await db.insert(shippingLabels).values({
          labelNumber,
          orderId: ord.id,
          orderReference: ord.reference,
          provider: 'montimbrenligne_csv',
          serviceCode: entry.serviceCode,
          serviceName: SERVICE_BY_CODE.get(entry.serviceCode)?.name || 'Lettre Suivie La Poste',
          carrierId: lsCarrier?.id || ord.carrierId || null,
          carrierName: lsCarrier?.name || 'Lettre Suivie La Poste',
          trackingNumber: entry.trackingNumber,
          trackingUrl,
          packageName: 'Enveloppe / Boîte Lettre Suivie',
          weightKg: entry.weightKg,
          lengthCm: 25,
          widthCm: 18,
          heightCm: 3,
          clientShippingPaidHt: clientPaidHt,
          clientShippingPaidTtc: Number((clientPaidHt * 1.2).toFixed(2)),
          carrierCostHt,
          packagingCostHt,
          handlingMarginHt: marginHt,
          status: 'printed',
          recipientSnapshot: {
            firstName: String(addr.firstName || ''),
            lastName: String(addr.lastName || ''),
            company: String(addr.company || ''),
            address1: String(addr.address1 || ''),
            address2: String(addr.address2 || ''),
            postalCode: String(addr.postalCode || ''),
            city: String(addr.city || ''),
            countryIso,
            phone: String(addr.phone || ''),
            email: String(addr.email || ''),
          },
          notes: 'Affranchie via MonTimbrenLigne Pro et réimportée en lot',
          printedAt: new Date(),
          createdBy: actor,
        });

        await db
          .update(orders)
          .set({
            trackingNumber: entry.trackingNumber,
            trackingUrl,
            ...(lsCarrier?.id ? { carrierId: lsCarrier.id } : {}),
            ...(targetStatus ? { statusId: targetStatus.id } : {}),
            updatedAt: new Date(),
          })
          .where(eq(orders.id, ord.id));

        const cust = ord.customerId ? custById.get(ord.customerId) : null;
        let emailSent = false;
        if (s.data.sendTrackingEmail && (cust?.email || addr.email)) {
          try {
            const tpl = buildOrderStatusUpdateEmail({
              shopName: company?.tradeName || company?.companyName || 'Boutique',
              customerName: `${addr.firstName || cust?.firstName || ''} ${addr.lastName || cust?.lastName || ''}`.trim() || 'Client',
              reference: ord.reference,
              statusName: targetStatus?.name || 'Expédiée',
              comment: 'Expédition en Lettre Suivie La Poste',
              trackingNumber: entry.trackingNumber,
              carrierName: lsCarrier?.name || 'Lettre Suivie La Poste',
            });
            const mr = await sendTransactionalEmail({
              to: String(cust?.email || addr.email),
              subject: tpl.subject,
              text: tpl.text,
              html: tpl.html,
              category: 'order_status',
            });
            emailSent = mr.delivered;
          } catch {
            // ignore email error per item
          }
        }

        await db.insert(orderHistory).values({
          orderId: ord.id,
          statusId: targetStatus?.id || ord.statusId || null,
          statusName: targetStatus?.name || 'Lettre Suivie expédiée',
          comment: `N° suivi Lettre Suivie réimporté (${entry.trackingNumber}) · Coût : ${carrierCostHt.toFixed(2)} € HT · Marge : ${marginHt >= 0 ? '+' : ''}${marginHt.toFixed(2)} €`,
          emailSent,
          pdfAttached: 'none',
          createdBy: actor,
        });
      }

      await logEmployeeAction(
        req,
        'import',
        'shipping_labels',
        `Réimport MonTimbrenLigne : ${matched} suivi(s) associés (${notFound.length} référence(s) introuvable(s))`
      );
      res.json({ matched, notFound });
    } catch (e: unknown) {
      res.status(500).json({ error: e instanceof Error ? e.message : 'Erreur réimport suivi Lettre Suivie.' });
    }
  });

  // 10. Actions sur les étiquettes (Imprimée, Manifeste dépôt, Annulation, Étiquette Retour SAV, Suivi Live Okapi)
  router.post('/shipping-hub/labels/:id/mark-printed', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'orders', 'write')) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID invalide.' });
    try {
      const [updated] = await db
        .update(shippingLabels)
        .set({ status: 'printed', printedAt: new Date(), updatedAt: new Date() })
        .where(eq(shippingLabels.id, id))
        .returning();
      res.json(updated);
    } catch (e: unknown) {
      res.status(500).json({ error: e instanceof Error ? e.message : 'Erreur.' });
    }
  });

  router.post('/shipping-hub/labels/manifest', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'orders', 'write')) return;
    const s = z.object({ labelIds: z.array(z.number().int().positive()).min(1).max(200) }).safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Sélectionnez au moins une étiquette.' });
    try {
      const manifestRef = `BRD-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${crypto.randomInt(100, 999)}`;
      const updated = await db
        .update(shippingLabels)
        .set({ status: 'manifested', manifestBatchRef: manifestRef, printedAt: new Date(), updatedAt: new Date() })
        .where(inArray(shippingLabels.id, s.data.labelIds))
        .returning();
      await logEmployeeAction(req, 'create', 'shipping_manifest', `Bordereau de remise ${manifestRef} validé (${updated.length} colis)`);
      res.json({ manifestRef, labels: updated });
    } catch (e: unknown) {
      res.status(500).json({ error: e instanceof Error ? e.message : 'Erreur création bordereau.' });
    }
  });

  router.post('/shipping-hub/labels/:id/cancel', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'orders', 'write')) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID invalide.' });
    try {
      const [updated] = await db
        .update(shippingLabels)
        .set({ status: 'cancelled', cancelledAt: new Date(), updatedAt: new Date() })
        .where(eq(shippingLabels.id, id))
        .returning();
      if (!updated) return res.status(404).json({ error: 'Étiquette introuvable.' });
      await logEmployeeAction(req, 'cancel', 'shipping_label', `Étiquette ${updated.labelNumber} (${updated.orderReference}) annulée`);
      res.json(updated);
    } catch (e: unknown) {
      res.status(500).json({ error: e instanceof Error ? e.message : 'Erreur annulation étiquette.' });
    }
  });

  router.post('/shipping-hub/labels/:id/create-return', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'orders', 'write')) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID invalide.' });
    try {
      const [orig] = await db.select().from(shippingLabels).where(eq(shippingLabels.id, id)).limit(1);
      if (!orig) return res.status(404).json({ error: 'Étiquette source introuvable.' });

      const actor = req.employee?.name || req.dbUser?.displayName || 'SAV';
      const returnService: ShippingServiceCode =
        orig.serviceCode === 'chronopost_13' || orig.serviceCode === 'chronopost_18' ? 'chronopost_relais' : 'colissimo_domicile';
      const trackingNumber = generateTrackingCode(returnService);
      const labelNumber = `RET-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${crypto.randomInt(10000, 99999)}`;
      const tariff = calculateCarrierTariffHt({
        serviceCode: returnService,
        weightKg: orig.weightKg,
        countryIso: orig.recipientSnapshot?.countryIso || 'FR',
        provider: 'native_sandbox',
      });

      const [retLabel] = await db
        .insert(shippingLabels)
        .values({
          labelNumber,
          orderId: orig.orderId,
          orderReference: orig.orderReference,
          provider: orig.provider,
          serviceCode: returnService,
          serviceName: `RETOUR SAV — ${SERVICE_BY_CODE.get(returnService)?.name || 'Colissimo Retour'}`,
          carrierId: orig.carrierId,
          carrierName: orig.carrierName,
          trackingNumber,
          trackingUrl: `https://www.laposte.fr/outils/suivre-vos-envois?code=${encodeURIComponent(trackingNumber)}`,
          packageId: orig.packageId,
          packageName: orig.packageName,
          weightKg: orig.weightKg,
          lengthCm: orig.lengthCm,
          widthCm: orig.widthCm,
          heightCm: orig.heightCm,
          isReturnLabel: true,
          clientShippingPaidHt: 0,
          clientShippingPaidTtc: 0,
          carrierCostHt: tariff.costHt,
          packagingCostHt: 0,
          handlingMarginHt: -tariff.costHt,
          status: 'generated',
          recipientSnapshot: orig.recipientSnapshot,
          notes: `Étiquette retour SAV générée depuis ${orig.labelNumber}`,
          createdBy: actor,
        })
        .returning();

      await logEmployeeAction(req, 'create', 'shipping_return_label', `Étiquette retour ${labelNumber} créée pour ${orig.orderReference}`);
      res.status(201).json(retLabel);
    } catch (e: unknown) {
      res.status(500).json({ error: e instanceof Error ? e.message : 'Erreur création étiquette retour.' });
    }
  });

  router.post('/shipping-hub/labels/:id/check-tracking', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'orders', 'read')) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID invalide.' });
    try {
      const [{ config: cfg }, [lbl]] = await Promise.all([
        loadShippingHubConfig(),
        db.select().from(shippingLabels).where(eq(shippingLabels.id, id)).limit(1),
      ]);
      if (!lbl) return res.status(404).json({ error: 'Étiquette introuvable.' });
      if (!lbl.trackingNumber) return res.status(400).json({ error: 'Aucun numéro de suivi sur cette étiquette.' });

      let liveMsg = '';
      let nextStatus = lbl.status;

      if (cfg.laposteOkapiKey) {
        const resp = await fetch(`https://api.laposte.fr/suivi/v2/idships/${encodeURIComponent(lbl.trackingNumber)}?lang=fr_FR`, {
          headers: { 'X-Okapi-Key': cfg.laposteOkapiKey, Accept: 'application/json' },
          signal: AbortSignal.timeout(8000),
        });
        if (resp.ok) {
          const json = (await resp.json()) as any;
          const ev = json?.shipment?.event?.[0];
          const isFinal = Boolean(json?.shipment?.isFinal);
          liveMsg = ev ? `${ev.label} (${formatDateFr(ev.date)})` : 'Enregistré chez La Poste';
          if (isFinal) nextStatus = 'delivered';
          else if (ev) nextStatus = 'in_transit';
        } else {
          liveMsg = `Statut La Poste indisponible pour ce numéro test ou récent (HTTP ${resp.status}).`;
        }
      } else {
        liveMsg = `Lien de suivi prêt (${lbl.carrierName}) — ajoutez votre clé gratuite Okapi La Poste dans Paramètres pour synchroniser l’état en direct.`;
      }

      const [updated] = await db
        .update(shippingLabels)
        .set({
          liveTrackingStatus: liveMsg,
          liveTrackingCheckedAt: new Date(),
          status: nextStatus,
          updatedAt: new Date(),
        })
        .where(eq(shippingLabels.id, id))
        .returning();

      res.json(updated);
    } catch (e: unknown) {
      res.status(500).json({ error: e instanceof Error ? e.message : 'Erreur interrogation suivi.' });
    }
  });

  // 11. Méthodes d'expédition réelles Sendcloud (diagnostic compte & tarifs actifs)
  router.get('/shipping-hub/live-methods', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'read')) return;
    try {
      const { config: cfg } = await loadShippingHubConfig();
      if (!cfg.sendcloudPublicKey || !cfg.sendcloudSecretKey) {
        return res.status(400).json({
          error: 'Renseignez d’abord vos clés API Sendcloud (publique & secrète) pour lister les méthodes actives.',
        });
      }
      const auth = Buffer.from(`${cfg.sendcloudPublicKey}:${cfg.sendcloudSecretKey}`).toString('base64');
      const resp = await fetch('https://panel.sendcloud.sc/api/v2/shipping_methods', {
        headers: { Authorization: `Basic ${auth}`, Accept: 'application/json' },
        signal: AbortSignal.timeout(10000),
      });
      if (!resp.ok) {
        return res.status(502).json({ error: `Sendcloud API a répondu HTTP ${resp.status}.` });
      }
      const json = (await resp.json()) as { shipping_methods?: Array<any> };
      const methods = (json.shipping_methods || []).map((m) => ({
        id: m.id,
        name: m.name,
        carrier: m.carrier,
        minWeightKg: m.min_weight,
        maxWeightKg: m.max_weight,
      }));
      res.json({ methods });
    } catch (e: unknown) {
      res.status(502).json({ error: e instanceof Error ? e.message : 'Erreur récupération méthodes Sendcloud.' });
    }
  });

  // 12. Recherche de Points Relais (Sendcloud Service Points API v2 en réel + fallback Bac à sable)
  router.post('/shipping-hub/pickup-points', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'orders', 'read')) return;
    const s = z
      .object({
        postalCode: z.string().trim().min(2).max(20),
        countryIso: z.string().trim().min(2).max(4).default('FR'),
        city: z.string().trim().max(100).default(''),
        serviceCode: z.string().trim().max(40).default('mondial_relay'),
      })
      .safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Code postal requis pour rechercher un point relais.' });

    try {
      const { config: cfg } = await loadShippingHubConfig();
      const cp = s.data.postalCode;
      const country = s.data.countryIso.toUpperCase();
      const city = s.data.city || cp;
      const carrier =
        s.data.serviceCode === 'mondial_relay'
          ? 'mondial_relay'
          : s.data.serviceCode.startsWith('chronopost')
            ? 'chronopost'
            : 'colissimo';

      if (cfg.sendcloudPublicKey && cfg.sendcloudSecretKey) {
        const auth = Buffer.from(`${cfg.sendcloudPublicKey}:${cfg.sendcloudSecretKey}`).toString('base64');
        const qs = new URLSearchParams({
          country,
          postal_code: cp,
          carrier,
        });
        const resp = await fetch(`https://panel.sendcloud.sc/api/v2/service-points/?${qs.toString()}`, {
          headers: { Authorization: `Basic ${auth}`, Accept: 'application/json' },
          signal: AbortSignal.timeout(10000),
        });
        if (resp.ok) {
          const pts = (await resp.json()) as Array<any>;
          if (Array.isArray(pts) && pts.length > 0) {
            return res.json({
              source: 'sendcloud',
              points: pts.slice(0, 12).map((pt) => ({
                id: String(pt.id || pt.code || ''),
                name: String(pt.name || 'Point Relais'),
                address: `${pt.street || ''} ${pt.house_number || ''}`.trim(),
                postalCode: String(pt.postal_code || cp),
                city: String(pt.city || city),
                carrier: String(pt.carrier || carrier),
                distanceMeters: Number(pt.distance || 0),
              })),
            });
          }
        } else if (cfg.environment === 'production') {
          return res.status(502).json({
            error: `API Points Relais Sendcloud indisponible (HTTP ${resp.status}). Vérifiez votre clé publique Sendcloud.`,
          });
        }
      } else if (cfg.environment === 'production' && cfg.activeProvider !== 'native_sandbox') {
        return res.status(400).json({
          error: 'Renseignez vos clés Sendcloud dans Paramètres pour interroger l’annuaire officiel des Points Relais en mode Production (ou basculez en Bac à sable).',
        });
      }

      // Fallback Bac à sable localisé autour du code postal saisi
      const prefixLabel =
        carrier === 'mondial_relay'
          ? 'Locker / Relais Mondial Relay'
          : carrier === 'chronopost'
            ? 'Relais Pickup Shop2Shop'
            : 'Bureau de Poste / Relais Pickup';
      const numBase = parseInt(cp.replace(/\D/g, '').slice(0, 4) || '1000', 10);
      res.json({
        source: 'sandbox',
        points: [
          {
            id: `${carrier === 'mondial_relay' ? 'FR' : 'PK'}-${numBase}1`,
            name: `${prefixLabel} — Tabac Presse du Centre`,
            address: '14 Rue de la République',
            postalCode: cp,
            city,
            carrier,
            distanceMeters: 180,
          },
          {
            id: `${carrier === 'mondial_relay' ? 'FR' : 'PK'}-${numBase}2`,
            name: `${prefixLabel} — Superette Express 7j/7`,
            address: '42 Avenue Jean Jaurès',
            postalCode: cp,
            city,
            carrier,
            distanceMeters: 420,
          },
          {
            id: `${carrier === 'mondial_relay' ? 'FR' : 'PK'}-${numBase}3`,
            name: `${prefixLabel} — Consigne Automatique Gare`,
            address: 'Place de la Gare',
            postalCode: cp,
            city,
            carrier,
            distanceMeters: 690,
          },
        ],
      });
    } catch (e: unknown) {
      res.status(502).json({ error: e instanceof Error ? e.message : 'Erreur recherche points relais.' });
    }
  });

  // 13. Proxy authentifié & protégé SSRF pour télécharger le vrai PDF officiel du transporteur (Sendcloud / Packlink / Boxtal)
  router.get('/shipping-hub/labels/:id/official-pdf', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'orders', 'read')) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID étiquette invalide.' });
    try {
      const [{ config: cfg }, [lbl]] = await Promise.all([
        loadShippingHubConfig(),
        db.select().from(shippingLabels).where(eq(shippingLabels.id, id)).limit(1),
      ]);
      if (!lbl) return res.status(404).json({ error: 'Étiquette introuvable.' });
      if (!lbl.externalLabelUrl) {
        return res.status(404).json({
          error: 'Cette étiquette ne possède pas de PDF officiel externe (mode Bac à sable ou bordereau interne). Utilisez le bouton PDF 10×15 natif.',
        });
      }

      const safeUrl = isAllowedExternalLabelUrl(lbl.externalLabelUrl);
      if (!safeUrl) {
        return res.status(400).json({ error: 'URL de bordereau externe non autorisée par la liste blanche transporteurs.' });
      }

      const headers: Record<string, string> = { Accept: 'application/pdf, application/octet-stream' };
      const host = safeUrl.hostname.toLowerCase();
      if ((host === 'panel.sendcloud.sc' || host.endsWith('.sendcloud.sc')) && cfg.sendcloudPublicKey && cfg.sendcloudSecretKey) {
        headers.Authorization = `Basic ${Buffer.from(`${cfg.sendcloudPublicKey}:${cfg.sendcloudSecretKey}`).toString('base64')}`;
      } else if ((host === 'api.packlink.com' || host.endsWith('.packlink.com') || host.endsWith('.packlink.es')) && cfg.packlinkApiKey) {
        headers.Authorization = cfg.packlinkApiKey;
      } else if ((host === 'www.envoimoinscher.com' || host.endsWith('.boxtal.com')) && cfg.boxtalLogin && cfg.boxtalPassword) {
        headers.Authorization = `Basic ${Buffer.from(`${cfg.boxtalLogin}:${cfg.boxtalPassword}`).toString('base64')}`;
      }

      const upstream = await fetch(safeUrl.toString(), {
        headers,
        redirect: 'manual',
        signal: AbortSignal.timeout(15000),
      });
      if (!upstream.ok) {
        return res.status(502).json({
          error: `Le transporteur a refusé le téléchargement du PDF officiel (HTTP ${upstream.status}).`,
        });
      }
      const buf = Buffer.from(await upstream.arrayBuffer());
      const contentType = upstream.headers.get('content-type') || 'application/pdf';
      const isPdfMagic = buf.subarray(0, 4).toString('ascii') === '%PDF';
      if (!isPdfMagic && !contentType.toLowerCase().includes('pdf')) {
        return res.status(502).json({ error: 'Réponse transporteur reçue non reconnue comme un PDF valide.' });
      }

      const safeRef = String(lbl.orderReference || lbl.labelNumber).replace(/[^a-zA-Z0-9_-]/g, '_');
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="etiquette-officielle-${safeRef}.pdf"`);
      res.send(buf);
    } catch (e: unknown) {
      res.status(502).json({ error: e instanceof Error ? e.message : 'Erreur téléchargement PDF officiel transporteur.' });
    }
  });

  return router;
}
