import { Router } from 'express';
import { prependPrivateNoteEntry } from '../lib/privateNoteFormat.ts';
import crypto from 'crypto';
import { eq, desc, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import { getIncomingRestockForProduct } from './supplierRestockRoutes.ts';
import {
  brands,
  categories,
  customers,
  modules,
  moduleLogs,
  orderHistory,
  orderItems,
  orders,
  orderStatuses,
  productConditions,
  productImages,
  products,
  productVariants,
  productWarranties,
  suppliers,
  taxRules,
  tiktokLiveAuctions,
  tiktokLiveSessions,
  type ProductTikTokAuctionMeta,
  type ProductTikTokChannel,
} from '../db/schema.ts';
import { allocateUnifiedOrderNumber } from './documentHelpers.ts';

type EnforceFn = (req: any, res: any, section: string, action: 'read' | 'write' | 'delete') => boolean;
type LogFn = (req: any, action: string, entity: string, detail: string) => Promise<void>;

export interface TikTokLiveConfig {
  liveAuctionEnabled: boolean;
  auctionType: 'classic' | 'flash_1eur' | 'fixed_live' | 'sudden_death';
  defaultAuctionDurationSec: number;
  delayBetweenAuctionsSec: number;
  paymentTimeoutSec: number;
  antiSnipeSeconds: number;
  defaultStartPriceMode: 'fixed_1eur' | 'percent_ttc' | 'manual';
  defaultStartPricePct: number;
  defaultBidStepEur: number;
  reserveStockOnWin: boolean;
  autoExpireUnpaid: boolean;
  autoRelistOnExpire: boolean;
  restoreStockOnCancel: boolean;
  importOnlyPaidOrders: boolean;
  autoSyncStock: boolean;
  radioEnabled: boolean;
  radioDefaultVolume: number;
  radioStationId: string;
  radioCustomUrl: string;
  radioFavorites: string[];
  webhookSecret: string;
  tiktokLiveHandle: string;
  tiktokChatOverlayUrl: string;
  tiktokLivePollIntervalMs: number;
  orderImportTiming: 'immediate' | 'end_of_live';
  importAllowedStatuses: string[];
  preventOversellBeforeImport: boolean;
  autoImportOnSessionEnd: boolean;
  autoFillWinnerFromLive: boolean;
}

export interface TikTokLiveChatMessage {
  id: string;
  handle: string;
  nickname: string;
  message: string;
  type: 'comment' | 'bid' | 'question' | 'gift' | 'join' | 'order';
  detectedAmountEur: number | null;
  source: 'webhook' | 'moderator';
  createdAt: string;
}

// Flux temps réel en mémoire des 120 derniers messages Live TikTok (alimenté par webhook TikFinity / TikTok-Live-Connector ou co-animateur)
const liveChatBuffer: TikTokLiveChatMessage[] = [];
let liveViewerCount = 0;
let lastChatWebhookAt: string | null = null;

// Candidats gagnants détectés automatiquement depuis les enchères/webhooks du Live
export interface DetectedLiveWinner {
  handle: string;
  nickname: string;
  amountEur: number | null;
  message: string;
  source: 'webhook_won' | 'webhook_bid' | 'chat_bid' | 'moderator';
  detectedAt: string;
}
const detectedWinnersBuffer: DetectedLiveWinner[] = [];

function recordDetectedWinner(candidate: DetectedLiveWinner) {
  const cleanHandle = candidate.handle.trim().replace(/^@+/, '');
  if (!cleanHandle) return;
  const normalized: DetectedLiveWinner = {
    ...candidate,
    handle: `@${cleanHandle}`,
  };
  const existingIdx = detectedWinnersBuffer.findIndex(
    (w) => w.handle.toLowerCase() === normalized.handle.toLowerCase()
  );
  if (existingIdx >= 0) {
    detectedWinnersBuffer.splice(existingIdx, 1);
  }
  detectedWinnersBuffer.unshift(normalized);
  if (detectedWinnersBuffer.length > 10) {
    detectedWinnersBuffer.length = 10;
  }
}

// Présence temps réel des employés connectés au panneau plein écran TikTok Live
interface TikTokPresenceEntry {
  key: string;
  id: number | null;
  name: string;
  email: string;
  joinedAt: string;
  lastSeenAt: string;
}
const PRESENCE_TTL_MS = 45_000;
const livePresenceMap = new Map<string, TikTokPresenceEntry>();

function pruneAndListPresence(): TikTokPresenceEntry[] {
  const cutoff = Date.now() - PRESENCE_TTL_MS;
  for (const [k, v] of livePresenceMap.entries()) {
    if (new Date(v.lastSeenAt).getTime() < cutoff) {
      livePresenceMap.delete(k);
    }
  }
  return Array.from(livePresenceMap.values()).sort(
    (a, b) => new Date(a.joinedAt).getTime() - new Date(b.joinedAt).getTime()
  );
}

function resolveEmployeeIdentity(req: any): { key: string; id: number | null; name: string; email: string } {
  const emp = req.employee;
  const email = String(emp?.email || req.dbUser?.email || '').trim().toLowerCase();
  const id = typeof emp?.id === 'number' ? emp.id : null;
  const name = String(emp?.name || '').trim() || email || 'Administrateur';
  const key = id !== null ? `emp_${id}` : `mail_${email || name.toLowerCase()}`;
  return { key, id, name, email };
}

function computeAuctionFinancialStats(
  rows: Array<typeof tiktokLiveAuctions.$inferSelect>,
  ordersById: Map<number, typeof orders.$inferSelect>,
  productsById: Map<number, typeof products.$inferSelect>
) {
  let totalRevenueTtc = 0;
  let totalRevenueHt = 0;
  let totalPurchaseCostHt = 0;
  let totalShippingHt = 0;
  let totalTax = 0;
  let netMarginHt = 0;

  let paidCount = 0;
  let paidAmountTtc = 0;
  let awaitingPaymentCount = 0;
  let awaitingPaymentAmountTtc = 0;
  let reservedUnpaidCount = 0;
  let reservedUnpaidAmountTtc = 0;
  let expiredCount = 0;
  let expiredAmountTtc = 0;
  let failedCount = 0;
  let failedAmountTtc = 0;
  let cancelledCount = 0;
  let cancelledAmountTtc = 0;
  let relistedCount = 0;

  for (const a of rows) {
    const qty = Math.max(1, Number(a.quantity) || 1);
    const amountTtc = round2(Number(a.winningPriceTtc > 0 ? a.winningPriceTtc : a.startingPriceTtc) * qty);
    const linkedOrder = a.orderId ? ordersById.get(a.orderId) : undefined;
    const prod = a.productId ? productsById.get(a.productId) : undefined;

    if (a.status === 'paid') {
      paidCount += 1;
      paidAmountTtc += amountTtc;
      totalRevenueTtc += amountTtc;
      if (linkedOrder) {
        const revHt = Number(linkedOrder.subtotalHt) || amountTtc / 1.2;
        const costHt = Number(linkedOrder.costTotalHt) || ((Number(prod?.purchasePriceHt) || 0) * qty);
        const shipHt = Number(linkedOrder.shippingHt) || 0;
        const tax = Number(linkedOrder.taxTotal) || (amountTtc - revHt);
        totalRevenueHt += revHt;
        totalPurchaseCostHt += costHt;
        totalShippingHt += shipHt;
        totalTax += tax;
        netMarginHt += revHt - costHt - shipHt;
      } else {
        const revHt = amountTtc / 1.2;
        const costHt = (Number(prod?.purchasePriceHt) || 0) * qty;
        totalRevenueHt += revHt;
        totalPurchaseCostHt += costHt;
        totalTax += amountTtc - revHt;
        netMarginHt += revHt - costHt;
      }
    } else if (a.status === 'awaiting_payment') {
      awaitingPaymentCount += 1;
      awaitingPaymentAmountTtc += amountTtc;
      if (a.stockReserved) {
        reservedUnpaidCount += 1;
        reservedUnpaidAmountTtc += amountTtc;
      }
    } else if (a.status === 'expired_unpaid') {
      expiredCount += 1;
      expiredAmountTtc += amountTtc;
    } else if (a.status === 'failed_payment') {
      failedCount += 1;
      failedAmountTtc += amountTtc;
    } else if (a.status === 'cancelled') {
      cancelledCount += 1;
      cancelledAmountTtc += amountTtc;
    } else if (a.status === 'relisted') {
      relistedCount += 1;
    }
  }

  const decidedCount = paidCount + expiredCount + failedCount + cancelledCount;
  return {
    totalLotsCount: rows.length,
    totalRevenueTtc: round2(totalRevenueTtc),
    totalRevenueHt: round2(totalRevenueHt),
    totalPurchaseCostHt: round2(totalPurchaseCostHt),
    totalShippingHt: round2(totalShippingHt),
    totalTax: round2(totalTax),
    netMarginHt: round2(netMarginHt),
    netMarginRatePct: totalRevenueHt > 0 ? round2((netMarginHt / totalRevenueHt) * 100) : 0,
    paidCount,
    paidAmountTtc: round2(paidAmountTtc),
    awaitingPaymentCount,
    awaitingPaymentAmountTtc: round2(awaitingPaymentAmountTtc),
    reservedUnpaidCount,
    reservedUnpaidAmountTtc: round2(reservedUnpaidAmountTtc),
    expiredCount,
    expiredAmountTtc: round2(expiredAmountTtc),
    failedCount,
    failedAmountTtc: round2(failedAmountTtc),
    cancelledCount,
    cancelledAmountTtc: round2(cancelledAmountTtc),
    relistedCount,
    avgWinningTtc: paidCount > 0 ? round2(totalRevenueTtc / paidCount) : 0,
    paymentConversionPct: decidedCount > 0 ? round2((paidCount / decidedCount) * 100) : 0,
  };
}

async function buildTikTokSessionStatsPayload(
  allAuctions: Array<typeof tiktokLiveAuctions.$inferSelect>,
  sessions: Array<typeof tiktokLiveSessions.$inferSelect>,
  allProds: Array<typeof products.$inferSelect>
) {
  const orderIds = Array.from(
    new Set(allAuctions.map((a) => a.orderId).filter((id): id is number => typeof id === 'number' && id > 0))
  );
  const linkedOrders = orderIds.length > 0
    ? await db.select().from(orders).where(inArray(orders.id, orderIds))
    : [];
  const ordersById = new Map<number, typeof orders.$inferSelect>();
  for (const o of linkedOrders) ordersById.set(o.id, o);

  const productsById = new Map<number, typeof products.$inferSelect>();
  for (const p of allProds) productsById.set(p.id, p);

  const globalStats = computeAuctionFinancialStats(allAuctions, ordersById, productsById);

  const sessionStats: Array<{
    sessionId: number | null;
    title: string;
    tiktokLiveId: string;
    status: string;
    startedAt: string;
    endedAt: string | null;
    stats: ReturnType<typeof computeAuctionFinancialStats>;
  }> = sessions.map((s) => {
    const sRows = allAuctions.filter((a) => a.sessionId === s.id);
    return {
      sessionId: s.id,
      title: s.title,
      tiktokLiveId: s.tiktokLiveId,
      status: s.status,
      startedAt: s.startedAt.toISOString(),
      endedAt: s.endedAt ? s.endedAt.toISOString() : null,
      stats: computeAuctionFinancialStats(sRows, ordersById, productsById),
    };
  });

  const orphanRows = allAuctions.filter((a) => !a.sessionId);
  if (orphanRows.length > 0) {
    sessionStats.push({
      sessionId: null,
      title: 'Hors session Live (lots directs / Boutique)',
      tiktokLiveId: '',
      status: 'ended',
      startedAt: orphanRows[orphanRows.length - 1].createdAt.toISOString(),
      endedAt: orphanRows[0].createdAt.toISOString(),
      stats: computeAuctionFinancialStats(orphanRows, ordersById, productsById),
    });
  }

  return { globalStats, sessionStats };
}

function extractBidAmountFromText(text: string): number | null {
  const m = text.match(/(?:^|\s)(\d{1,4}(?:[.,]\d{1,2})?)\s*(?:€|eur|euros)\b/i)
    || text.match(/(?:^|\s)(?:je\s+prends?|moi|ench[eè]re|bid)\s*(?:a|à)?\s*(\d{1,4}(?:[.,]\d{1,2})?)\b/i);
  if (!m) return null;
  const parsed = Number(String(m[1]).replace(',', '.'));
  return Number.isFinite(parsed) && parsed > 0 && parsed <= 50000 ? Math.round(parsed * 100) / 100 : null;
}

function pushLiveChatMessage(input: {
  handle: string;
  nickname?: string;
  message: string;
  type?: TikTokLiveChatMessage['type'];
  amountEur?: number | null;
  source: 'webhook' | 'moderator';
}): TikTokLiveChatMessage {
  const cleanHandle = input.handle.trim().replace(/^@+/, '');
  const handle = cleanHandle ? `@${cleanHandle}` : '@spectateur';
  const msgText = input.message.trim().slice(0, 400);
  const detectedAmountEur =
    typeof input.amountEur === 'number' && Number.isFinite(input.amountEur) && input.amountEur > 0
      ? Math.round(input.amountEur * 100) / 100
      : extractBidAmountFromText(msgText);
  const inferredType: TikTokLiveChatMessage['type'] =
    input.type ||
    (detectedAmountEur ? 'bid' : msgText.includes('?') ? 'question' : 'comment');

  const entry: TikTokLiveChatMessage = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    handle,
    nickname: (input.nickname || '').trim().slice(0, 80),
    message: msgText,
    type: inferredType,
    detectedAmountEur,
    source: input.source,
    createdAt: new Date().toISOString(),
  };
  liveChatBuffer.unshift(entry);
  if (liveChatBuffer.length > 120) {
    liveChatBuffer.length = 120;
  }
  if (entry.type === 'bid' || entry.type === 'order' || (entry.detectedAmountEur && entry.detectedAmountEur > 0)) {
    recordDetectedWinner({
      handle: entry.handle,
      nickname: entry.nickname,
      amountEur: entry.detectedAmountEur,
      message: entry.message,
      source: entry.source === 'moderator' ? 'moderator' : entry.type === 'order' ? 'webhook_won' : 'chat_bid',
      detectedAt: entry.createdAt,
    });
  }
  return entry;
}

const DEFAULT_TIKTOK_LIVE_CONFIG: TikTokLiveConfig = {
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
  autoSyncStock: true,
  radioEnabled: true,
  radioDefaultVolume: 35,
  radioStationId: 'fip',
  radioCustomUrl: '',
  radioFavorites: ['fip', 'fg_chic', 'nrj', 'nova'],
  webhookSecret: '',
  tiktokLiveHandle: '',
  tiktokChatOverlayUrl: '',
  tiktokLivePollIntervalMs: 2000,
  orderImportTiming: 'immediate',
  importAllowedStatuses: ['paid'],
  preventOversellBeforeImport: true,
  autoImportOnSessionEnd: false,
  autoFillWinnerFromLive: true,
};

const VALID_IMPORT_STATUSES = ['paid', 'awaiting_payment', 'failed_payment', 'expired_unpaid', 'cancelled'] as const;

const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

function readTikTokLiveConfig(raw: unknown): TikTokLiveConfig {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, any>) : {};
  const rawFavs = Array.isArray(src.radioFavorites)
    ? src.radioFavorites.filter((x: unknown): x is string => typeof x === 'string' && x.length > 0).slice(0, 30)
    : DEFAULT_TIKTOK_LIVE_CONFIG.radioFavorites;
  const rawAllowed = Array.isArray(src.importAllowedStatuses)
    ? src.importAllowedStatuses.filter((s: unknown): s is string =>
        typeof s === 'string' && (VALID_IMPORT_STATUSES as readonly string[]).includes(s)
      )
    : ['paid'];
  return {
    liveAuctionEnabled: src.liveAuctionEnabled !== false,
    auctionType:
      src.auctionType === 'flash_1eur' ||
      src.auctionType === 'fixed_live' ||
      src.auctionType === 'sudden_death'
        ? src.auctionType
        : 'classic',
    defaultAuctionDurationSec: Math.max(5, Math.min(3600, Number(src.defaultAuctionDurationSec) || 30)),
    delayBetweenAuctionsSec: Math.max(0, Math.min(600, Number(src.delayBetweenAuctionsSec) || 15)),
    paymentTimeoutSec: Math.max(15, Math.min(86400, Number(src.paymentTimeoutSec) || 300)),
    antiSnipeSeconds: Math.max(0, Math.min(60, Number(src.antiSnipeSeconds ?? 5))),
    defaultStartPriceMode:
      src.defaultStartPriceMode === 'percent_ttc' || src.defaultStartPriceMode === 'manual'
        ? src.defaultStartPriceMode
        : 'fixed_1eur',
    defaultStartPricePct: Math.max(1, Math.min(100, Number(src.defaultStartPricePct) || 35)),
    defaultBidStepEur: Math.max(0.5, Math.min(500, Number(src.defaultBidStepEur) || 2)),
    reserveStockOnWin: Boolean(src.reserveStockOnWin),
    autoExpireUnpaid: src.autoExpireUnpaid !== false,
    autoRelistOnExpire: Boolean(src.autoRelistOnExpire),
    restoreStockOnCancel: src.restoreStockOnCancel !== false,
    importOnlyPaidOrders: src.importOnlyPaidOrders !== false,
    autoSyncStock: src.autoSyncStock !== false,
    radioEnabled: src.radioEnabled !== false,
    radioDefaultVolume: Math.max(0, Math.min(100, Number(src.radioDefaultVolume ?? 35))),
    radioStationId: typeof src.radioStationId === 'string' && src.radioStationId ? src.radioStationId : 'fip',
    radioCustomUrl: typeof src.radioCustomUrl === 'string' ? src.radioCustomUrl : '',
    radioFavorites: rawFavs,
    webhookSecret: typeof src.webhookSecret === 'string' ? src.webhookSecret : '',
    tiktokLiveHandle: typeof src.tiktokLiveHandle === 'string' ? src.tiktokLiveHandle.trim() : '',
    tiktokChatOverlayUrl: typeof src.tiktokChatOverlayUrl === 'string' ? src.tiktokChatOverlayUrl.trim() : '',
    tiktokLivePollIntervalMs: Math.max(1500, Math.min(30000, Number(src.tiktokLivePollIntervalMs) || 2000)),
    orderImportTiming: src.orderImportTiming === 'end_of_live' ? 'end_of_live' : 'immediate',
    importAllowedStatuses: rawAllowed.length > 0 ? rawAllowed : ['paid'],
    preventOversellBeforeImport: src.preventOversellBeforeImport !== false,
    autoImportOnSessionEnd: Boolean(src.autoImportOnSessionEnd),
    autoFillWinnerFromLive: src.autoFillWinnerFromLive !== false,
  };
}

async function getTikTokModuleAndConfig() {
  const [mod] = await db.select().from(modules).where(eq(modules.code, 'tiktok_shop')).limit(1);
  return { mod: mod || null, cfg: readTikTokLiveConfig(mod?.config) };
}

function buildLotNumber(seqHint?: number): string {
  const d = new Date();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  const rnd = seqHint ? String(seqHint).padStart(3, '0') : String(Math.floor(Math.random() * 900) + 100);
  return `LOT-${hh}${mm}${ss}-${rnd}`;
}

function splitFullName(fullName: string, handle: string): { firstName: string; lastName: string } {
  const clean = (fullName || '').trim();
  if (clean) {
    const parts = clean.split(/\s+/);
    if (parts.length === 1) return { firstName: parts[0], lastName: handle ? `@${handle.replace(/^@/, '')}` : 'TikTok' };
    return { firstName: parts[0], lastName: parts.slice(1).join(' ') };
  }
  const h = (handle || 'client-tiktok').replace(/^@/, '').trim();
  return { firstName: 'Client', lastName: `@${h}` };
}

function buildMarketReferenceLinks(product: {
  name: string;
  ean13: string;
  sku: string;
  tiktokAuctionMeta?: ProductTikTokAuctionMeta | null;
}) {
  const qName = encodeURIComponent(product.name.trim());
  const qEan = encodeURIComponent((product.ean13 || product.name).trim());
  const customLinks = Array.isArray(product.tiktokAuctionMeta?.referenceLinks)
    ? product.tiktokAuctionMeta!.referenceLinks.filter((l) => l && /^https?:\/\//i.test(String(l.url || '')))
    : [];

  const autoLinks = [
    { label: 'Google Shopping (Prix marché)', url: `https://www.google.fr/search?tbm=shop&q=${qEan}` },
    { label: 'Sephora FR', url: `https://www.sephora.fr/recherche?q=${qName}` },
    { label: 'Nocibé FR', url: `https://www.nocibe.fr/fr/search?text=${qName}` },
    { label: 'Notino FR', url: `https://www.notino.fr/search.asp?exps=${qName}` },
    { label: 'Amazon FR', url: `https://www.amazon.fr/s?k=${qEan}` },
    { label: 'Fragrantica (Notes olfactives)', url: `https://www.fragrantica.fr/recherche/?query=${qName}` },
  ];

  return [...customLinks.map((l) => ({ ...l, isCustom: true })), ...autoLinks.map((l) => ({ ...l, isCustom: false }))];
}

async function expireOverdueAuctions(cfg: TikTokLiveConfig): Promise<number> {
  if (!cfg.autoExpireUnpaid) return 0;
  const now = new Date();
  const pending = await db
    .select()
    .from(tiktokLiveAuctions)
    .where(eq(tiktokLiveAuctions.status, 'awaiting_payment'));

  let expiredCount = 0;
  for (const row of pending) {
    if (!row.paymentDeadlineAt) continue;
    if (new Date(row.paymentDeadlineAt).getTime() <= now.getTime()) {
      await db
        .update(tiktokLiveAuctions)
        .set({
          status: 'expired_unpaid',
          paymentStatus: 'expired',
          stockReserved: false,
          cancelReason: row.cancelReason || 'Délai de paiement TikTok dépassé (auto-expiration sans réservation stock)',
          updatedAt: now,
        })
        .where(eq(tiktokLiveAuctions.id, row.id));
      expiredCount += 1;

      if (cfg.autoRelistOnExpire && row.productId) {
        await db.insert(tiktokLiveAuctions).values({
          lotNumber: buildLotNumber(),
          sessionId: row.sessionId,
          productId: row.productId,
          variantId: row.variantId,
          productSku: row.productSku,
          productEan: row.productEan,
          productTitle: row.productTitle,
          productImageUrl: row.productImageUrl,
          recommendedPriceTtc: row.recommendedPriceTtc,
          saleType: row.saleType,
          status: 'draft',
          startingPriceTtc: row.startingPriceTtc,
          bidStepEur: row.bidStepEur,
          reservePriceTtc: row.reservePriceTtc,
          winningPriceTtc: 0,
          quantity: row.quantity,
          auctionDurationSec: row.auctionDurationSec,
          paymentTimeoutSec: row.paymentTimeoutSec,
          stockReserved: false,
          stockDeducted: false,
          paymentStatus: 'pending',
          notes: `Remis automatiquement en file après expiration du lot ${row.lotNumber}`,
        });
      }
    }
  }
  return expiredCount;
}

async function deductProductStockForAuction(
  productId: number | null,
  variantId: number | null,
  qty: number
): Promise<'internal' | 'virtual'> {
  if (!productId || qty <= 0) return 'internal';
  if (variantId) {
    const [v] = await db.select().from(productVariants).where(eq(productVariants.id, variantId)).limit(1);
    if (v) {
      if (v.internalStock >= qty) {
        await db
          .update(productVariants)
          .set({ internalStock: Math.max(0, v.internalStock - qty) })
          .where(eq(productVariants.id, v.id));
        return 'internal';
      }
      await db
        .update(productVariants)
        .set({ virtualStock: Math.max(0, v.virtualStock - qty) })
        .where(eq(productVariants.id, v.id));
      return 'virtual';
    }
  }
  const [p] = await db.select().from(products).where(eq(products.id, productId)).limit(1);
  if (!p) return 'internal';
  if (p.internalStock >= qty) {
    await db
      .update(products)
      .set({ internalStock: Math.max(0, p.internalStock - qty), updatedAt: new Date() })
      .where(eq(products.id, p.id));
    return 'internal';
  }
  await db
    .update(products)
    .set({ virtualStock: Math.max(0, p.virtualStock - qty), updatedAt: new Date() })
    .where(eq(products.id, p.id));
  return 'virtual';
}

async function restoreProductStockForAuction(productId: number | null, variantId: number | null, qty: number) {
  if (!productId || qty <= 0) return;
  if (variantId) {
    const [v] = await db.select().from(productVariants).where(eq(productVariants.id, variantId)).limit(1);
    if (v) {
      await db
        .update(productVariants)
        .set({ internalStock: (v.internalStock || 0) + qty })
        .where(eq(productVariants.id, v.id));
      return;
    }
  }
  const [p] = await db.select().from(products).where(eq(products.id, productId)).limit(1);
  if (!p) return;
  await db
    .update(products)
    .set({ internalStock: (p.internalStock || 0) + qty, updatedAt: new Date() })
    .where(eq(products.id, p.id));
}

async function computeEffectiveAvailableStock(
  productId: number | null,
  variantId: number | null,
  reserveStockOnWin: boolean
): Promise<{
  internalStock: number;
  virtualStock: number;
  bufferStock: number;
  rawAvailableStock: number;
  unimportedPaidQty: number;
  virtualReservedQty: number;
  effectiveAvailableStock: number;
}> {
  if (!productId) {
    return {
      internalStock: 0,
      virtualStock: 0,
      bufferStock: 0,
      rawAvailableStock: 0,
      unimportedPaidQty: 0,
      virtualReservedQty: 0,
      effectiveAvailableStock: 0,
    };
  }
  const [prodRows, varRows, prodAuctions] = await Promise.all([
    db.select().from(products).where(eq(products.id, productId)).limit(1),
    variantId ? db.select().from(productVariants).where(eq(productVariants.id, variantId)).limit(1) : Promise.resolve([]),
    db.select().from(tiktokLiveAuctions).where(eq(tiktokLiveAuctions.productId, productId)),
  ]);
  const prod = prodRows[0];
  const variant = varRows[0] || null;
  const internalStock = variant ? variant.internalStock : (prod?.internalStock ?? 0);
  const virtualStock = variant ? variant.virtualStock : (prod?.virtualStock ?? 0);
  const bufferStock = variant ? variant.bufferStock : (prod?.bufferStock ?? 0);
  const rawAvailableStock = internalStock + Math.max(0, virtualStock - bufferStock);

  const matchingLots = variantId
    ? prodAuctions.filter((a) => a.variantId === variantId)
    : prodAuctions;

  const unimportedPaidQty = matchingLots
    .filter((a) => a.status === 'paid' && !a.stockDeducted)
    .reduce((acc, a) => acc + Math.max(1, Number(a.quantity) || 1), 0);

  const virtualReservedQty = reserveStockOnWin
    ? matchingLots
        .filter((a) => a.status === 'awaiting_payment' && !a.stockDeducted)
        .reduce((acc, a) => acc + Math.max(1, Number(a.quantity) || 1), 0)
    : 0;

  return {
    internalStock,
    virtualStock,
    bufferStock,
    rawAvailableStock,
    unimportedPaidQty,
    virtualReservedQty,
    effectiveAvailableStock: Math.max(0, rawAvailableStock - unimportedPaidQty - virtualReservedQty),
  };
}

async function finalizeAuctionPaymentAndCreateOrder(
  auctionId: number,
  override?: {
    buyerTiktokHandle?: string;
    buyerFullName?: string;
    buyerEmail?: string;
    buyerPhone?: string;
    buyerAddress?: string;
    buyerPostalCode?: string;
    buyerCity?: string;
    buyerCountry?: string;
    winningPriceTtc?: number;
    tiktokOrderRef?: string;
    paymentTransactionId?: string;
  },
  opts?: { allowAnyStatus?: boolean }
) {
  const [lot] = await db.select().from(tiktokLiveAuctions).where(eq(tiktokLiveAuctions.id, auctionId)).limit(1);
  if (!lot) throw new Error('Lot d’enchère introuvable.');
  if (lot.orderId) {
    return { auction: lot, alreadyPaid: lot.status === 'paid', alreadyImported: true };
  }
  const targetAuctionStatus = opts?.allowAnyStatus ? lot.status : 'paid';

  const now = new Date();
  const handle = (override?.buyerTiktokHandle || lot.buyerTiktokHandle || '').trim();
  const fullName = (override?.buyerFullName || lot.buyerFullName || '').trim();
  const cleanHandle = handle.replace(/^@/, '') || `lot${lot.id}`;
  const email =
    (override?.buyerEmail || lot.buyerEmail || '').trim().toLowerCase() ||
    `${cleanHandle.toLowerCase().replace(/[^a-z0-9._-]/g, '')}@client-tiktok.local`;
  const phone = (override?.buyerPhone || lot.buyerPhone || '').trim();
  const address = (override?.buyerAddress || lot.buyerAddress || '').trim() || 'Adresse fournie via TikTok Shop';
  const postalCode = (override?.buyerPostalCode || lot.buyerPostalCode || '').trim() || '00000';
  const city = (override?.buyerCity || lot.buyerCity || '').trim() || 'Non renseignée';
  const country = (override?.buyerCountry || lot.buyerCountry || 'FR').trim().toUpperCase().slice(0, 2) || 'FR';
  const unitPriceTtc = round2(
    Math.max(0.01, override?.winningPriceTtc ?? (lot.winningPriceTtc > 0 ? lot.winningPriceTtc : lot.startingPriceTtc))
  );
  const qty = Math.max(1, Number(lot.quantity) || 1);
  const totalTtc = round2(unitPriceTtc * qty);
  const marketSource = lot.saleType === 'tiktok_shop' ? 'tiktok_shop' : 'tiktok_live_auction';
  const extOrderRef = (override?.tiktokOrderRef || lot.tiktokOrderRef || lot.tiktokAuctionRef || lot.lotNumber).trim();

  // 1. Trouver ou créer le client final
  const { firstName, lastName } = splitFullName(fullName, handle);
  let customerRow: (typeof customers.$inferSelect) | null = null;
  if (handle) {
    const [byHandle] = await db
      .select()
      .from(customers)
      .where(eq(customers.marketplaceCustomerId, handle))
      .limit(1);
    if (byHandle) customerRow = byHandle;
  }
  if (!customerRow) {
    const [byEmail] = await db.select().from(customers).where(eq(customers.email, email)).limit(1);
    if (byEmail) customerRow = byEmail;
  }
  if (!customerRow) {
    const [createdCust] = await db
      .insert(customers)
      .values({
        firstName,
        lastName,
        email,
        phone,
        marketplaceSource: marketSource,
        marketplaceCustomerId: handle || extOrderRef,
        address,
        postalCode,
        city,
        countryIso: country,
        notes: `Client importé depuis ${marketSource === 'tiktok_shop' ? 'TikTok Shop' : 'TikTok Live Enchères'} (${lot.lotNumber})`,
      })
      .returning();
    customerRow = createdCust;
  }

  // 2. Récupérer produit & TVA
  const prod = lot.productId
    ? (await db.select().from(products).where(eq(products.id, lot.productId)).limit(1))[0] || null
    : null;
  let taxRate = 20;
  if (prod?.taxRuleId) {
    const [tr] = await db.select().from(taxRules).where(eq(taxRules.id, prod.taxRuleId)).limit(1);
    if (tr) taxRate = Math.max(0, Number(tr.rate) || 0);
  }
  const factor = 1 + taxRate / 100;
  const unitPriceHt = round2(unitPriceTtc / factor);
  const subtotalHt = round2(totalTtc / factor);
  const taxTotal = round2(totalTtc - subtotalHt);
  const unitCostHt = prod ? round2(Number(prod.purchasePriceHt) || 0) : 0;
  const costTotalHt = round2(unitCostHt * qty);
  const estimatedMarginHt = round2(subtotalHt - costTotalHt);

  // 3. Statut ERP aligné sur le statut de paiement de l'enchère
  const statuses = await db.select().from(orderStatuses);
  const resolvedOrderStatus =
    targetAuctionStatus === 'cancelled'
      ? statuses.find((s) => /annul/i.test(s.name) || /cancel/i.test(s.code || '')) || statuses[0] || null
      : targetAuctionStatus === 'awaiting_payment'
      ? statuses.find((s) => /attente/i.test(s.name)) || statuses[0] || null
      : targetAuctionStatus === 'failed_payment' || targetAuctionStatus === 'expired_unpaid'
      ? statuses.find((s) => /erreur|annul|echou/i.test(s.name)) || statuses[0] || null
      : statuses.find((s) => /paiement accept/i.test(s.name)) ||
        statuses.find((s) => /pay[ée]/i.test(s.name)) ||
        statuses[0] ||
        null;

  const orderPaymentStatus =
    targetAuctionStatus === 'paid'
      ? 'paye'
      : targetAuctionStatus === 'awaiting_payment'
      ? 'en_attente'
      : targetAuctionStatus === 'cancelled'
      ? 'annule'
      : 'echoue';

  // 4. Créer la commande ERP avec numérotation unifiée (ex. CDE-2026-0005, sans "WEB")
  const orderReference = await allocateUnifiedOrderNumber();
  const orderAddr = {
    firstName: customerRow.firstName,
    lastName: customerRow.lastName,
    company: customerRow.company || '',
    address1: address,
    postalCode,
    city,
    countryIso: country,
    phone: phone || customerRow.phone || '',
  };

  const [createdOrder] = await db
    .insert(orders)
    .values({
      reference: orderReference,
      customerId: customerRow.id,
      marketplaceSource: marketSource,
      marketplaceOrderId: extOrderRef,
      statusId: resolvedOrderStatus?.id ?? null,
      currency: 'EUR',
      subtotalHt,
      shippingHt: 0,
      taxTotal,
      totalTtc,
      costTotalHt,
      estimatedMarginHt,
      paymentMethodCode: 'tiktok_pay',
      paymentMethodName: lot.saleType === 'tiktok_shop' ? 'Paiement TikTok Shop' : 'Paiement TikTok Live Enchères',
      paymentStatus: orderPaymentStatus,
      paymentTransactionId: override?.paymentTransactionId || extOrderRef,
      shippingAddress: orderAddr,
      billingAddress: orderAddr,
      internalNote: `Commande importée depuis TikTok Live (${lot.lotNumber} · statut « ${targetAuctionStatus} »${handle ? ` · @${handle.replace(/^@/, '')}` : ''}).${lot.cancelReason ? ` Motif : ${lot.cancelReason}` : ''}`,
    })
    .returning();

  // 5. Déduire le stock réel UNIQUEMENT si payé (et pas déjà déduit)
  let stockSource: 'internal' | 'virtual' = 'internal';
  const shouldDeductStock = targetAuctionStatus === 'paid' && !lot.stockDeducted && Boolean(lot.productId);
  if (shouldDeductStock) {
    stockSource = await deductProductStockForAuction(lot.productId, lot.variantId, qty);
  }

  await db.insert(orderItems).values({
    orderId: createdOrder.id,
    productId: lot.productId ?? null,
    variantId: lot.variantId ?? null,
    supplierId: prod?.defaultSupplierId ?? null,
    sku: lot.productSku || prod?.sku || `TT-${lot.id}`,
    productName: lot.productTitle,
    quantity: qty,
    unitPriceHt,
    unitPriceTtc,
    unitCostHt,
    taxRate,
    stockSource,
    marketplaceStockCode: 'tiktok_shop',
  });

  await db.insert(orderHistory).values({
    orderId: createdOrder.id,
    statusId: resolvedOrderStatus?.id ?? null,
    statusName: resolvedOrderStatus?.name || (targetAuctionStatus === 'paid' ? 'Paiement accepté' : targetAuctionStatus),
    comment:
      targetAuctionStatus === 'paid'
        ? `Paiement TikTok confirmé (${lot.lotNumber} · ${totalTtc.toFixed(2)} € TTC). Stock déduit (${stockSource}).`
        : `Import lot TikTok (${lot.lotNumber} · statut « ${targetAuctionStatus} » · ${totalTtc.toFixed(2)} € TTC).`,
    createdBy: 'Module TikTok Live',
  });

  const [updatedAuction] = await db
    .update(tiktokLiveAuctions)
    .set({
      status: targetAuctionStatus,
      paymentStatus:
        targetAuctionStatus === 'paid'
          ? 'paid'
          : targetAuctionStatus === 'awaiting_payment'
          ? 'pending'
          : targetAuctionStatus === 'cancelled'
          ? 'cancelled'
          : targetAuctionStatus === 'expired_unpaid'
          ? 'expired'
          : 'failed',
      winningPriceTtc: unitPriceTtc,
      buyerTiktokHandle: handle,
      buyerFullName: fullName || `${customerRow.firstName} ${customerRow.lastName}`.trim(),
      buyerEmail: email,
      buyerPhone: phone,
      buyerAddress: address,
      buyerPostalCode: postalCode,
      buyerCity: city,
      buyerCountry: country,
      tiktokOrderRef: extOrderRef,
      customerId: customerRow.id,
      orderId: createdOrder.id,
      orderNumber: createdOrder.reference,
      paidAt: targetAuctionStatus === 'paid' ? (lot.paidAt || now) : lot.paidAt,
      stockReserved: false,
      stockDeducted: shouldDeductStock ? true : lot.stockDeducted,
      updatedAt: now,
    })
    .where(eq(tiktokLiveAuctions.id, lot.id))
    .returning();

  await db.insert(moduleLogs).values({
    moduleCode: 'tiktok_shop',
    level: targetAuctionStatus === 'paid' ? 'success' : 'info',
    action: 'auction_paid_order_imported',
    message: `Lot ${lot.lotNumber} (${targetAuctionStatus} · ${totalTtc.toFixed(2)} €) → Commande ${createdOrder.reference} créée pour ${customerRow.firstName} ${customerRow.lastName}.`,
  });

  return { auction: updatedAuction, order: createdOrder, customer: customerRow, alreadyPaid: false };
}

export function createTikTokLiveAdminRouter(enforcePermission: EnforceFn, logEmployeeAction: LogFn) {
  const router = Router();

  // Statut global ultra-léger pour la barre supérieure du back-office (Live en cours + employés connectés)
  router.get('/tiktok/live-status', async (_req, res) => {
    try {
      const sessions = await db.select().from(tiktokLiveSessions).orderBy(desc(tiktokLiveSessions.id)).limit(5);
      const activeSession = sessions.find((s) => s.status === 'active') || null;
      const connectedEmployees = pruneAndListPresence();
      res.json({
        activeSession: activeSession
          ? {
              id: activeSession.id,
              title: activeSession.title,
              tiktokLiveId: activeSession.tiktokLiveId,
              startedAt: activeSession.startedAt.toISOString(),
            }
          : null,
        connectedEmployees,
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur statut Live TikTok.' });
    }
  });

  // Heartbeat présence multi-employés en mode plein écran TikTok Live
  router.post('/tiktok/presence', async (req, res) => {
    const action = String(req.body?.action || 'heartbeat');
    const ident = resolveEmployeeIdentity(req);
    const nowIso = new Date().toISOString();

    if (action === 'leave') {
      livePresenceMap.delete(ident.key);
    } else {
      const existing = livePresenceMap.get(ident.key);
      livePresenceMap.set(ident.key, {
        ...ident,
        joinedAt: existing?.joinedAt || nowIso,
        lastSeenAt: nowIso,
      });
    }
    res.json({ ok: true, connectedEmployees: pruneAndListPresence() });
  });

  // Endpoint léger de stats complètes TikTok Live (utilisé par le Tableau de bord principal)
  router.get('/tiktok/stats', async (_req, res) => {
    try {
      const [sessions, allAuctions, allProds] = await Promise.all([
        db.select().from(tiktokLiveSessions).orderBy(desc(tiktokLiveSessions.id)).limit(40),
        db.select().from(tiktokLiveAuctions).orderBy(desc(tiktokLiveAuctions.createdAt)).limit(500),
        db.select().from(products),
      ]);
      const activeSession = sessions.find((s) => s.status === 'active') || null;
      const { globalStats, sessionStats } = await buildTikTokSessionStatsPayload(allAuctions, sessions, allProds);
      res.json({
        activeSessionId: activeSession?.id ?? null,
        globalStats,
        sessionStats,
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur stats TikTok Live.' });
    }
  });

  router.get('/tiktok/overview', async (_req, res) => {
    try {
      const { mod, cfg } = await getTikTokModuleAndConfig();
      const autoExpiredCount = await expireOverdueAuctions(cfg);

      const [sessions, allAuctions, allProds] = await Promise.all([
        db.select().from(tiktokLiveSessions).orderBy(desc(tiktokLiveSessions.id)).limit(40),
        db.select().from(tiktokLiveAuctions).orderBy(desc(tiktokLiveAuctions.createdAt)).limit(500),
        db.select().from(products),
      ]);
      const activeSession = sessions.find((s) => s.status === 'active') || null;

      const liveAuction = allAuctions.find((a) => a.status === 'live') || null;
      const draftQueue = allAuctions.filter((a) => a.status === 'draft').reverse();
      const finishedStatuses = new Set(['awaiting_payment', 'paid', 'expired_unpaid', 'failed_payment', 'cancelled', 'relisted']);
      const last15Finished = allAuctions.filter((a) => finishedStatuses.has(a.status)).slice(0, 15);
      // Toutes les enchères de la session active (sinon toutes les récentes), les plus récentes toujours en haut
      const sessionAuctions = activeSession
        ? allAuctions.filter((a) => finishedStatuses.has(a.status) && a.sessionId === activeSession.id)
        : allAuctions.filter((a) => finishedStatuses.has(a.status));

      const channelCounts = {
        both: allProds.filter((p) => (p.tiktokChannel || 'both') === 'both').length,
        shop_only: allProds.filter((p) => p.tiktokChannel === 'shop_only').length,
        live_auction_only: allProds.filter((p) => p.tiktokChannel === 'live_auction_only').length,
        disabled: allProds.filter((p) => p.tiktokChannel === 'disabled').length,
      };

      const { globalStats, sessionStats } = await buildTikTokSessionStatsPayload(allAuctions, sessions, allProds);

      const unimportedCountByStatus: Record<string, number> = {};
      const unimportedBySession: Record<string, number> = {};
      let unimportedTotalCount = 0;
      for (const a of allAuctions) {
        if (!a.orderId && finishedStatuses.has(a.status) && a.status !== 'relisted') {
          unimportedTotalCount += 1;
          unimportedCountByStatus[a.status] = (unimportedCountByStatus[a.status] || 0) + 1;
          const sKey = String(a.sessionId ?? 'none');
          unimportedBySession[sKey] = (unimportedBySession[sKey] || 0) + 1;
        }
      }

      res.json({
        moduleEnabled: Boolean(mod?.isEnabled),
        config: cfg,
        autoExpiredCount,
        activeSession,
        sessions,
        liveAuction,
        draftQueue,
        last15Finished,
        sessionAuctions,
        auctions: allAuctions,
        channelCounts,
        connectedEmployees: pruneAndListPresence(),
        detectedWinners: detectedWinnersBuffer,
        latestDetectedWinner: detectedWinnersBuffer[0] || null,
        unimportedTotalCount,
        unimportedCountByStatus,
        unimportedBySession,
        globalStats,
        sessionStats,
        kpis: {
          totalRevenueTtc: globalStats.totalRevenueTtc,
          paidCount: globalStats.paidCount,
          awaitingPaymentCount: globalStats.awaitingPaymentCount,
          expiredCount: globalStats.expiredCount,
          failedCount: globalStats.failedCount,
          cancelledCount: globalStats.cancelledCount,
          avgWinningTtc: globalStats.avgWinningTtc,
          paymentConversionPct: globalStats.paymentConversionPct,
        },
      });
    } catch (err: any) {
      console.error('[TikTok overview]', err);
      res.status(500).json({ error: err?.message || 'Erreur chargement cockpit TikTok Live.' });
    }
  });

  router.post('/tiktok/settings', async (req, res) => {
    if (!enforcePermission(req, res, 'modules', 'write')) return;
    const schema = z.object({
      liveAuctionEnabled: z.boolean().optional(),
      auctionType: z.enum(['classic', 'flash_1eur', 'fixed_live', 'sudden_death']).optional(),
      defaultAuctionDurationSec: z.number().int().min(5).max(3600).optional(),
      delayBetweenAuctionsSec: z.number().int().min(0).max(600).optional(),
      paymentTimeoutSec: z.number().int().min(15).max(86400).optional(),
      antiSnipeSeconds: z.number().int().min(0).max(60).optional(),
      defaultStartPriceMode: z.enum(['fixed_1eur', 'percent_ttc', 'manual']).optional(),
      defaultStartPricePct: z.number().min(1).max(100).optional(),
      defaultBidStepEur: z.number().min(0.5).max(500).optional(),
      reserveStockOnWin: z.boolean().optional(),
      autoExpireUnpaid: z.boolean().optional(),
      autoRelistOnExpire: z.boolean().optional(),
      restoreStockOnCancel: z.boolean().optional(),
      importOnlyPaidOrders: z.boolean().optional(),
      autoSyncStock: z.boolean().optional(),
      radioEnabled: z.boolean().optional(),
      radioDefaultVolume: z.number().int().min(0).max(100).optional(),
      radioStationId: z.string().max(60).optional(),
      radioCustomUrl: z.string().max(500).optional(),
      radioFavorites: z.array(z.string().max(60)).max(30).optional(),
      webhookSecret: z.string().max(200).optional(),
      tiktokLiveHandle: z.string().max(120).optional(),
      tiktokChatOverlayUrl: z.string().max(600).optional(),
      tiktokLivePollIntervalMs: z.number().int().min(1500).max(30000).optional(),
      orderImportTiming: z.enum(['immediate', 'end_of_live']).optional(),
      importAllowedStatuses: z
        .array(z.enum(['paid', 'awaiting_payment', 'failed_payment', 'expired_unpaid', 'cancelled']))
        .min(1)
        .optional(),
      preventOversellBeforeImport: z.boolean().optional(),
      autoImportOnSessionEnd: z.boolean().optional(),
      autoFillWinnerFromLive: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Réglages TikTok Live invalides.' });

    try {
      const [mod] = await db.select().from(modules).where(eq(modules.code, 'tiktok_shop')).limit(1);
      if (!mod) return res.status(404).json({ error: 'Module tiktok_shop introuvable.' });

      const currentCfg = (mod.config && typeof mod.config === 'object' ? { ...(mod.config as Record<string, any>) } : {}) as Record<string, any>;
      const nextCfg = { ...currentCfg, ...parsed.data };
      await db
        .update(modules)
        .set({ config: nextCfg, updatedAt: new Date() })
        .where(eq(modules.id, mod.id));

      await logEmployeeAction(req, 'update', 'tiktok_live_settings', 'Réglages TikTok Shop & Enchères Live enregistrés.');
      res.json({ ok: true, config: readTikTokLiveConfig(nextCfg) });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur sauvegarde réglages TikTok.' });
    }
  });

  // Scanner code-barres (EAN-13, SKU, MPN ou variante)
  router.get('/tiktok/scan/:code', async (req, res) => {
    try {
      const rawCode = decodeURIComponent(String(req.params.code || '')).trim();
      if (!rawCode) return res.status(400).json({ error: 'Code-barres ou SKU requis.' });
      const norm = rawCode.toLowerCase();

      const allProds = await db.select().from(products);
      const allVars = await db.select().from(productVariants);

      let matchedProd =
        allProds.find((p) => (p.ean13 || '').trim().toLowerCase() === norm) ||
        allProds.find((p) => (p.sku || '').trim().toLowerCase() === norm) ||
        allProds.find((p) => (p.manufacturerCode || '').trim().toLowerCase() === norm) ||
        null;
      let matchedVar: (typeof productVariants.$inferSelect) | null = null;

      if (!matchedProd) {
        matchedVar =
          allVars.find((v) => (v.ean13 || '').trim().toLowerCase() === norm) ||
          allVars.find((v) => (v.sku || '').trim().toLowerCase() === norm) ||
          allVars.find((v) => (v.manufacturerCode || '').trim().toLowerCase() === norm) ||
          null;
        if (matchedVar) {
          matchedProd = allProds.find((p) => p.id === matchedVar!.productId) || null;
        }
      }

      if (!matchedProd) {
        matchedProd =
          allProds.find(
            (p) =>
              p.name.toLowerCase().includes(norm) ||
              (p.ean13 || '').toLowerCase().includes(norm) ||
              (p.sku || '').toLowerCase().includes(norm)
          ) || null;
      }

      if (!matchedProd) {
        return res.status(404).json({ error: `Aucun produit trouvé pour le code « ${rawCode} ».` });
      }

      const [imgs, prodAuctions, brandRows, catRows, subCatRows, supRows, warRows, condRows, incomingRestock] = await Promise.all([
        db.select().from(productImages).where(eq(productImages.productId, matchedProd.id)),
        db.select().from(tiktokLiveAuctions).where(eq(tiktokLiveAuctions.productId, matchedProd.id)),
        matchedProd.brandId ? db.select().from(brands).where(eq(brands.id, matchedProd.brandId)).limit(1) : Promise.resolve([]),
        matchedProd.categoryId ? db.select().from(categories).where(eq(categories.id, matchedProd.categoryId)).limit(1) : Promise.resolve([]),
        matchedProd.subCategoryId ? db.select().from(categories).where(eq(categories.id, matchedProd.subCategoryId)).limit(1) : Promise.resolve([]),
        matchedProd.defaultSupplierId ? db.select().from(suppliers).where(eq(suppliers.id, matchedProd.defaultSupplierId)).limit(1) : Promise.resolve([]),
        matchedProd.warrantyId ? db.select().from(productWarranties).where(eq(productWarranties.id, matchedProd.warrantyId)).limit(1) : Promise.resolve([]),
        matchedProd.conditionId ? db.select().from(productConditions).where(eq(productConditions.id, matchedProd.conditionId)).limit(1) : Promise.resolve([]),
        getIncomingRestockForProduct(matchedProd.id, matchedVar?.id ?? null).catch(() => ({
          totalIncomingQty: 0,
          variantIncomingQty: 0,
          byCombination: [],
          orders: [],
        })),
      ]);

      const cover = imgs.find((i) => i.isCover) || imgs[0] || null;
      const { cfg } = await getTikTokModuleAndConfig();
      const stockInfo = await computeEffectiveAvailableStock(
        matchedProd.id,
        matchedVar?.id ?? null,
        cfg.reserveStockOnWin
      );
      const activeUnpaidLots = prodAuctions.filter((a) => a.status === 'live' || a.status === 'awaiting_payment');
      const soldPaidLots = prodAuctions.filter((a) => a.status === 'paid');
      const tiktokStockEntry = (matchedVar?.marketplaceStocks || matchedProd.marketplaceStocks || []).find(
        (m) => m.marketplaceCode?.toLowerCase().includes('tiktok')
      );

      const meta = (matchedProd.tiktokAuctionMeta || {}) as ProductTikTokAuctionMeta;
      const suggestedStartPrice =
        meta.startPriceTtc && meta.startPriceTtc > 0
          ? round2(meta.startPriceTtc)
          : cfg.defaultStartPriceMode === 'percent_ttc'
          ? round2(Math.max(1, matchedProd.salePriceTtc * (cfg.defaultStartPricePct / 100)))
          : cfg.defaultStartPriceMode === 'manual'
          ? round2(Math.max(1, matchedProd.salePriceTtc * 0.5))
          : 1;

      res.json({
        product: {
          id: matchedProd.id,
          variantId: matchedVar?.id ?? null,
          variantLabel: matchedVar?.label ?? '',
          sku: matchedVar?.sku || matchedProd.sku,
          ean13: matchedVar?.ean13 || matchedProd.ean13,
          mpn: matchedVar?.manufacturerCode || matchedProd.manufacturerCode,
          name: matchedProd.name,
          shortDescription: matchedProd.shortDescription,
          description: matchedProd.description,
          coverImageUrl: cover?.url || '',
          images: imgs.map((i) => i.url),
          brandName: brandRows[0]?.name || '',
          categoryName: catRows[0]?.name || '',
          subCategoryName: subCatRows[0]?.name || '',
          supplierName: supRows[0]?.name || '',
          warrantyName: warRows[0]?.name || '',
          conditionName: condRows[0]?.name || '',
          purchasePriceHt: round2(matchedVar ? matchedVar.purchasePriceHt : matchedProd.purchasePriceHt),
          recommendedPriceTtc: round2(matchedVar ? matchedVar.salePriceTtc : matchedProd.salePriceTtc),
          salePriceHt: round2(matchedVar ? matchedVar.salePriceHt : matchedProd.salePriceHt),
          internalStock: stockInfo.internalStock,
          virtualStock: stockInfo.virtualStock,
          bufferStock: stockInfo.bufferStock,
          tiktokStock: tiktokStockEntry?.quantity ?? 0,
          rawAvailableStock: stockInfo.rawAvailableStock,
          unimportedPaidQty: stockInfo.unimportedPaidQty,
          virtualReservedQty: stockInfo.virtualReservedQty,
          totalAvailableStock: stockInfo.effectiveAvailableStock,
          unpaidActiveAuctionCount: activeUnpaidLots.length,
          paidAuctionsCount: soldPaidLots.length,
          isActive: matchedProd.isActive && !matchedProd.isDraft,
          tiktokChannel: (matchedProd.tiktokChannel || 'both') as ProductTikTokChannel,
          tiktokAuctionMeta: meta,
          suggestedStartPrice,
          incomingRestock,
          suggestedBidStep: meta.bidStepEur && meta.bidStepEur > 0 ? meta.bidStepEur : cfg.defaultBidStepEur,
          marketLinks: buildMarketReferenceLinks(matchedProd),
        },
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur scan code-barres.' });
    }
  });

  // Sessions Live
  router.post('/tiktok/sessions', async (req, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    const schema = z.object({
      action: z.enum(['start', 'end']),
      title: z.string().max(160).optional(),
      tiktokLiveId: z.string().max(120).optional(),
      sessionId: z.number().int().positive().optional(),
      notes: z.string().max(500).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Données session invalides.' });

    try {
      if (parsed.data.action === 'end') {
        const { cfg } = await getTikTokModuleAndConfig();
        const targetId = parsed.data.sessionId;
        let endedSessionIds: number[] = [];
        if (targetId) {
          await db
            .update(tiktokLiveSessions)
            .set({ status: 'ended', endedAt: new Date(), notes: parsed.data.notes || '' })
            .where(eq(tiktokLiveSessions.id, targetId));
          endedSessionIds = [targetId];
        } else {
          const actives = await db.select().from(tiktokLiveSessions).where(eq(tiktokLiveSessions.status, 'active'));
          endedSessionIds = actives.map((s) => s.id);
          await db
            .update(tiktokLiveSessions)
            .set({ status: 'ended', endedAt: new Date() })
            .where(eq(tiktokLiveSessions.status, 'active'));
        }

        let autoImportedCount = 0;
        if (cfg.autoImportOnSessionEnd && endedSessionIds.length > 0) {
          const candidates = await db
            .select()
            .from(tiktokLiveAuctions)
            .where(inArray(tiktokLiveAuctions.sessionId, endedSessionIds));
          const allowed = new Set(cfg.importAllowedStatuses || ['paid']);
          for (const row of candidates) {
            if (!row.orderId && allowed.has(row.status)) {
              try {
                await finalizeAuctionPaymentAndCreateOrder(row.id, {}, { allowAnyStatus: true });
                autoImportedCount += 1;
              } catch {
                // Continue batch import
              }
            }
          }
        }

        res.json({ ok: true, status: 'ended', endedSessionIds, autoImportedCount });
        return;
      }

      // Clôturer toute session active avant d'en démarrer une nouvelle
      await db
        .update(tiktokLiveSessions)
        .set({ status: 'ended', endedAt: new Date() })
        .where(eq(tiktokLiveSessions.status, 'active'));

      const [session] = await db
        .insert(tiktokLiveSessions)
        .values({
          title: parsed.data.title?.trim() || `Live TikTok ${new Date().toLocaleDateString('fr-FR')}`,
          tiktokLiveId: parsed.data.tiktokLiveId?.trim() || '',
          status: 'active',
          notes: parsed.data.notes?.trim() || '',
        })
        .returning();
      res.json({ ok: true, session });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur session Live.' });
    }
  });

  // Import groupé des commandes en fin de Live (selon les statuts de paiement sélectionnés)
  router.post('/tiktok/sessions/:id/import-orders', async (req, res) => {
    if (!enforcePermission(req, res, 'orders', 'write')) return;
    try {
      const { cfg } = await getTikTokModuleAndConfig();
      const rawId = String(req.params.id || 'all');
      const reqStatuses = Array.isArray(req.body?.statuses)
        ? req.body.statuses.filter((s: unknown): s is string =>
            typeof s === 'string' && (VALID_IMPORT_STATUSES as readonly string[]).includes(s)
          )
        : cfg.importAllowedStatuses;
      const allowedSet = new Set(reqStatuses.length > 0 ? reqStatuses : ['paid']);

      const rows =
        rawId === 'all'
          ? await db.select().from(tiktokLiveAuctions).orderBy(desc(tiktokLiveAuctions.id))
          : await db
              .select()
              .from(tiktokLiveAuctions)
              .where(eq(tiktokLiveAuctions.sessionId, Number(rawId)));

      const eligible = rows.filter((a) => !a.orderId && allowedSet.has(a.status));
      let importedCount = 0;
      const importedRefs: string[] = [];
      const errors: Array<{ lotNumber: string; error: string }> = [];

      for (const lot of eligible) {
        try {
          const result = await finalizeAuctionPaymentAndCreateOrder(lot.id, {}, { allowAnyStatus: true });
          importedCount += 1;
          const ref = (result as any).order?.reference || result.auction.orderNumber;
          if (ref) importedRefs.push(ref);
        } catch (err: any) {
          errors.push({ lotNumber: lot.lotNumber, error: err?.message || 'Erreur import' });
        }
      }

      await logEmployeeAction(
        req,
        'batch_import',
        'tiktok_live_session',
        `Import commandes Live (session=${rawId}, statuts=[${Array.from(allowedSet).join(', ')}]) : ${importedCount} importée(s), ${errors.length} erreur(s).`
      );
      res.json({
        ok: true,
        importedCount,
        skippedCount: rows.length - eligible.length,
        importedRefs,
        errors,
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur import groupé des commandes du Live.' });
    }
  });

  // Créer un lot (en file d'attente ou immédiatement en direct)
  router.post('/tiktok/auctions', async (req, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    const schema = z.object({
      productId: z.number().int().positive(),
      variantId: z.number().int().positive().nullable().optional(),
      saleType: z.enum(['live_auction', 'live_flash', 'fixed_live', 'tiktok_shop']).optional(),
      startingPriceTtc: z.number().min(0.01).optional(),
      bidStepEur: z.number().min(0.5).optional(),
      reservePriceTtc: z.number().min(0).optional(),
      quantity: z.number().int().min(1).max(999).default(1),
      auctionDurationSec: z.number().int().min(5).max(3600).optional(),
      paymentTimeoutSec: z.number().int().min(15).max(86400).optional(),
      launchImmediately: z.boolean().default(true),
      notes: z.string().max(400).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Paramètres de lot invalides.' });

    try {
      const { cfg } = await getTikTokModuleAndConfig();
      if (!cfg.liveAuctionEnabled && parsed.data.saleType !== 'tiktok_shop') {
        return res.status(400).json({
          error: 'Les enchères en Live sont désactivées dans les réglages du module TikTok Shop. Activez-les pour lancer un lot.',
        });
      }

      const [prod] = await db.select().from(products).where(eq(products.id, parsed.data.productId)).limit(1);
      if (!prod) return res.status(404).json({ error: 'Produit introuvable.' });

      if (prod.tiktokChannel === 'shop_only' && parsed.data.saleType !== 'tiktok_shop') {
        return res.status(400).json({
          error: 'Ce produit est configuré « Boutique TikTok uniquement ». Modifiez son canal TikTok pour le mettre aux enchères Live.',
        });
      }

      // Protection anti-survente sur stock réel (inclut les ventes payées non encore importées)
      if (cfg.preventOversellBeforeImport && parsed.data.saleType !== 'tiktok_shop') {
        const stockInfo = await computeEffectiveAvailableStock(
          prod.id,
          parsed.data.variantId ?? null,
          cfg.reserveStockOnWin
        );
        if (parsed.data.quantity > stockInfo.effectiveAvailableStock) {
          return res.status(400).json({
            error: `Stock réel insuffisant pour éviter la survente : ${stockInfo.effectiveAvailableStock} disponible(s) (stock brut ${stockInfo.rawAvailableStock}, dont ${stockInfo.unimportedPaidQty} payé(s) non encore importé(s)${stockInfo.virtualReservedQty > 0 ? ` et ${stockInfo.virtualReservedQty} réservé(s)` : ''}).`,
          });
        }
      }

      const imgs = await db.select().from(productImages).where(eq(productImages.productId, prod.id));
      const cover = imgs.find((i) => i.isCover) || imgs[0] || null;
      const [activeSess] = await db
        .select()
        .from(tiktokLiveSessions)
        .where(eq(tiktokLiveSessions.status, 'active'))
        .orderBy(desc(tiktokLiveSessions.id))
        .limit(1);

      const now = new Date();
      const duration = parsed.data.auctionDurationSec ?? cfg.defaultAuctionDurationSec;
      const timeout = parsed.data.paymentTimeoutSec ?? cfg.paymentTimeoutSec;
      const startPrice =
        parsed.data.startingPriceTtc ??
        (prod.tiktokAuctionMeta?.startPriceTtc || (cfg.defaultStartPriceMode === 'percent_ttc' ? round2(Math.max(1, prod.salePriceTtc * (cfg.defaultStartPricePct / 100))) : 1));

      if (parsed.data.launchImmediately) {
        // Clôture visuelle de tout ancien lot resté "live"
        await db
          .update(tiktokLiveAuctions)
          .set({ status: 'draft', updatedAt: now })
          .where(eq(tiktokLiveAuctions.status, 'live'));
      }

      const [created] = await db
        .insert(tiktokLiveAuctions)
        .values({
          lotNumber: buildLotNumber(),
          sessionId: activeSess?.id ?? null,
          productId: prod.id,
          variantId: parsed.data.variantId ?? null,
          productSku: prod.sku,
          productEan: prod.ean13,
          productTitle: prod.name,
          productImageUrl: cover?.url || '',
          recommendedPriceTtc: round2(prod.salePriceTtc),
          saleType: parsed.data.saleType || (cfg.auctionType === 'flash_1eur' ? 'live_flash' : cfg.auctionType === 'fixed_live' ? 'fixed_live' : 'live_auction'),
          status: parsed.data.launchImmediately ? 'live' : 'draft',
          startingPriceTtc: round2(startPrice),
          bidStepEur: round2(parsed.data.bidStepEur ?? prod.tiktokAuctionMeta?.bidStepEur ?? cfg.defaultBidStepEur),
          reservePriceTtc: round2(parsed.data.reservePriceTtc ?? prod.tiktokAuctionMeta?.reservePriceTtc ?? 0),
          winningPriceTtc: 0,
          quantity: parsed.data.quantity,
          auctionDurationSec: duration,
          paymentTimeoutSec: timeout,
          startedAt: parsed.data.launchImmediately ? now : null,
          endedAt: parsed.data.launchImmediately ? new Date(now.getTime() + duration * 1000) : null,
          stockReserved: false, // JAMAIS réservé avant paiement effectif
          stockDeducted: false,
          paymentStatus: 'pending',
          notes: parsed.data.notes?.trim() || '',
        })
        .returning();

      res.json({ ok: true, auction: created });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur création lot TikTok Live.' });
    }
  });

  // Lancer un lot brouillon en direct
  router.post('/tiktok/auctions/:id/start', async (req, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID invalide.' });
    try {
      const [lot] = await db.select().from(tiktokLiveAuctions).where(eq(tiktokLiveAuctions.id, id)).limit(1);
      if (!lot) return res.status(404).json({ error: 'Lot introuvable.' });
      const now = new Date();
      await db.update(tiktokLiveAuctions).set({ status: 'draft', updatedAt: now }).where(eq(tiktokLiveAuctions.status, 'live'));
      const [updated] = await db
        .update(tiktokLiveAuctions)
        .set({
          status: 'live',
          startedAt: now,
          endedAt: new Date(now.getTime() + (lot.auctionDurationSec || 30) * 1000),
          stockReserved: false,
          updatedAt: now,
        })
        .where(eq(tiktokLiveAuctions.id, id))
        .returning();
      res.json({ ok: true, auction: updated });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur lancement lot.' });
    }
  });

  // Adjuger un lot → passe en attente paiement avec chrono SANS réserver le stock
  router.post('/tiktok/auctions/:id/adjudicate', async (req, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID invalide.' });
    const schema = z.object({
      winningPriceTtc: z.number().min(0.01),
      buyerTiktokHandle: z.string().min(1).max(120),
      buyerFullName: z.string().max(160).optional(),
      buyerEmail: z.string().max(160).optional(),
      buyerPhone: z.string().max(60).optional(),
      buyerAddress: z.string().max(250).optional(),
      buyerPostalCode: z.string().max(20).optional(),
      buyerCity: z.string().max(100).optional(),
      buyerCountry: z.string().max(10).optional(),
      tiktokOrderRef: z.string().max(120).optional(),
      paymentTimeoutSec: z.number().int().min(15).max(86400).optional(),
      alreadyPaid: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Informations adjudicataire invalides.' });

    try {
      const { cfg } = await getTikTokModuleAndConfig();
      const [lot] = await db.select().from(tiktokLiveAuctions).where(eq(tiktokLiveAuctions.id, id)).limit(1);
      if (!lot) return res.status(404).json({ error: 'Lot introuvable.' });

      const timeoutSec = parsed.data.paymentTimeoutSec ?? lot.paymentTimeoutSec ?? cfg.paymentTimeoutSec;
      const now = new Date();
      const deadline = new Date(now.getTime() + timeoutSec * 1000);

      await db
        .update(tiktokLiveAuctions)
        .set({
          status: 'awaiting_payment',
          paymentStatus: 'pending',
          winningPriceTtc: round2(parsed.data.winningPriceTtc),
          buyerTiktokHandle: parsed.data.buyerTiktokHandle.trim(),
          buyerFullName: parsed.data.buyerFullName?.trim() || '',
          buyerEmail: parsed.data.buyerEmail?.trim() || '',
          buyerPhone: parsed.data.buyerPhone?.trim() || '',
          buyerAddress: parsed.data.buyerAddress?.trim() || '',
          buyerPostalCode: parsed.data.buyerPostalCode?.trim() || '',
          buyerCity: parsed.data.buyerCity?.trim() || '',
          buyerCountry: (parsed.data.buyerCountry || 'FR').trim().toUpperCase(),
          tiktokOrderRef: parsed.data.tiktokOrderRef?.trim() || '',
          endedAt: now,
          paymentTimeoutSec: timeoutSec,
          paymentDeadlineAt: deadline,
          stockReserved: cfg.reserveStockOnWin, // FALSE par défaut !
          updatedAt: now,
        })
        .where(eq(tiktokLiveAuctions.id, id));

      if (parsed.data.alreadyPaid) {
        if (cfg.orderImportTiming === 'end_of_live') {
          const [paidDeferred] = await db
            .update(tiktokLiveAuctions)
            .set({
              status: 'paid',
              paymentStatus: 'paid',
              paidAt: now,
              stockReserved: false,
              stockDeducted: false,
              updatedAt: now,
            })
            .where(eq(tiktokLiveAuctions.id, id))
            .returning();
          await logEmployeeAction(
            req,
            'adjudicate_paid_deferred',
            'tiktok_live_auction',
            `Lot ${lot.lotNumber} payé par ${parsed.data.buyerTiktokHandle} (${round2(parsed.data.winningPriceTtc)} €) — import commande différé à la fin du Live (stock protégé anti-survente).`
          );
          res.json({ ok: true, deferredImport: true, auction: paidDeferred });
          return;
        }
        const result = await finalizeAuctionPaymentAndCreateOrder(id, parsed.data);
        res.json({ ok: true, ...result });
        return;
      }

      const [updated] = await db.select().from(tiktokLiveAuctions).where(eq(tiktokLiveAuctions.id, id)).limit(1);
      await logEmployeeAction(
        req,
        'adjudicate',
        'tiktok_live_auction',
        `Lot ${lot.lotNumber} adjugé à ${parsed.data.buyerTiktokHandle} (${round2(parsed.data.winningPriceTtc)} €) — en attente paiement ${timeoutSec}s (stock NON réservé).`
      );
      res.json({ ok: true, auction: updated });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur adjudication enchère.' });
    }
  });

  // Valider le paiement → import immédiat OU différé en fin de Live selon réglage (avec protection anti-survente active)
  router.post('/tiktok/auctions/:id/mark-paid', async (req, res) => {
    if (!enforcePermission(req, res, 'orders', 'write')) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID invalide.' });
    try {
      const { cfg } = await getTikTokModuleAndConfig();
      const forceImportNow = Boolean(req.body?.forceImportNow);
      if (cfg.orderImportTiming === 'end_of_live' && !forceImportNow) {
        const [lot] = await db.select().from(tiktokLiveAuctions).where(eq(tiktokLiveAuctions.id, id)).limit(1);
        if (!lot) return res.status(404).json({ error: 'Lot introuvable.' });
        const now = new Date();
        const [updated] = await db
          .update(tiktokLiveAuctions)
          .set({
            status: 'paid',
            paymentStatus: 'paid',
            paidAt: lot.paidAt || now,
            stockReserved: false,
            stockDeducted: false,
            updatedAt: now,
          })
          .where(eq(tiktokLiveAuctions.id, id))
          .returning();
        await logEmployeeAction(
          req,
          'mark_paid_deferred',
          'tiktok_live_auction',
          `Paiement TikTok confirmé pour lot #${id} — commande mise en attente d’import en fin de Live (stock protégé anti-survente).`
        );
        res.json({ ok: true, deferredImport: true, auction: updated });
        return;
      }

      const result = await finalizeAuctionPaymentAndCreateOrder(id, req.body || {});
      await logEmployeeAction(
        req,
        'mark_paid',
        'tiktok_live_auction',
        `Paiement TikTok confirmé pour lot #${id} → Commande ${(result as any).order?.reference || result.auction.orderNumber}.`
      );
      res.json({ ok: true, ...result });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur validation paiement.' });
    }
  });

  // Marquer un paiement échoué
  router.post('/tiktok/auctions/:id/mark-failed', async (req, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID invalide.' });
    const reason = String(req.body?.reason || 'Paiement refusé / échoué sur TikTok').slice(0, 300);
    try {
      const [updated] = await db
        .update(tiktokLiveAuctions)
        .set({
          status: 'failed_payment',
          paymentStatus: 'failed',
          stockReserved: false,
          cancelReason: reason,
          updatedAt: new Date(),
        })
        .where(eq(tiktokLiveAuctions.id, id))
        .returning();
      if (!updated) return res.status(404).json({ error: 'Lot introuvable.' });
      res.json({ ok: true, auction: updated });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur mise à jour paiement échoué.' });
    }
  });

  // Annuler une enchère même remportée (demande client en live) + annuler la commande ERP associée avec note privée + choix remise en vente
  router.post('/tiktok/auctions/:id/cancel', async (req, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID invalide.' });
    const reason = String(req.body?.reason || 'Annulation demandée en live par le client').trim().slice(0, 300);
    const relistModeRaw = String(req.body?.relistMode || 'keep_stock');
    const relistMode: 'keep_stock' | 'relist_now' | 'relist_queue' =
      relistModeRaw === 'relist_now' || relistModeRaw === 'relist_queue' ? relistModeRaw : 'keep_stock';
    try {
      const { cfg } = await getTikTokModuleAndConfig();
      const [lot] = await db.select().from(tiktokLiveAuctions).where(eq(tiktokLiveAuctions.id, id)).limit(1);
      if (!lot) return res.status(404).json({ error: 'Lot introuvable.' });

      const now = new Date();
      const actor = (req as any).employee?.name || (req as any).employee?.email || 'Admin';

      if (lot.stockDeducted && cfg.restoreStockOnCancel) {
        await restoreProductStockForAuction(lot.productId, lot.variantId, lot.quantity || 1);
      }

      // Annulation automatique de la commande ERP associée (si importée) avec note privée du motif client
      let cancelledOrderRef = '';
      if (lot.orderId) {
        const [linkedOrder] = await db.select().from(orders).where(eq(orders.id, lot.orderId)).limit(1);
        if (linkedOrder) {
          const allStatuses = await db.select().from(orderStatuses);
          const cancelStatus =
            allStatuses.find((s) => /annul/i.test(s.name) || /cancel/i.test(s.code || '')) || null;
          const stamp = now.toLocaleString('fr-FR');
          const privateLine = `[ANNULATION LIVE TIKTOK — ${stamp} par ${actor}] Motif client : ${reason}`;
          const nextNote = prependPrivateNoteEntry(linkedOrder.internalNote, privateLine);

          await db
            .update(orders)
            .set({
              ...(cancelStatus ? { statusId: cancelStatus.id } : {}),
              paymentStatus: lot.stockDeducted ? 'rembourse' : 'annule',
              internalNote: nextNote,
              updatedAt: now,
            })
            .where(eq(orders.id, linkedOrder.id));

          await db.insert(orderHistory).values({
            orderId: linkedOrder.id,
            statusId: cancelStatus?.id ?? linkedOrder.statusId ?? null,
            statusName: cancelStatus?.name || 'Annulée',
            comment: `Annulée depuis la régie TikTok Live (${lot.lotNumber}). Motif : ${reason}`,
            createdBy: actor,
          });
          cancelledOrderRef = linkedOrder.reference;
        }
      }

      const [updated] = await db
        .update(tiktokLiveAuctions)
        .set({
          status: 'cancelled',
          paymentStatus: lot.stockDeducted ? 'refunded' : 'cancelled',
          stockReserved: false,
          stockDeducted: lot.stockDeducted && !cfg.restoreStockOnCancel ? true : false,
          cancelledAt: now,
          cancelReason: reason,
          updatedAt: now,
        })
        .where(eq(tiktokLiveAuctions.id, id))
        .returning();

      // Remise en vente optionnelle selon le choix de l'employé
      let relistedAuction: (typeof tiktokLiveAuctions.$inferSelect) | null = null;
      if (relistMode !== 'keep_stock' && lot.productId) {
        const launchImmediately = relistMode === 'relist_now';
        if (launchImmediately) {
          await db.update(tiktokLiveAuctions).set({ status: 'draft', updatedAt: now }).where(eq(tiktokLiveAuctions.status, 'live'));
        }
        const [created] = await db
          .insert(tiktokLiveAuctions)
          .values({
            lotNumber: buildLotNumber(),
            sessionId: lot.sessionId,
            productId: lot.productId,
            variantId: lot.variantId,
            productSku: lot.productSku,
            productEan: lot.productEan,
            productTitle: lot.productTitle,
            productImageUrl: lot.productImageUrl,
            recommendedPriceTtc: lot.recommendedPriceTtc,
            saleType: lot.saleType,
            status: launchImmediately ? 'live' : 'draft',
            startingPriceTtc: lot.startingPriceTtc,
            bidStepEur: lot.bidStepEur,
            reservePriceTtc: lot.reservePriceTtc,
            winningPriceTtc: 0,
            quantity: lot.quantity,
            auctionDurationSec: lot.auctionDurationSec,
            paymentTimeoutSec: lot.paymentTimeoutSec,
            startedAt: launchImmediately ? now : null,
            endedAt: launchImmediately ? new Date(now.getTime() + (lot.auctionDurationSec || 30) * 1000) : null,
            stockReserved: false,
            stockDeducted: false,
            paymentStatus: 'pending',
            notes: `Remis en vente suite à l’annulation du lot ${lot.lotNumber} (${reason})`,
          })
          .returning();
        relistedAuction = created;
      }

      await logEmployeeAction(
        req,
        'cancel',
        'tiktok_live_auction',
        `Lot ${lot.lotNumber} annulé (${reason})${cancelledOrderRef ? ` · Commande ${cancelledOrderRef} annulée` : ''}${relistMode !== 'keep_stock' ? ` · Remis en vente (${relistMode})` : ''}.`
      );
      res.json({ ok: true, auction: updated, cancelledOrderRef, relistedAuction });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur annulation enchère.' });
    }
  });

  // Remettre en vente en 1 clic
  router.post('/tiktok/auctions/:id/relist', async (req, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID invalide.' });
    const launchImmediately = Boolean(req.body?.launchImmediately);
    try {
      const [lot] = await db.select().from(tiktokLiveAuctions).where(eq(tiktokLiveAuctions.id, id)).limit(1);
      if (!lot) return res.status(404).json({ error: 'Lot introuvable.' });

      const now = new Date();
      if (launchImmediately) {
        await db.update(tiktokLiveAuctions).set({ status: 'draft', updatedAt: now }).where(eq(tiktokLiveAuctions.status, 'live'));
      }

      const [relisted] = await db
        .insert(tiktokLiveAuctions)
        .values({
          lotNumber: buildLotNumber(),
          sessionId: lot.sessionId,
          productId: lot.productId,
          variantId: lot.variantId,
          productSku: lot.productSku,
          productEan: lot.productEan,
          productTitle: lot.productTitle,
          productImageUrl: lot.productImageUrl,
          recommendedPriceTtc: lot.recommendedPriceTtc,
          saleType: lot.saleType,
          status: launchImmediately ? 'live' : 'draft',
          startingPriceTtc: lot.startingPriceTtc,
          bidStepEur: lot.bidStepEur,
          reservePriceTtc: lot.reservePriceTtc,
          winningPriceTtc: 0,
          quantity: lot.quantity,
          auctionDurationSec: lot.auctionDurationSec,
          paymentTimeoutSec: lot.paymentTimeoutSec,
          startedAt: launchImmediately ? now : null,
          endedAt: launchImmediately ? new Date(now.getTime() + (lot.auctionDurationSec || 30) * 1000) : null,
          stockReserved: false,
          stockDeducted: false,
          paymentStatus: 'pending',
          notes: `Remise en vente du lot ${lot.lotNumber}`,
        })
        .returning();

      await db
        .update(tiktokLiveAuctions)
        .set({ status: 'relisted', updatedAt: now })
        .where(eq(tiktokLiveAuctions.id, lot.id));

      res.json({ ok: true, auction: relisted });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur remise en vente.' });
    }
  });

  router.delete('/tiktok/auctions/:id', async (req, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID invalide.' });
    await db.delete(tiktokLiveAuctions).where(eq(tiktokLiveAuctions.id, id));
    res.json({ ok: true });
  });

  router.post('/tiktok/expire-sweep', async (_req, res) => {
    const { cfg } = await getTikTokModuleAndConfig();
    const expiredCount = await expireOverdueAuctions(cfg);
    res.json({ ok: true, expiredCount });
  });

  // Affectation en masse du canal TikTok sur les produits (par fournisseur, catégorie, marque, statut ou IDs)
  router.post('/tiktok/products/bulk-channel', async (req, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    const schema = z.object({
      tiktokChannel: z.enum(['both', 'shop_only', 'live_auction_only', 'disabled']),
      productIds: z.array(z.number().int().positive()).optional(),
      filters: z
        .object({
          supplierId: z.number().int().positive().nullable().optional(),
          categoryId: z.number().int().positive().nullable().optional(),
          brandId: z.number().int().positive().nullable().optional(),
          search: z.string().max(120).optional(),
        })
        .optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Paramètres invalides.' });

    try {
      let targetIds: number[] = [];
      if (parsed.data.productIds && parsed.data.productIds.length > 0) {
        targetIds = parsed.data.productIds;
      } else {
        const allProds = await db.select().from(products);
        const f = parsed.data.filters || {};
        const q = (f.search || '').trim().toLowerCase();
        targetIds = allProds
          .filter((p) => {
            if (f.supplierId && p.defaultSupplierId !== f.supplierId) return false;
            if (f.categoryId && p.categoryId !== f.categoryId) return false;
            if (f.brandId && p.brandId !== f.brandId) return false;
            if (q && !`${p.name} ${p.sku} ${p.ean13}`.toLowerCase().includes(q)) return false;
            return true;
          })
          .map((p) => p.id);
      }

      if (targetIds.length === 0) return res.json({ ok: true, updatedCount: 0 });
      await db
        .update(products)
        .set({ tiktokChannel: parsed.data.tiktokChannel, updatedAt: new Date() })
        .where(inArray(products.id, targetIds));

      await logEmployeeAction(
        req,
        'bulk_tiktok_channel',
        'product',
        `Canal TikTok « ${parsed.data.tiktokChannel} » appliqué à ${targetIds.length} produit(s).`
      );
      res.json({ ok: true, updatedCount: targetIds.length });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur mise à jour canal TikTok.' });
    }
  });

  // Mise à jour unitaire canal + prix départ / liens marché
  router.put('/tiktok/products/:id/meta', async (req, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID produit invalide.' });
    const schema = z.object({
      tiktokChannel: z.enum(['both', 'shop_only', 'live_auction_only', 'disabled']),
      tiktokAuctionMeta: z
        .object({
          startPriceTtc: z.number().min(0).nullable().optional(),
          reservePriceTtc: z.number().min(0).nullable().optional(),
          bidStepEur: z.number().min(0).nullable().optional(),
          referenceLinks: z
            .array(z.object({ label: z.string().max(120), url: z.string().max(500) }))
            .optional(),
          liveNotes: z.string().max(500).optional(),
        })
        .optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Données TikTok produit invalides.' });

    const [updated] = await db
      .update(products)
      .set({
        tiktokChannel: parsed.data.tiktokChannel,
        ...(parsed.data.tiktokAuctionMeta ? { tiktokAuctionMeta: parsed.data.tiktokAuctionMeta } : {}),
        updatedAt: new Date(),
      })
      .where(eq(products.id, id))
      .returning();
    if (!updated) return res.status(404).json({ error: 'Produit introuvable.' });
    res.json({ ok: true, product: updated });
  });

  // Import manuel / API d'une commande Boutique TikTok ou Enchère TikTok
  router.post('/tiktok/orders/import', async (req, res) => {
    if (!enforcePermission(req, res, 'orders', 'write')) return;
    const schema = z.object({
      saleType: z.enum(['tiktok_shop', 'live_auction']).default('tiktok_shop'),
      skuOrEan: z.string().min(1),
      quantity: z.number().int().min(1).default(1),
      unitPriceTtc: z.number().min(0.01),
      buyerTiktokHandle: z.string().min(1),
      buyerFullName: z.string().optional(),
      buyerEmail: z.string().optional(),
      buyerPhone: z.string().optional(),
      buyerAddress: z.string().optional(),
      buyerPostalCode: z.string().optional(),
      buyerCity: z.string().optional(),
      buyerCountry: z.string().optional(),
      tiktokOrderRef: z.string().optional(),
      isPaid: z.boolean().default(true),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Données commande TikTok invalides.' });

    try {
      const { cfg } = await getTikTokModuleAndConfig();
      const norm = parsed.data.skuOrEan.trim().toLowerCase();
      const allProds = await db.select().from(products);
      const prod =
        allProds.find((p) => p.sku.toLowerCase() === norm || p.ean13.toLowerCase() === norm) || null;
      const now = new Date();
      const imgs = prod ? await db.select().from(productImages).where(eq(productImages.productId, prod.id)) : [];
      const cover = imgs.find((i) => i.isCover) || imgs[0] || null;

      const [lot] = await db
        .insert(tiktokLiveAuctions)
        .values({
          lotNumber: parsed.data.saleType === 'tiktok_shop' ? `TTS-${Date.now().toString().slice(-6)}` : buildLotNumber(),
          productId: prod?.id ?? null,
          productSku: prod?.sku || parsed.data.skuOrEan.trim(),
          productEan: prod?.ean13 || '',
          productTitle: prod?.name || `Article TikTok ${parsed.data.skuOrEan.trim()}`,
          productImageUrl: cover?.url || '',
          recommendedPriceTtc: prod ? round2(prod.salePriceTtc) : round2(parsed.data.unitPriceTtc),
          saleType: parsed.data.saleType,
          status: 'awaiting_payment',
          startingPriceTtc: round2(parsed.data.unitPriceTtc),
          winningPriceTtc: round2(parsed.data.unitPriceTtc),
          quantity: parsed.data.quantity,
          paymentTimeoutSec: cfg.paymentTimeoutSec,
          paymentDeadlineAt: new Date(now.getTime() + cfg.paymentTimeoutSec * 1000),
          buyerTiktokHandle: parsed.data.buyerTiktokHandle.trim(),
          buyerFullName: parsed.data.buyerFullName?.trim() || '',
          buyerEmail: parsed.data.buyerEmail?.trim() || '',
          buyerPhone: parsed.data.buyerPhone?.trim() || '',
          buyerAddress: parsed.data.buyerAddress?.trim() || '',
          buyerPostalCode: parsed.data.buyerPostalCode?.trim() || '',
          buyerCity: parsed.data.buyerCity?.trim() || '',
          buyerCountry: (parsed.data.buyerCountry || 'FR').trim().toUpperCase(),
          tiktokOrderRef: parsed.data.tiktokOrderRef?.trim() || '',
          stockReserved: false,
          stockDeducted: false,
          paymentStatus: 'pending',
        })
        .returning();

      if (parsed.data.isPaid) {
        const result = await finalizeAuctionPaymentAndCreateOrder(lot.id, parsed.data);
        res.json({ ok: true, importedToOrders: true, ...result });
        return;
      }

      res.json({
        ok: true,
        importedToOrders: false,
        message: 'Vente enregistrée en attente de paiement (stock NON réservé).',
        auction: lot,
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur import commande TikTok.' });
    }
  });

  // Flux Chat & Messages Clients Live TikTok (lecture + saisie modérateur/co-animateur)
  router.get('/tiktok/chat', async (_req, res) => {
    const { cfg } = await getTikTokModuleAndConfig();
    res.json({
      messages: liveChatBuffer,
      viewerCount: liveViewerCount,
      connectedHandle: cfg.tiktokLiveHandle || '',
      overlayUrl: cfg.tiktokChatOverlayUrl || '',
      lastWebhookAt: lastChatWebhookAt,
      detectedWinners: detectedWinnersBuffer,
      latestDetectedWinner: detectedWinnersBuffer[0] || null,
    });
  });

  router.post('/tiktok/chat', async (req, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    if (req.body?.action === 'clear') {
      liveChatBuffer.length = 0;
      res.json({ ok: true, messages: [] });
      return;
    }
    const schema = z.object({
      handle: z.string().min(1).max(100),
      nickname: z.string().max(80).optional(),
      message: z.string().min(1).max(400),
      type: z.enum(['comment', 'bid', 'question', 'gift', 'join', 'order']).optional(),
      amountEur: z.number().positive().max(50000).nullable().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Message chat invalide.' });
    const entry = pushLiveChatMessage({
      ...parsed.data,
      source: 'moderator',
    });
    res.json({ ok: true, entry, messages: liveChatBuffer });
  });

  return router;
}

// Webhook public temps réel TikTok Shop / TikTok Live (protégé par secret si configuré)
export function createTikTokWebhookRouter() {
  const router = Router();

  router.post('/event', async (req, res) => {
    try {
      const { cfg } = await getTikTokModuleAndConfig();
      if (cfg.webhookSecret) {
        const provided = String(req.headers['x-tiktok-webhook-secret'] || req.body?.secret || '');
        const a = Buffer.from(provided);
        const b = Buffer.from(cfg.webhookSecret);
        if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
          return res.status(401).json({ error: 'Signature webhook TikTok invalide.' });
        }
      }

      const eventType = String(req.body?.event || req.body?.type || '').toLowerCase();
      const ref = String(req.body?.tiktokOrderRef || req.body?.order_id || req.body?.lotNumber || '').trim();
      const auctionId = req.body?.auctionId ? Number(req.body.auctionId) : null;

      let targetLot: (typeof tiktokLiveAuctions.$inferSelect) | null = null;
      if (auctionId && Number.isInteger(auctionId)) {
        targetLot = (await db.select().from(tiktokLiveAuctions).where(eq(tiktokLiveAuctions.id, auctionId)).limit(1))[0] || null;
      } else if (ref) {
        const all = await db.select().from(tiktokLiveAuctions).orderBy(desc(tiktokLiveAuctions.id)).limit(100);
        targetLot = all.find((a) => a.lotNumber === ref || a.tiktokOrderRef === ref || a.tiktokAuctionRef === ref) || null;
      }

      if ((eventType === 'order_paid' || eventType === 'payment_succeeded') && targetLot) {
        const result = await finalizeAuctionPaymentAndCreateOrder(targetLot.id, req.body);
        res.json({ ok: true, handled: eventType, ...result });
        return;
      }

      if ((eventType === 'payment_failed' || eventType === 'order_failed') && targetLot) {
        await db
          .update(tiktokLiveAuctions)
          .set({ status: 'failed_payment', paymentStatus: 'failed', stockReserved: false, updatedAt: new Date() })
          .where(eq(tiktokLiveAuctions.id, targetLot.id));
        res.json({ ok: true, handled: eventType });
        return;
      }

      if ((eventType === 'order_cancelled' || eventType === 'auction_cancelled') && targetLot) {
        if (targetLot.stockDeducted && cfg.restoreStockOnCancel) {
          await restoreProductStockForAuction(targetLot.productId, targetLot.variantId, targetLot.quantity || 1);
        }
        await db
          .update(tiktokLiveAuctions)
          .set({ status: 'cancelled', paymentStatus: 'cancelled', stockReserved: false, cancelledAt: new Date(), updatedAt: new Date() })
          .where(eq(tiktokLiveAuctions.id, targetLot.id));
        res.json({ ok: true, handled: eventType });
        return;
      }

      // Auto-détection temps réel du gagnant / meilleur enchérisseur depuis un webhook externe (TikFinity, n8n, extension Live)
      if (['auction_won', 'live_bid', 'bid', 'winner', 'order_created'].includes(eventType)) {
        const wHandle = String(req.body?.buyerTiktokHandle || req.body?.handle || req.body?.uniqueId || req.body?.username || '').trim();
        const wAmt = Number(req.body?.winningPriceTtc ?? req.body?.amountEur ?? req.body?.amount ?? req.body?.price ?? 0);
        if (wHandle) {
          recordDetectedWinner({
            handle: wHandle,
            nickname: String(req.body?.buyerFullName || req.body?.nickname || '').trim(),
            amountEur: Number.isFinite(wAmt) && wAmt > 0 ? round2(wAmt) : null,
            message: eventType === 'auction_won' || eventType === 'winner' ? 'Gagnant détecté automatiquement' : 'Enchère détectée',
            source: eventType === 'auction_won' || eventType === 'winner' || eventType === 'order_created' ? 'webhook_won' : 'webhook_bid',
            detectedAt: new Date().toISOString(),
          });
          // Pré-enregistre le pseudo sur le lot EN DIRECT si fourni par le webhook winner/auction_won
          if ((eventType === 'auction_won' || eventType === 'winner') && targetLot?.status === 'live') {
            await db
              .update(tiktokLiveAuctions)
              .set({
                buyerTiktokHandle: wHandle.startsWith('@') ? wHandle : `@${wHandle}`,
                ...(Number.isFinite(wAmt) && wAmt > 0 ? { winningPriceTtc: round2(wAmt) } : {}),
                updatedAt: new Date(),
              })
              .where(eq(tiktokLiveAuctions.id, targetLot.id));
          }
          res.json({ ok: true, handled: eventType, detectedWinner: detectedWinnersBuffer[0] });
          return;
        }
      }

      await db.insert(moduleLogs).values({
        moduleCode: 'tiktok_shop',
        level: 'info',
        action: `webhook_${eventType || 'event'}`,
        message: `Événement webhook TikTok reçu (${eventType || 'unknown'}${ref ? ` · ${ref}` : ''}).`,
      });
      res.json({ ok: true, received: true, event: eventType || 'unknown' });
    } catch (err: any) {
      console.error('[TikTok webhook]', err);
      res.status(500).json({ error: err?.message || 'Erreur traitement webhook TikTok.' });
    }
  });

  // Webhook temps réel des messages clients du Live TikTok (compatible TikFinity, TikTok-Live-Connector, Make, n8n)
  router.post('/chat', async (req, res) => {
    try {
      const { cfg } = await getTikTokModuleAndConfig();
      if (cfg.webhookSecret) {
        const provided = String(req.headers['x-tiktok-webhook-secret'] || req.body?.secret || '');
        const a = Buffer.from(provided);
        const b = Buffer.from(cfg.webhookSecret);
        if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
          return res.status(401).json({ error: 'Signature webhook TikTok invalide.' });
        }
      }

      const rawHandle = String(req.body?.handle || req.body?.uniqueId || req.body?.username || req.body?.user || '').trim();
      const rawMessage = String(req.body?.message || req.body?.comment || req.body?.text || '').trim();
      const rawNickname = String(req.body?.nickname || req.body?.displayName || '').trim();
      const rawType = String(req.body?.type || '').toLowerCase();
      const validTypes = new Set(['comment', 'bid', 'question', 'gift', 'join', 'order']);
      const amountEur = req.body?.amountEur !== undefined ? Number(req.body.amountEur) : null;

      if (typeof req.body?.viewerCount === 'number' && Number.isFinite(req.body.viewerCount) && req.body.viewerCount >= 0) {
        liveViewerCount = Math.floor(req.body.viewerCount);
      }

      lastChatWebhookAt = new Date().toISOString();

      if (!rawMessage && rawType !== 'join') {
        res.json({ ok: true, viewerCount: liveViewerCount });
        return;
      }

      const entry = pushLiveChatMessage({
        handle: rawHandle || '@spectateur',
        nickname: rawNickname,
        message: rawMessage || 'a rejoint le Live',
        type: validTypes.has(rawType) ? (rawType as TikTokLiveChatMessage['type']) : undefined,
        amountEur: Number.isFinite(amountEur as number) ? amountEur : null,
        source: 'webhook',
      });

      res.json({ ok: true, entry });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur réception message Live TikTok.' });
    }
  });

  return router;
}
