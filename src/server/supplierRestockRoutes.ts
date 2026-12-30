import { Router, type Response } from 'express';
import { eq, asc, desc, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  suppliers,
  products,
  productVariants,
  productImages,
  productSupplierLinks,
  supplierRestockOrders,
  supplierRestockOrderItems,
  supplierRestockDocuments,
  accountingDocuments,
  companySettings,
  type SupplierRestockStatusEvent,
} from '../db/schema.ts';
import { hasPermission, type AuthRequest } from '../middleware/auth.ts';

export const RESTOCK_DOC_TYPE_VALUES = [
  'bon_commande_fournisseur',
  'facture_fournisseur',
  'bon_livraison',
  'avoir_fournisseur',
  'bordereau_transport',
  'certificat_douane',
  'autre',
] as const;

export const RESTOCK_DOC_TYPE_LABELS: Record<string, string> = {
  bon_commande_fournisseur: 'Bon de commande fournisseur',
  facture_fournisseur: 'Facture du fournisseur',
  bon_livraison: 'Bon de livraison / BL',
  avoir_fournisseur: 'Avoir fournisseur',
  bordereau_transport: 'Bordereau / Facture transporteur',
  certificat_douane: 'Document douanier / Import / RIO',
  autre: 'Autre document fournisseur',
};

function isSafePdfDataUrl(url: string): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (trimmed.length > 20_000_000) return false;
  return /^data:application\/pdf(?:;[^;,]+)*;base64,[A-Za-z0-9+/=]+$/.test(trimmed);
}

function mapRestockDocTypeToAccountingCategory(docType: string): string {
  switch (docType) {
    case 'bon_commande_fournisseur':
      return 'bon_commande_fournisseur';
    case 'facture_fournisseur':
      return 'facture_achat';
    case 'bon_livraison':
      return 'bon_livraison';
    case 'avoir_fournisseur':
      return 'avoir';
    default:
      return 'autre';
  }
}

function requireSuppliersOrCatalog(
  req: AuthRequest,
  res: Response,
  action: 'read' | 'write' | 'delete',
  enforcePermission: EnforcePermFn
): boolean {
  if (hasPermission(req, 'suppliers', action) || hasPermission(req, 'catalog', action)) {
    return true;
  }
  return enforcePermission(req, res, 'suppliers', action);
}

type EnforcePermFn = (
  req: AuthRequest,
  res: Response,
  resource: string,
  action: 'read' | 'write' | 'delete'
) => boolean;

type LogEmployeeFn = (
  req: AuthRequest,
  action: string,
  resource: string,
  details: string
) => Promise<void>;

export const RESTOCK_STATUS_VALUES = [
  'brouillon',
  'commandee',
  'en_preparation',
  'expediee',
  'recue_partielle',
  'recue',
  'annulee',
] as const;

export type RestockOrderStatus = (typeof RESTOCK_STATUS_VALUES)[number];

export const RESTOCK_STATUS_LABELS: Record<string, string> = {
  brouillon: 'Brouillon',
  commandee: 'Commandé fournisseur',
  en_preparation: 'En préparation / emballage fournisseur',
  expediee: 'Expédiée',
  recue_partielle: 'Reçue partiellement',
  recue: 'Reçue',
  annulee: 'Annulée',
};

const ACTIVE_INCOMING_STATUSES = new Set([
  'commandee',
  'en_preparation',
  'expediee',
  'recue_partielle',
]);

function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function getActorName(req: AuthRequest): string {
  const emp = (req as any).employee;
  if (emp?.name) return String(emp.name).trim();
  if (emp?.email) return String(emp.email).trim();
  return req.dbUser?.displayName || req.dbUser?.email || 'Admin';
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

function parseOptionalDate(raw?: string | null): Date | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const d = new Date(trimmed);
  return Number.isNaN(d.getTime()) ? null : d;
}

function computeUnitAndTotals(opts: {
  priceMode: 'ht' | 'ttc';
  inputUnitPrice: number;
  vatRate: number;
  quantity: number;
}) {
  const vat = Math.max(0, Math.min(100, Number(opts.vatRate) || 0));
  const qty = Math.max(1, Math.floor(Number(opts.quantity) || 1));
  const inputPrice = Math.max(0, Number(opts.inputUnitPrice) || 0);
  const unitPriceHt =
    opts.priceMode === 'ttc' ? round2(inputPrice / (1 + vat / 100)) : round2(inputPrice);
  const unitPriceTtc =
    opts.priceMode === 'ttc' ? round2(inputPrice) : round2(inputPrice * (1 + vat / 100));
  const lineTotalHt = round2(unitPriceHt * qty);
  const lineTotalTtc = round2(unitPriceTtc * qty);
  return { unitPriceHt, unitPriceTtc, lineTotalHt, lineTotalTtc, vatRate: vat, quantityOrdered: qty };
}

function computeFeePair(priceMode: 'ht' | 'ttc', amount: number, vatRate: number) {
  const val = Math.max(0, Number(amount) || 0);
  const vat = Math.max(0, Math.min(100, Number(vatRate) || 0));
  const ht = priceMode === 'ttc' ? round2(val / (1 + vat / 100)) : round2(val);
  const ttc = priceMode === 'ttc' ? round2(val) : round2(val * (1 + vat / 100));
  return { ht, ttc, vat };
}

async function generateOrderNumber(): Promise<string> {
  const year = new Date().getFullYear();
  const existing = await db
    .select({ id: supplierRestockOrders.id, orderNumber: supplierRestockOrders.orderNumber })
    .from(supplierRestockOrders)
    .orderBy(desc(supplierRestockOrders.id))
    .limit(50);

  let maxSeq = 0;
  const prefix = `ACH-${year}-`;
  for (const row of existing) {
    if (row.orderNumber?.startsWith(prefix)) {
      const tail = Number(row.orderNumber.slice(prefix.length));
      if (Number.isFinite(tail) && tail > maxSeq) maxSeq = tail;
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(4, '0')}`;
}

export interface IncomingRestockDetail {
  restockOrderId: number;
  orderNumber: string;
  supplierId: number | null;
  supplierName: string;
  status: string;
  statusLabel: string;
  orderedAt: string | null;
  expectedDeliveryAt: string | null;
  variantId: number | null;
  variantLabel: string;
  quantityOrdered: number;
  quantityReceived: number;
  quantityAppliedToStock: number;
  quantityIncoming: number;
  stockApplied: boolean;
}

export interface IncomingRestockCombination {
  variantId: number | null;
  variantLabel: string;
  quantityIncoming: number;
  orders: IncomingRestockDetail[];
}

export interface IncomingRestockAggregate {
  productId: number;
  totalIncomingQty: number;
  byVariantId: Record<string, number>;
  orders: IncomingRestockDetail[];
}

export async function getIncomingRestockForProduct(
  productId: number,
  variantId?: number | null
): Promise<{
  totalIncomingQty: number;
  variantIncomingQty: number;
  byCombination: IncomingRestockCombination[];
  orders: IncomingRestockDetail[];
}> {
  const [rows, prodVarRows] = await Promise.all([
    db
      .select({
        item: supplierRestockOrderItems,
        order: supplierRestockOrders,
      })
      .from(supplierRestockOrderItems)
      .innerJoin(
        supplierRestockOrders,
        eq(supplierRestockOrderItems.restockOrderId, supplierRestockOrders.id)
      )
      .where(eq(supplierRestockOrderItems.productId, productId))
      .orderBy(desc(supplierRestockOrders.createdAt)),
    db.select().from(productVariants).where(eq(productVariants.productId, productId)),
  ]);

  const varLabelById = new Map<number, string>(
    prodVarRows.map((v) => [v.id, (v.label || '').trim()])
  );

  let totalIncomingQty = 0;
  let variantIncomingQty = 0;
  const orders: IncomingRestockDetail[] = [];
  const comboMap = new Map<string, IncomingRestockCombination>();

  for (const { item, order } of rows) {
    if (!ACTIVE_INCOMING_STATUSES.has(order.status)) continue;
    const remaining = Math.max(0, Number(item.quantityOrdered || 0) - Number(item.quantityAppliedToStock || 0));
    if (remaining <= 0) continue;

    const resolvedVariantLabel =
      (item.variantLabel || '').trim() ||
      (item.variantId ? varLabelById.get(item.variantId) || `Déclinaison #${item.variantId}` : '');

    totalIncomingQty += remaining;
    if (variantId == null || item.variantId === variantId) {
      variantIncomingQty += remaining;
    }

    const detail: IncomingRestockDetail = {
      restockOrderId: order.id,
      orderNumber: order.orderNumber,
      supplierId: order.supplierId,
      supplierName: order.supplierName,
      status: order.status,
      statusLabel: RESTOCK_STATUS_LABELS[order.status] || order.status,
      orderedAt: order.orderedAt ? order.orderedAt.toISOString() : order.createdAt.toISOString(),
      expectedDeliveryAt: order.expectedDeliveryAt ? order.expectedDeliveryAt.toISOString() : null,
      variantId: item.variantId ?? null,
      variantLabel: resolvedVariantLabel,
      quantityOrdered: item.quantityOrdered,
      quantityReceived: item.quantityReceived,
      quantityAppliedToStock: item.quantityAppliedToStock,
      quantityIncoming: remaining,
      stockApplied: order.stockApplied,
    };
    orders.push(detail);

    const comboKey = item.variantId ? `v_${item.variantId}` : `lbl_${resolvedVariantLabel.toLowerCase()}`;
    const existingCombo = comboMap.get(comboKey);
    if (existingCombo) {
      existingCombo.quantityIncoming += remaining;
      existingCombo.orders.push(detail);
    } else {
      comboMap.set(comboKey, {
        variantId: item.variantId ?? null,
        variantLabel: resolvedVariantLabel || 'Standard (sans déclinaison)',
        quantityIncoming: remaining,
        orders: [detail],
      });
    }
  }

  const byCombination = Array.from(comboMap.values());
  return { totalIncomingQty, variantIncomingQty, byCombination, orders };
}

const restockItemInputSchema = z.object({
  id: z.number().int().positive().optional(),
  productId: z.number().int().positive().nullable().optional(),
  variantId: z.number().int().positive().nullable().optional(),
  productName: z.string().min(1).max(300),
  variantLabel: z.string().max(200).optional().default(''),
  imageUrl: z.string().max(1000).optional().default(''),
  ourSku: z.string().max(150).optional().default(''),
  supplierSku: z.string().max(150).optional().default(''),
  manufacturerCode: z.string().max(150).optional().default(''),
  ean13: z.string().max(80).optional().default(''),
  quantityOrdered: z.number().int().min(1).max(100000),
  vatRate: z.number().min(0).max(100).optional().default(20),
  inputUnitPrice: z.number().min(0).max(1000000),
});

const restockDocumentInputSchema = z.object({
  docType: z.enum(RESTOCK_DOC_TYPE_VALUES).default('facture_fournisseur'),
  title: z.string().min(1).max(200),
  fileName: z.string().min(1).max(200),
  originalFileName: z.string().max(200).optional().default(''),
  fileDataUrl: z.string().min(20),
  fileSizeBytes: z.number().int().min(0).optional().default(0),
  convertedFromOriginal: z.boolean().optional().default(false),
  documentRef: z.string().max(100).optional().default(''),
  documentDate: z.string().max(25).optional().default(''),
  amountHt: z.number().min(0).max(10000000).optional().default(0),
  vatRate: z.number().min(0).max(100).optional().default(20),
  amountVat: z.number().min(0).max(10000000).optional().default(0),
  amountTtc: z.number().min(0).max(10000000).optional().default(0),
  notes: z.string().max(1500).optional().default(''),
  sendToAccounting: z.boolean().optional().default(true),
});

const createRestockSchema = z.object({
  supplierId: z.number().int().positive().nullable().optional(),
  supplierName: z.string().min(1).max(200),
  supplierCode: z.string().max(100).optional().default(''),
  supplierOrderRef: z.string().max(150).optional().default(''),
  status: z.enum(RESTOCK_STATUS_VALUES).optional().default('commandee'),
  priceMode: z.enum(['ht', 'ttc']).optional().default('ht'),
  vatRate: z.number().min(0).max(100).optional().default(20),
  shippingCostInput: z.number().min(0).max(1000000).optional().default(0),
  shippingVatRate: z.number().min(0).max(100).optional().default(20),
  otherFeesInput: z.number().min(0).max(1000000).optional().default(0),
  otherFeesLabel: z.string().max(160).optional().default('Frais divers'),
  currency: z.string().max(10).optional().default('EUR'),
  orderedAt: z.string().nullable().optional(),
  preparingAt: z.string().nullable().optional(),
  shippedAt: z.string().nullable().optional(),
  expectedDeliveryAt: z.string().nullable().optional(),
  receivedAt: z.string().nullable().optional(),
  carrierName: z.string().max(150).optional().default(''),
  trackingNumber: z.string().max(150).optional().default(''),
  trackingUrl: z.string().max(500).optional().default(''),
  notes: z.string().max(3000).optional().default(''),
  items: z.array(restockItemInputSchema).min(1),
  documents: z.array(restockDocumentInputSchema).optional().default([]),
});

const statusUpdateSchema = z.object({
  status: z.enum(RESTOCK_STATUS_VALUES),
  statusDate: z.string().nullable().optional(),
  expectedDeliveryAt: z.string().nullable().optional(),
  carrierName: z.string().max(150).optional(),
  trackingNumber: z.string().max(150).optional(),
  trackingUrl: z.string().max(500).optional(),
  note: z.string().max(1000).optional().default(''),
});

const receptionSaveSchema = z.object({
  receptionNotes: z.string().max(3000).optional().default(''),
  validateMode: z.enum(['save_only', 'validate_100', 'mark_issues']).optional().default('save_only'),
  receivedAt: z.string().nullable().optional(),
  items: z.array(
    z.object({
      id: z.number().int().positive(),
      quantityReceived: z.number().int().min(0).max(100000),
      hasIssue: z.boolean().optional().default(false),
      issueType: z.string().max(60).optional().default(''),
      issueQuantity: z.number().int().min(0).max(100000).optional().default(0),
      issueNote: z.string().max(1000).optional().default(''),
    })
  ),
});

async function loadFullRestockOrder(orderId: number) {
  const [order] = await db
    .select()
    .from(supplierRestockOrders)
    .where(eq(supplierRestockOrders.id, orderId))
    .limit(1);
  if (!order) return null;

  const items = await db
    .select()
    .from(supplierRestockOrderItems)
    .where(eq(supplierRestockOrderItems.restockOrderId, orderId))
    .orderBy(asc(supplierRestockOrderItems.id));

  const productIds = Array.from(new Set(items.map((i) => i.productId).filter((id): id is number => Boolean(id))));
  const variantIds = Array.from(new Set(items.map((i) => i.variantId).filter((id): id is number => Boolean(id))));

  const [prodRows, varRows, imgRows, supRows, compRows, docRows] = await Promise.all([
    productIds.length > 0 ? db.select().from(products).where(inArray(products.id, productIds)) : Promise.resolve([]),
    variantIds.length > 0 ? db.select().from(productVariants).where(inArray(productVariants.id, variantIds)) : Promise.resolve([]),
    productIds.length > 0 ? db.select().from(productImages).where(inArray(productImages.productId, productIds)).orderBy(asc(productImages.position)) : Promise.resolve([]),
    order.supplierId ? db.select().from(suppliers).where(eq(suppliers.id, order.supplierId)).limit(1) : Promise.resolve([]),
    db.select().from(companySettings).limit(1),
    db
      .select()
      .from(supplierRestockDocuments)
      .where(eq(supplierRestockDocuments.restockOrderId, orderId))
      .orderBy(desc(supplierRestockDocuments.createdAt)),
  ]);

  const prodMap = new Map(prodRows.map((p) => [p.id, p]));
  const varMap = new Map(varRows.map((v) => [v.id, v]));

  const enrichedItems = items.map((it) => {
    const prod = it.productId ? prodMap.get(it.productId) : null;
    const variant = it.variantId ? varMap.get(it.variantId) : null;
    const coverImg =
      it.imageUrl ||
      (it.productId
        ? (imgRows.find((im) => im.productId === it.productId && im.isCover) ||
            imgRows.find((im) => im.productId === it.productId))?.url || ''
        : '');
    return {
      ...it,
      imageUrl: coverImg,
      currentInternalStock: variant ? Number(variant.internalStock || 0) : prod ? Number(prod.internalStock || 0) : null,
      productExists: Boolean(prod),
      variantExists: it.variantId ? Boolean(variant) : true,
    };
  });

  const supplier = supRows[0] || null;
  const company = compRows[0] || null;

  return {
    ...order,
    statusLabel: RESTOCK_STATUS_LABELS[order.status] || order.status,
    items: enrichedItems,
    documents: docRows,
    documentsCount: docRows.length,
    supplierDetails: supplier
      ? {
          id: supplier.id,
          name: supplier.name,
          code: supplier.code,
          email: supplier.contactEmail,
          phone: supplier.contactPhone,
          website: supplier.website,
          currency: supplier.currency,
        }
      : null,
    companyDetails: company
      ? {
          companyName: company.companyName,
          tradeName: company.tradeName,
          address: company.address,
          postalCode: company.postalCode,
          city: company.city,
          countryIso: company.countryIso,
          siret: company.siret,
          vatNumber: company.vatNumber,
          email: company.email,
          phone: company.phone,
          logoUrl: company.logoUrl,
        }
      : null,
  };
}

async function createRestockDocumentWithAccounting(params: {
  order: typeof supplierRestockOrders.$inferSelect;
  input: z.infer<typeof restockDocumentInputSchema>;
  actor: string;
}) {
  const { order, input, actor } = params;
  const cleanFileName = (input.fileName || 'document.pdf').replace(/[\\/]/g, '_');
  const finalFileName = cleanFileName.toLowerCase().endsWith('.pdf')
    ? cleanFileName
    : `${cleanFileName.replace(/\.[^.]+$/, '')}.pdf`;

  const docDate =
    input.documentDate?.trim() ||
    (order.orderedAt ? order.orderedAt.toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10));
  const docRef = input.documentRef?.trim() || order.supplierOrderRef || order.orderNumber;

  const vatRate = Math.max(0, Math.min(100, Number(input.vatRate ?? order.vatRate ?? 20)));
  let ht = round2(Number(input.amountHt || 0));
  let ttc = round2(Number(input.amountTtc || 0));
  let vat = round2(Number(input.amountVat || 0));
  if (ht === 0 && ttc === 0 && input.docType === 'facture_fournisseur') {
    ht = round2(order.totalHt || 0);
    ttc = round2(order.totalTtc || 0);
    vat = round2(order.taxTotal || ttc - ht);
  } else if (ttc > 0 && ht === 0) {
    ht = round2(ttc / (1 + vatRate / 100));
    vat = round2(ttc - ht);
  } else if (ht > 0 && ttc === 0) {
    ttc = round2(ht * (1 + vatRate / 100));
    vat = round2(ttc - ht);
  } else if (vat === 0 && ttc >= ht) {
    vat = round2(ttc - ht);
  }

  let accountingDocumentId: number | null = null;
  if (input.sendToAccounting !== false) {
    const typeLabel = RESTOCK_DOC_TYPE_LABELS[input.docType] || input.docType;
    const [accDoc] = await db
      .insert(accountingDocuments)
      .values({
        docCategory: mapRestockDocTypeToAccountingCategory(input.docType),
        title: `${input.title.trim()} (${order.orderNumber})`,
        fileName: finalFileName,
        mimeType: 'application/pdf',
        fileDataUrl: input.fileDataUrl.trim(),
        supplierOrParty: order.supplierName,
        documentRef: docRef,
        documentDate: docDate,
        amountHt: ht,
        vatRate,
        amountVat: vat,
        amountTtc: ttc,
        suggestedAccount: input.docType === 'bordereau_transport' ? '624100' : '607000',
        suggestedJournal: 'AC',
        aiScanned: false,
        aiConfidence: 0,
        extractedNotes:
          input.notes?.trim() ||
          `${typeLabel} importé depuis Achat Fournisseurs (${order.orderNumber}).`,
        status: 'a_valider',
        isPointed: false,
        restockOrderId: order.id,
        restockOrderNumber: order.orderNumber,
      })
      .returning();
    accountingDocumentId = accDoc?.id ?? null;
  }

  const [createdDoc] = await db
    .insert(supplierRestockDocuments)
    .values({
      restockOrderId: order.id,
      docType: input.docType,
      title: input.title.trim(),
      fileName: finalFileName,
      originalFileName: (input.originalFileName || finalFileName).replace(/[\\/]/g, '_'),
      mimeType: 'application/pdf',
      fileDataUrl: input.fileDataUrl.trim(),
      fileSizeBytes: Number(input.fileSizeBytes || 0),
      convertedFromOriginal: Boolean(input.convertedFromOriginal),
      documentRef: docRef,
      documentDate: docDate,
      amountHt: ht,
      vatRate,
      amountVat: vat,
      amountTtc: ttc,
      notes: (input.notes || '').trim(),
      sendToAccounting: input.sendToAccounting !== false,
      accountingDocumentId,
      uploadedBy: actor,
    })
    .returning();

  return createdDoc;
}

export function createSupplierRestockAdminRouter(
  enforcePermission: EnforcePermFn,
  logEmployeeAction: LogEmployeeFn
): Router {
  const router = Router();

  // 1. RÉSUMÉ GLOBAL DES ARRIVAGES EN COURS (catalogue, fiche produit, TikTok Live)
  router.get('/supplier-restock/incoming-summary', async (req: AuthRequest, res: Response) => {
    if (!requireSuppliersOrCatalog(req, res, 'read', enforcePermission)) {
      return;
    }
    try {
      const rows = await db
        .select({
          item: supplierRestockOrderItems,
          order: supplierRestockOrders,
        })
        .from(supplierRestockOrderItems)
        .innerJoin(
          supplierRestockOrders,
          eq(supplierRestockOrderItems.restockOrderId, supplierRestockOrders.id)
        )
        .orderBy(desc(supplierRestockOrders.createdAt));

      const byProduct: Record<string, IncomingRestockAggregate> = {};

      for (const { item, order } of rows) {
        if (!item.productId) continue;
        if (!ACTIVE_INCOMING_STATUSES.has(order.status)) continue;
        const remaining = Math.max(
          0,
          Number(item.quantityOrdered || 0) - Number(item.quantityAppliedToStock || 0)
        );
        if (remaining <= 0) continue;

        const key = String(item.productId);
        if (!byProduct[key]) {
          byProduct[key] = {
            productId: item.productId,
            totalIncomingQty: 0,
            byVariantId: {},
            orders: [],
          };
        }
        byProduct[key].totalIncomingQty += remaining;
        if (item.variantId) {
          const vKey = String(item.variantId);
          byProduct[key].byVariantId[vKey] = (byProduct[key].byVariantId[vKey] || 0) + remaining;
        }
        byProduct[key].orders.push({
          restockOrderId: order.id,
          orderNumber: order.orderNumber,
          supplierId: order.supplierId,
          supplierName: order.supplierName,
          status: order.status,
          statusLabel: RESTOCK_STATUS_LABELS[order.status] || order.status,
          orderedAt: order.orderedAt ? order.orderedAt.toISOString() : order.createdAt.toISOString(),
          expectedDeliveryAt: order.expectedDeliveryAt ? order.expectedDeliveryAt.toISOString() : null,
          variantId: item.variantId ?? null,
          variantLabel: item.variantLabel || '',
          quantityOrdered: item.quantityOrdered,
          quantityReceived: item.quantityReceived,
          quantityAppliedToStock: item.quantityAppliedToStock,
          quantityIncoming: remaining,
          stockApplied: order.stockApplied,
        });
      }

      res.json({ byProduct });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur chargement des arrivages en cours.' });
    }
  });

  // 2. RECHERCHE PRODUITS / DÉCLINAISONS / LIENS FOURNISSEUR (création commande achat)
  router.get('/supplier-restock/lookup-product', async (req: AuthRequest, res: Response) => {
    if (!requireSuppliersOrCatalog(req, res, 'read', enforcePermission)) {
      return;
    }
    try {
      const q = String(req.query.q || '').trim().toLowerCase();
      const supplierIdRaw = Number(req.query.supplierId || 0);
      const supplierId = Number.isInteger(supplierIdRaw) && supplierIdRaw > 0 ? supplierIdRaw : null;

      const [allProds, allVars, allImgs, allLinks] = await Promise.all([
        db.select().from(products).orderBy(desc(products.id)),
        db.select().from(productVariants),
        db.select().from(productImages).orderBy(asc(productImages.position)),
        supplierId
          ? db.select().from(productSupplierLinks).where(eq(productSupplierLinks.supplierId, supplierId))
          : db.select().from(productSupplierLinks),
      ]);

      const imgByProd = new Map<number, string>();
      for (const im of allImgs) {
        if (!imgByProd.has(im.productId) || im.isCover) {
          imgByProd.set(im.productId, im.url);
        }
      }

      const results: Array<{
        key: string;
        productId: number;
        variantId: number | null;
        productName: string;
        variantLabel: string;
        imageUrl: string;
        ourSku: string;
        supplierSku: string;
        manufacturerCode: string;
        ean13: string;
        purchasePriceHt: number;
        vatRate: number;
        internalStock: number;
      }> = [];

      const linkMatches = (prodId: number, varId: number | null) => {
        if (supplierId) {
          return (
            allLinks.find((l) => l.productId === prodId && l.variantId === varId && l.supplierId === supplierId) ||
            allLinks.find((l) => l.productId === prodId && l.supplierId === supplierId) ||
            null
          );
        }
        return (
          allLinks.find((l) => l.productId === prodId && l.variantId === varId && l.isPrimary) ||
          allLinks.find((l) => l.productId === prodId && l.isPrimary) ||
          allLinks.find((l) => l.productId === prodId) ||
          null
        );
      };

      const matchesQuery = (haystack: string) => !q || haystack.toLowerCase().includes(q);

      for (const p of allProds) {
        const pVars = allVars.filter((v) => v.productId === p.id);
        const cover = imgByProd.get(p.id) || '';
        const pLink = linkMatches(p.id, null);

        if (pVars.length === 0) {
          const hay = `${p.name} ${p.sku} ${p.ean13} ${p.manufacturerCode} ${p.supplierSku || ''} ${p.supplierEan13 || ''} ${p.supplierMpn || ''} ${pLink?.supplierSku || ''}`;
          if (matchesQuery(hay)) {
            results.push({
              key: `p_${p.id}`,
              productId: p.id,
              variantId: null,
              productName: p.name,
              variantLabel: '',
              imageUrl: cover,
              ourSku: p.sku || '',
              supplierSku: p.supplierSku || pLink?.supplierSku || '',
              manufacturerCode: p.manufacturerCode || '',
              ean13: p.ean13 || '',
              purchasePriceHt: round2(Number(pLink?.purchasePriceHt || p.purchasePriceHt || 0)),
              vatRate: 20,
              internalStock: Number(p.internalStock || 0),
            });
          }
        } else {
          for (const v of pVars) {
            const vLink = linkMatches(p.id, v.id);
            const hay = `${p.name} ${v.label} ${v.sku} ${p.sku} ${v.ean13} ${p.ean13} ${v.manufacturerCode} ${p.manufacturerCode} ${v.supplierSku || ''} ${p.supplierSku || ''} ${v.supplierEan13 || ''} ${p.supplierEan13 || ''} ${v.supplierMpn || ''} ${p.supplierMpn || ''} ${vLink?.supplierSku || ''}`;
            if (matchesQuery(hay)) {
              results.push({
                key: `p_${p.id}_v_${v.id}`,
                productId: p.id,
                variantId: v.id,
                productName: p.name,
                variantLabel: v.label || '',
                imageUrl: cover,
                ourSku: v.sku || p.sku || '',
                supplierSku: v.supplierSku || p.supplierSku || vLink?.supplierSku || '',
                manufacturerCode: v.manufacturerCode || p.manufacturerCode || '',
                ean13: v.ean13 || p.ean13 || '',
                purchasePriceHt: round2(Number(vLink?.purchasePriceHt || v.purchasePriceHt || p.purchasePriceHt || 0)),
                vatRate: 20,
                internalStock: Number(v.internalStock || 0),
              });
            }
          }
        }
        if (results.length >= 60) break;
      }

      res.json({ items: results.slice(0, 60) });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur recherche produit.' });
    }
  });

  // 3. LISTE DES COMMANDES D'ACHAT FOURNISSEURS + FILTRES + KPIs
  router.get('/supplier-restock/orders', async (req: AuthRequest, res: Response) => {
    if (!requireSuppliersOrCatalog(req, res, 'read', enforcePermission)) {
      return;
    }
    try {
      const filterSupplierId = Number(req.query.supplierId || 0);
      const filterStatus = String(req.query.status || '').trim();
      const filterStockApplied = String(req.query.stockApplied || '').trim(); // 'yes' | 'no'
      const filterSearch = String(req.query.search || '').trim().toLowerCase();

      const [allOrders, allItems, allDocMetas] = await Promise.all([
        db.select().from(supplierRestockOrders).orderBy(desc(supplierRestockOrders.createdAt)),
        db.select().from(supplierRestockOrderItems).orderBy(asc(supplierRestockOrderItems.id)),
        db
          .select({
            id: supplierRestockDocuments.id,
            restockOrderId: supplierRestockDocuments.restockOrderId,
            docType: supplierRestockDocuments.docType,
            title: supplierRestockDocuments.title,
            fileName: supplierRestockDocuments.fileName,
            originalFileName: supplierRestockDocuments.originalFileName,
            mimeType: supplierRestockDocuments.mimeType,
            fileSizeBytes: supplierRestockDocuments.fileSizeBytes,
            convertedFromOriginal: supplierRestockDocuments.convertedFromOriginal,
            documentRef: supplierRestockDocuments.documentRef,
            documentDate: supplierRestockDocuments.documentDate,
            amountHt: supplierRestockDocuments.amountHt,
            vatRate: supplierRestockDocuments.vatRate,
            amountVat: supplierRestockDocuments.amountVat,
            amountTtc: supplierRestockDocuments.amountTtc,
            notes: supplierRestockDocuments.notes,
            sendToAccounting: supplierRestockDocuments.sendToAccounting,
            accountingDocumentId: supplierRestockDocuments.accountingDocumentId,
            uploadedBy: supplierRestockDocuments.uploadedBy,
            createdAt: supplierRestockDocuments.createdAt,
          })
          .from(supplierRestockDocuments)
          .orderBy(desc(supplierRestockDocuments.createdAt)),
      ]);

      const itemsByOrder = new Map<number, typeof allItems>();
      for (const it of allItems) {
        const list = itemsByOrder.get(it.restockOrderId) || [];
        list.push(it);
        itemsByOrder.set(it.restockOrderId, list);
      }

      const docsByOrder = new Map<number, typeof allDocMetas>();
      for (const d of allDocMetas) {
        const list = docsByOrder.get(d.restockOrderId) || [];
        list.push(d);
        docsByOrder.set(d.restockOrderId, list);
      }

      const enriched = allOrders.map((o) => {
        const items = itemsByOrder.get(o.id) || [];
        const docsMeta = docsByOrder.get(o.id) || [];
        const totalQtyOrdered = items.reduce((s, it) => s + Number(it.quantityOrdered || 0), 0);
        const totalQtyReceived = items.reduce((s, it) => s + Number(it.quantityReceived || 0), 0);
        const totalQtyApplied = items.reduce((s, it) => s + Number(it.quantityAppliedToStock || 0), 0);
        const issueCount = items.filter((it) => it.hasIssue).length;
        return {
          ...o,
          statusLabel: RESTOCK_STATUS_LABELS[o.status] || o.status,
          itemsCount: items.length,
          documentsCount: docsMeta.length,
          documents: docsMeta,
          totalQtyOrdered,
          totalQtyReceived,
          totalQtyApplied,
          issueCount,
          items,
        };
      });

      const filtered = enriched.filter((o) => {
        if (filterSupplierId > 0 && o.supplierId !== filterSupplierId) return false;
        if (filterStatus && filterStatus !== 'all' && o.status !== filterStatus) return false;
        if (filterStockApplied === 'yes' && !o.stockApplied) return false;
        if (filterStockApplied === 'no' && o.stockApplied) return false;
        if (filterSearch) {
          const itemHay = (o.items || [])
            .map((it) => `${it.productName} ${it.ourSku} ${it.supplierSku} ${it.ean13} ${it.manufacturerCode}`)
            .join(' ');
          const hay = `${o.orderNumber} ${o.supplierName} ${o.supplierOrderRef} ${o.trackingNumber} ${itemHay}`.toLowerCase();
          if (!hay.includes(filterSearch)) return false;
        }
        return true;
      });

      const activeInTransit = enriched.filter((o) => ACTIVE_INCOMING_STATUSES.has(o.status));
      const kpis = {
        totalOrders: enriched.length,
        inProgressCount: activeInTransit.length,
        unitsIncoming: activeInTransit.reduce(
          (s, o) => s + Math.max(0, o.totalQtyOrdered - o.totalQtyApplied),
          0
        ),
        awaitingStockApplyCount: enriched.filter(
          (o) => !o.stockApplied && o.totalQtyReceived > 0 && o.status !== 'annulee'
        ).length,
        issuesOpenCount: enriched.filter(
          (o) => o.issueCount > 0 || o.receptionStatus === 'problemes_detectes'
        ).length,
        totalPendingAmountTtc: round2(
          activeInTransit.reduce((s, o) => s + Number(o.totalTtc || 0), 0)
        ),
      };

      res.json({ orders: filtered, kpis });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur chargement des achats fournisseurs.' });
    }
  });

  // 4. DÉTAIL D'UNE COMMANDE D'ACHAT
  router.get('/supplier-restock/orders/:id', async (req: AuthRequest, res: Response) => {
    if (!requireSuppliersOrCatalog(req, res, 'read', enforcePermission)) {
      return;
    }
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'Identifiant invalide.' });
      }
      const order = await loadFullRestockOrder(id);
      if (!order) return res.status(404).json({ error: 'Commande fournisseur introuvable.' });
      res.json({ order });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur chargement commande.' });
    }
  });

  // 5. CRÉER UNE COMMANDE D'ACHAT CHEZ FOURNISSEUR
  router.post('/supplier-restock/orders', async (req: AuthRequest, res: Response) => {
    if (!requireSuppliersOrCatalog(req, res, 'write', enforcePermission)) {
      return;
    }
    try {
      const parsed = createRestockSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Données invalides.', details: parsed.error.flatten() });
      }
      const data = parsed.data;
      const actor = getActorName(req);

      let resolvedSupplierName = data.supplierName.trim();
      let resolvedSupplierCode = data.supplierCode.trim();
      let resolvedSupplierId: number | null = data.supplierId ?? null;
      if (resolvedSupplierId) {
        const [sup] = await db.select().from(suppliers).where(eq(suppliers.id, resolvedSupplierId)).limit(1);
        if (sup) {
          resolvedSupplierName = sup.name;
          resolvedSupplierCode = sup.code;
        } else {
          resolvedSupplierId = null;
        }
      }

      const computedLines = data.items.map((it) => {
        const calc = computeUnitAndTotals({
          priceMode: data.priceMode,
          inputUnitPrice: it.inputUnitPrice,
          vatRate: it.vatRate ?? data.vatRate,
          quantity: it.quantityOrdered,
        });
        return {
          productId: it.productId ?? null,
          variantId: it.variantId ?? null,
          productName: it.productName.trim(),
          variantLabel: (it.variantLabel || '').trim(),
          imageUrl: (it.imageUrl || '').trim(),
          ourSku: (it.ourSku || '').trim(),
          supplierSku: (it.supplierSku || '').trim(),
          manufacturerCode: (it.manufacturerCode || '').trim(),
          ean13: (it.ean13 || '').trim(),
          quantityOrdered: calc.quantityOrdered,
          quantityReceived: 0,
          quantityAppliedToStock: 0,
          vatRate: calc.vatRate,
          unitPriceHt: calc.unitPriceHt,
          unitPriceTtc: calc.unitPriceTtc,
          lineTotalHt: calc.lineTotalHt,
          lineTotalTtc: calc.lineTotalTtc,
        };
      });

      const itemsTotalHt = round2(computedLines.reduce((s, l) => s + l.lineTotalHt, 0));
      const itemsTotalTtc = round2(computedLines.reduce((s, l) => s + l.lineTotalTtc, 0));
      const shipping = computeFeePair(data.priceMode, data.shippingCostInput, data.shippingVatRate);
      const otherFees = computeFeePair(data.priceMode, data.otherFeesInput, data.vatRate);
      const totalHt = round2(itemsTotalHt + shipping.ht + otherFees.ht);
      const totalTtc = round2(itemsTotalTtc + shipping.ttc + otherFees.ttc);
      const taxTotal = round2(totalTtc - totalHt);

      const orderNumber = await generateOrderNumber();
      const orderedAt = parseOptionalDate(data.orderedAt) || (data.status !== 'brouillon' ? new Date() : null);
      const preparingAt = parseOptionalDate(data.preparingAt);
      const shippedAt = parseOptionalDate(data.shippedAt);
      const expectedDeliveryAt = parseOptionalDate(data.expectedDeliveryAt);
      const receivedAt = parseOptionalDate(data.receivedAt);

      const history: SupplierRestockStatusEvent[] = [
        {
          status: data.status,
          date: (orderedAt || new Date()).toISOString(),
          note: `Création de la commande ${orderNumber} chez ${resolvedSupplierName}.`,
          by: actor,
        },
      ];

      const [created] = await db
        .insert(supplierRestockOrders)
        .values({
          orderNumber,
          supplierId: resolvedSupplierId,
          supplierName: resolvedSupplierName,
          supplierCode: resolvedSupplierCode,
          supplierOrderRef: data.supplierOrderRef.trim(),
          status: data.status,
          priceMode: data.priceMode,
          vatRate: data.vatRate,
          shippingCostHt: shipping.ht,
          shippingCostTtc: shipping.ttc,
          shippingVatRate: shipping.vat,
          otherFeesHt: otherFees.ht,
          otherFeesTtc: otherFees.ttc,
          otherFeesLabel: data.otherFeesLabel.trim() || 'Frais divers',
          currency: data.currency.trim() || 'EUR',
          itemsTotalHt,
          itemsTotalTtc,
          taxTotal,
          totalHt,
          totalTtc,
          orderedAt,
          preparingAt,
          shippedAt,
          expectedDeliveryAt,
          receivedAt,
          statusHistory: history,
          carrierName: data.carrierName.trim(),
          trackingNumber: data.trackingNumber.trim(),
          trackingUrl: sanitizeHttpUrl(data.trackingUrl),
          notes: data.notes.trim(),
          createdBy: actor,
        })
        .returning();

      await db.insert(supplierRestockOrderItems).values(
        computedLines.map((l) => ({
          ...l,
          restockOrderId: created.id,
        }))
      );

      if (Array.isArray(data.documents) && data.documents.length > 0) {
        for (const docInput of data.documents) {
          if (isSafePdfDataUrl(docInput.fileDataUrl)) {
            await createRestockDocumentWithAccounting({
              order: created,
              input: docInput,
              actor,
            });
          }
        }
      }

      await logEmployeeAction(
        req,
        'create',
        'supplier_purchases',
        `Commande fournisseur ${orderNumber} (${resolvedSupplierName}) — ${computedLines.length} ligne(s), ${totalTtc.toFixed(2)} € TTC${data.documents?.length ? `, ${data.documents.length} document(s)` : ''}.`
      );

      const full = await loadFullRestockOrder(created.id);
      res.status(201).json({ order: full });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur création commande fournisseur.' });
    }
  });

  // 6. MODIFIER UNE COMMANDE D'ACHAT (lignes, prix, frais, dates)
  router.put('/supplier-restock/orders/:id', async (req: AuthRequest, res: Response) => {
    if (!requireSuppliersOrCatalog(req, res, 'write', enforcePermission)) {
      return;
    }
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'Identifiant invalide.' });
      }
      const [existing] = await db
        .select()
        .from(supplierRestockOrders)
        .where(eq(supplierRestockOrders.id, id))
        .limit(1);
      if (!existing) return res.status(404).json({ error: 'Commande introuvable.' });

      const parsed = createRestockSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Données invalides.', details: parsed.error.flatten() });
      }
      const data = parsed.data;

      let resolvedSupplierName = data.supplierName.trim();
      let resolvedSupplierCode = data.supplierCode.trim();
      let resolvedSupplierId: number | null = data.supplierId ?? null;
      if (resolvedSupplierId) {
        const [sup] = await db.select().from(suppliers).where(eq(suppliers.id, resolvedSupplierId)).limit(1);
        if (sup) {
          resolvedSupplierName = sup.name;
          resolvedSupplierCode = sup.code;
        }
      }

      const existingItems = await db
        .select()
        .from(supplierRestockOrderItems)
        .where(eq(supplierRestockOrderItems.restockOrderId, id));
      const existingById = new Map(existingItems.map((it) => [it.id, it]));

      const computedLines = data.items.map((it) => {
        const prev = it.id ? existingById.get(it.id) : null;
        const calc = computeUnitAndTotals({
          priceMode: data.priceMode,
          inputUnitPrice: it.inputUnitPrice,
          vatRate: it.vatRate ?? data.vatRate,
          quantity: it.quantityOrdered,
        });
        return {
          productId: it.productId ?? null,
          variantId: it.variantId ?? null,
          productName: it.productName.trim(),
          variantLabel: (it.variantLabel || '').trim(),
          imageUrl: (it.imageUrl || '').trim(),
          ourSku: (it.ourSku || '').trim(),
          supplierSku: (it.supplierSku || '').trim(),
          manufacturerCode: (it.manufacturerCode || '').trim(),
          ean13: (it.ean13 || '').trim(),
          quantityOrdered: calc.quantityOrdered,
          quantityReceived: prev ? prev.quantityReceived : 0,
          quantityAppliedToStock: prev ? prev.quantityAppliedToStock : 0,
          vatRate: calc.vatRate,
          unitPriceHt: calc.unitPriceHt,
          unitPriceTtc: calc.unitPriceTtc,
          lineTotalHt: calc.lineTotalHt,
          lineTotalTtc: calc.lineTotalTtc,
          hasIssue: prev ? prev.hasIssue : false,
          issueType: prev ? prev.issueType : '',
          issueQuantity: prev ? prev.issueQuantity : 0,
          issueNote: prev ? prev.issueNote : '',
        };
      });

      const itemsTotalHt = round2(computedLines.reduce((s, l) => s + l.lineTotalHt, 0));
      const itemsTotalTtc = round2(computedLines.reduce((s, l) => s + l.lineTotalTtc, 0));
      const shipping = computeFeePair(data.priceMode, data.shippingCostInput, data.shippingVatRate);
      const otherFees = computeFeePair(data.priceMode, data.otherFeesInput, data.vatRate);
      const totalHt = round2(itemsTotalHt + shipping.ht + otherFees.ht);
      const totalTtc = round2(itemsTotalTtc + shipping.ttc + otherFees.ttc);
      const taxTotal = round2(totalTtc - totalHt);

      await db.delete(supplierRestockOrderItems).where(eq(supplierRestockOrderItems.restockOrderId, id));
      await db.insert(supplierRestockOrderItems).values(
        computedLines.map((l) => ({ ...l, restockOrderId: id }))
      );

      await db
        .update(supplierRestockOrders)
        .set({
          supplierId: resolvedSupplierId,
          supplierName: resolvedSupplierName,
          supplierCode: resolvedSupplierCode,
          supplierOrderRef: data.supplierOrderRef.trim(),
          status: data.status,
          priceMode: data.priceMode,
          vatRate: data.vatRate,
          shippingCostHt: shipping.ht,
          shippingCostTtc: shipping.ttc,
          shippingVatRate: shipping.vat,
          otherFeesHt: otherFees.ht,
          otherFeesTtc: otherFees.ttc,
          otherFeesLabel: data.otherFeesLabel.trim() || 'Frais divers',
          currency: data.currency.trim() || 'EUR',
          itemsTotalHt,
          itemsTotalTtc,
          taxTotal,
          totalHt,
          totalTtc,
          orderedAt: parseOptionalDate(data.orderedAt) ?? existing.orderedAt,
          preparingAt: parseOptionalDate(data.preparingAt) ?? existing.preparingAt,
          shippedAt: parseOptionalDate(data.shippedAt) ?? existing.shippedAt,
          expectedDeliveryAt: parseOptionalDate(data.expectedDeliveryAt) ?? existing.expectedDeliveryAt,
          receivedAt: parseOptionalDate(data.receivedAt) ?? existing.receivedAt,
          carrierName: data.carrierName.trim(),
          trackingNumber: data.trackingNumber.trim(),
          trackingUrl: sanitizeHttpUrl(data.trackingUrl),
          notes: data.notes.trim(),
          updatedAt: new Date(),
        })
        .where(eq(supplierRestockOrders.id, id));

      await logEmployeeAction(
        req,
        'update',
        'supplier_purchases',
        `Modification commande fournisseur ${existing.orderNumber} (${totalTtc.toFixed(2)} € TTC).`
      );

      const full = await loadFullRestockOrder(id);
      res.json({ order: full });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur mise à jour commande fournisseur.' });
    }
  });

  // 7. CHANGER LE STATUT (+ DATE SPÉCIFIQUE DU STATUT & SUIVI)
  router.post('/supplier-restock/orders/:id/status', async (req: AuthRequest, res: Response) => {
    if (!requireSuppliersOrCatalog(req, res, 'write', enforcePermission)) {
      return;
    }
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'Identifiant invalide.' });
      }
      const parsed = statusUpdateSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Statut invalide.', details: parsed.error.flatten() });
      }
      const [existing] = await db
        .select()
        .from(supplierRestockOrders)
        .where(eq(supplierRestockOrders.id, id))
        .limit(1);
      if (!existing) return res.status(404).json({ error: 'Commande introuvable.' });

      const actor = getActorName(req);
      const effectiveDate = parseOptionalDate(parsed.data.statusDate) || new Date();
      const history: SupplierRestockStatusEvent[] = [
        ...(Array.isArray(existing.statusHistory) ? existing.statusHistory : []),
        {
          status: parsed.data.status,
          date: effectiveDate.toISOString(),
          note: parsed.data.note?.trim() || `Statut passé à « ${RESTOCK_STATUS_LABELS[parsed.data.status] || parsed.data.status} »`,
          by: actor,
        },
      ];

      const patch: Record<string, any> = {
        status: parsed.data.status,
        statusHistory: history,
        updatedAt: new Date(),
      };
      if (parsed.data.status === 'commandee') patch.orderedAt = effectiveDate;
      if (parsed.data.status === 'en_preparation') patch.preparingAt = effectiveDate;
      if (parsed.data.status === 'expediee') patch.shippedAt = effectiveDate;
      if (parsed.data.status === 'recue' || parsed.data.status === 'recue_partielle') {
        patch.receivedAt = effectiveDate;
      }
      if (parsed.data.expectedDeliveryAt !== undefined) {
        patch.expectedDeliveryAt = parseOptionalDate(parsed.data.expectedDeliveryAt);
      }
      if (parsed.data.carrierName !== undefined) patch.carrierName = parsed.data.carrierName.trim();
      if (parsed.data.trackingNumber !== undefined) patch.trackingNumber = parsed.data.trackingNumber.trim();
      if (parsed.data.trackingUrl !== undefined) patch.trackingUrl = sanitizeHttpUrl(parsed.data.trackingUrl);

      await db.update(supplierRestockOrders).set(patch).where(eq(supplierRestockOrders.id, id));

      await logEmployeeAction(
        req,
        'update',
        'supplier_purchases',
        `Statut ${existing.orderNumber} → ${RESTOCK_STATUS_LABELS[parsed.data.status] || parsed.data.status}.`
      );

      const full = await loadFullRestockOrder(id);
      res.json({ order: full });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur changement de statut.' });
    }
  });

  // 8. SCANNER CODE-BARRES À LA RÉCEPTION (incrémente la qté reçue)
  router.post('/supplier-restock/orders/:id/reception-scan', async (req: AuthRequest, res: Response) => {
    if (!requireSuppliersOrCatalog(req, res, 'write', enforcePermission)) {
      return;
    }
    try {
      const id = Number(req.params.id);
      const rawCode = String(req.body?.code || '').trim();
      const qtyDelta = Math.max(1, Math.min(1000, Math.floor(Number(req.body?.qty || 1))));
      if (!Number.isInteger(id) || id <= 0 || !rawCode) {
        return res.status(400).json({ error: 'Code-barres ou SKU requis.' });
      }
      const norm = rawCode.toLowerCase();

      const items = await db
        .select()
        .from(supplierRestockOrderItems)
        .where(eq(supplierRestockOrderItems.restockOrderId, id))
        .orderBy(asc(supplierRestockOrderItems.id));

      if (items.length === 0) {
        return res.status(404).json({ error: 'Aucune ligne dans cette commande.' });
      }

      // Priorité : EAN exact -> Notre SKU exact -> SKU fournisseur exact -> MPN exact
      const candidates = items.filter(
        (it) =>
          (it.ean13 || '').trim().toLowerCase() === norm ||
          (it.ourSku || '').trim().toLowerCase() === norm ||
          (it.supplierSku || '').trim().toLowerCase() === norm ||
          (it.manufacturerCode || '').trim().toLowerCase() === norm
      );

      if (candidates.length === 0) {
        return res.status(404).json({
          error: `Le code « ${rawCode} » ne correspond à aucun article de cette commande fournisseur.`,
          code: rawCode,
        });
      }

      // S'il y a plusieurs lignes avec le même code, cibler d'abord celle qui n'est pas encore complète
      const target = candidates.find((it) => it.quantityReceived < it.quantityOrdered) || candidates[0];
      const nextReceived = Number(target.quantityReceived || 0) + qtyDelta;
      const isOver = nextReceived > target.quantityOrdered;

      await db
        .update(supplierRestockOrderItems)
        .set({
          quantityReceived: nextReceived,
          ...(isOver && !target.hasIssue
            ? {
                hasIssue: true,
                issueType: 'excedent',
                issueQuantity: nextReceived - target.quantityOrdered,
                issueNote: `Excédent détecté au scan (${nextReceived} reçus / ${target.quantityOrdered} commandés).`,
              }
            : {}),
        })
        .where(eq(supplierRestockOrderItems.id, target.id));

      await db
        .update(supplierRestockOrders)
        .set({
          receptionStatus: 'en_cours',
          updatedAt: new Date(),
        })
        .where(eq(supplierRestockOrders.id, id));

      const full = await loadFullRestockOrder(id);
      res.json({
        ok: true,
        matchedItemId: target.id,
        matchedProductName: target.productName,
        variantLabel: target.variantLabel,
        newQuantityReceived: nextReceived,
        quantityOrdered: target.quantityOrdered,
        isOver,
        order: full,
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur lors du scan.' });
    }
  });

  // 9. ENREGISTRER / VALIDER LA RÉCEPTION & ANOMALIES
  router.put('/supplier-restock/orders/:id/reception', async (req: AuthRequest, res: Response) => {
    if (!requireSuppliersOrCatalog(req, res, 'write', enforcePermission)) {
      return;
    }
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'Identifiant invalide.' });
      }
      const parsed = receptionSaveSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Données de réception invalides.', details: parsed.error.flatten() });
      }
      const [existing] = await db
        .select()
        .from(supplierRestockOrders)
        .where(eq(supplierRestockOrders.id, id))
        .limit(1);
      if (!existing) return res.status(404).json({ error: 'Commande introuvable.' });

      const actor = getActorName(req);
      const data = parsed.data;

      for (const it of data.items) {
        await db
          .update(supplierRestockOrderItems)
          .set({
            quantityReceived: it.quantityReceived,
            hasIssue: Boolean(it.hasIssue),
            issueType: it.hasIssue ? (it.issueType || 'autre') : '',
            issueQuantity: it.hasIssue ? it.issueQuantity : 0,
            issueNote: it.hasIssue ? (it.issueNote || '').trim() : '',
          })
          .where(eq(supplierRestockOrderItems.id, it.id));
      }

      const refreshedItems = await db
        .select()
        .from(supplierRestockOrderItems)
        .where(eq(supplierRestockOrderItems.restockOrderId, id));

      const anyIssue = refreshedItems.some((it) => it.hasIssue);
      const allComplete =
        refreshedItems.length > 0 &&
        refreshedItems.every((it) => it.quantityReceived === it.quantityOrdered && !it.hasIssue);
      const anyReceived = refreshedItems.some((it) => it.quantityReceived > 0);
      const effectiveDate = parseOptionalDate(data.receivedAt) || existing.receivedAt || new Date();

      const patch: Record<string, any> = {
        receptionNotes: data.receptionNotes.trim(),
        updatedAt: new Date(),
      };

      let historyNote = '';
      let nextStatus = existing.status;

      if (data.validateMode === 'validate_100') {
        if (anyIssue || !allComplete) {
          return res.status(400).json({
            error:
              'Impossible de valider à 100 % sans problème : vérifiez que toutes les quantités reçues correspondent aux quantités commandées et qu’aucune anomalie n’est cochée.',
          });
        }
        patch.receptionStatus = 'validee_ok';
        patch.receptionValidatedAt = new Date();
        patch.receptionValidatedBy = actor;
        patch.receivedAt = effectiveDate;
        patch.status = 'recue';
        nextStatus = 'recue';
        historyNote = 'Réception validée à 100 % sans aucun problème détecté.';
      } else if (data.validateMode === 'mark_issues') {
        patch.receptionStatus = 'problemes_detectes';
        patch.receptionValidatedAt = new Date();
        patch.receptionValidatedBy = actor;
        patch.receivedAt = effectiveDate;
        patch.status = anyReceived ? 'recue_partielle' : existing.status;
        nextStatus = patch.status;
        historyNote = `Réception clôturée avec anomalie(s) signalée(s) (${refreshedItems.filter((i) => i.hasIssue).length} ligne(s)).`;
      } else {
        patch.receptionStatus = anyIssue ? 'problemes_detectes' : anyReceived ? 'en_cours' : 'en_attente';
        if (anyReceived && !existing.receivedAt) patch.receivedAt = effectiveDate;
      }

      if (historyNote) {
        patch.statusHistory = [
          ...(Array.isArray(existing.statusHistory) ? existing.statusHistory : []),
          {
            status: nextStatus,
            date: new Date().toISOString(),
            note: historyNote,
            by: actor,
          },
        ];
      }

      await db.update(supplierRestockOrders).set(patch).where(eq(supplierRestockOrders.id, id));

      await logEmployeeAction(
        req,
        'update',
        'supplier_purchases',
        `Réception ${existing.orderNumber} (${data.validateMode}) — ${refreshedItems.reduce((s, i) => s + i.quantityReceived, 0)}/${refreshedItems.reduce((s, i) => s + i.quantityOrdered, 0)} u.`
      );

      const full = await loadFullRestockOrder(id);
      res.json({ order: full });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur validation réception.' });
    }
  });

  // 10. AFFECTER LES QUANTITÉS RÉCEPTIONNÉES AU STOCK RÉEL (PRODUITS & DÉCLINAISONS)
  router.post('/supplier-restock/orders/:id/apply-stock', async (req: AuthRequest, res: Response) => {
    if (!requireSuppliersOrCatalog(req, res, 'write', enforcePermission)) {
      return;
    }
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'Identifiant invalide.' });
      }
      const [existing] = await db
        .select()
        .from(supplierRestockOrders)
        .where(eq(supplierRestockOrders.id, id))
        .limit(1);
      if (!existing) return res.status(404).json({ error: 'Commande introuvable.' });

      const actor = getActorName(req);
      const items = await db
        .select()
        .from(supplierRestockOrderItems)
        .where(eq(supplierRestockOrderItems.restockOrderId, id))
        .orderBy(asc(supplierRestockOrderItems.id));

      const results: Array<{
        itemId: number;
        productName: string;
        variantLabel: string;
        addedQty: number;
        newStock: number | null;
        skippedReason?: string;
      }> = [];
      let totalUnitsAdded = 0;

      for (const it of items) {
        const delta = Math.max(0, Number(it.quantityReceived || 0) - Number(it.quantityAppliedToStock || 0));
        if (delta <= 0) continue;

        if (!it.productId) {
          results.push({
            itemId: it.id,
            productName: it.productName,
            variantLabel: it.variantLabel,
            addedQty: 0,
            newStock: null,
            skippedReason: 'Produit non lié au catalogue',
          });
          continue;
        }

        if (it.variantId) {
          const [vRow] = await db
            .select()
            .from(productVariants)
            .where(eq(productVariants.id, it.variantId))
            .limit(1);
          if (!vRow) {
            results.push({
              itemId: it.id,
              productName: it.productName,
              variantLabel: it.variantLabel,
              addedQty: 0,
              newStock: null,
              skippedReason: 'Déclinaison introuvable',
            });
            continue;
          }
          const nextVarStock = Number(vRow.internalStock || 0) + delta;
          await db
            .update(productVariants)
            .set({ internalStock: nextVarStock })
            .where(eq(productVariants.id, vRow.id));

          // Recalculer aussi la somme des stocks internes sur le produit parent si applicable
          const [pRow] = await db
            .select()
            .from(products)
            .where(eq(products.id, it.productId))
            .limit(1);
          if (pRow) {
            const allProdVars = await db
              .select({ internalStock: productVariants.internalStock })
              .from(productVariants)
              .where(eq(productVariants.productId, pRow.id));
            const sumVarStock = allProdVars.reduce((s, x) => s + Number(x.internalStock || 0), 0);
            await db
              .update(products)
              .set({ internalStock: Math.max(sumVarStock, Number(pRow.internalStock || 0) + delta), updatedAt: new Date() })
              .where(eq(products.id, pRow.id));
          }

          await db
            .update(supplierRestockOrderItems)
            .set({ quantityAppliedToStock: Number(it.quantityAppliedToStock || 0) + delta })
            .where(eq(supplierRestockOrderItems.id, it.id));

          totalUnitsAdded += delta;
          results.push({
            itemId: it.id,
            productName: it.productName,
            variantLabel: it.variantLabel,
            addedQty: delta,
            newStock: nextVarStock,
          });
        } else {
          const [pRow] = await db
            .select()
            .from(products)
            .where(eq(products.id, it.productId))
            .limit(1);
          if (!pRow) {
            results.push({
              itemId: it.id,
              productName: it.productName,
              variantLabel: '',
              addedQty: 0,
              newStock: null,
              skippedReason: 'Produit introuvable',
            });
            continue;
          }
          const nextProdStock = Number(pRow.internalStock || 0) + delta;
          await db
            .update(products)
            .set({ internalStock: nextProdStock, updatedAt: new Date() })
            .where(eq(products.id, pRow.id));

          await db
            .update(supplierRestockOrderItems)
            .set({ quantityAppliedToStock: Number(it.quantityAppliedToStock || 0) + delta })
            .where(eq(supplierRestockOrderItems.id, it.id));

          totalUnitsAdded += delta;
          results.push({
            itemId: it.id,
            productName: it.productName,
            variantLabel: '',
            addedQty: delta,
            newStock: nextProdStock,
          });
        }
      }

      if (totalUnitsAdded === 0) {
        return res.status(400).json({
          error:
            'Aucune nouvelle quantité réceptionnée à affecter au stock (soit la réception n’est pas saisie, soit les quantités sont déjà affectées).',
        });
      }

      const history: SupplierRestockStatusEvent[] = [
        ...(Array.isArray(existing.statusHistory) ? existing.statusHistory : []),
        {
          status: existing.status,
          date: new Date().toISOString(),
          note: `${totalUnitsAdded} unité(s) réceptionnée(s) affectée(s) au stock réel entrepôt.`,
          by: actor,
        },
      ];

      await db
        .update(supplierRestockOrders)
        .set({
          stockApplied: true,
          stockAppliedAt: new Date(),
          stockAppliedBy: actor,
          statusHistory: history,
          updatedAt: new Date(),
        })
        .where(eq(supplierRestockOrders.id, id));

      await logEmployeeAction(
        req,
        'update',
        'supplier_purchases',
        `Stock réel mis à jour depuis ${existing.orderNumber} : +${totalUnitsAdded} u. affectée(s).`
      );

      const full = await loadFullRestockOrder(id);
      res.json({ ok: true, totalUnitsAdded, results, order: full });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur lors de la mise à jour du stock.' });
    }
  });

  // 11. SUPPRIMER UNE COMMANDE D'ACHAT
  router.delete('/supplier-restock/orders/:id', async (req: AuthRequest, res: Response) => {
    if (!requireSuppliersOrCatalog(req, res, 'delete', enforcePermission)) {
      return;
    }
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'Identifiant invalide.' });
      }
      const [existing] = await db
        .select()
        .from(supplierRestockOrders)
        .where(eq(supplierRestockOrders.id, id))
        .limit(1);
      if (!existing) return res.status(404).json({ error: 'Commande introuvable.' });

      await db.delete(supplierRestockOrders).where(eq(supplierRestockOrders.id, id));
      await logEmployeeAction(
        req,
        'delete',
        'supplier_purchases',
        `Suppression commande fournisseur ${existing.orderNumber} (${existing.supplierName}).`
      );
      res.json({ ok: true });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur suppression commande.' });
    }
  });

  // 12. LISTE DES DOCUMENTS JOINTS D'UNE COMMANDE D'ACHAT
  router.get('/supplier-restock/orders/:id/documents', async (req: AuthRequest, res: Response) => {
    if (!requireSuppliersOrCatalog(req, res, 'read', enforcePermission)) {
      return;
    }
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'Identifiant invalide.' });
      }
      const docs = await db
        .select()
        .from(supplierRestockDocuments)
        .where(eq(supplierRestockDocuments.restockOrderId, id))
        .orderBy(desc(supplierRestockDocuments.createdAt));
      res.json({ documents: docs });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur chargement documents.' });
    }
  });

  // 13. TÉLÉCHARGER / LIRE UN DOCUMENT JOINT (AVEC fileDataUrl)
  router.get('/supplier-restock/orders/:id/documents/:docId', async (req: AuthRequest, res: Response) => {
    if (!requireSuppliersOrCatalog(req, res, 'read', enforcePermission)) {
      return;
    }
    try {
      const orderId = Number(req.params.id);
      const docId = Number(req.params.docId);
      if (!Number.isInteger(orderId) || orderId <= 0 || !Number.isInteger(docId) || docId <= 0) {
        return res.status(400).json({ error: 'Identifiant invalide.' });
      }
      const [docRow] = await db
        .select()
        .from(supplierRestockDocuments)
        .where(eq(supplierRestockDocuments.id, docId))
        .limit(1);
      if (!docRow || docRow.restockOrderId !== orderId) {
        return res.status(404).json({ error: 'Document introuvable.' });
      }
      res.json({ document: docRow });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur lecture document.' });
    }
  });

  // 14. AJOUTER UN DOCUMENT PDF (CONVERTI AUTO) À UNE COMMANDE + SYNC COMPTA EB
  router.post('/supplier-restock/orders/:id/documents', async (req: AuthRequest, res: Response) => {
    if (!requireSuppliersOrCatalog(req, res, 'write', enforcePermission)) {
      return;
    }
    try {
      const orderId = Number(req.params.id);
      if (!Number.isInteger(orderId) || orderId <= 0) {
        return res.status(400).json({ error: 'Identifiant invalide.' });
      }
      const [order] = await db
        .select()
        .from(supplierRestockOrders)
        .where(eq(supplierRestockOrders.id, orderId))
        .limit(1);
      if (!order) return res.status(404).json({ error: 'Commande fournisseur introuvable.' });

      const parsed = restockDocumentInputSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Document invalide.', details: parsed.error.flatten() });
      }
      if (!isSafePdfDataUrl(parsed.data.fileDataUrl)) {
        return res.status(400).json({ error: 'Le document doit être au format PDF (conversion automatique requise).' });
      }

      const actor = getActorName(req);
      const createdDoc = await createRestockDocumentWithAccounting({
        order,
        input: parsed.data,
        actor,
      });

      await logEmployeeAction(
        req,
        'create',
        'supplier_purchases',
        `Document PDF « ${createdDoc.title} » (${RESTOCK_DOC_TYPE_LABELS[createdDoc.docType] || createdDoc.docType}) joint à ${order.orderNumber}${createdDoc.accountingDocumentId ? ' + envoyé en Compta EB' : ''}.`
      );

      const full = await loadFullRestockOrder(orderId);
      res.status(201).json({ document: createdDoc, order: full });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur ajout document.' });
    }
  });

  // 15. ENVOYER / RE-SYNCHRONISER UN DOCUMENT EXISTANT VERS LA COMPTABILITÉ (EB)
  router.post('/supplier-restock/orders/:id/documents/:docId/sync-accounting', async (req: AuthRequest, res: Response) => {
    if (!requireSuppliersOrCatalog(req, res, 'write', enforcePermission)) {
      return;
    }
    try {
      const orderId = Number(req.params.id);
      const docId = Number(req.params.docId);
      if (!Number.isInteger(orderId) || orderId <= 0 || !Number.isInteger(docId) || docId <= 0) {
        return res.status(400).json({ error: 'Identifiant invalide.' });
      }
      const [[order], [docRow]] = await Promise.all([
        db.select().from(supplierRestockOrders).where(eq(supplierRestockOrders.id, orderId)).limit(1),
        db.select().from(supplierRestockDocuments).where(eq(supplierRestockDocuments.id, docId)).limit(1),
      ]);
      if (!order || !docRow || docRow.restockOrderId !== orderId) {
        return res.status(404).json({ error: 'Document introuvable.' });
      }

      if (docRow.accountingDocumentId) {
        const [accExists] = await db
          .select({ id: accountingDocuments.id })
          .from(accountingDocuments)
          .where(eq(accountingDocuments.id, docRow.accountingDocumentId))
          .limit(1);
        if (accExists) {
          const full = await loadFullRestockOrder(orderId);
          return res.json({ alreadySynced: true, accountingDocumentId: accExists.id, order: full });
        }
      }

      const typeLabel = RESTOCK_DOC_TYPE_LABELS[docRow.docType] || docRow.docType;
      const [accDoc] = await db
        .insert(accountingDocuments)
        .values({
          docCategory: mapRestockDocTypeToAccountingCategory(docRow.docType),
          title: `${docRow.title} (${order.orderNumber})`,
          fileName: docRow.fileName,
          mimeType: 'application/pdf',
          fileDataUrl: docRow.fileDataUrl,
          supplierOrParty: order.supplierName,
          documentRef: docRow.documentRef || order.supplierOrderRef || order.orderNumber,
          documentDate: docRow.documentDate || new Date().toISOString().slice(0, 10),
          amountHt: docRow.amountHt,
          vatRate: docRow.vatRate,
          amountVat: docRow.amountVat,
          amountTtc: docRow.amountTtc,
          suggestedAccount: docRow.docType === 'bordereau_transport' ? '624100' : '607000',
          suggestedJournal: 'AC',
          aiScanned: false,
          aiConfidence: 0,
          extractedNotes: docRow.notes || `${typeLabel} importé depuis Achat Fournisseurs (${order.orderNumber}).`,
          status: 'a_valider',
          isPointed: false,
          restockOrderId: order.id,
          restockOrderNumber: order.orderNumber,
        })
        .returning();

      await db
        .update(supplierRestockDocuments)
        .set({ sendToAccounting: true, accountingDocumentId: accDoc.id })
        .where(eq(supplierRestockDocuments.id, docRow.id));

      await logEmployeeAction(
        req,
        'sync',
        'supplier_purchases',
        `Document « ${docRow.title} » (${order.orderNumber}) envoyé vers Comptabilité EBP (#${accDoc.id}).`
      );

      const full = await loadFullRestockOrder(orderId);
      res.json({ ok: true, accountingDocumentId: accDoc.id, order: full });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur synchronisation comptabilité.' });
    }
  });

  // 16. SUPPRIMER UN DOCUMENT JOINT D'UNE COMMANDE D'ACHAT
  router.delete('/supplier-restock/orders/:id/documents/:docId', async (req: AuthRequest, res: Response) => {
    if (!requireSuppliersOrCatalog(req, res, 'delete', enforcePermission)) {
      return;
    }
    try {
      const orderId = Number(req.params.id);
      const docId = Number(req.params.docId);
      if (!Number.isInteger(orderId) || orderId <= 0 || !Number.isInteger(docId) || docId <= 0) {
        return res.status(400).json({ error: 'Identifiant invalide.' });
      }
      const [docRow] = await db
        .select()
        .from(supplierRestockDocuments)
        .where(eq(supplierRestockDocuments.id, docId))
        .limit(1);
      if (!docRow || docRow.restockOrderId !== orderId) {
        return res.status(404).json({ error: 'Document introuvable.' });
      }

      const alsoDeleteAccounting = req.query.deleteAccounting === 'true';
      if (alsoDeleteAccounting && docRow.accountingDocumentId) {
        const [accDoc] = await db
          .select()
          .from(accountingDocuments)
          .where(eq(accountingDocuments.id, docRow.accountingDocumentId))
          .limit(1);
        if (accDoc && accDoc.status !== 'comptabilise') {
          await db.delete(accountingDocuments).where(eq(accountingDocuments.id, accDoc.id));
        }
      }

      await db.delete(supplierRestockDocuments).where(eq(supplierRestockDocuments.id, docId));
      await logEmployeeAction(
        req,
        'delete',
        'supplier_purchases',
        `Suppression document « ${docRow.title} » de la commande #${orderId}.`
      );
      const full = await loadFullRestockOrder(orderId);
      res.json({ ok: true, order: full });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur suppression document.' });
    }
  });

  return router;
}
