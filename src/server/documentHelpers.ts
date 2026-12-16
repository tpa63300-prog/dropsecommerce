import { and, eq, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { documents, pdfTemplates } from '../db/schema.ts';

export type StandardDocType = 'purchase_order' | 'invoice' | 'delivery_slip' | 'credit_slip';

const DEFAULT_PREFIXES: Record<StandardDocType, string> = {
  purchase_order: 'CDE-2026-',
  invoice: 'FA-2026-',
  delivery_slip: 'BL-2026-',
  credit_slip: 'AV-2026-',
};

/**
 * Génère et attache un document PDF officiel (ex: Bon de commande CDE-2026-1001 par défaut)
 * en incrémentant proprement la numérotation définie dans Paramétrage → Documents PDF.
 * Idempotent par commande + type (ne crée pas de doublon si déjà présent).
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
}) {
  const existing = await db
    .select()
    .from(documents)
    .where(and(eq(documents.orderId, params.orderId), eq(documents.type, params.type)))
    .limit(1);

  if (existing.length > 0) {
    return existing[0];
  }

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

  const docNumber = `${prefix}${String(seqNum).padStart(4, '0')}`;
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
