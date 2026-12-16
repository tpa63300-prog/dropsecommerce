import crypto from 'crypto';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { companySettings, products, productVariants } from '../db/schema.ts';
import { escapeHtml, sendTransactionalEmail } from './emailService.ts';

export interface StockAlertEntry {
  id: string;
  productId: number;
  productSku: string;
  productName: string;
  variantId?: number | null;
  variantLabel?: string;
  email: string;
  customerName?: string;
  status: 'pending' | 'notified';
  createdAt: string;
  notifiedAt?: string | null;
  deliveryVia?: string;
  lastError?: string;
}

export interface EnrichedStockAlertEntry extends StockAlertEntry {
  liveStock: number;
  productActive: boolean;
  isEligibleToNotify: boolean;
}

function computeProductAvailableStock(p: {
  internalStock: number;
  virtualStock: number;
  bufferStock: number;
}): number {
  return Math.max(0, Number(p.internalStock || 0) + Math.max(0, Number(p.virtualStock || 0) - Number(p.bufferStock || 0)));
}

async function readStoredAlerts(): Promise<{
  companyId: number | null;
  company: typeof companySettings.$inferSelect | null;
  ws: Record<string, any>;
  alerts: StockAlertEntry[];
}> {
  const [comp] = await db.select().from(companySettings).limit(1);
  if (!comp) return { companyId: null, company: null, ws: {}, alerts: [] };
  const ws = (comp.workspaceModulesConfig || {}) as Record<string, any>;
  const raw = Array.isArray(ws._stockAlerts) ? (ws._stockAlerts as StockAlertEntry[]) : [];
  return { companyId: comp.id, company: comp, ws, alerts: raw };
}

async function writeStoredAlerts(
  companyId: number,
  ws: Record<string, any>,
  alerts: StockAlertEntry[]
): Promise<void> {
  await db
    .update(companySettings)
    .set({
      workspaceModulesConfig: {
        ...ws,
        _stockAlerts: alerts.slice(0, 2000),
      },
      updatedAt: new Date(),
    })
    .where(eq(companySettings.id, companyId));
}

export async function createStockAlertSubscription(input: {
  productId: number;
  variantId?: number | null;
  email: string;
  customerName?: string;
}): Promise<{ alert: StockAlertEntry; alreadySubscribed: boolean }> {
  const emailNorm = input.email.toLowerCase().trim();
  const [prod] = await db.select().from(products).where(eq(products.id, input.productId)).limit(1);
  if (!prod || !prod.isActive || prod.isDraft) {
    throw new Error('Produit introuvable ou indisponible.');
  }

  let variantLabel = '';
  let variantId: number | null = null;
  if (input.variantId) {
    const [variant] = await db
      .select()
      .from(productVariants)
      .where(eq(productVariants.id, input.variantId))
      .limit(1);
    if (variant && variant.productId === prod.id) {
      variantId = variant.id;
      variantLabel = variant.label || variant.sku || '';
    }
  }

  const { companyId, ws, alerts } = await readStoredAlerts();
  if (!companyId) {
    throw new Error('Configuration boutique introuvable.');
  }

  const existing = alerts.find(
    (a) =>
      a.status === 'pending' &&
      a.productId === prod.id &&
      (a.variantId ?? null) === variantId &&
      a.email.toLowerCase().trim() === emailNorm
  );
  if (existing) {
    return { alert: existing, alreadySubscribed: true };
  }

  const entry: StockAlertEntry = {
    id: `sa_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`,
    productId: prod.id,
    productSku: prod.sku,
    productName: prod.name,
    variantId,
    variantLabel,
    email: emailNorm,
    customerName: (input.customerName || '').trim().slice(0, 120),
    status: 'pending',
    createdAt: new Date().toISOString(),
    notifiedAt: null,
  };

  await writeStoredAlerts(companyId, ws, [entry, ...alerts]);
  return { alert: entry, alreadySubscribed: false };
}

export async function listStockAlerts(): Promise<EnrichedStockAlertEntry[]> {
  const [{ alerts }, allProducts, allVariants] = await Promise.all([
    readStoredAlerts(),
    db.select().from(products),
    db.select().from(productVariants),
  ]);

  const prodMap = new Map(allProducts.map((p) => [p.id, p]));
  const varMap = new Map(allVariants.map((v) => [v.id, v]));

  return alerts.map((a) => {
    const prod = prodMap.get(a.productId);
    const variant = a.variantId ? varMap.get(a.variantId) : undefined;
    const liveStock = variant
      ? computeProductAvailableStock(variant)
      : prod
        ? computeProductAvailableStock(prod)
        : 0;
    const productActive = Boolean(prod && prod.isActive && !prod.isDraft);
    return {
      ...a,
      productName: prod?.name || a.productName,
      productSku: prod?.sku || a.productSku,
      liveStock,
      productActive,
      isEligibleToNotify: a.status === 'pending' && productActive && liveStock > 0,
    };
  });
}

async function sendSingleBackInStockEmail(params: {
  alert: StockAlertEntry;
  shopName: string;
  shopUrl: string;
  priceTtc?: number;
}) {
  const { alert, shopName, shopUrl, priceTtc } = params;
  const variantSuffix = alert.variantLabel ? ` (${alert.variantLabel})` : '';
  const subject = `[${shopName}] De retour en stock : ${alert.productName}${variantSuffix}`;
  const priceLine =
    typeof priceTtc === 'number' && priceTtc > 0 ? `Prix actuel : ${priceTtc.toFixed(2)} € TTC\n` : '';
  const greeting = alert.customerName ? `Bonjour ${alert.customerName},` : 'Bonjour,';
  const text = `${greeting}\n\nBonne nouvelle ! Le produit que vous suiviez est de nouveau disponible en stock :\n\n• ${alert.productName}${variantSuffix}\n• Référence : ${alert.productSku}\n${priceLine}\nRendez-vous sur notre boutique pour le commander avant épuisement :\n${shopUrl}\n\nÀ très bientôt,\nL'équipe ${shopName}`;

  const html = `<!doctype html>
<html lang="fr"><body style="margin:0;padding:24px;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0f172a;">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
    <div style="background:#0f172a;color:#ffffff;padding:20px 24px;">
      <div style="font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#93c5fd;font-weight:700;">Alerte Retour en Stock</div>
      <h1 style="margin:6px 0 0;font-size:20px;line-height:1.3;">${escapeHtml(shopName)}</h1>
    </div>
    <div style="padding:24px;font-size:14px;line-height:1.6;">
      <p style="margin-top:0;">${escapeHtml(greeting)}</p>
      <p>Bonne nouvelle ! L’article que vous attendiez est de nouveau disponible :</p>
      <div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;padding:14px 16px;margin:16px 0;">
        <div style="font-weight:700;color:#14532d;font-size:15px;">${escapeHtml(alert.productName)}${escapeHtml(variantSuffix)}</div>
        <div style="font-size:12px;color:#166534;margin-top:4px;">Référence : ${escapeHtml(alert.productSku)}${
          typeof priceTtc === 'number' && priceTtc > 0 ? ` · ${priceTtc.toFixed(2)} € TTC` : ''
        }</div>
      </div>
      ${
        shopUrl
          ? `<p style="margin:20px 0;"><a href="${escapeHtml(shopUrl)}" style="display:inline-block;background:#1d4ed8;color:#ffffff;text-decoration:none;padding:11px 20px;border-radius:8px;font-weight:600;">Voir le produit sur la boutique</a></p>`
          : ''
      }
      <p style="font-size:12px;color:#64748b;margin-bottom:0;">Vous recevez cet email suite à votre demande d’alerte de disponibilité sur ${escapeHtml(shopName)}.</p>
    </div>
  </div>
</body></html>`;

  return sendTransactionalEmail({
    to: alert.email,
    subject,
    text,
    html,
    category: 'stock_alert',
  });
}

export async function dispatchBackInStockAlertsForProduct(productId: number): Promise<{
  checked: number;
  sent: number;
  failed: number;
}> {
  const [prod] = await db.select().from(products).where(eq(products.id, productId)).limit(1);
  if (!prod || !prod.isActive || prod.isDraft) {
    return { checked: 0, sent: 0, failed: 0 };
  }

  const variants = await db.select().from(productVariants).where(eq(productVariants.productId, productId));
  const variantMap = new Map(variants.map((v) => [v.id, v]));
  const baseStock = computeProductAvailableStock(prod);

  const { companyId, company, ws, alerts } = await readStoredAlerts();
  if (!companyId || alerts.length === 0) return { checked: 0, sent: 0, failed: 0 };

  const shopName = company?.tradeName || company?.companyName || 'Boutique';
  const shopUrl = (process.env.APP_URL || company?.website || '').trim();
  const priceTtc = Number(prod.salePriceTtc || 0);

  let checked = 0;
  let sent = 0;
  let failed = 0;
  let modified = false;

  const updatedAlerts: StockAlertEntry[] = [];
  for (const alert of alerts) {
    if (alert.status !== 'pending' || alert.productId !== productId) {
      updatedAlerts.push(alert);
      continue;
    }

    const matchedVariant = alert.variantId ? variantMap.get(alert.variantId) : undefined;
    const avail = matchedVariant
      ? computeProductAvailableStock(matchedVariant)
      : baseStock;
    if (avail <= 0) {
      updatedAlerts.push(alert);
      continue;
    }

    checked += 1;
    const res = await sendSingleBackInStockEmail({
      alert,
      shopName,
      shopUrl,
      priceTtc,
    });
    modified = true;

    if (res.delivered) {
      sent += 1;
      updatedAlerts.push({
        ...alert,
        status: 'notified',
        notifiedAt: new Date().toISOString(),
        deliveryVia: res.via,
        lastError: '',
      });
    } else {
      failed += 1;
      updatedAlerts.push({
        ...alert,
        deliveryVia: res.via,
        lastError: res.error || 'Fournisseur email/SMTP non configuré dans Paramétrage → Emails SMTP & Paiements.',
      });
    }
  }

  if (modified) {
    await writeStoredAlerts(companyId, ws, updatedAlerts);
  }
  return { checked, sent, failed };
}

export async function dispatchAllPendingBackInStockAlerts(): Promise<{
  checked: number;
  sent: number;
  failed: number;
  pendingRemaining: number;
}> {
  const { alerts } = await readStoredAlerts();
  const pendingProductIds = Array.from(
    new Set(alerts.filter((a) => a.status === 'pending').map((a) => a.productId))
  );

  let checked = 0;
  let sent = 0;
  let failed = 0;
  for (const pid of pendingProductIds) {
    const r = await dispatchBackInStockAlertsForProduct(pid);
    checked += r.checked;
    sent += r.sent;
    failed += r.failed;
  }

  const after = await readStoredAlerts();
  const pendingRemaining = after.alerts.filter((a) => a.status === 'pending').length;
  return { checked, sent, failed, pendingRemaining };
}

export async function notifySingleStockAlertById(alertId: string): Promise<{
  ok: boolean;
  delivered: boolean;
  via: string;
  error?: string;
  alert: StockAlertEntry;
}> {
  const { companyId, company, ws, alerts } = await readStoredAlerts();
  if (!companyId) throw new Error('Configuration société introuvable.');
  const idx = alerts.findIndex((a) => a.id === alertId);
  if (idx === -1) throw new Error('Alerte introuvable.');

  const alert = alerts[idx];
  const [prod] = await db.select().from(products).where(eq(products.id, alert.productId)).limit(1);
  const shopName = company?.tradeName || company?.companyName || 'Boutique';
  const shopUrl = (process.env.APP_URL || company?.website || '').trim();
  const priceTtc = prod ? Number(prod.salePriceTtc || 0) : undefined;

  const res = await sendSingleBackInStockEmail({
    alert: {
      ...alert,
      productName: prod?.name || alert.productName,
      productSku: prod?.sku || alert.productSku,
    },
    shopName,
    shopUrl,
    priceTtc,
  });

  const nextAlert: StockAlertEntry = res.delivered
    ? {
        ...alert,
        status: 'notified',
        notifiedAt: new Date().toISOString(),
        deliveryVia: res.via,
        lastError: '',
      }
    : {
        ...alert,
        deliveryVia: res.via,
        lastError: res.error || 'Configurez votre serveur SMTP/Brevo/Resend dans Paramétrage → Emails SMTP & Paiements.',
      };

  const nextAlerts = [...alerts];
  nextAlerts[idx] = nextAlert;
  await writeStoredAlerts(companyId, ws, nextAlerts);

  return {
    ok: res.delivered,
    delivered: res.delivered,
    via: res.via,
    error: res.delivered ? undefined : nextAlert.lastError,
    alert: nextAlert,
  };
}

export async function deleteStockAlertById(alertId: string): Promise<boolean> {
  const { companyId, ws, alerts } = await readStoredAlerts();
  if (!companyId) return false;
  const next = alerts.filter((a) => a.id !== alertId);
  if (next.length === alerts.length) return false;
  await writeStoredAlerts(companyId, ws, next);
  return true;
}
