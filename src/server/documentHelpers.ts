import { and, asc, eq, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { customers, documents, orders, pdfTemplates } from '../db/schema.ts';

export type StandardDocType = 'purchase_order' | 'invoice' | 'delivery_slip' | 'credit_slip';

const DEFAULT_PREFIXES: Record<StandardDocType, string> = {
  purchase_order: `CDE-${new Date().getFullYear()}-`,
  invoice: `FA-${new Date().getFullYear()}-`,
  delivery_slip: `BL-${new Date().getFullYear()}-`,
  credit_slip: `AV-${new Date().getFullYear()}-`,
};

function isCorruptedEmailValue(v?: string | null): boolean {
  const s = String(v || '').trim();
  return Boolean(s && s.includes('@'));
}

export function sanitizePhoneValue(v?: string | null): string {
  const s = String(v || '').trim();
  return s && !s.includes('@') ? s : '';
}

interface CustomerIdentitySnapshot {
  firstName?: string | null;
  lastName?: string | null;
  company?: string | null;
  phone?: string | null;
  address?: string | null;
  postalCode?: string | null;
  city?: string | null;
  countryIso?: string | null;
  hasSeparateBillingAddress?: boolean | null;
  billingAddress?: {
    firstName?: string;
    lastName?: string;
    company?: string;
    phone?: string;
    address?: string;
    postalCode?: string;
    city?: string;
    countryIso?: string;
  } | null;
}

/**
 * Propage proprement les corrections d'une fiche client (prénom, nom, téléphone, société, adresse)
 * vers les commandes liées dont l'adresse de livraison/facturation était corrompue (ex. email auto-rempli
 * dans le nom ou le téléphone), vide, ou correspondait aux anciennes coordonnées du client.
 */
export async function syncCustomerAddressToOrders(
  customerId: number,
  prevCustomer: CustomerIdentitySnapshot | null,
  nextCustomer: CustomerIdentitySnapshot
): Promise<{ updatedOrders: number }> {
  const linkedOrders = await db
    .select({
      id: orders.id,
      shippingAddress: orders.shippingAddress,
      billingAddress: orders.billingAddress,
    })
    .from(orders)
    .where(eq(orders.customerId, customerId));

  if (linkedOrders.length === 0) return { updatedOrders: 0 };

  const cleanNextFirst = String(nextCustomer.firstName || '').trim();
  const cleanNextLast = String(nextCustomer.lastName || '').trim();
  const cleanNextCompany = String(nextCustomer.company || '').trim();
  const cleanNextPhone = sanitizePhoneValue(nextCustomer.phone);
  const cleanNextAddr = String(nextCustomer.address || '').trim();
  const cleanNextZip = String(nextCustomer.postalCode || '').trim();
  const cleanNextCity = String(nextCustomer.city || '').trim();
  const cleanNextCountry = String(nextCustomer.countryIso || 'FR').trim() || 'FR';

  const prevFirst = String(prevCustomer?.firstName || '').trim();
  const prevLast = String(prevCustomer?.lastName || '').trim();
  const prevCompany = String(prevCustomer?.company || '').trim();
  const prevPhone = String(prevCustomer?.phone || '').trim();
  const prevAddr = String(prevCustomer?.address || '').trim();
  const prevZip = String(prevCustomer?.postalCode || '').trim();
  const prevCity = String(prevCustomer?.city || '').trim();

  const shouldSyncField = (
    currentVal: string | undefined,
    prevVal: string,
    nextVal: string,
    allowClear = false
  ): boolean => {
    const cur = String(currentVal || '').trim();
    if (isCorruptedEmailValue(cur)) return true;
    if (!cur && nextVal) return true;
    if (prevVal && cur === prevVal && cur !== nextVal) return true;
    if (allowClear && cur === prevVal && nextVal === '') return true;
    return false;
  };

  let updatedOrders = 0;

  for (const ord of linkedOrders) {
    let changed = false;
    const ship = { ...(ord.shippingAddress || {}) } as any;

    if (cleanNextFirst && shouldSyncField(ship.firstName, prevFirst, cleanNextFirst)) {
      ship.firstName = cleanNextFirst;
      changed = true;
    }
    if (cleanNextLast && shouldSyncField(ship.lastName, prevLast, cleanNextLast)) {
      ship.lastName = cleanNextLast;
      changed = true;
    }
    if (shouldSyncField(ship.company, prevCompany, cleanNextCompany, true)) {
      if (cleanNextCompany) ship.company = cleanNextCompany;
      else delete ship.company;
      changed = true;
    }
    if (shouldSyncField(ship.phone, prevPhone, cleanNextPhone, true)) {
      if (cleanNextPhone) ship.phone = cleanNextPhone;
      else delete ship.phone;
      changed = true;
    }
    if (cleanNextAddr && shouldSyncField(ship.address1, prevAddr, cleanNextAddr)) {
      ship.address1 = cleanNextAddr;
      changed = true;
    }
    if (cleanNextZip && shouldSyncField(ship.postalCode, prevZip, cleanNextZip)) {
      ship.postalCode = cleanNextZip;
      changed = true;
    }
    if (cleanNextCity && shouldSyncField(ship.city, prevCity, cleanNextCity)) {
      ship.city = cleanNextCity;
      changed = true;
    }
    if (!ship.countryIso && cleanNextCountry) {
      ship.countryIso = cleanNextCountry;
      changed = true;
    }

    let bill = ord.billingAddress ? ({ ...ord.billingAddress } as any) : null;
    if (bill) {
      const billFirstTarget =
        nextCustomer.hasSeparateBillingAddress && nextCustomer.billingAddress?.firstName
          ? nextCustomer.billingAddress.firstName.trim()
          : cleanNextFirst;
      const billLastTarget =
        nextCustomer.hasSeparateBillingAddress && nextCustomer.billingAddress?.lastName
          ? nextCustomer.billingAddress.lastName.trim()
          : cleanNextLast;
      const billPhoneTarget =
        nextCustomer.hasSeparateBillingAddress && nextCustomer.billingAddress?.phone
          ? sanitizePhoneValue(nextCustomer.billingAddress.phone)
          : cleanNextPhone;

      if (billFirstTarget && shouldSyncField(bill.firstName, prevFirst, billFirstTarget)) {
        bill.firstName = billFirstTarget;
        changed = true;
      }
      if (billLastTarget && shouldSyncField(bill.lastName, prevLast, billLastTarget)) {
        bill.lastName = billLastTarget;
        changed = true;
      }
      if (shouldSyncField(bill.phone, prevPhone, billPhoneTarget, true)) {
        if (billPhoneTarget) bill.phone = billPhoneTarget;
        else delete bill.phone;
        changed = true;
      }
    }

    if (changed) {
      await db
        .update(orders)
        .set({
          shippingAddress: ship,
          ...(bill ? { billingAddress: bill } : {}),
        })
        .where(eq(orders.id, ord.id));
      updatedOrders += 1;
    }
  }

  return { updatedOrders };
}

/**
 * Répare automatiquement les anciennes commandes & fiches clients dont le nom, prénom ou téléphone
 * avait reçu une adresse email (auto-remplissage navigateur) ou était incomplet par rapport à la fiche client.
 */
export async function repairCorruptedOrderAddresses(): Promise<{ repairedOrders: number; repairedCustomers: number }> {
  const allCustomers = await db.select().from(customers);
  const custById = new Map<number, typeof allCustomers[number]>();
  let repairedCustomers = 0;

  for (const c of allCustomers) {
    if (isCorruptedEmailValue(c.phone)) {
      await db.update(customers).set({ phone: '' }).where(eq(customers.id, c.id));
      c.phone = '';
      repairedCustomers += 1;
    }
    custById.set(c.id, c);
  }

  const allOrders = await db
    .select({
      id: orders.id,
      customerId: orders.customerId,
      shippingAddress: orders.shippingAddress,
      billingAddress: orders.billingAddress,
    })
    .from(orders);

  let repairedOrders = 0;

  for (const ord of allOrders) {
    const cust = ord.customerId ? custById.get(ord.customerId) : undefined;
    const ship = ord.shippingAddress ? ({ ...ord.shippingAddress } as any) : null;
    const bill = ord.billingAddress ? ({ ...ord.billingAddress } as any) : null;
    let changed = false;

    const repairAddr = (addr: any, isBilling: boolean) => {
      if (!addr) return;
      const fallbackFirst = String(
        (isBilling && cust?.hasSeparateBillingAddress ? cust.billingAddress?.firstName : '') ||
          cust?.firstName ||
          ''
      ).trim();
      const fallbackLast = String(
        (isBilling && cust?.hasSeparateBillingAddress ? cust.billingAddress?.lastName : '') ||
          cust?.lastName ||
          ''
      ).trim();
      const fallbackPhone = sanitizePhoneValue(
        (isBilling && cust?.hasSeparateBillingAddress ? cust.billingAddress?.phone : '') ||
          cust?.phone ||
          ''
      );

      if ((isCorruptedEmailValue(addr.firstName) || !String(addr.firstName || '').trim()) && fallbackFirst && !isCorruptedEmailValue(fallbackFirst)) {
        addr.firstName = fallbackFirst;
        changed = true;
      }
      if ((isCorruptedEmailValue(addr.lastName) || !String(addr.lastName || '').trim()) && fallbackLast && !isCorruptedEmailValue(fallbackLast)) {
        addr.lastName = fallbackLast;
        changed = true;
      }
      if (isCorruptedEmailValue(addr.phone)) {
        if (fallbackPhone) addr.phone = fallbackPhone;
        else delete addr.phone;
        changed = true;
      } else if (!String(addr.phone || '').trim() && fallbackPhone) {
        addr.phone = fallbackPhone;
        changed = true;
      }
    };

    repairAddr(ship, false);
    repairAddr(bill, true);

    if (changed) {
      await db
        .update(orders)
        .set({
          ...(ship ? { shippingAddress: ship } : {}),
          ...(bill ? { billingAddress: bill } : {}),
        })
        .where(eq(orders.id, ord.id));
      repairedOrders += 1;
    }
  }

  return { repairedOrders, repairedCustomers };
}

let orderAddressesRepairPromise: Promise<void> | null = null;

export async function ensureOrderAddressesRepairedOnce(): Promise<void> {
  if (!orderAddressesRepairPromise) {
    orderAddressesRepairPromise = repairCorruptedOrderAddresses()
      .then((res) => {
        if (res.repairedOrders > 0 || res.repairedCustomers > 0) {
          console.log(
            `[OMS] Coordonnées nettoyées : ${res.repairedOrders} commande(s), ${res.repairedCustomers} fiche(s) client.`
          );
        }
      })
      .catch((err) => {
        orderAddressesRepairPromise = null;
        console.warn('[OMS] Nettoyage différé des adresses commandes:', err?.message || err);
      });
  }
  return orderAddressesRepairPromise;
}

/**
 * Alloue un numéro de commande UNIQUE et SÉQUENTIEL à partir du modèle « Bon de commande »
 * (Paramétrage → Documents PDF, ex. CDE-2026-0001).
 * Ce numéro unifié est utilisé à la fois comme référence de la commande (`orders.reference`)
 * ET comme numéro du document Bon de commande (`documents.number`).
 */
export async function allocateUnifiedOrderNumber(): Promise<string> {
  const fallbackPrefix = DEFAULT_PREFIXES.purchase_order;

  const [tpl] = await db
    .select()
    .from(pdfTemplates)
    .where(eq(pdfTemplates.type, 'purchase_order'))
    .limit(1);

  if (tpl) {
    const prefix = (tpl.prefix || fallbackPrefix).trim();
    for (let attempt = 0; attempt < 25; attempt++) {
      const [updated] = await db
        .update(pdfTemplates)
        .set({ nextNumber: sql`${pdfTemplates.nextNumber} + 1` })
        .where(eq(pdfTemplates.id, tpl.id))
        .returning({ nextNumber: pdfTemplates.nextNumber });

      const seq = Math.max(1, (updated?.nextNumber ?? (tpl.nextNumber || 1) + 1) - 1);
      const candidate = `${prefix}${String(seq).padStart(4, '0')}`;
      const [clash] = await db
        .select({ id: orders.id })
        .from(orders)
        .where(eq(orders.reference, candidate))
        .limit(1);
      if (!clash) return candidate;
    }
  }

  // Repli si aucun modèle purchase_order n'existe encore en base
  const countRows = await db.select({ cnt: sql<number>`count(*)::int` }).from(orders);
  let seq = Number(countRows[0]?.cnt || 0) + 1;
  for (let attempt = 0; attempt < 25; attempt++) {
    const candidate = `${fallbackPrefix}${String(seq + attempt).padStart(4, '0')}`;
    const [clash] = await db
      .select({ id: orders.id })
      .from(orders)
      .where(eq(orders.reference, candidate))
      .limit(1);
    if (!clash) return candidate;
  }
  return `${fallbackPrefix}${Date.now().toString().slice(-6)}`;
}

/**
 * Unifie automatiquement toutes les anciennes commandes (ex. WEB-2026-xxxx, CMD-2026-xxxx)
 * ainsi que toute commande dont la référence diffère du numéro de son Bon de commande,
 * en respectant le « Préfixe numérotation » configuré dans Paramétrage → Documents PDF.
 */
export async function unifyLegacyOrderReferences(): Promise<{ updatedCount: number }> {
  const [tpl] = await db
    .select()
    .from(pdfTemplates)
    .where(eq(pdfTemplates.type, 'purchase_order'))
    .limit(1);

  const prefix = (tpl?.prefix || DEFAULT_PREFIXES.purchase_order).trim();
  const allOrders = await db
    .select({ id: orders.id, reference: orders.reference })
    .from(orders)
    .orderBy(asc(orders.id));

  if (allOrders.length === 0) return { updatedCount: 0 };

  const poDocs = await db
    .select({ id: documents.id, orderId: documents.orderId, number: documents.number })
    .from(documents)
    .where(eq(documents.type, 'purchase_order'));

  const poByOrderId = new Map<number, { id: number; number: string }>();
  for (const d of poDocs) {
    if (d.orderId != null && !poByOrderId.has(d.orderId)) {
      poByOrderId.set(d.orderId, { id: d.id, number: d.number });
    }
  }

  const usedRefs = new Set<string>(allOrders.map((o) => o.reference));
  let updatedCount = 0;

  const propagateReferenceTables = [
    { table: 'contact_messages', column: 'order_reference' },
    { table: 'sav_tickets', column: 'order_reference' },
    { table: 'sav_rma_returns', column: 'order_reference' },
    { table: 'sav_warranties', column: 'order_reference' },
    { table: 'sav_csat_surveys', column: 'order_reference' },
    { table: 'loyalty_ledger', column: 'order_reference' },
    { table: 'gift_card_transactions', column: 'order_reference' },
    { table: 'abandoned_carts', column: 'recovered_order_reference' },
  ] as const;

  for (const ord of allOrders) {
    const oldRef = (ord.reference || '').trim();
    const isLegacyPrefix = /^(WEB|CMD)-/i.test(oldRef);
    const poDoc = poByOrderId.get(ord.id);
    const hasPrefixMismatch = !oldRef.startsWith(prefix);
    const hasPoMismatch = Boolean(poDoc && poDoc.number && poDoc.number !== oldRef);

    if (!isLegacyPrefix && !hasPrefixMismatch && !hasPoMismatch) {
      continue;
    }

    let nextRef = '';
    // Si le Bon de commande existe déjà avec le bon préfixe, on le réutilise directement
    if (
      poDoc &&
      poDoc.number &&
      poDoc.number.startsWith(prefix) &&
      (poDoc.number === oldRef || !usedRefs.has(poDoc.number))
    ) {
      nextRef = poDoc.number;
    } else {
      nextRef = await allocateUnifiedOrderNumber();
    }

    if (!nextRef) continue;

    if (nextRef !== oldRef) {
      await db.update(orders).set({ reference: nextRef }).where(eq(orders.id, ord.id));
      usedRefs.delete(oldRef);
      usedRefs.add(nextRef);

      for (const rel of propagateReferenceTables) {
        try {
          await db.execute(
            sql`UPDATE ${sql.identifier(rel.table)} SET ${sql.identifier(rel.column)} = ${nextRef} WHERE ${sql.identifier(rel.column)} = ${oldRef}`
          );
        } catch {
          // Ignore silently if auxiliary table/column is absent on an older schema
        }
      }
      updatedCount += 1;
    }

    if (poDoc && poDoc.number !== nextRef) {
      await db
        .update(documents)
        .set({ number: nextRef })
        .where(eq(documents.id, poDoc.id));
    }
  }

  return { updatedCount };
}

let legacyOrderUnificationPromise: Promise<void> | null = null;

export async function ensureLegacyOrderReferencesUnifiedOnce(): Promise<void> {
  if (!legacyOrderUnificationPromise) {
    legacyOrderUnificationPromise = unifyLegacyOrderReferences()
      .then((res) => {
        if (res.updatedCount > 0) {
          console.log(`[OMS] ${res.updatedCount} commande(s) existante(s) unifiée(s) selon le préfixe Documents PDF.`);
        }
      })
      .catch((err) => {
        // Permet une nouvelle tentative si la base n'était pas encore prête
        legacyOrderUnificationPromise = null;
        console.warn('[OMS] Unification différée des numéros de commandes:', err?.message || err);
      });
  }
  return legacyOrderUnificationPromise;
}

/**
 * Génère et attache un document PDF officiel (Bon de commande, Facture, BL, Avoir).
 * Lorsque `overrideDocNumber` est fourni (ex. numéro unifié de la commande pour un Bon de commande),
 * il est réutilisé directement afin que la commande et son Bon de commande portent exactement le même numéro.
 */
export async function ensureOrderDocumentFromTemplate(params: {
  orderId: number;
  customerId: number | null;
  type: StandardDocType;
  totalHt: number;
  taxTotal: number;
  totalTtc: number;
  status?: 'brouillon' | 'emise' | 'payee' | 'annulee';
  notes?: string;
  overrideDocNumber?: string;
}) {
  const existing = await db
    .select()
    .from(documents)
    .where(and(eq(documents.orderId, params.orderId), eq(documents.type, params.type)))
    .limit(1);

  if (existing.length > 0) {
    return existing[0];
  }

  let docNumber = (params.overrideDocNumber || '').trim();

  if (!docNumber) {
    let prefix = DEFAULT_PREFIXES[params.type] || 'DOC-2026-';
    let seqNum = params.orderId + 1000;

    const [tpl] = await db
      .select()
      .from(pdfTemplates)
      .where(eq(pdfTemplates.type, params.type))
      .limit(1);

    if (tpl) {
      prefix = tpl.prefix || prefix;
      seqNum = tpl.nextNumber || seqNum;
      await db
        .update(pdfTemplates)
        .set({ nextNumber: sql`${pdfTemplates.nextNumber} + 1` })
        .where(eq(pdfTemplates.id, tpl.id));
    }

    docNumber = `${prefix}${String(seqNum).padStart(4, '0')}`;
  }

  const [created] = await db
    .insert(documents)
    .values({
      type: params.type,
      number: docNumber,
      orderId: params.orderId,
      customerId: params.customerId,
      status: params.status || 'emise',
      totalHt: Number((params.totalHt || 0).toFixed(2)),
      taxTotal: Number((params.taxTotal || 0).toFixed(2)),
      totalTtc: Number((params.totalTtc || 0).toFixed(2)),
      issueDate: new Date(),
      notes:
        params.notes ||
        (params.type === 'purchase_order'
          ? `Bon de commande généré automatiquement (${docNumber})`
          : `Document ${docNumber} généré automatiquement`),
      isActive: true,
    })
    .onConflictDoNothing()
    .returning();

  return created || null;
}
