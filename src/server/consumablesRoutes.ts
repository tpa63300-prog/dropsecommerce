import express from 'express';
import { z } from 'zod';
import { asc, desc, eq, inArray } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  accountingDocuments,
  accountingEntries,
  companySettings,
  consumableOrderItems,
  consumableOrders,
  consumables,
  consumableSuppliers,
  employees,
  shippingPackages,
} from '../db/schema.ts';
import { hasPermission, type AuthRequest } from '../middleware/auth.ts';
import type { ConsumableAlertsSettings, ConsumableCategory } from '../types/erp.ts';
import { sendTransactionalEmail } from './emailService.ts';
import { formatDateFr } from '../lib/dateFormat.ts';

type EnforcePermFn = (
  req: AuthRequest,
  res: express.Response,
  mod: string,
  action: 'read' | 'write' | 'delete'
) => boolean;

type LogEmployeeFn = (
  req: AuthRequest,
  action: string,
  resource: string,
  details: string
) => Promise<void>;

const PACKAGING_CATEGORIES = new Set<string>(['envelope', 'extra_flat', 'box', 'tube']);

const DEFAULT_CONSUMABLE_SUPPLIERS = [
  {
    code: 'ENVELOPPEBULLE',
    name: 'EnveloppeBulle.com',
    websiteUrl: 'https://www.enveloppebulle.com',
    contactEmail: '',
    contactPhone: '',
    accountNumberEbp: '401000',
    auxiliaryAccount: 'FOU-ENVBUL',
    notes: 'Tarifs dégressifs très agressifs sur enveloppes à bulles, pochettes e-commerce et boîtes extra-plates ≤ 3 cm.',
    isDefault: true,
    isActive: true,
    sortOrder: 1,
  },
  {
    code: 'VERPACKING',
    name: 'Verpacking.fr',
    websiteUrl: 'https://www.verpacking.fr',
    contactEmail: '',
    contactPhone: '',
    accountNumberEbp: '401000',
    auxiliaryAccount: 'FOU-VERPACK',
    notes: 'Cartons bruns/blancs gros volumes, rubans adhésifs et calage au meilleur prix unitaire.',
    isDefault: false,
    isActive: true,
    sortOrder: 2,
  },
  {
    code: 'TOUTEMBAL',
    name: 'Toutembal / Toutemballage.com',
    websiteUrl: 'https://www.toutembal.fr',
    contactEmail: '',
    contactPhone: '',
    accountNumberEbp: '401000',
    auxiliaryAccount: 'FOU-TOUTEMB',
    notes: 'Enveloppes bulles, caisses américaines, cartons postaux et étiquettes thermiques (expédition 24/48h France).',
    isDefault: false,
    isActive: true,
    sortOrder: 3,
  },
  {
    code: 'HARRY_PLAST',
    name: 'Harry Plast',
    websiteUrl: 'https://www.harryplast.com',
    contactEmail: '',
    contactPhone: '',
    accountNumberEbp: '401000',
    auxiliaryAccount: 'FOU-HARRYPL',
    notes: 'Spécialiste pochettes plastiques opaques, films étirables, rubans scotch et protections bulles.',
    isDefault: false,
    isActive: true,
    sortOrder: 4,
  },
  {
    code: 'EMBALEO',
    name: 'Embaleo',
    websiteUrl: 'https://www.embaleo.com',
    contactEmail: '',
    contactPhone: '',
    accountNumberEbp: '401000',
    auxiliaryAccount: 'FOU-EMBALEO',
    notes: 'Boîtes postales économiques, enveloppes kraft & bulles, solutions calage écologiques PME.',
    isDefault: false,
    isActive: true,
    sortOrder: 5,
  },
  {
    code: 'BBA_EMBALLAGES',
    name: 'BBA Emballages',
    websiteUrl: 'https://www.bbaemballages.com',
    contactEmail: '',
    contactPhone: '',
    accountNumberEbp: '401000',
    auxiliaryAccount: 'FOU-BBAEMB',
    notes: 'Fournitures industrielles d’expédition, caisses double cannelure, cerclage et rubans adhésifs pro.',
    isDefault: false,
    isActive: true,
    sortOrder: 6,
  },
  {
    code: 'RAJA',
    name: 'RAJA',
    websiteUrl: 'https://www.raja.fr',
    contactEmail: '',
    contactPhone: '',
    accountNumberEbp: '401000',
    auxiliaryAccount: 'FOU-RAJA',
    notes: 'Catalogue complet 10 000+ références : cartons sur-mesure, toners imprimantes, étiquettes thermiques 10×15, scotch.',
    isDefault: false,
    isActive: true,
    sortOrder: 7,
  },
];

export const DEFAULT_CONSUMABLE_ALERTS_SETTINGS: ConsumableAlertsSettings = {
  enabled: true,
  lowStockEmailEnabled: false,
  displayLocations: ['header_banner', 'sales_tools_badge', 'dashboard_widget'],
  notifyAllEmployees: true,
  notifyEmployeeIds: [],
  autoDecrementOnLabel: true,
  autoBookEbpOnOrderOrReceipt: 'on_receipt',
};

function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function sanitizeHttpUrl(raw?: string | null): string {
  if (!raw || typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

function sanitizeImageUrl(raw?: string | null): string {
  if (!raw || typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.length <= 2_500_000 && /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed;
  }
  return sanitizeHttpUrl(trimmed);
}

function escapeHtml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getActorName(req: AuthRequest): string {
  if (req.employee?.name) return String(req.employee.name).trim();
  if (req.employee?.email) return String(req.employee.email).trim();
  return req.dbUser?.displayName || req.dbUser?.email || 'Admin';
}

function enforceConsumablesPerm(
  req: AuthRequest,
  res: express.Response,
  action: 'read' | 'write' | 'delete',
  enforcePermission: EnforcePermFn
): boolean {
  if (
    hasPermission(req, 'orders', action) ||
    hasPermission(req, 'suppliers', action) ||
    hasPermission(req, 'catalog', action)
  ) {
    return true;
  }
  return enforcePermission(req, res, 'orders', action);
}

export async function loadConsumablesAlertsConfig(): Promise<{
  settings: ConsumableAlertsSettings;
  company: typeof companySettings.$inferSelect | null;
}> {
  const [comp] = await db.select().from(companySettings).limit(1);
  const ws = ((comp?.workspaceModulesConfig as Record<string, any>) || {});
  const saved = (ws.consumablesAlerts || {}) as Partial<ConsumableAlertsSettings>;
  return {
    settings: {
      ...DEFAULT_CONSUMABLE_ALERTS_SETTINGS,
      ...saved,
      displayLocations:
        Array.isArray(saved.displayLocations) && saved.displayLocations.length > 0
          ? saved.displayLocations
          : DEFAULT_CONSUMABLE_ALERTS_SETTINGS.displayLocations,
      notifyEmployeeIds: Array.isArray(saved.notifyEmployeeIds) ? saved.notifyEmployeeIds : [],
    },
    company: comp || null,
  };
}

/**
 * Synchronise un consommable d'emballage vers shipping_packages afin qu'il apparaisse
 * automatiquement dans Expéditions & Étiquettes pour la suggestion de colisage et calcul de marge.
 */
async function syncConsumableToShippingPackage(conso: typeof consumables.$inferSelect) {
  const isPackaging = PACKAGING_CATEGORIES.has(conso.category);
  const existing = await db
    .select()
    .from(shippingPackages)
    .where(eq(shippingPackages.consumableId, conso.id))
    .limit(1);

  if (!conso.useInShippingHub || !isPackaging || !conso.isActive) {
    if (existing[0]) {
      await db
        .update(shippingPackages)
        .set({ isActive: false })
        .where(eq(shippingPackages.id, existing[0].id));
    }
    return;
  }

  const pkgType: 'envelope' | 'extra_flat' | 'box' | 'tube' =
    conso.category === 'envelope'
      ? 'envelope'
      : conso.category === 'extra_flat'
        ? 'extra_flat'
        : conso.category === 'tube'
          ? 'tube'
          : 'box';

  const carrierHint = conso.isLettreSuivieCompatible ? 'lettre_suivie' : 'any';

  if (existing[0]) {
    await db
      .update(shippingPackages)
      .set({
        name: conso.name,
        packageType: pkgType,
        carrierHint,
        maxLengthCm: Math.max(1, Number(conso.maxLengthCm || 25)),
        maxWidthCm: Math.max(1, Number(conso.maxWidthCm || 18)),
        maxHeightCm: Math.max(0.5, Number(conso.maxHeightCm || 10)),
        tareWeightGrams: Math.max(0, Math.round(Number(conso.tareWeightGrams || 50))),
        maxWeightKg: Math.max(0.1, Number(conso.maxWeightKg || 5)),
        packagingCostHt: round2(Number(conso.purchasePriceHt || 0.35)),
        isLettreSuivieCompatible: Boolean(conso.isLettreSuivieCompatible),
        isActive: true,
      })
      .where(eq(shippingPackages.id, existing[0].id));
  } else {
    // Vérifier si un colis porte déjà ce code (ex: CARTON_COLISSIMO_S)
    const byCode = await db
      .select()
      .from(shippingPackages)
      .where(eq(shippingPackages.code, conso.sku))
      .limit(1);

    if (byCode[0]) {
      await db
        .update(shippingPackages)
        .set({
          consumableId: conso.id,
          name: conso.name,
          packageType: pkgType,
          maxLengthCm: Math.max(1, Number(conso.maxLengthCm || 25)),
          maxWidthCm: Math.max(1, Number(conso.maxWidthCm || 18)),
          maxHeightCm: Math.max(0.5, Number(conso.maxHeightCm || 10)),
          tareWeightGrams: Math.max(0, Math.round(Number(conso.tareWeightGrams || 50))),
          maxWeightKg: Math.max(0.1, Number(conso.maxWeightKg || 5)),
          packagingCostHt: round2(Number(conso.purchasePriceHt || 0.35)),
          isLettreSuivieCompatible: Boolean(conso.isLettreSuivieCompatible),
          isActive: true,
        })
        .where(eq(shippingPackages.id, byCode[0].id));
    } else {
      await db.insert(shippingPackages).values({
        code: conso.sku,
        name: conso.name,
        packageType: pkgType,
        carrierHint,
        maxLengthCm: Math.max(1, Number(conso.maxLengthCm || 25)),
        maxWidthCm: Math.max(1, Number(conso.maxWidthCm || 18)),
        maxHeightCm: Math.max(0.5, Number(conso.maxHeightCm || 10)),
        tareWeightGrams: Math.max(0, Math.round(Number(conso.tareWeightGrams || 50))),
        maxWeightKg: Math.max(0.1, Number(conso.maxWeightKg || 5)),
        packagingCostHt: round2(Number(conso.purchasePriceHt || 0.35)),
        isLettreSuivieCompatible: Boolean(conso.isLettreSuivieCompatible),
        isDefault: false,
        isActive: true,
        sortOrder: 50,
        consumableId: conso.id,
      });
    }
  }
}

export async function ensureConsumablesSeeded() {
  const existingSuppliers = await db.select().from(consumableSuppliers).orderBy(asc(consumableSuppliers.sortOrder));
  if (existingSuppliers.length === 0) {
    await db.insert(consumableSuppliers).values(DEFAULT_CONSUMABLE_SUPPLIERS).onConflictDoNothing();
  }

  const allSuppliers = await db.select().from(consumableSuppliers).orderBy(asc(consumableSuppliers.sortOrder));
  const supByCode = new Map(allSuppliers.map((s) => [s.code, s]));

  const existingItems = await db.select().from(consumables).limit(1);
  if (existingItems.length === 0) {
    const envBulleId = supByCode.get('ENVELOPPEBULLE')?.id || null;
    const verpackingId = supByCode.get('VERPACKING')?.id || null;
    const toutembalId = supByCode.get('TOUTEMBAL')?.id || null;
    const harryId = supByCode.get('HARRY_PLAST')?.id || null;
    const rajaId = supByCode.get('RAJA')?.id || null;

    const starterItems = [
      {
        sku: 'ENV_LS_A5',
        name: 'Enveloppe Bulle Lettre Suivie A5 (≤ 3 cm)',
        category: 'envelope',
        supplierId: envBulleId,
        supplierProductRef: 'EB-PRO-C3-A5',
        supplierProductUrl: 'https://www.enveloppebulle.com',
        photoUrl: '',
        purchasePriceHt: 0.18,
        vatRate: 20,
        purchasePriceTtc: 0.22,
        unitLabel: 'pièce',
        packQuantity: 100,
        stockCurrent: 120,
        stockIncoming: 0,
        alertThreshold: 25,
        maxLengthCm: 22,
        maxWidthCm: 16,
        maxHeightCm: 3,
        tareWeightGrams: 18,
        maxWeightKg: 0.5,
        isLettreSuivieCompatible: true,
        useInShippingHub: true,
        accountingAccount: '602600',
        notes: 'Format idéal petits accessoires, bijoux, câbles (Lettre Suivie ≤ 3 cm).',
      },
      {
        sku: 'ENV_LS_A4',
        name: 'Enveloppe Bulle Lettre Suivie A4 (≤ 3 cm)',
        category: 'envelope',
        supplierId: envBulleId,
        supplierProductRef: 'EB-PRO-F6-A4',
        supplierProductUrl: 'https://www.enveloppebulle.com',
        photoUrl: '',
        purchasePriceHt: 0.28,
        vatRate: 20,
        purchasePriceTtc: 0.34,
        unitLabel: 'pièce',
        packQuantity: 100,
        stockCurrent: 85,
        stockIncoming: 0,
        alertThreshold: 20,
        maxLengthCm: 32,
        maxWidthCm: 24,
        maxHeightCm: 3,
        tareWeightGrams: 32,
        maxWeightKg: 2,
        isLettreSuivieCompatible: true,
        useInShippingHub: true,
        accountingAccount: '602600',
        notes: 'Grand format plat ≤ 3 cm compatible Lettre Verte & Services Plus.',
      },
      {
        sku: 'BOITE_EXTRA_PLATE',
        name: 'Boîte Extra-Plate Lettre Suivie (25×18×3 cm)',
        category: 'extra_flat',
        supplierId: toutembalId || envBulleId,
        supplierProductRef: 'TE-BPOST-25183',
        supplierProductUrl: 'https://www.toutembal.fr',
        photoUrl: '',
        purchasePriceHt: 0.42,
        vatRate: 20,
        purchasePriceTtc: 0.5,
        unitLabel: 'pièce',
        packQuantity: 50,
        stockCurrent: 45,
        stockIncoming: 0,
        alertThreshold: 15,
        maxLengthCm: 25,
        maxWidthCm: 18,
        maxHeightCm: 3,
        tareWeightGrams: 55,
        maxWeightKg: 2,
        isLettreSuivieCompatible: true,
        useInShippingHub: true,
        accountingAccount: '602600',
        notes: 'Protection rigide carton pour objets fragiles passant en boîte aux lettres.',
      },
      {
        sku: 'CARTON_COLISSIMO_S',
        name: 'Carton Colissimo S (20×15×10 cm)',
        category: 'box',
        supplierId: verpackingId,
        supplierProductRef: 'VP-BOX-201510',
        supplierProductUrl: 'https://www.verpacking.fr',
        photoUrl: '',
        purchasePriceHt: 0.55,
        vatRate: 20,
        purchasePriceTtc: 0.66,
        unitLabel: 'pièce',
        packQuantity: 25,
        stockCurrent: 60,
        stockIncoming: 0,
        alertThreshold: 15,
        maxLengthCm: 20,
        maxWidthCm: 15,
        maxHeightCm: 10,
        tareWeightGrams: 95,
        maxWeightKg: 5,
        isLettreSuivieCompatible: false,
        useInShippingHub: true,
        accountingAccount: '602600',
        notes: 'Carton standard petit colis Colissimo / Mondial Relay.',
      },
      {
        sku: 'CARTON_STANDARD_M',
        name: 'Carton Standard M (35×25×18 cm)',
        category: 'box',
        supplierId: verpackingId,
        supplierProductRef: 'VP-BOX-352518',
        supplierProductUrl: 'https://www.verpacking.fr',
        photoUrl: '',
        purchasePriceHt: 0.85,
        vatRate: 20,
        purchasePriceTtc: 1.02,
        unitLabel: 'pièce',
        packQuantity: 20,
        stockCurrent: 40,
        stockIncoming: 0,
        alertThreshold: 10,
        maxLengthCm: 35,
        maxWidthCm: 25,
        maxHeightCm: 18,
        tareWeightGrams: 180,
        maxWeightKg: 15,
        isLettreSuivieCompatible: false,
        useInShippingHub: true,
        accountingAccount: '602600',
        notes: 'Carton moyen format polyvalent.',
      },
      {
        sku: 'RUBAN_SCOTCH_50',
        name: 'Ruban Adhésif Emballage Havane 50 mm × 66 m',
        category: 'tape',
        supplierId: harryId,
        supplierProductRef: 'HP-ADH-PVC50',
        supplierProductUrl: 'https://www.harryplast.com',
        photoUrl: '',
        purchasePriceHt: 1.15,
        vatRate: 20,
        purchasePriceTtc: 1.38,
        unitLabel: 'rouleau',
        packQuantity: 36,
        stockCurrent: 18,
        stockIncoming: 0,
        alertThreshold: 6,
        maxLengthCm: 12,
        maxWidthCm: 12,
        maxHeightCm: 5,
        tareWeightGrams: 140,
        maxWeightKg: 1,
        isLettreSuivieCompatible: false,
        useInShippingHub: false,
        accountingAccount: '602600',
        notes: 'Adhésif silencieux forte adhérence pour fermeture cartons.',
      },
      {
        sku: 'ETIQ_THERM_10X15',
        name: 'Rouleau 500 Étiquettes Thermiques 100×150 mm (Zebra / Dymo)',
        category: 'label_roll',
        supplierId: toutembalId || rajaId,
        supplierProductRef: 'TE-ETQ-100150',
        supplierProductUrl: 'https://www.toutembal.fr',
        photoUrl: '',
        purchasePriceHt: 6.9,
        vatRate: 20,
        purchasePriceTtc: 8.28,
        unitLabel: 'rouleau',
        packQuantity: 1,
        stockCurrent: 8,
        stockIncoming: 0,
        alertThreshold: 3,
        maxLengthCm: 15,
        maxWidthCm: 10,
        maxHeightCm: 10,
        tareWeightGrams: 650,
        maxWeightKg: 1,
        isLettreSuivieCompatible: false,
        useInShippingHub: false,
        accountingAccount: '606400',
        notes: 'Consommable imprimante thermique pour bordereaux Colissimo / Chronopost / Mondial Relay.',
      },
      {
        sku: 'TONER_LASER_NOIR',
        name: 'Toner Imprimante Laser Noir (Factures & A4)',
        category: 'toner',
        supplierId: rajaId,
        supplierProductRef: 'RJ-TONER-BLK',
        supplierProductUrl: 'https://www.raja.fr',
        photoUrl: '',
        purchasePriceHt: 39.5,
        vatRate: 20,
        purchasePriceTtc: 47.4,
        unitLabel: 'cartouche',
        packQuantity: 1,
        stockCurrent: 2,
        stockIncoming: 0,
        alertThreshold: 1,
        maxLengthCm: 32,
        maxWidthCm: 12,
        maxHeightCm: 12,
        tareWeightGrams: 750,
        maxWeightKg: 2,
        isLettreSuivieCompatible: false,
        useInShippingHub: false,
        accountingAccount: '606400',
        notes: 'Cartouche toner noir imprimante de bureau / entrepôt.',
      },
    ];

    const inserted = await db.insert(consumables).values(starterItems).onConflictDoNothing().returning();
    for (const c of inserted) {
      await syncConsumableToShippingPackage(c);
    }
  }
}

export async function recomputeConsumablesIncomingStock() {
  const [allOrders, allItems, allConsumables] = await Promise.all([
    db.select().from(consumableOrders),
    db.select().from(consumableOrderItems),
    db.select({ id: consumables.id, stockIncoming: consumables.stockIncoming }).from(consumables),
  ]);

  const activeOrderIds = new Set(
    allOrders
      .filter((o) => ['a_commander', 'en_cours', 'expediee', 'recue_partiel'].includes(o.status))
      .map((o) => o.id)
  );

  const incomingByConsoId = new Map<number, number>();
  for (const it of allItems) {
    if (!it.consumableId || !activeOrderIds.has(it.consumableOrderId)) continue;
    const rem = Math.max(0, Number(it.qtyOrdered || 0) - Number(it.qtyReceived || 0));
    if (rem > 0) {
      incomingByConsoId.set(it.consumableId, (incomingByConsoId.get(it.consumableId) || 0) + rem);
    }
  }

  for (const c of allConsumables) {
    const nextVal = incomingByConsoId.get(c.id) || 0;
    if (nextVal !== Number(c.stockIncoming || 0)) {
      await db.update(consumables).set({ stockIncoming: nextVal, updatedAt: new Date() }).where(eq(consumables.id, c.id));
    }
  }
}

export async function notifyConsumablesLowStockByEmailIfEnabled(consumableIds: number[]) {
  if (consumableIds.length === 0) return;
  try {
    const [{ settings, company }, rows, emps] = await Promise.all([
      loadConsumablesAlertsConfig(),
      db.select().from(consumables).where(inArray(consumables.id, consumableIds)),
      db.select().from(employees).where(eq(employees.isActive, true)),
    ]);

    if (!settings.enabled || !settings.lowStockEmailEnabled) return;
    const lowItems = rows.filter((r) => r.isActive && r.stockCurrent <= r.alertThreshold);
    if (lowItems.length === 0) return;

    const targets = settings.notifyAllEmployees
      ? emps.filter((e) => e.email)
      : emps.filter((e) => e.email && settings.notifyEmployeeIds.includes(e.id));

    const emails = Array.from(new Set(targets.map((t) => t.email).filter(Boolean)));
    if (emails.length === 0) return;

    const shopName = company?.tradeName || company?.companyName || 'Entrepôt ERP';
    const linesText = lowItems
      .map(
        (it) =>
          `- ${it.name} (${it.sku}) : il ne reste que ${it.stockCurrent} ${it.unitLabel} (seuil d’alerte : ${it.alertThreshold}, en arrivage : ${it.stockIncoming})`
      )
      .join('\n');

    for (const to of emails.slice(0, 10)) {
      await sendTransactionalEmail({
        to,
        subject: `[${shopName}] Alerte stock bas Consommables (${lowItems.length} article${lowItems.length > 1 ? 's' : ''})`,
        text: `Bonjour,\n\nLes consommables suivants ont atteint leur seuil d'alerte :\n\n${linesText}\n\nConnectez-vous à Outils de ventes > Consommables pour passer commande chez votre fournisseur.\n\nDate : ${formatDateFr(new Date())}`,
        html: `<p>Bonjour,</p><p>Les consommables suivants ont atteint leur seuil d'alerte :</p><ul>${lowItems
          .map(
            (it) =>
              `<li><strong>${escapeHtml(it.name)}</strong> (<code>${escapeHtml(it.sku)}</code>) : il ne reste que <strong style="color:#b91c1c">${Number(it.stockCurrent)} ${escapeHtml(it.unitLabel)}</strong> (seuil : ${Number(it.alertThreshold)}, en arrivage : ${Number(it.stockIncoming)})</li>`
          )
          .join('')}</ul><p>Rendez-vous dans <strong>Outils de ventes &gt; Consommables</strong> pour commander.</p>`,
        category: 'system',
      });
    }
  } catch (err) {
    console.warn('[Consumables] Alerte email stock bas ignorée:', err);
  }
}

export async function syncConsumableOrderToEbp(
  orderId: number,
  actorName: string
): Promise<{ alreadySynced: boolean; pieceRef: string; accountingDocId: number | null; linesCount: number }> {
  const [orderRow] = await db.select().from(consumableOrders).where(eq(consumableOrders.id, orderId)).limit(1);
  if (!orderRow) throw new Error('Commande consommable introuvable.');
  if (orderRow.status === 'annulee') throw new Error('Impossible de comptabiliser une commande annulée.');

  const pieceRef = orderRow.ebpPieceRef || `CONSO-${orderRow.orderNumber}`;
  const existingEntries = await db
    .select({ id: accountingEntries.id })
    .from(accountingEntries)
    .where(eq(accountingEntries.pieceRef, pieceRef))
    .limit(1);

  if (orderRow.ebpSynced && existingEntries.length > 0) {
    return {
      alreadySynced: true,
      pieceRef,
      accountingDocId: orderRow.ebpAccountingDocId || null,
      linesCount: 0,
    };
  }

  const [itemsRows, supRows, allConsumables] = await Promise.all([
    db.select().from(consumableOrderItems).where(eq(consumableOrderItems.consumableOrderId, orderId)),
    orderRow.supplierId
      ? db.select().from(consumableSuppliers).where(eq(consumableSuppliers.id, orderRow.supplierId)).limit(1)
      : Promise.resolve([]),
    db.select().from(consumables),
  ]);

  const sup = supRows[0] || null;
  const consoById = new Map(allConsumables.map((c) => [c.id, c]));
  const entryDate = (orderRow.receivedAt || orderRow.createdAt || new Date()).toISOString().slice(0, 10);
  const entryNum = `AC-${orderRow.orderNumber}`;
  const auxAcc = sup?.auxiliaryAccount || (sup ? `FOU-${sup.code.slice(0, 10)}` : 'FOUCONSO');
  const supplierAcc = sup?.accountNumberEbp || '401000';

  const accountTotalsHt = new Map<string, number>();
  for (const it of itemsRows) {
    const conso = it.consumableId ? consoById.get(it.consumableId) : null;
    const acc = conso?.accountingAccount || (conso && PACKAGING_CATEGORIES.has(conso.category) ? '602600' : '606400');
    accountTotalsHt.set(acc, round2((accountTotalsHt.get(acc) || 0) + Number(it.lineTotalHt || 0)));
  }

  const lines: Array<typeof accountingEntries.$inferInsert> = [];
  for (const [acc, amtHt] of accountTotalsHt.entries()) {
    if (amtHt <= 0) continue;
    lines.push({
      entryNumber: entryNum,
      journalCode: 'AC',
      entryDate,
      accountNumber: acc,
      accountLabel: acc === '602600' ? 'Achats d’emballages consommables' : 'Fournitures administratives & consommables',
      auxiliaryAccount: '',
      label: `Consommables ${orderRow.supplierName} (${orderRow.orderNumber})`,
      pieceRef,
      debit: amtHt,
      credit: 0,
      vatRate: Number(orderRow.vatRate || 20),
      status: 'valide',
      createdBy: actorName,
    });
  }

  const shipHt = round2(Number(orderRow.shippingCostHt || 0));
  if (shipHt > 0) {
    lines.push({
      entryNumber: entryNum,
      journalCode: 'AC',
      entryDate,
      accountNumber: '624100',
      accountLabel: 'Transports sur achats consommables',
      auxiliaryAccount: '',
      label: `Port commande ${orderRow.orderNumber}`,
      pieceRef,
      debit: shipHt,
      credit: 0,
      vatRate: Number(orderRow.vatRate || 20),
      status: 'valide',
      createdBy: actorName,
    });
  }

  const taxTotal = round2(Number(orderRow.taxTotal || 0));
  if (taxTotal > 0) {
    lines.push({
      entryNumber: entryNum,
      journalCode: 'AC',
      entryDate,
      accountNumber: '445660',
      accountLabel: 'TVA déductible sur biens et services',
      auxiliaryAccount: '',
      label: `TVA déductible ${orderRow.orderNumber}`,
      pieceRef,
      debit: taxTotal,
      credit: 0,
      vatRate: Number(orderRow.vatRate || 20),
      status: 'valide',
      createdBy: actorName,
    });
  }

  const totalTtc = round2(Number(orderRow.totalTtc || 0));
  if (totalTtc > 0) {
    const sumDebits = round2(lines.reduce((s, l) => s + Number(l.debit || 0), 0));
    const diff = round2(totalTtc - sumDebits);
    if (Math.abs(diff) >= 0.01 && lines.length > 0) {
      lines[0].debit = Math.max(0, round2(Number(lines[0].debit || 0) + diff));
    }
    lines.push({
      entryNumber: entryNum,
      journalCode: 'AC',
      entryDate,
      accountNumber: supplierAcc,
      accountLabel: 'Fournisseurs consommables',
      auxiliaryAccount: auxAcc,
      label: `${orderRow.supplierName} (${orderRow.orderNumber})`,
      pieceRef,
      debit: 0,
      credit: totalTtc,
      vatRate: 0,
      status: 'valide',
      createdBy: actorName,
    });
  }

  let accDocId = orderRow.ebpAccountingDocId || null;
  if (lines.length > 0 && existingEntries.length === 0) {
    await db.insert(accountingEntries).values(lines);

    if (!accDocId) {
      const [docRow] = await db
        .insert(accountingDocuments)
        .values({
          docCategory: 'facture_achat',
          title: `Achat Consommables ${orderRow.orderNumber} — ${orderRow.supplierName}`,
          fileName: `${orderRow.orderNumber}.txt`,
          mimeType: 'text/plain',
          fileDataUrl: `data:text/plain;base64,${Buffer.from(
            `Commande Consommables ${orderRow.orderNumber}\nFournisseur : ${orderRow.supplierName}\nDate : ${formatDateFr(entryDate)}\nTotal HT : ${orderRow.totalHt.toFixed(2)} EUR\nTVA : ${orderRow.taxTotal.toFixed(2)} EUR\nTotal TTC : ${orderRow.totalTtc.toFixed(2)} EUR\nArticles :\n${itemsRows.map((it) => `- ${it.qtyOrdered} x ${it.name} (${it.lineTotalHt.toFixed(2)} EUR HT)`).join('\n')}`,
            'utf8'
          ).toString('base64')}`,
          supplierOrParty: orderRow.supplierName,
          documentRef: orderRow.supplierOrderRef || orderRow.orderNumber,
          documentDate: entryDate,
          amountHt: round2(orderRow.totalHt),
          vatRate: Number(orderRow.vatRate || 20),
          amountVat: round2(orderRow.taxTotal),
          amountTtc: round2(orderRow.totalTtc),
          suggestedAccount: Array.from(accountTotalsHt.keys())[0] || '602600',
          suggestedJournal: 'AC',
          aiScanned: false,
          aiConfidence: 100,
          extractedNotes: `Synchronisé automatiquement depuis Consommables (${itemsRows.length} ligne(s))`,
          status: 'comptabilise',
          isPointed: false,
        })
        .returning();
      accDocId = docRow?.id || null;
    }
  }

  await db
    .update(consumableOrders)
    .set({
      ebpSynced: true,
      ebpPieceRef: pieceRef,
      ebpAccountingDocId: accDocId,
      updatedAt: new Date(),
    })
    .where(eq(consumableOrders.id, orderId));

  return {
    alreadySynced: false,
    pieceRef,
    accountingDocId: accDocId,
    linesCount: lines.length,
  };
}

export function createConsumablesAdminRouter(
  enforcePermission: EnforcePermFn,
  logEmployeeAction: LogEmployeeFn
) {
  const router = express.Router();

  // 1. Vue d'ensemble complète Consommables
  router.get('/consumables/overview', async (req: AuthRequest, res) => {
    if (!enforceConsumablesPerm(req, res, 'read', enforcePermission)) return;
    try {
      await ensureConsumablesSeeded();
      await recomputeConsumablesIncomingStock();

      const [
        allSuppliers,
        allConsumables,
        allOrders,
        allOrderItems,
        allEmployees,
        { settings: alertsSettings },
      ] = await Promise.all([
        db.select().from(consumableSuppliers).orderBy(asc(consumableSuppliers.sortOrder), asc(consumableSuppliers.name)),
        db.select().from(consumables).orderBy(asc(consumables.category), asc(consumables.name)),
        db.select().from(consumableOrders).orderBy(desc(consumableOrders.createdAt)),
        db.select().from(consumableOrderItems),
        db.select({
          id: employees.id,
          firstName: employees.firstName,
          lastName: employees.lastName,
          email: employees.email,
          roleName: employees.roleName,
          isActive: employees.isActive,
        }).from(employees).orderBy(asc(employees.firstName), asc(employees.lastName)),
        loadConsumablesAlertsConfig(),
      ]);

      const formattedEmployees = allEmployees.map((e) => ({
        id: e.id,
        name: `${e.firstName || ''} ${e.lastName || ''}`.trim() || e.email,
        email: e.email,
        roleName: e.roleName,
        isActive: e.isActive,
      }));

      const supById = new Map(allSuppliers.map((s) => [s.id, s]));
      const itemsByOrderId = new Map<number, typeof allOrderItems>();
      for (const it of allOrderItems) {
        const arr = itemsByOrderId.get(it.consumableOrderId) || [];
        arr.push(it);
        itemsByOrderId.set(it.consumableOrderId, arr);
      }

      const enrichedConsumables = allConsumables.map((c) => {
        const sup = c.supplierId ? supById.get(c.supplierId) : null;
        return {
          ...c,
          supplierName: sup?.name || '',
          supplierWebsiteUrl: sup?.websiteUrl || '',
        };
      });

      const enrichedOrders = allOrders.map((o) => {
        const sup = o.supplierId ? supById.get(o.supplierId) : null;
        return {
          ...o,
          supplierWebsiteUrl: sup?.websiteUrl || '',
          items: itemsByOrderId.get(o.id) || [],
        };
      });

      const lowStockItems = enrichedConsumables.filter((c) => c.isActive && c.stockCurrent <= c.alertThreshold);
      const totalStockValueHt = round2(
        enrichedConsumables.reduce((s, c) => s + Number(c.stockCurrent || 0) * Number(c.purchasePriceHt || 0), 0)
      );
      const activeOrdersCount = enrichedOrders.filter((o) =>
        ['a_commander', 'en_cours', 'expediee', 'recue_partiel'].includes(o.status)
      ).length;
      const totalIncomingUnits = enrichedConsumables.reduce((s, c) => s + Number(c.stockIncoming || 0), 0);
      const ebpSyncedTotalHt = round2(
        enrichedOrders.filter((o) => o.ebpSynced).reduce((s, o) => s + Number(o.totalHt || 0), 0)
      );

      res.json({
        suppliers: allSuppliers,
        items: enrichedConsumables,
        orders: enrichedOrders,
        employees: formattedEmployees,
        alertsSettings,
        lowStockItems,
        kpis: {
          totalItems: enrichedConsumables.length,
          totalStockValueHt,
          lowStockCount: lowStockItems.length,
          activeOrdersCount,
          totalIncomingUnits,
          ebpSyncedTotalHt,
        },
      });
    } catch (e: unknown) {
      console.error('[GET /api/consumables/overview]', e);
      res.status(500).json({ error: e instanceof Error ? e.message : 'Erreur chargement Consommables.' });
    }
  });

  // 2. Endpoint léger alertes actives (bandeau haut + dashboard + badge + employé ciblé)
  router.get('/consumables/alerts/active', async (req: AuthRequest, res) => {
    if (!req.employee && !req.dbUser) {
      return res.status(401).json({ error: 'Authentification requise.' });
    }
    try {
      await ensureConsumablesSeeded();
      const [{ settings }, allConsumables, allSuppliers] = await Promise.all([
        loadConsumablesAlertsConfig(),
        db.select().from(consumables).where(eq(consumables.isActive, true)).orderBy(asc(consumables.stockCurrent)),
        db.select().from(consumableSuppliers),
      ]);

      const supById = new Map(allSuppliers.map((s) => [s.id, s]));
      const lowStockItems = allConsumables
        .filter((c) => c.stockCurrent <= c.alertThreshold)
        .map((c) => ({
          id: c.id,
          sku: c.sku,
          name: c.name,
          category: c.category as ConsumableCategory,
          stockCurrent: c.stockCurrent,
          stockIncoming: c.stockIncoming,
          alertThreshold: c.alertThreshold,
          unitLabel: c.unitLabel,
          supplierName: (c.supplierId ? supById.get(c.supplierId)?.name : '') || '',
          supplierProductUrl: c.supplierProductUrl || '',
          photoUrl: c.photoUrl || '',
        }));

      const currentEmpId = req.employee?.id || null;
      const shouldShowToCurrentEmployee =
        settings.enabled &&
        lowStockItems.length > 0 &&
        (settings.notifyAllEmployees ||
          !currentEmpId ||
          settings.notifyEmployeeIds.includes(currentEmpId));

      res.json({
        enabled: settings.enabled,
        shouldShowToCurrentEmployee,
        displayLocations: settings.displayLocations,
        lowStockItems,
        settings,
      });
    } catch (e: unknown) {
      res.status(500).json({ error: e instanceof Error ? e.message : 'Erreur lecture alertes consommables.' });
    }
  });

  // 3. Sauvegarde des réglages Alertes, Employés & Sync EBP
  router.put('/consumables/alerts/settings', async (req: AuthRequest, res) => {
    if (!enforceConsumablesPerm(req, res, 'write', enforcePermission)) return;
    const s = z
      .object({
        enabled: z.boolean().optional(),
        lowStockEmailEnabled: z.boolean().optional(),
        displayLocations: z
          .array(z.enum(['header_banner', 'sales_tools_badge', 'dashboard_widget', 'login_toast']))
          .optional(),
        notifyAllEmployees: z.boolean().optional(),
        notifyEmployeeIds: z.array(z.number().int().positive()).optional(),
        autoDecrementOnLabel: z.boolean().optional(),
        autoBookEbpOnOrderOrReceipt: z.enum(['on_order', 'on_receipt', 'manual']).optional(),
      })
      .safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Paramètres notifications invalides.' });

    try {
      const { settings: cur, company } = await loadConsumablesAlertsConfig();
      if (!company) return res.status(404).json({ error: 'Société non configurée.' });

      const nextCfg: ConsumableAlertsSettings = {
        ...cur,
        ...s.data,
        displayLocations: s.data.displayLocations ?? cur.displayLocations,
        notifyEmployeeIds: s.data.notifyEmployeeIds ?? cur.notifyEmployeeIds,
      };
      const ws = ((company.workspaceModulesConfig as Record<string, any>) || {});
      await db
        .update(companySettings)
        .set({
          workspaceModulesConfig: { ...ws, consumablesAlerts: nextCfg },
          updatedAt: new Date(),
        })
        .where(eq(companySettings.id, company.id));

      await logEmployeeAction(req, 'update', 'consumables_alerts_settings', 'Paramètres notifications & synchro EBP consommables mis à jour');
      res.json({ ok: true, settings: nextCfg });
    } catch (e: unknown) {
      res.status(500).json({ error: e instanceof Error ? e.message : 'Erreur sauvegarde paramètres notifications.' });
    }
  });

  // 4. CRUD Fournisseurs Consommables
  router.post('/consumables/suppliers', async (req: AuthRequest, res) => {
    if (!enforceConsumablesPerm(req, res, 'write', enforcePermission)) return;
    const s = z
      .object({
        code: z.string().trim().min(2).max(40),
        name: z.string().trim().min(2).max(120),
        websiteUrl: z.string().max(300).default(''),
        contactEmail: z.string().max(150).default(''),
        contactPhone: z.string().max(50).default(''),
        accountNumberEbp: z.string().max(20).default('401000'),
        auxiliaryAccount: z.string().max(30).default(''),
        notes: z.string().max(1000).default(''),
        isDefault: z.boolean().default(false),
        isActive: z.boolean().default(true),
      })
      .safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Données fournisseur invalides.' });

    try {
      const code = s.data.code.toUpperCase().replace(/[^A-Z0-9_-]/g, '_');
      if (s.data.isDefault) {
        await db.update(consumableSuppliers).set({ isDefault: false });
      }
      const [created] = await db
        .insert(consumableSuppliers)
        .values({
          ...s.data,
          code,
          websiteUrl: sanitizeHttpUrl(s.data.websiteUrl),
          auxiliaryAccount: s.data.auxiliaryAccount.trim() || `FOU-${code.slice(0, 10)}`,
        })
        .returning();
      await logEmployeeAction(req, 'create', 'consumable_supplier', `Fournisseur consommables ajouté : ${created.name}`);
      res.status(201).json(created);
    } catch (e: unknown) {
      res.status(400).json({ error: e instanceof Error ? e.message : 'Erreur création fournisseur (code déjà existant ?).' });
    }
  });

  router.put('/consumables/suppliers/:id', async (req: AuthRequest, res) => {
    if (!enforceConsumablesPerm(req, res, 'write', enforcePermission)) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID invalide.' });
    const s = z
      .object({
        name: z.string().trim().min(2).max(120).optional(),
        websiteUrl: z.string().max(300).optional(),
        contactEmail: z.string().max(150).optional(),
        contactPhone: z.string().max(50).optional(),
        accountNumberEbp: z.string().max(20).optional(),
        auxiliaryAccount: z.string().max(30).optional(),
        notes: z.string().max(1000).optional(),
        isDefault: z.boolean().optional(),
        isActive: z.boolean().optional(),
      })
      .safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Paramètres fournisseur invalides.' });

    try {
      if (s.data.isDefault) {
        await db.update(consumableSuppliers).set({ isDefault: false });
      }
      const patch = {
        ...s.data,
        ...(s.data.websiteUrl !== undefined ? { websiteUrl: sanitizeHttpUrl(s.data.websiteUrl) } : {}),
      };
      const [updated] = await db.update(consumableSuppliers).set(patch).where(eq(consumableSuppliers.id, id)).returning();
      if (!updated) return res.status(404).json({ error: 'Fournisseur introuvable.' });
      res.json(updated);
    } catch (e: unknown) {
      res.status(500).json({ error: e instanceof Error ? e.message : 'Erreur mise à jour fournisseur.' });
    }
  });

  router.delete('/consumables/suppliers/:id', async (req: AuthRequest, res) => {
    if (!enforceConsumablesPerm(req, res, 'delete', enforcePermission)) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID invalide.' });
    try {
      await db.delete(consumableSuppliers).where(eq(consumableSuppliers.id, id));
      res.json({ deleted: true });
    } catch (e: unknown) {
      res.status(500).json({ error: e instanceof Error ? e.message : 'Erreur suppression fournisseur.' });
    }
  });

  // 5. CRUD Consommables (catalogue + synchro automatique vers Expéditions & Étiquettes)
  const consumableBodySchema = z.object({
    sku: z.string().trim().min(2).max(60),
    name: z.string().trim().min(2).max(160),
    category: z.enum(['envelope', 'extra_flat', 'box', 'tube', 'tape', 'label_roll', 'toner', 'protection', 'other']),
    supplierId: z.number().int().positive().nullable().optional(),
    supplierProductRef: z.string().max(120).default(''),
    supplierProductUrl: z.string().max(500).default(''),
    photoUrl: z.string().max(2_500_000).default(''),
    purchasePriceHt: z.number().min(0).max(100000),
    vatRate: z.number().min(0).max(100).default(20),
    purchasePriceTtc: z.number().min(0).max(120000).optional(),
    unitLabel: z.string().max(40).default('pièce'),
    packQuantity: z.number().int().min(1).max(100000).default(1),
    stockCurrent: z.number().int().min(0).max(10000000).default(0),
    alertThreshold: z.number().int().min(0).max(1000000).default(10),
    maxLengthCm: z.number().min(0.5).max(300).default(25),
    maxWidthCm: z.number().min(0.5).max(300).default(18),
    maxHeightCm: z.number().min(0.2).max(300).default(10),
    tareWeightGrams: z.number().int().min(0).max(50000).default(50),
    maxWeightKg: z.number().min(0.05).max(500).default(5),
    isLettreSuivieCompatible: z.boolean().default(false),
    useInShippingHub: z.boolean().default(false),
    accountingAccount: z.string().max(20).default('602600'),
    notes: z.string().max(2000).default(''),
    isActive: z.boolean().default(true),
  });

  router.post('/consumables/items', async (req: AuthRequest, res) => {
    if (!enforceConsumablesPerm(req, res, 'write', enforcePermission)) return;
    const s = consumableBodySchema.safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Données consommable invalides.' });

    try {
      const d = s.data;
      const skuUpper = d.sku.toUpperCase().replace(/[^A-Z0-9_-]/g, '_');
      const ht = round2(d.purchasePriceHt);
      const vat = Math.max(0, Math.min(100, Number(d.vatRate || 20)));
      const ttc = d.purchasePriceTtc !== undefined ? round2(d.purchasePriceTtc) : round2(ht * (1 + vat / 100));

      const [created] = await db
        .insert(consumables)
        .values({
          ...d,
          sku: skuUpper,
          supplierProductUrl: sanitizeHttpUrl(d.supplierProductUrl),
          photoUrl: sanitizeImageUrl(d.photoUrl),
          purchasePriceHt: ht,
          vatRate: vat,
          purchasePriceTtc: ttc,
        })
        .returning();

      await syncConsumableToShippingPackage(created);
      if (created.stockCurrent <= created.alertThreshold) {
        void notifyConsumablesLowStockByEmailIfEnabled([created.id]);
      }

      await logEmployeeAction(req, 'create', 'consumable', `Consommable créé : ${created.name} (${created.sku})`);
      res.status(201).json(created);
    } catch (e: unknown) {
      res.status(400).json({ error: e instanceof Error ? e.message : 'Erreur création consommable (SKU déjà existant ?).' });
    }
  });

  router.put('/consumables/items/:id', async (req: AuthRequest, res) => {
    if (!enforceConsumablesPerm(req, res, 'write', enforcePermission)) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID invalide.' });
    const s = consumableBodySchema.partial().safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Données consommable invalides.' });

    try {
      const d = s.data;
      const patch: Record<string, any> = { ...d, updatedAt: new Date() };
      delete patch.sku; // code immuable
      if (d.supplierProductUrl !== undefined) patch.supplierProductUrl = sanitizeHttpUrl(d.supplierProductUrl);
      if (d.photoUrl !== undefined) patch.photoUrl = sanitizeImageUrl(d.photoUrl);
      if (d.purchasePriceHt !== undefined) {
        const ht = round2(d.purchasePriceHt);
        const vat = Math.max(0, Math.min(100, Number(d.vatRate ?? 20)));
        patch.purchasePriceHt = ht;
        patch.purchasePriceTtc = d.purchasePriceTtc !== undefined ? round2(d.purchasePriceTtc) : round2(ht * (1 + vat / 100));
      }

      const [updated] = await db.update(consumables).set(patch).where(eq(consumables.id, id)).returning();
      if (!updated) return res.status(404).json({ error: 'Consommable introuvable.' });

      await syncConsumableToShippingPackage(updated);
      if (updated.stockCurrent <= updated.alertThreshold) {
        void notifyConsumablesLowStockByEmailIfEnabled([updated.id]);
      }

      await logEmployeeAction(req, 'update', 'consumable', `Consommable mis à jour : ${updated.name} (Stock : ${updated.stockCurrent})`);
      res.json(updated);
    } catch (e: unknown) {
      res.status(500).json({ error: e instanceof Error ? e.message : 'Erreur modification consommable.' });
    }
  });

  router.delete('/consumables/items/:id', async (req: AuthRequest, res) => {
    if (!enforceConsumablesPerm(req, res, 'delete', enforcePermission)) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID invalide.' });
    try {
      await db.update(shippingPackages).set({ isActive: false, consumableId: null }).where(eq(shippingPackages.consumableId, id));
      await db.delete(consumables).where(eq(consumables.id, id));
      res.json({ deleted: true });
    } catch (e: unknown) {
      res.status(500).json({ error: e instanceof Error ? e.message : 'Erreur suppression consommable.' });
    }
  });

  // Ajustement rapide de stock (comptage inventaire / perte / casse)
  router.post('/consumables/items/:id/adjust-stock', async (req: AuthRequest, res) => {
    if (!enforceConsumablesPerm(req, res, 'write', enforcePermission)) return;
    const id = Number(req.params.id);
    const s = z.object({ delta: z.number().int().min(-100000).max(100000), newStock: z.number().int().min(0).max(10000000).optional() }).safeParse(req.body);
    if (!Number.isInteger(id) || id <= 0 || !s.success) return res.status(400).json({ error: 'Ajustement invalide.' });

    try {
      const [cur] = await db.select().from(consumables).where(eq(consumables.id, id)).limit(1);
      if (!cur) return res.status(404).json({ error: 'Consommable introuvable.' });
      const nextStock = s.data.newStock !== undefined ? Math.max(0, s.data.newStock) : Math.max(0, cur.stockCurrent + s.data.delta);
      const [updated] = await db
        .update(consumables)
        .set({ stockCurrent: nextStock, updatedAt: new Date() })
        .where(eq(consumables.id, id))
        .returning();
      if (updated.stockCurrent <= updated.alertThreshold) {
        void notifyConsumablesLowStockByEmailIfEnabled([updated.id]);
      }
      res.json(updated);
    } catch (e: unknown) {
      res.status(500).json({ error: e instanceof Error ? e.message : 'Erreur ajustement stock.' });
    }
  });

  // 6. Commandes d'achat Consommables chez Fournisseurs (création, suivi, réception & synchro EBP)
  router.post('/consumables/orders', async (req: AuthRequest, res) => {
    if (!enforceConsumablesPerm(req, res, 'write', enforcePermission)) return;
    const s = z
      .object({
        supplierId: z.number().int().positive().nullable().optional(),
        supplierName: z.string().trim().min(2).max(120).optional(),
        status: z.enum(['a_commander', 'en_cours', 'expediee']).default('a_commander'),
        supplierOrderRef: z.string().max(100).default(''),
        carrierName: z.string().max(100).default(''),
        trackingNumber: z.string().max(100).default(''),
        trackingUrl: z.string().max(400).default(''),
        shippingCostHt: z.number().min(0).max(50000).default(0),
        vatRate: z.number().min(0).max(100).default(20),
        expectedDate: z.string().max(40).default(''),
        notes: z.string().max(2000).default(''),
        items: z
          .array(
            z.object({
              consumableId: z.number().int().positive().nullable().optional(),
              sku: z.string().max(60).default(''),
              name: z.string().min(1).max(160),
              supplierProductRef: z.string().max(120).default(''),
              supplierProductUrl: z.string().max(500).default(''),
              qtyOrdered: z.number().int().min(1).max(1000000),
              unitPriceHt: z.number().min(0).max(100000),
              vatRate: z.number().min(0).max(100).default(20),
            })
          )
          .min(1)
          .max(100),
      })
      .safeParse(req.body);

    if (!s.success) return res.status(400).json({ error: 'Données commande consommables invalides.' });

    try {
      const d = s.data;
      let resolvedSupName = d.supplierName || 'Fournisseur divers';
      if (d.supplierId) {
        const [sup] = await db.select().from(consumableSuppliers).where(eq(consumableSuppliers.id, d.supplierId)).limit(1);
        if (sup) resolvedSupName = sup.name;
      }

      const itemsComputed = d.items.map((it) => {
        const vat = Math.max(0, Math.min(100, Number(it.vatRate ?? d.vatRate ?? 20)));
        const ht = round2(it.unitPriceHt);
        const ttc = round2(ht * (1 + vat / 100));
        const lineHt = round2(ht * it.qtyOrdered);
        const lineTtc = round2(lineHt * (1 + vat / 100));
        return {
          ...it,
          vatRate: vat,
          unitPriceHt: ht,
          unitPriceTtc: ttc,
          lineTotalHt: lineHt,
          lineTotalTtc: lineTtc,
          supplierProductUrl: sanitizeHttpUrl(it.supplierProductUrl),
        };
      });

      const itemsHt = round2(itemsComputed.reduce((acc, l) => acc + l.lineTotalHt, 0));
      const itemsTtc = round2(itemsComputed.reduce((acc, l) => acc + l.lineTotalTtc, 0));
      const shipHt = round2(d.shippingCostHt);
      const orderVat = Math.max(0, Math.min(100, Number(d.vatRate ?? 20)));
      const shipTtc = round2(shipHt * (1 + orderVat / 100));
      const totalHt = round2(itemsHt + shipHt);
      const totalTtc = round2(itemsTtc + shipTtc);
      const taxTotal = round2(Math.max(0, totalTtc - totalHt));

      const year = new Date().getFullYear();
      const recent = await db.select({ orderNumber: consumableOrders.orderNumber }).from(consumableOrders).orderBy(desc(consumableOrders.id)).limit(30);
      let seq = 0;
      const prefix = `CONSO-${year}-`;
      for (const r of recent) {
        if (r.orderNumber.startsWith(prefix)) {
          const n = Number(r.orderNumber.slice(prefix.length));
          if (Number.isFinite(n) && n > seq) seq = n;
        }
      }
      const orderNumber = `${prefix}${String(seq + 1).padStart(4, '0')}`;
      const actor = getActorName(req);

      const [createdOrder] = await db
        .insert(consumableOrders)
        .values({
          orderNumber,
          supplierId: d.supplierId ?? null,
          supplierName: resolvedSupName,
          status: d.status,
          supplierOrderRef: d.supplierOrderRef,
          carrierName: d.carrierName,
          trackingNumber: d.trackingNumber,
          trackingUrl: sanitizeHttpUrl(d.trackingUrl),
          shippingCostHt: shipHt,
          vatRate: orderVat,
          totalHt,
          taxTotal,
          totalTtc,
          expectedDate: d.expectedDate,
          notes: d.notes,
          createdBy: actor,
        })
        .returning();

      await db.insert(consumableOrderItems).values(
        itemsComputed.map((it) => ({
          consumableOrderId: createdOrder.id,
          consumableId: it.consumableId ?? null,
          sku: it.sku,
          name: it.name,
          supplierProductRef: it.supplierProductRef,
          supplierProductUrl: it.supplierProductUrl,
          qtyOrdered: it.qtyOrdered,
          qtyReceived: 0,
          unitPriceHt: it.unitPriceHt,
          vatRate: it.vatRate,
          unitPriceTtc: it.unitPriceTtc,
          lineTotalHt: it.lineTotalHt,
          lineTotalTtc: it.lineTotalTtc,
        }))
      );

      await recomputeConsumablesIncomingStock();

      const { settings } = await loadConsumablesAlertsConfig();
      if (settings.autoBookEbpOnOrderOrReceipt === 'on_order' && d.status !== 'a_commander') {
        await syncConsumableOrderToEbp(createdOrder.id, actor).catch(() => {});
      }

      await logEmployeeAction(req, 'create', 'consumable_order', `Commande consommables ${orderNumber} créée (${resolvedSupName} · ${totalTtc.toFixed(2)} € TTC)`);
      res.status(201).json(createdOrder);
    } catch (e: unknown) {
      res.status(500).json({ error: e instanceof Error ? e.message : 'Erreur création commande consommables.' });
    }
  });

  // Mise à jour statut / suivi / notes d'une commande consommables
  router.put('/consumables/orders/:id', async (req: AuthRequest, res) => {
    if (!enforceConsumablesPerm(req, res, 'write', enforcePermission)) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID invalide.' });
    const s = z
      .object({
        status: z.enum(['a_commander', 'en_cours', 'expediee', 'recue_partiel', 'recue', 'annulee']).optional(),
        supplierOrderRef: z.string().max(100).optional(),
        carrierName: z.string().max(100).optional(),
        trackingNumber: z.string().max(100).optional(),
        trackingUrl: z.string().max(400).optional(),
        expectedDate: z.string().max(40).optional(),
        notes: z.string().max(2000).optional(),
      })
      .safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Paramètres invalides.' });

    try {
      const patch: Record<string, any> = { ...s.data, updatedAt: new Date() };
      if (s.data.trackingUrl !== undefined) patch.trackingUrl = sanitizeHttpUrl(s.data.trackingUrl);
      const [updated] = await db.update(consumableOrders).set(patch).where(eq(consumableOrders.id, id)).returning();
      if (!updated) return res.status(404).json({ error: 'Commande introuvable.' });

      await recomputeConsumablesIncomingStock();

      const { settings } = await loadConsumablesAlertsConfig();
      if (
        settings.autoBookEbpOnOrderOrReceipt === 'on_order' &&
        !updated.ebpSynced &&
        ['en_cours', 'expediee', 'recue_partiel', 'recue'].includes(updated.status)
      ) {
        await syncConsumableOrderToEbp(updated.id, getActorName(req)).catch(() => {});
      }

      res.json(updated);
    } catch (e: unknown) {
      res.status(500).json({ error: e instanceof Error ? e.message : 'Erreur mise à jour commande.' });
    }
  });

  // Validation de réception (totale ou partielle) -> incrémente stockCurrent et recalcule stockIncoming + EBP optionnel
  router.post('/consumables/orders/:id/receive', async (req: AuthRequest, res) => {
    if (!enforceConsumablesPerm(req, res, 'write', enforcePermission)) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID invalide.' });
    const s = z
      .object({
        lines: z
          .array(
            z.object({
              orderItemId: z.number().int().positive(),
              qtyAddReceived: z.number().int().min(0).max(1000000),
            })
          )
          .optional(),
        receiveAllRemaining: z.boolean().default(false),
        syncToEbp: z.boolean().optional(),
      })
      .safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Données de réception invalides.' });

    try {
      const [orderRow] = await db.select().from(consumableOrders).where(eq(consumableOrders.id, id)).limit(1);
      if (!orderRow) return res.status(404).json({ error: 'Commande introuvable.' });
      if (orderRow.status === 'annulee') return res.status(400).json({ error: 'Commande annulée.' });

      const itemRows = await db.select().from(consumableOrderItems).where(eq(consumableOrderItems.consumableOrderId, id));
      const addByItemId = new Map((s.data.lines || []).map((l) => [l.orderItemId, l.qtyAddReceived]));

      let totalUnitsAdded = 0;
      let allFullyReceived = true;
      let anyReceived = false;

      for (const it of itemRows) {
        const remaining = Math.max(0, it.qtyOrdered - it.qtyReceived);
        const addQty = s.data.receiveAllRemaining
          ? remaining
          : Math.min(remaining, Math.max(0, addByItemId.get(it.id) || 0));

        const nextReceived = it.qtyReceived + addQty;
        if (nextReceived < it.qtyOrdered) allFullyReceived = false;
        if (nextReceived > 0) anyReceived = true;

        if (addQty > 0) {
          totalUnitsAdded += addQty;
          await db.update(consumableOrderItems).set({ qtyReceived: nextReceived }).where(eq(consumableOrderItems.id, it.id));

          if (it.consumableId) {
            const [conso] = await db.select().from(consumables).where(eq(consumables.id, it.consumableId)).limit(1);
            if (conso) {
              // On crédite en unités réelles (qty * packQuantity si vendu par lot)
              const realUnitsToAdd = addQty * Math.max(1, Number(conso.packQuantity || 1));
              await db
                .update(consumables)
                .set({ stockCurrent: conso.stockCurrent + realUnitsToAdd, updatedAt: new Date() })
                .where(eq(consumables.id, conso.id));
            }
          }
        }
      }

      const nextStatus = allFullyReceived ? 'recue' : anyReceived ? 'recue_partiel' : orderRow.status;
      await db
        .update(consumableOrders)
        .set({
          status: nextStatus,
          receivedAt: allFullyReceived ? new Date() : orderRow.receivedAt,
          updatedAt: new Date(),
        })
        .where(eq(consumableOrders.id, id));

      await recomputeConsumablesIncomingStock();

      const { settings } = await loadConsumablesAlertsConfig();
      const shouldSyncEbp = s.data.syncToEbp ?? (settings.autoBookEbpOnOrderOrReceipt === 'on_receipt');
      let ebpResult = null;
      if (shouldSyncEbp) {
        ebpResult = await syncConsumableOrderToEbp(id, getActorName(req)).catch(() => null);
      }

      await logEmployeeAction(
        req,
        'receive',
        'consumable_order',
        `Réception ${orderRow.orderNumber} (+${totalUnitsAdded} lot(s)/u, statut : ${nextStatus})`
      );
      res.json({ ok: true, status: nextStatus, totalUnitsAdded, ebpResult });
    } catch (e: unknown) {
      res.status(500).json({ error: e instanceof Error ? e.message : 'Erreur validation réception.' });
    }
  });

  // Synchronisation manuelle 1-clic d'une commande vers Comptabilité EBP
  router.post('/consumables/orders/:id/sync-ebp', async (req: AuthRequest, res) => {
    if (!enforceConsumablesPerm(req, res, 'write', enforcePermission)) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID invalide.' });
    try {
      const result = await syncConsumableOrderToEbp(id, getActorName(req));
      await logEmployeeAction(req, 'sync_ebp', 'consumable_order', `Commande consommables #${id} synchronisée vers Compta EBP (${result.pieceRef})`);
      res.json({ ok: true, ...result });
    } catch (e: unknown) {
      res.status(400).json({ error: e instanceof Error ? e.message : 'Erreur synchronisation EBP.' });
    }
  });

  router.delete('/consumables/orders/:id', async (req: AuthRequest, res) => {
    if (!enforceConsumablesPerm(req, res, 'delete', enforcePermission)) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID invalide.' });
    try {
      await db.delete(consumableOrders).where(eq(consumableOrders.id, id));
      await recomputeConsumablesIncomingStock();
      res.json({ deleted: true });
    } catch (e: unknown) {
      res.status(500).json({ error: e instanceof Error ? e.message : 'Erreur suppression commande.' });
    }
  });

  return router;
}
