import crypto from 'crypto';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { companySettings, products, productVariants } from '../db/schema.ts';
import { escapeHtml, sendTransactionalEmail } from './emailService.ts';

export interface AbandonedCartItem {
  productId: number;
  variantId?: number | null;
  name: string;
  variantLabel?: string;
  sku?: string;
  quantity: number;
  unitPriceTtc: number;
  imageUrl?: string;
}

export interface AbandonedCartRecord {
  id: string;
  recoveryToken: string;
  email: string;
  customerName: string;
  items: AbandonedCartItem[];
  totalTtc: number;
  currencyIso: string;
  status: 'abandoned' | 'reminded' | 'recovered';
  createdAt: string;
  updatedAt: string;
  remindedAt?: string | null;
  reminderCount: number;
  recoveredAt?: string | null;
  recoveredOrderRef?: string | null;
  deliveryVia?: string;
  lastError?: string;
}

export interface AbandonedCartConfig {
  enabled: boolean;
  delayMinutes: number;
  promoCode: string;
  emailSubject: string;
  emailBody: string;
}

export const DEFAULT_ABANDONED_CART_CONFIG: AbandonedCartConfig = {
  enabled: true,
  delayMinutes: 60,
  promoCode: '',
  emailSubject: 'Vous avez oublié des articles dans votre panier — {boutique}',
  emailBody:
    'Bonjour {prenom},\n\nNous avons conservé votre panier d’un montant de {total} sur {boutique}.\n\nCliquez sur le lien ci-dessous pour retrouver immédiatement vos articles et finaliser votre commande :\n{lien_panier}\n\n{code_promo}\nÀ très bientôt,\nL’équipe {boutique}',
};

function normalizeConfig(raw: any): AbandonedCartConfig {
  const r = raw && typeof raw === 'object' ? raw : {};
  const delayNum = Number(r.delayMinutes);
  return {
    enabled: typeof r.enabled === 'boolean' ? r.enabled : DEFAULT_ABANDONED_CART_CONFIG.enabled,
    delayMinutes:
      Number.isFinite(delayNum) && delayNum >= 5 && delayNum <= 10080
        ? Math.round(delayNum)
        : DEFAULT_ABANDONED_CART_CONFIG.delayMinutes,
    promoCode: typeof r.promoCode === 'string' ? r.promoCode.trim().slice(0, 60) : '',
    emailSubject:
      typeof r.emailSubject === 'string' && r.emailSubject.trim()
        ? r.emailSubject.trim().slice(0, 200)
        : DEFAULT_ABANDONED_CART_CONFIG.emailSubject,
    emailBody:
      typeof r.emailBody === 'string' && r.emailBody.trim()
        ? r.emailBody.trim().slice(0, 4000)
        : DEFAULT_ABANDONED_CART_CONFIG.emailBody,
  };
}

async function readAbandonedCartStore(): Promise<{
  companyId: number | null;
  company: typeof companySettings.$inferSelect | null;
  ws: Record<string, any>;
  carts: AbandonedCartRecord[];
  config: AbandonedCartConfig;
}> {
  const [comp] = await db.select().from(companySettings).limit(1);
  if (!comp) {
    return {
      companyId: null,
      company: null,
      ws: {},
      carts: [],
      config: { ...DEFAULT_ABANDONED_CART_CONFIG },
    };
  }
  const ws = (comp.workspaceModulesConfig || {}) as Record<string, any>;
  const carts = Array.isArray(ws._abandonedCarts) ? (ws._abandonedCarts as AbandonedCartRecord[]) : [];
  const config = normalizeConfig(ws._abandonedCartConfig);
  return { companyId: comp.id, company: comp, ws, carts, config };
}

async function writeAbandonedCartStore(
  companyId: number,
  ws: Record<string, any>,
  carts: AbandonedCartRecord[],
  config?: AbandonedCartConfig
): Promise<void> {
  await db
    .update(companySettings)
    .set({
      workspaceModulesConfig: {
        ...ws,
        _abandonedCarts: carts.slice(0, 1500),
        ...(config ? { _abandonedCartConfig: config } : {}),
      },
      updatedAt: new Date(),
    })
    .where(eq(companySettings.id, companyId));
}

export async function getAbandonedCartsAndConfig(): Promise<{
  carts: AbandonedCartRecord[];
  config: AbandonedCartConfig;
}> {
  const { carts, config } = await readAbandonedCartStore();
  return { carts, config };
}

export async function saveAbandonedCartConfig(
  input: Partial<AbandonedCartConfig>
): Promise<AbandonedCartConfig> {
  const { companyId, ws, carts, config } = await readAbandonedCartStore();
  if (!companyId) throw new Error('Configuration société introuvable.');
  const nextConfig = normalizeConfig({ ...config, ...input });
  await writeAbandonedCartStore(companyId, ws, carts, nextConfig);
  return nextConfig;
}

export async function upsertAbandonedCart(input: {
  email: string;
  customerName?: string;
  items: AbandonedCartItem[];
  totalTtc: number;
  currencyIso?: string;
}): Promise<{ cart: AbandonedCartRecord | null }> {
  const emailNorm = input.email.toLowerCase().trim();
  const { companyId, ws, carts } = await readAbandonedCartStore();
  if (!companyId) return { cart: null };

  const cleanItems: AbandonedCartItem[] = (input.items || [])
    .filter((i) => Number.isInteger(i.productId) && i.productId > 0 && Number(i.quantity) > 0)
    .slice(0, 50)
    .map((i) => ({
      productId: Number(i.productId),
      variantId: i.variantId && Number.isInteger(i.variantId) ? Number(i.variantId) : null,
      name: String(i.name || 'Article').slice(0, 200),
      variantLabel: i.variantLabel ? String(i.variantLabel).slice(0, 120) : '',
      sku: i.sku ? String(i.sku).slice(0, 80) : '',
      quantity: Math.min(999, Math.max(1, Math.round(Number(i.quantity)))),
      unitPriceTtc: Math.max(0, Number(i.unitPriceTtc) || 0),
      imageUrl: i.imageUrl ? String(i.imageUrl).slice(0, 500) : '',
    }));

  const existingIdx = carts.findIndex(
    (c) => c.status !== 'recovered' && c.email.toLowerCase().trim() === emailNorm
  );

  // Si le panier a été vidé, on supprime le panier abandonné non converti
  if (cleanItems.length === 0) {
    if (existingIdx !== -1) {
      const next = carts.filter((_, idx) => idx !== existingIdx);
      await writeAbandonedCartStore(companyId, ws, next);
    }
    return { cart: null };
  }

  const computedTotal =
    Number.isFinite(input.totalTtc) && input.totalTtc >= 0
      ? Number(input.totalTtc.toFixed(2))
      : Number(cleanItems.reduce((s, i) => s + i.unitPriceTtc * i.quantity, 0).toFixed(2));
  const nowIso = new Date().toISOString();
  const safeName = (input.customerName || '').trim().slice(0, 120);

  if (existingIdx !== -1) {
    const prev = carts[existingIdx];
    const prevSig = JSON.stringify(prev.items.map((x) => [x.productId, x.variantId ?? null, x.quantity]));
    const nextSig = JSON.stringify(cleanItems.map((x) => [x.productId, x.variantId ?? null, x.quantity]));
    const changed = prevSig !== nextSig || Math.abs(prev.totalTtc - computedTotal) > 0.01;

    const updated: AbandonedCartRecord = {
      ...prev,
      customerName: safeName || prev.customerName,
      items: cleanItems,
      totalTtc: computedTotal,
      currencyIso: (input.currencyIso || prev.currencyIso || 'EUR').toUpperCase().slice(0, 6),
      updatedAt: changed ? nowIso : prev.updatedAt,
      status: changed && prev.status === 'reminded' ? 'abandoned' : prev.status,
    };
    const nextCarts = [...carts];
    nextCarts[existingIdx] = updated;
    // Remonter en haut si modifié
    if (changed && existingIdx > 0) {
      nextCarts.splice(existingIdx, 1);
      nextCarts.unshift(updated);
    }
    await writeAbandonedCartStore(companyId, ws, nextCarts);
    return { cart: updated };
  }

  const record: AbandonedCartRecord = {
    id: `ac_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`,
    recoveryToken: crypto.randomBytes(18).toString('hex'),
    email: emailNorm,
    customerName: safeName,
    items: cleanItems,
    totalTtc: computedTotal,
    currencyIso: (input.currencyIso || 'EUR').toUpperCase().slice(0, 6),
    status: 'abandoned',
    createdAt: nowIso,
    updatedAt: nowIso,
    remindedAt: null,
    reminderCount: 0,
    recoveredAt: null,
    recoveredOrderRef: null,
  };

  await writeAbandonedCartStore(companyId, ws, [record, ...carts]);
  return { cart: record };
}

export async function markAbandonedCartRecovered(
  email: string,
  orderRef: string
): Promise<number> {
  const emailNorm = email.toLowerCase().trim();
  if (!emailNorm) return 0;
  const { companyId, ws, carts } = await readAbandonedCartStore();
  if (!companyId || carts.length === 0) return 0;

  let count = 0;
  const nowIso = new Date().toISOString();
  const next = carts.map((c) => {
    if (c.status !== 'recovered' && c.email.toLowerCase().trim() === emailNorm) {
      count += 1;
      return {
        ...c,
        status: 'recovered' as const,
        recoveredAt: nowIso,
        recoveredOrderRef: orderRef,
        updatedAt: nowIso,
      };
    }
    return c;
  });

  if (count > 0) {
    await writeAbandonedCartStore(companyId, ws, next);
  }
  return count;
}

export async function getAbandonedCartByToken(token: string): Promise<{
  cart: AbandonedCartRecord;
  items: Array<{
    productId: number;
    variantId: number | null;
    name: string;
    variantLabel: string;
    sku: string;
    quantity: number;
    unitPriceTtc: number;
    imageUrl: string;
  }>;
  promoCode: string;
} | null> {
  const cleanToken = (token || '').trim();
  if (!cleanToken || cleanToken.length < 12) return null;

  const { carts, config } = await readAbandonedCartStore();
  const found = carts.find((c) => c.recoveryToken === cleanToken && c.status !== 'recovered');
  if (!found) return null;

  const [allProds, allVars] = await Promise.all([
    db.select().from(products),
    db.select().from(productVariants),
  ]);
  const prodMap = new Map(allProds.map((p) => [p.id, p]));
  const varMap = new Map(allVars.map((v) => [v.id, v]));

  const restoredItems: Array<{
    productId: number;
    variantId: number | null;
    name: string;
    variantLabel: string;
    sku: string;
    quantity: number;
    unitPriceTtc: number;
    imageUrl: string;
  }> = [];

  for (const item of found.items) {
    const prod = prodMap.get(item.productId);
    if (!prod || !prod.isActive || prod.isDraft) continue;
    const variant = item.variantId ? varMap.get(item.variantId) : undefined;
    const priceTtc = variant?.salePriceTtc != null ? Number(variant.salePriceTtc) : Number(prod.salePriceTtc || item.unitPriceTtc);
    restoredItems.push({
      productId: prod.id,
      variantId: variant && variant.productId === prod.id ? variant.id : null,
      name: prod.name,
      variantLabel: variant ? variant.label || '' : item.variantLabel || '',
      sku: variant?.sku || prod.sku || item.sku || '',
      quantity: item.quantity,
      unitPriceTtc: priceTtc,
      imageUrl: item.imageUrl || '',
    });
  }

  return {
    cart: found,
    items: restoredItems,
    promoCode: config.promoCode || '',
  };
}

function buildRecoveryUrl(token: string, company?: typeof companySettings.$inferSelect | null): string {
  const rawBase = (process.env.APP_URL || company?.website || '').trim().replace(/\/+$/, '');
  const base = rawBase && /^https?:\/\//i.test(rawBase) ? rawBase : '';
  return base
    ? `${base}/?view=store&recoverCart=${encodeURIComponent(token)}`
    : `/?view=store&recoverCart=${encodeURIComponent(token)}`;
}

async function sendSingleAbandonedCartEmail(params: {
  cart: AbandonedCartRecord;
  config: AbandonedCartConfig;
  company: typeof companySettings.$inferSelect | null;
}) {
  const { cart, config, company } = params;
  const shopName = company?.tradeName || company?.companyName || 'Votre Boutique';
  const recoveryUrl = buildRecoveryUrl(cart.recoveryToken, company);
  const firstName = (cart.customerName || '').trim().split(/\s+/)[0] || 'Client';
  const totalFormatted = `${Number(cart.totalTtc || 0).toFixed(2)} € TTC`;
  const promoTextLine = config.promoCode
    ? `Profitez également de notre code privilège : ${config.promoCode}`
    : '';

  const replaceVars = (tpl: string) =>
    tpl
      .replace(/\{prenom\}/gi, firstName)
      .replace(/\{boutique\}/gi, shopName)
      .replace(/\{total\}/gi, totalFormatted)
      .replace(/\{code_promo\}/gi, promoTextLine)
      .replace(/\{lien_panier\}/gi, recoveryUrl);

  const subject = replaceVars(config.emailSubject || DEFAULT_ABANDONED_CART_CONFIG.emailSubject);
  const text = replaceVars(config.emailBody || DEFAULT_ABANDONED_CART_CONFIG.emailBody);

  const rowsHtml = cart.items
    .map(
      (i) => `<tr>
        <td style="padding:8px 0;border-bottom:1px solid #e2e8f0;font-weight:500;">${escapeHtml(i.name)}${
          i.variantLabel ? ` <span style="color:#64748b;font-size:12px;">(${escapeHtml(i.variantLabel)})</span>` : ''
        }</td>
        <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:center;">× ${Number(i.quantity)}</td>
        <td style="padding:8px 0;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:600;">${(
          Number(i.unitPriceTtc) * Number(i.quantity)
        ).toFixed(2)} €</td>
      </tr>`
    )
    .join('');

  const html = `<!doctype html>
<html lang="fr"><body style="margin:0;padding:24px;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0f172a;">
  <div style="max-width:580px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
    <div style="background:#0f172a;color:#ffffff;padding:20px 24px;">
      <div style="font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#93c5fd;font-weight:700;">Votre panier vous attend</div>
      <h1 style="margin:6px 0 0;font-size:20px;line-height:1.3;">${escapeHtml(shopName)}</h1>
    </div>
    <div style="padding:24px;font-size:14px;line-height:1.6;">
      <p style="margin-top:0;white-space:pre-line;">${escapeHtml(text)}</p>
      <table style="width:100%;border-collapse:collapse;font-size:13px;margin:18px 0;">
        <thead>
          <tr>
            <th style="text-align:left;padding-bottom:8px;border-bottom:2px solid #cbd5e1;">Article</th>
            <th style="text-align:center;padding-bottom:8px;border-bottom:2px solid #cbd5e1;">Qté</th>
            <th style="text-align:right;padding-bottom:8px;border-bottom:2px solid #cbd5e1;">Prix TTC</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
        <tfoot>
          <tr>
            <td colspan="2" style="padding-top:10px;font-weight:700;text-align:right;">Total panier :</td>
            <td style="padding-top:10px;font-weight:800;text-align:right;font-size:15px;">${escapeHtml(totalFormatted)}</td>
          </tr>
        </tfoot>
      </table>
      ${
        config.promoCode
          ? `<div style="background:#fef3c7;border:1px solid #fcd34d;border-radius:8px;padding:12px 16px;margin:16px 0;text-align:center;">
              <div style="font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:#92400e;font-weight:700;">Code promo offert</div>
              <div style="font-size:20px;font-weight:800;font-family:monospace;color:#78350f;margin-top:4px;">${escapeHtml(config.promoCode)}</div>
            </div>`
          : ''
      }
      <div style="text-align:center;margin:22px 0;">
        <a href="${escapeHtml(recoveryUrl)}" style="display:inline-block;background:#1d4ed8;color:#ffffff;text-decoration:none;font-weight:700;padding:12px 24px;border-radius:8px;">
          Reprendre mon panier
        </a>
      </div>
      <p style="font-size:11.5px;color:#64748b;margin-bottom:0;">Vous recevez cet email car vous avez commencé une commande sur ${escapeHtml(shopName)}.</p>
    </div>
  </div>
</body></html>`;

  return sendTransactionalEmail({
    to: cart.email,
    subject,
    text,
    html,
    category: 'abandoned_cart',
  });
}

export async function sendAbandonedCartReminderById(cartId: string): Promise<{
  ok: boolean;
  delivered: boolean;
  via: string;
  error?: string;
  cart: AbandonedCartRecord;
}> {
  const { companyId, company, ws, carts, config } = await readAbandonedCartStore();
  if (!companyId) throw new Error('Configuration société introuvable.');
  const idx = carts.findIndex((c) => c.id === cartId);
  if (idx === -1) throw new Error('Panier abandonné introuvable.');

  const cart = carts[idx];
  if (cart.status === 'recovered') {
    throw new Error('Ce panier a déjà été converti en commande.');
  }

  const res = await sendSingleAbandonedCartEmail({ cart, config, company });
  const nowIso = new Date().toISOString();

  const nextCart: AbandonedCartRecord = res.delivered
    ? {
        ...cart,
        status: 'reminded',
        remindedAt: nowIso,
        reminderCount: (cart.reminderCount || 0) + 1,
        deliveryVia: res.via,
        lastError: '',
      }
    : {
        ...cart,
        deliveryVia: res.via,
        lastError:
          res.error || 'Fournisseur email/SMTP non configuré dans Paramétrage → Emails SMTP & Paiements.',
      };

  const nextCarts = [...carts];
  nextCarts[idx] = nextCart;
  await writeAbandonedCartStore(companyId, ws, nextCarts);

  return {
    ok: res.delivered,
    delivered: res.delivered,
    via: res.via,
    error: res.delivered ? undefined : nextCart.lastError,
    cart: nextCart,
  };
}

export async function dispatchEligibleAbandonedCartReminders(options?: {
  forceIgnoreEnabled?: boolean;
}): Promise<{
  enabled: boolean;
  checked: number;
  sent: number;
  failed: number;
  pendingRemaining: number;
}> {
  const { companyId, company, ws, carts, config } = await readAbandonedCartStore();
  if (!companyId) {
    return { enabled: config.enabled, checked: 0, sent: 0, failed: 0, pendingRemaining: 0 };
  }

  if (!config.enabled && !options?.forceIgnoreEnabled) {
    const pendingRemaining = carts.filter((c) => c.status === 'abandoned').length;
    return { enabled: false, checked: 0, sent: 0, failed: 0, pendingRemaining };
  }

  const nowMs = Date.now();
  const minAgeMs = Math.max(5, config.delayMinutes) * 60_000;
  let checked = 0;
  let sent = 0;
  let failed = 0;
  let modified = false;

  const updatedCarts: AbandonedCartRecord[] = [];
  for (const cart of carts) {
    if (cart.status !== 'abandoned') {
      updatedCarts.push(cart);
      continue;
    }
    const ageMs = nowMs - new Date(cart.updatedAt || cart.createdAt).getTime();
    if (ageMs < minAgeMs) {
      updatedCarts.push(cart);
      continue;
    }

    checked += 1;
    const res = await sendSingleAbandonedCartEmail({ cart, config, company });
    modified = true;

    if (res.delivered) {
      sent += 1;
      updatedCarts.push({
        ...cart,
        status: 'reminded',
        remindedAt: new Date().toISOString(),
        reminderCount: (cart.reminderCount || 0) + 1,
        deliveryVia: res.via,
        lastError: '',
      });
    } else {
      failed += 1;
      updatedCarts.push({
        ...cart,
        deliveryVia: res.via,
        lastError:
          res.error || 'Fournisseur email/SMTP non configuré dans Paramétrage → Emails SMTP & Paiements.',
      });
    }
  }

  if (modified) {
    await writeAbandonedCartStore(companyId, ws, updatedCarts);
  }

  const pendingRemaining = updatedCarts.filter((c) => c.status === 'abandoned').length;
  return { enabled: config.enabled, checked, sent, failed, pendingRemaining };
}

export async function deleteAbandonedCartById(cartId: string): Promise<boolean> {
  const { companyId, ws, carts } = await readAbandonedCartStore();
  if (!companyId) return false;
  const next = carts.filter((c) => c.id !== cartId);
  if (next.length === carts.length) return false;
  await writeAbandonedCartStore(companyId, ws, next);
  return true;
}
