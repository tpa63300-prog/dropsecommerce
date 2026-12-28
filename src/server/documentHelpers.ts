import { and, eq, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { documents, orders, pdfTemplates } from '../db/schema.ts';

export type StandardDocType = 'purchase_order' | 'invoice' | 'delivery_slip' | 'credit_slip';

const DEFAULT_PREFIXES: Record<StandardDocType, string> = {
  purchase_order: `CDE-${new Date().getFullYear()}-`,
  invoice: `FA-${new Date().getFullYear()}-`,
  delivery_slip: `BL-${new Date().getFullYear()}-`,
  credit_slip: `AV-${new Date().getFullYear()}-`,
};

/**
 * Alloue un numéro de commande UNIQUE et SÉQUENTIEL à partir du modèle « Bon de commande »
 * (Paramétrage → Documents PDF, ex. CDE-2026-0001).
 * Ce numéro unifié est utilisé à la fois comme référence de la commande (`orders.reference`)
 * ET comme numéro du document Bon de commande (`documents.number`), évitant ainsi deux
 * numéros différents (ex. WEB-2026-xxxx vs CDE-2026-xxxx).
 */
export async function allocateUnifiedOrderNumber(): Promise<string> {
  const fallbackPrefix = DEFAULT_PREFIXES.purchase_order;

  const [tpl] = await db
    .select()
    .from(pdfTemplates)
    .where(eq(pdfTemplates.type, 'purchase_order'))
    .limit(1);

  if (tpl) {
    const prefix = tpl.prefix || fallbackPrefix;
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
