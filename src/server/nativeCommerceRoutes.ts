import { Router, type Request, type Response } from 'express';
import crypto from 'crypto';
import { z } from 'zod';
import { desc, eq, ilike, or } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  carriers,
  companySettings,
  cookieConsents,
  customers,
  giftCards,
  loyaltyLedger,
  orderHistory,
  orderItems,
  orders,
  orderStatuses,
} from '../db/schema.ts';
import type { AuthRequest } from '../middleware/auth.ts';
import { sendTransactionalEmail, escapeHtml } from './emailService.ts';

export interface NativeLoyaltyConfig {
  enabled: boolean;
  pointsPerEuro: number;
  pointValueEur: number;
  minRedeemPoints: number;
  maxRedeemPercentOfCart: number;
  referralEnabled: boolean;
  referrerBonusPoints: number;
  refereeDiscountEur: number;
  giftCardsEnabled: boolean;
  giftCardPresets: number[];
  giftCardValidityMonths: number;
}

export const DEFAULT_LOYALTY_CONFIG: NativeLoyaltyConfig = {
  enabled: true,
  pointsPerEuro: 10,
  pointValueEur: 0.01,
  minRedeemPoints: 100,
  maxRedeemPercentOfCart: 50,
  referralEnabled: true,
  referrerBonusPoints: 500, // = 5 € par défaut
  refereeDiscountEur: 5,
  giftCardsEnabled: true,
  giftCardPresets: [25, 50, 100, 150],
  giftCardValidityMonths: 12,
};

export interface NativeCmpConfig {
  enabled: boolean;
  bannerTitle: string;
  bannerMessage: string;
  position: 'bottom_bar' | 'bottom_left' | 'center_modal';
  consentVersion: string;
  policyLinkLabel: string;
  policyCmsSlug: string;
  accentColor: string;
  ga4MeasurementId: string;
  googleAdsId: string;
  metaPixelId: string;
}

export const DEFAULT_CMP_CONFIG: NativeCmpConfig = {
  enabled: true,
  bannerTitle: 'Gestion de vos cookies & confidentialité',
  bannerMessage:
    'Nous utilisons des cookies essentiels au fonctionnement du panier et de votre commande, ainsi que des cookies optionnels de mesure d’audience et de personnalisation marketing. Vous pouvez modifier vos choix à tout moment.',
  position: 'bottom_bar',
  consentVersion: 'v1.0',
  policyLinkLabel: 'Politique de confidentialité',
  policyCmsSlug: 'politique-de-confidentialite',
  accentColor: '#2563EB',
  ga4MeasurementId: '',
  googleAdsId: '',
  metaPixelId: '',
};

export function extractLoyaltyConfig(company: any): NativeLoyaltyConfig {
  const sf = (company?.storefrontConfig || {}) as Record<string, any>;
  return {
    ...DEFAULT_LOYALTY_CONFIG,
    ...(sf.loyaltyConfig && typeof sf.loyaltyConfig === 'object' ? sf.loyaltyConfig : {}),
  };
}

export function extractCmpConfig(company: any): NativeCmpConfig {
  const rgpd = (company?.rgpdSettings || {}) as Record<string, any>;
  return {
    ...DEFAULT_CMP_CONFIG,
    ...(rgpd.cmpConfig && typeof rgpd.cmpConfig === 'object' ? rgpd.cmpConfig : {}),
  };
}

function generateGiftCardCode(): string {
  const part = () => crypto.randomBytes(2).toString('hex').toUpperCase();
  return `GIFT-${part()}-${part()}`;
}

function generateReferralCode(firstName?: string, id?: number): string {
  const prefix = (firstName || 'VIP')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z]/g, '')
    .toUpperCase()
    .slice(0, 4) || 'VIP';
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `${prefix}${id ? String(id) : ''}-${rand}`;
}

function buildCarrierTrackingLink(carrierName: string, templateUrl: string, trackingNumber: string): string {
  const tn = String(trackingNumber || '').trim();
  if (!tn) return '';
  if (templateUrl && templateUrl.includes('@')) {
    return templateUrl.replace('@', encodeURIComponent(tn));
  }
  if (templateUrl && templateUrl.includes('{tracking}')) {
    return templateUrl.replace('{tracking}', encodeURIComponent(tn));
  }
  if (templateUrl && /^https?:\/\//i.test(templateUrl)) {
    return `${templateUrl}${templateUrl.includes('?') ? '&' : '?'}tracking=${encodeURIComponent(tn)}`;
  }
  const lower = carrierName.toLowerCase();
  if (lower.includes('colissimo') || lower.includes('poste')) {
    return `https://www.laposte.fr/outils/suivre-vos-envois?code=${encodeURIComponent(tn)}`;
  }
  if (lower.includes('chronopost')) {
    return `https://www.chronopost.fr/tracking-no-cms/suivi-page?listeNumerosLT=${encodeURIComponent(tn)}`;
  }
  if (lower.includes('mondial')) {
    return `https://www.mondialrelay.fr/suivi-de-colis/?numeroExpedition=${encodeURIComponent(tn)}`;
  }
  if (lower.includes('ups')) {
    return `https://www.ups.com/track?tracknum=${encodeURIComponent(tn)}`;
  }
  if (lower.includes('dhl')) {
    return `https://www.dhl.com/fr-fr/home/suivi.html?tracking-id=${encodeURIComponent(tn)}`;
  }
  if (lower.includes('dpd')) {
    return `https://trace.dpd.fr/fr/trace/${encodeURIComponent(tn)}`;
  }
  if (lower.includes('gls')) {
    return `https://gls-group.eu/FR/fr/suivi-colis?match=${encodeURIComponent(tn)}`;
  }
  if (lower.includes('fedex')) {
    return `https://www.fedex.com/fedextrack/?trknbr=${encodeURIComponent(tn)}`;
  }
  return `https://parcelsapp.com/fr/tracking/${encodeURIComponent(tn)}`;
}

/**
 * Public Storefront Routes:
 * - Cookie Consent CMP proof recording
 * - Unified Parcel Tracking
 * - Native Loyalty Points, Referral & e-Gift Cards
 */
export function createNativeCommercePublicRouter(): Router {
  const r = Router();

  // 1. GDPR Cookie Consent Proof
  r.post('/cookie-consent', async (req: Request, res: Response) => {
    const parsed = z
      .object({
        visitorId: z.string().min(4).max(120),
        analytics: z.boolean().default(false),
        marketing: z.boolean().default(false),
        preferences: z.boolean().default(false),
        consentVersion: z.string().max(40).default('v1.0'),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Préférences cookies invalides.' });
    }
    try {
      const rawIp = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
      const ipHash = rawIp ? crypto.createHash('sha256').update(rawIp).digest('hex').slice(0, 24) : '';
      const ua = String(req.headers['user-agent'] || '').slice(0, 250);

      const [existing] = await db
        .select()
        .from(cookieConsents)
        .where(eq(cookieConsents.visitorId, parsed.data.visitorId))
        .limit(1);

      if (existing) {
        const [updated] = await db
          .update(cookieConsents)
          .set({
            essential: true,
            analytics: parsed.data.analytics,
            marketing: parsed.data.marketing,
            preferences: parsed.data.preferences,
            consentVersion: parsed.data.consentVersion,
            ipHash,
            userAgent: ua,
            updatedAt: new Date(),
          })
          .where(eq(cookieConsents.id, existing.id))
          .returning();
        return res.json({ ok: true, id: updated.id, recordedAt: updated.updatedAt });
      }

      const [created] = await db
        .insert(cookieConsents)
        .values({
          visitorId: parsed.data.visitorId,
          ipHash,
          essential: true,
          analytics: parsed.data.analytics,
          marketing: parsed.data.marketing,
          preferences: parsed.data.preferences,
          consentVersion: parsed.data.consentVersion,
          userAgent: ua,
        })
        .returning();
      return res.status(201).json({ ok: true, id: created.id, recordedAt: created.createdAt });
    } catch (err) {
      console.error('[POST /api/storefront/cookie-consent]', err);
      return res.status(500).json({ error: 'Impossible d’enregistrer votre consentement.' });
    }
  });

  // 2. Unified Parcel Tracking (public lookup by order ref + email OR tracking number)
  r.get('/tracking', async (req: Request, res: Response) => {
    const ref = String(req.query.ref || '').trim();
    const email = String(req.query.email || '').trim().toLowerCase();
    const trackingNumber = String(req.query.trackingNumber || '').trim();

    if (!trackingNumber && (!ref || !email)) {
      return res.status(400).json({
        error: 'Veuillez renseigner un numéro de suivi OU la référence de commande accompagnée de votre email.',
      });
    }

    try {
      let orderRow: typeof orders.$inferSelect | undefined;

      if (trackingNumber) {
        const found = await db
          .select()
          .from(orders)
          .where(ilike(orders.trackingNumber, trackingNumber))
          .limit(1);
        orderRow = found[0];
      }

      if (!orderRow && ref) {
        const found = await db
          .select()
          .from(orders)
          .where(ilike(orders.reference, ref))
          .limit(1);
        if (found[0]) {
          const candidate = found[0];
          let emailMatches = false;
          if (candidate.customerId) {
            const [cust] = await db
              .select({ email: customers.email })
              .from(customers)
              .where(eq(customers.id, candidate.customerId))
              .limit(1);
            if (cust && cust.email.trim().toLowerCase() === email) {
              emailMatches = true;
            }
          }
          if (!emailMatches) {
            return res.status(404).json({
              error: 'Aucune commande ne correspond à cette référence et cette adresse email.',
            });
          }
          orderRow = candidate;
        }
      }

      if (!orderRow) {
        return res.status(404).json({
          error: 'Colis ou commande introuvable. Vérifiez votre numéro de suivi ou votre référence.',
        });
      }

      const [statusRows, carrierRows, histRows, itemRows] = await Promise.all([
        orderRow.statusId
          ? db.select().from(orderStatuses).where(eq(orderStatuses.id, orderRow.statusId)).limit(1)
          : Promise.resolve([]),
        orderRow.carrierId
          ? db.select().from(carriers).where(eq(carriers.id, orderRow.carrierId)).limit(1)
          : Promise.resolve([]),
        db.select().from(orderHistory).where(eq(orderHistory.orderId, orderRow.id)).orderBy(desc(orderHistory.createdAt)),
        db.select({
          productName: orderItems.productName,
          variantLabel: orderItems.variantLabel,
          quantity: orderItems.quantity,
        }).from(orderItems).where(eq(orderItems.orderId, orderRow.id)),
      ]);

      const st = statusRows[0] || null;
      const car = carrierRows[0] || null;
      const statusLower = `${st?.code || ''} ${st?.name || ''}`.toLowerCase();

      const isDelivered = Boolean(st?.isDelivered || statusLower.includes('livr'));
      const isShipped = Boolean(isDelivered || st?.isShipped || orderRow.trackingNumber || statusLower.includes('exp'));
      const isPaid = Boolean(isShipped || st?.isPaid || orderRow.paymentStatus === 'payee' || statusLower.includes('pay'));
      const isPreparing = Boolean(isShipped || isPaid || statusLower.includes('prep'));

      let currentStepIndex = 0;
      if (isDelivered) currentStepIndex = 4;
      else if (isShipped && orderRow.trackingNumber) currentStepIndex = 3;
      else if (isShipped) currentStepIndex = 2;
      else if (isPreparing) currentStepIndex = 1;

      const carrierName = car?.name || 'Transporteur suivi';
      const externalTrackingUrl =
        orderRow.trackingUrl ||
        buildCarrierTrackingLink(carrierName, car?.trackingUrl || '', orderRow.trackingNumber || '');

      const addr = orderRow.shippingAddress;
      const destinationCity = addr ? `${addr.postalCode || ''} ${addr.city || ''} (${addr.countryIso || 'FR'})`.trim() : '';

      return res.json({
        reference: orderRow.reference,
        createdAt: orderRow.createdAt,
        updatedAt: orderRow.updatedAt,
        statusName: st?.name || 'En traitement',
        statusColor: st?.color || '#DBEAFE',
        statusTextColor: st?.textColor || '#1E3A8A',
        carrierName,
        carrierDelayText: car?.delayText || '48h à 72h ouvrées',
        trackingNumber: orderRow.trackingNumber || '',
        trackingUrl: externalTrackingUrl,
        destinationCity,
        recipientInitials: addr ? `${addr.firstName || ''} ${(addr.lastName || '').slice(0, 1)}.`.trim() : '',
        itemCount: itemRows.reduce((acc, it) => acc + Number(it.quantity || 1), 0),
        items: itemRows,
        currentStepIndex,
        steps: [
          { key: 'received', label: 'Commande confirmée', completed: true },
          { key: 'preparing', label: 'En cours de préparation', completed: currentStepIndex >= 1 },
          { key: 'shipped', label: 'Expédiée au transporteur', completed: currentStepIndex >= 2 },
          { key: 'in_transit', label: 'En transit vers chez vous', completed: currentStepIndex >= 3 },
          { key: 'delivered', label: 'Colis livré', completed: currentStepIndex >= 4 },
        ],
        timeline: histRows.map((h) => ({
          statusName: h.statusName,
          comment: h.comment,
          createdAt: h.createdAt,
        })),
      });
    } catch (err) {
      console.error('[GET /api/storefront/tracking]', err);
      return res.status(500).json({ error: 'Erreur lors de la recherche du suivi colis.' });
    }
  });

  // 3. Native Loyalty Account & Referral Status (works for both Customer & Guest email)
  r.get('/loyalty/account', async (req: Request, res: Response) => {
    const email = String(req.query.email || '').trim().toLowerCase();
    if (!email || !email.includes('@')) {
      return res.status(400).json({ error: 'Adresse email requise.' });
    }
    try {
      const [comp] = await db.select().from(companySettings).limit(1);
      const cfg = extractLoyaltyConfig(comp);

      const [cust] = await db
        .select()
        .from(customers)
        .where(ilike(customers.email, email))
        .limit(1);

      let referralCode = cust?.referralCode || '';
      if (cust && !referralCode) {
        referralCode = generateReferralCode(cust.firstName, cust.id);
        await db.update(customers).set({ referralCode }).where(eq(customers.id, cust.id));
      } else if (!cust) {
        referralCode = generateReferralCode(email.split('@')[0]);
      }

      const [ledgerRows, cardRows] = await Promise.all([
        db
          .select()
          .from(loyaltyLedger)
          .where(ilike(loyaltyLedger.customerEmail, email))
          .orderBy(desc(loyaltyLedger.createdAt))
          .limit(50),
        db
          .select()
          .from(giftCards)
          .where(or(ilike(giftCards.recipientEmail, email), ilike(giftCards.purchaserEmail, email)))
          .orderBy(desc(giftCards.createdAt))
          .limit(30),
      ]);

      const pointsBalance = cust ? Math.max(0, Number(cust.loyaltyPoints || 0)) : Math.max(0, ledgerRows.reduce((s, r) => s + Number(r.pointsDelta || 0), 0));
      const euroValue = Number((pointsBalance * cfg.pointValueEur).toFixed(2));
      const referralsCount = ledgerRows.filter((l) => l.type === 'referral_bonus_referrer').length;

      return res.json({
        email,
        pointsBalance,
        euroValue,
        referralCode,
        referralsCount,
        config: cfg,
        ledger: ledgerRows,
        giftCards: cardRows,
      });
    } catch (err) {
      console.error('[GET /api/storefront/loyalty/account]', err);
      return res.status(500).json({ error: 'Erreur lors du chargement du compte fidélité.' });
    }
  });

  // 4. Validate e-Gift Card at checkout
  r.post('/gift-cards/validate', async (req: Request, res: Response) => {
    const code = String(req.body?.code || '').trim().toUpperCase();
    if (!code) {
      return res.status(400).json({ error: 'Veuillez saisir un code de carte cadeau.' });
    }
    try {
      const [card] = await db.select().from(giftCards).where(eq(giftCards.code, code)).limit(1);
      if (!card) {
        return res.status(404).json({ error: 'Code carte cadeau introuvable.' });
      }
      if (card.status !== 'active') {
        return res.status(400).json({ error: `Cette carte cadeau n’est plus active (statut : ${card.status}).` });
      }
      if (card.expiresAt && new Date(card.expiresAt).getTime() < Date.now()) {
        return res.status(400).json({ error: 'Cette carte cadeau est expirée.' });
      }
      if (Number(card.remainingBalanceEur || 0) <= 0) {
        return res.status(400).json({ error: 'Le solde de cette carte cadeau est épuisé.' });
      }
      return res.json({
        valid: true,
        code: card.code,
        remainingBalanceEur: Number(card.remainingBalanceEur.toFixed(2)),
        initialAmountEur: card.initialAmountEur,
        recipientName: card.recipientName,
        expiresAt: card.expiresAt,
      });
    } catch (err) {
      console.error('[POST /api/storefront/gift-cards/validate]', err);
      return res.status(500).json({ error: 'Erreur de vérification de la carte cadeau.' });
    }
  });

  // 5. Purchase / Issue e-Gift Card from storefront
  r.post('/gift-cards/purchase', async (req: Request, res: Response) => {
    const parsed = z
      .object({
        amountEur: z.number().min(10).max(1000),
        purchaserName: z.string().min(2).max(120),
        purchaserEmail: z.string().email(),
        recipientName: z.string().min(2).max(120),
        recipientEmail: z.string().email(),
        personalMessage: z.string().max(600).default(''),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Veuillez remplir tous les champs de la carte cadeau (montant entre 10 € et 1 000 €).' });
    }
    try {
      const [comp] = await db.select().from(companySettings).limit(1);
      const cfg = extractLoyaltyConfig(comp);
      if (!cfg.giftCardsEnabled) {
        return res.status(400).json({ error: 'Les cartes cadeaux sont actuellement désactivées.' });
      }

      const code = generateGiftCardCode();
      const expiresAt = new Date();
      expiresAt.setMonth(expiresAt.getMonth() + Math.max(1, cfg.giftCardValidityMonths || 12));

      const [card] = await db
        .insert(giftCards)
        .values({
          code,
          initialAmountEur: Number(parsed.data.amountEur.toFixed(2)),
          remainingBalanceEur: Number(parsed.data.amountEur.toFixed(2)),
          currency: comp?.currency || 'EUR',
          purchaserName: parsed.data.purchaserName.trim(),
          purchaserEmail: parsed.data.purchaserEmail.trim().toLowerCase(),
          recipientName: parsed.data.recipientName.trim(),
          recipientEmail: parsed.data.recipientEmail.trim().toLowerCase(),
          personalMessage: parsed.data.personalMessage.trim(),
          status: 'active',
          expiresAt,
        })
        .returning();

      const shopName = comp?.tradeName || comp?.companyName || 'Notre boutique';
      const expStr = expiresAt.toLocaleDateString('fr-FR');
      const html = `
        <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
          <div style="background:#0f172a;color:#ffffff;padding:24px;text-align:center;">
            <h1 style="margin:0;font-size:20px;">Vous avez reçu une Carte Cadeau ${escapeHtml(shopName)}</h1>
            <p style="margin:8px 0 0;font-size:14px;opacity:0.85;">De la part de ${escapeHtml(card.purchaserName)}</p>
          </div>
          <div style="padding:24px;text-align:center;">
            <div style="font-size:32px;font-weight:800;color:#2563eb;">${card.initialAmountEur.toFixed(2)} €</div>
            ${card.personalMessage ? `<p style="margin:16px 0;padding:12px;background:#f8fafc;border-radius:8px;font-style:italic;color:#334155;">« ${escapeHtml(card.personalMessage)} »</p>` : ''}
            <p style="margin:16px 0 6px;font-size:12px;color:#64748b;text-transform:uppercase;letter-spacing:1px;">Votre code personnel à saisir au panier</p>
            <div style="display:inline-block;padding:12px 24px;background:#eff6ff;border:2px dashed #2563eb;border-radius:8px;font-family:monospace;font-size:20px;font-weight:700;color:#1e3a8a;">${escapeHtml(card.code)}</div>
            <p style="margin-top:16px;font-size:12px;color:#64748b;">Valable jusqu’au ${expStr} (utilisable en une ou plusieurs fois).</p>
          </div>
        </div>
      `;

      // Envoi email réel si moteur email configuré (silencieux si non configuré)
      sendTransactionalEmail({
        to: card.recipientEmail,
        category: 'order_confirmation',
        subject: `${card.purchaserName} vous offre une carte cadeau de ${card.initialAmountEur.toFixed(2)} € — ${shopName}`,
        html,
        text: `Bonjour ${card.recipientName}, ${card.purchaserName} vous offre une carte cadeau de ${card.initialAmountEur.toFixed(2)} € sur ${shopName}. Code : ${card.code} (valable jusqu'au ${expStr}).`,
      }).catch(() => undefined);

      return res.status(201).json({ ok: true, giftCard: card });
    } catch (err) {
      console.error('[POST /api/storefront/gift-cards/purchase]', err);
      return res.status(500).json({ error: 'Impossible de générer la carte cadeau.' });
    }
  });

  // 6. Validate Referral Code at checkout / registration
  r.post('/referral/validate', async (req: Request, res: Response) => {
    const code = String(req.body?.code || '').trim().toUpperCase();
    const refereeEmail = String(req.body?.email || '').trim().toLowerCase();
    if (!code) {
      return res.status(400).json({ error: 'Code parrainage requis.' });
    }
    try {
      const [comp] = await db.select().from(companySettings).limit(1);
      const cfg = extractLoyaltyConfig(comp);
      if (!cfg.referralEnabled) {
        return res.status(400).json({ error: 'Le programme de parrainage est actuellement désactivé.' });
      }
      const [referrer] = await db
        .select()
        .from(customers)
        .where(ilike(customers.referralCode, code))
        .limit(1);
      if (!referrer) {
        return res.status(404).json({ error: 'Code de parrainage introuvable.' });
      }
      if (refereeEmail && referrer.email.trim().toLowerCase() === refereeEmail) {
        return res.status(400).json({ error: 'Vous ne pouvez pas utiliser votre propre code de parrainage.' });
      }
      return res.json({
        valid: true,
        code: referrer.referralCode,
        referrerFirstName: referrer.firstName,
        refereeDiscountEur: cfg.refereeDiscountEur,
        referrerBonusPoints: cfg.referrerBonusPoints,
      });
    } catch (err) {
      console.error('[POST /api/storefront/referral/validate]', err);
      return res.status(500).json({ error: 'Erreur de validation du parrainage.' });
    }
  });

  return r;
}

/**
 * Admin Routes:
 * - Native Loyalty, Referrals & Gift Cards management
 * - GDPR Cookie Consents log & CMP config
 */
export function createNativeCommerceAdminRouter(
  enforcePermission: (req: AuthRequest, res: Response, resource: string, action: 'read' | 'write' | 'delete') => boolean,
  logEmployeeAction: (req: AuthRequest, action: string, resource: string, details: string) => Promise<void>
): Router {
  const r = Router();

  // Admin: Native Loyalty & Gift Cards Overview
  r.get('/native-loyalty/overview', async (req: AuthRequest, res: Response) => {
    if (!enforcePermission(req, res, 'promotions', 'read')) return;
    try {
      const [[comp], cards, ledger, custs] = await Promise.all([
        db.select().from(companySettings).limit(1),
        db.select().from(giftCards).orderBy(desc(giftCards.createdAt)).limit(200),
        db.select().from(loyaltyLedger).orderBy(desc(loyaltyLedger.createdAt)).limit(200),
        db.select({
          id: customers.id,
          email: customers.email,
          firstName: customers.firstName,
          lastName: customers.lastName,
          loyaltyPoints: customers.loyaltyPoints,
          referralCode: customers.referralCode,
        }).from(customers),
      ]);
      const config = extractLoyaltyConfig(comp);
      const totalPointsInCirculation = custs.reduce((s, c) => s + Math.max(0, Number(c.loyaltyPoints || 0)), 0);
      const activeCards = cards.filter((c) => c.status === 'active' && c.remainingBalanceEur > 0);
      const totalGiftCardLiabilityEur = Number(
        activeCards.reduce((s, c) => s + Number(c.remainingBalanceEur || 0), 0).toFixed(2)
      );
      const referralsValidated = ledger.filter((l) => l.type === 'referral_bonus_referrer').length;

      return res.json({
        config,
        giftCards: cards,
        ledger,
        stats: {
          totalPointsInCirculation,
          pointsLiabilityEur: Number((totalPointsInCirculation * config.pointValueEur).toFixed(2)),
          activeGiftCardsCount: activeCards.length,
          totalGiftCardLiabilityEur,
          referralsValidated,
        },
      });
    } catch (err) {
      console.error('[GET /api/native-loyalty/overview]', err);
      return res.status(500).json({ error: 'Erreur chargement fidélité & cartes cadeaux.' });
    }
  });

  // Admin: Save Loyalty/Referral/Gift Cards Config
  r.put('/native-loyalty/config', async (req: AuthRequest, res: Response) => {
    if (!enforcePermission(req, res, 'promotions', 'write')) return;
    const parsed = z
      .object({
        enabled: z.boolean().default(true),
        pointsPerEuro: z.number().min(0).max(1000).default(10),
        pointValueEur: z.number().min(0.001).max(10).default(0.01),
        minRedeemPoints: z.number().int().min(0).max(100000).default(100),
        maxRedeemPercentOfCart: z.number().min(5).max(100).default(50),
        referralEnabled: z.boolean().default(true),
        referrerBonusPoints: z.number().int().min(0).max(100000).default(500),
        refereeDiscountEur: z.number().min(0).max(500).default(5),
        giftCardsEnabled: z.boolean().default(true),
        giftCardPresets: z.array(z.number().min(5).max(2000)).default([25, 50, 100, 150]),
        giftCardValidityMonths: z.number().int().min(1).max(60).default(12),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Paramètres fidélité invalides.' });
    }
    try {
      const [comp] = await db.select().from(companySettings).limit(1);
      if (!comp) return res.status(404).json({ error: 'Paramètres société introuvables.' });
      const sf = { ...((comp.storefrontConfig || {}) as Record<string, any>), loyaltyConfig: parsed.data };
      await db
        .update(companySettings)
        .set({ storefrontConfig: sf, updatedAt: new Date() })
        .where(eq(companySettings.id, comp.id));
      await logEmployeeAction(req, 'update', 'native_loyalty', 'Configuration fidélité, parrainage & cartes cadeaux mise à jour');
      return res.json({ ok: true, config: parsed.data });
    } catch (err) {
      console.error('[PUT /api/native-loyalty/config]', err);
      return res.status(500).json({ error: 'Erreur sauvegarde configuration fidélité.' });
    }
  });

  // Admin: Create Gift Card manually
  r.post('/native-loyalty/gift-cards', async (req: AuthRequest, res: Response) => {
    if (!enforcePermission(req, res, 'promotions', 'write')) return;
    const parsed = z
      .object({
        amountEur: z.number().min(5).max(2000),
        recipientEmail: z.string().email().or(z.literal('')).default(''),
        recipientName: z.string().max(120).default(''),
        purchaserEmail: z.string().email().or(z.literal('')).default(''),
        purchaserName: z.string().max(120).default('Équipe boutique'),
        personalMessage: z.string().max(600).default(''),
        validityMonths: z.number().int().min(1).max(60).default(12),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Données carte cadeau invalides.' });
    }
    try {
      const code = generateGiftCardCode();
      const expiresAt = new Date();
      expiresAt.setMonth(expiresAt.getMonth() + parsed.data.validityMonths);
      const [card] = await db
        .insert(giftCards)
        .values({
          code,
          initialAmountEur: Number(parsed.data.amountEur.toFixed(2)),
          remainingBalanceEur: Number(parsed.data.amountEur.toFixed(2)),
          recipientEmail: parsed.data.recipientEmail.trim().toLowerCase(),
          recipientName: parsed.data.recipientName.trim(),
          purchaserEmail: parsed.data.purchaserEmail.trim().toLowerCase(),
          purchaserName: parsed.data.purchaserName.trim(),
          personalMessage: parsed.data.personalMessage.trim(),
          status: 'active',
          expiresAt,
        })
        .returning();
      await logEmployeeAction(req, 'create', 'gift_card', `Carte cadeau ${card.code} (${card.initialAmountEur} €) créée`);
      return res.status(201).json(card);
    } catch (err) {
      console.error('[POST /api/native-loyalty/gift-cards]', err);
      return res.status(500).json({ error: 'Erreur création carte cadeau.' });
    }
  });

  // Admin: Toggle/Update Gift Card
  r.put('/native-loyalty/gift-cards/:id', async (req: AuthRequest, res: Response) => {
    if (!enforcePermission(req, res, 'promotions', 'write')) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID invalide.' });
    const parsed = z
      .object({
        status: z.enum(['active', 'used', 'expired', 'disabled']).optional(),
        remainingBalanceEur: z.number().min(0).max(5000).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Données invalides.' });
    try {
      const [updated] = await db
        .update(giftCards)
        .set({ ...parsed.data, updatedAt: new Date() })
        .where(eq(giftCards.id, id))
        .returning();
      return res.json(updated);
    } catch (err) {
      console.error('[PUT /api/native-loyalty/gift-cards/:id]', err);
      return res.status(500).json({ error: 'Erreur mise à jour carte cadeau.' });
    }
  });

  // Admin: Delete Gift Card
  r.delete('/native-loyalty/gift-cards/:id', async (req: AuthRequest, res: Response) => {
    if (!enforcePermission(req, res, 'promotions', 'delete')) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID invalide.' });
    try {
      await db.delete(giftCards).where(eq(giftCards.id, id));
      await logEmployeeAction(req, 'delete', 'gift_card', `Carte cadeau #${id} supprimée`);
      return res.json({ deleted: true });
    } catch (err) {
      console.error('[DELETE /api/native-loyalty/gift-cards/:id]', err);
      return res.status(500).json({ error: 'Erreur suppression carte cadeau.' });
    }
  });

  // Admin: Manual Loyalty Points Adjustment
  r.post('/native-loyalty/adjust', async (req: AuthRequest, res: Response) => {
    if (!enforcePermission(req, res, 'promotions', 'write')) return;
    const parsed = z
      .object({
        email: z.string().email(),
        pointsDelta: z.number().int().min(-100000).max(100000),
        note: z.string().max(240).default('Ajustement manuel back-office'),
      })
      .safeParse(req.body);
    if (!parsed.success || parsed.data.pointsDelta === 0) {
      return res.status(400).json({ error: 'Email valide et nombre de points non nul requis.' });
    }
    try {
      const email = parsed.data.email.trim().toLowerCase();
      const [comp] = await db.select().from(companySettings).limit(1);
      const cfg = extractLoyaltyConfig(comp);
      const [cust] = await db.select().from(customers).where(ilike(customers.email, email)).limit(1);

      let newBalance = Math.max(0, parsed.data.pointsDelta);
      if (cust) {
        newBalance = Math.max(0, Number(cust.loyaltyPoints || 0) + parsed.data.pointsDelta);
        await db.update(customers).set({ loyaltyPoints: newBalance }).where(eq(customers.id, cust.id));
      }

      const [entry] = await db
        .insert(loyaltyLedger)
        .values({
          customerId: cust?.id ?? null,
          customerEmail: email,
          type: 'manual_adjust',
          pointsDelta: parsed.data.pointsDelta,
          euroValue: Number((parsed.data.pointsDelta * cfg.pointValueEur).toFixed(2)),
          note: parsed.data.note,
        })
        .returning();

      await logEmployeeAction(req, 'update', 'native_loyalty', `Ajustement ${parsed.data.pointsDelta > 0 ? '+' : ''}${parsed.data.pointsDelta} pts pour ${email}`);
      return res.status(201).json({ ok: true, entry, newBalance });
    } catch (err) {
      console.error('[POST /api/native-loyalty/adjust]', err);
      return res.status(500).json({ error: 'Erreur ajustement points fidélité.' });
    }
  });

  // Admin: GDPR Cookie Consents Overview & CMP Config
  r.get('/rgpd/cookie-consents', async (req: AuthRequest, res: Response) => {
    if (!enforcePermission(req, res, 'settings', 'read')) return;
    try {
      const [[comp], rows] = await Promise.all([
        db.select().from(companySettings).limit(1),
        db.select().from(cookieConsents).orderBy(desc(cookieConsents.updatedAt)).limit(150),
      ]);
      const total = rows.length;
      const analyticsAccepted = rows.filter((x) => x.analytics).length;
      const marketingAccepted = rows.filter((x) => x.marketing).length;
      const preferencesAccepted = rows.filter((x) => x.preferences).length;
      return res.json({
        cmpConfig: extractCmpConfig(comp),
        consents: rows,
        stats: {
          total,
          analyticsRatePct: total > 0 ? Math.round((analyticsAccepted / total) * 100) : 0,
          marketingRatePct: total > 0 ? Math.round((marketingAccepted / total) * 100) : 0,
          preferencesRatePct: total > 0 ? Math.round((preferencesAccepted / total) * 100) : 0,
        },
      });
    } catch (err) {
      console.error('[GET /api/rgpd/cookie-consents]', err);
      return res.status(500).json({ error: 'Erreur chargement consentements cookies.' });
    }
  });

  // Admin: Save CMP Banner Config
  r.put('/rgpd/cmp-config', async (req: AuthRequest, res: Response) => {
    if (!enforcePermission(req, res, 'settings', 'write')) return;
    const parsed = z
      .object({
        enabled: z.boolean().default(true),
        bannerTitle: z.string().min(2).max(160),
        bannerMessage: z.string().min(5).max(800),
        position: z.enum(['bottom_bar', 'bottom_left', 'center_modal']).default('bottom_bar'),
        consentVersion: z.string().min(1).max(30).default('v1.0'),
        policyLinkLabel: z.string().max(100).default('Politique de confidentialité'),
        policyCmsSlug: z.string().max(120).default('politique-de-confidentialite'),
        accentColor: z.string().max(30).default('#2563EB'),
        ga4MeasurementId: z.string().max(60).default(''),
        googleAdsId: z.string().max(60).default(''),
        metaPixelId: z.string().max(60).default(''),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Configuration CMP invalide.' });
    }
    try {
      const [comp] = await db.select().from(companySettings).limit(1);
      if (!comp) return res.status(404).json({ error: 'Paramètres société introuvables.' });
      const rgpd = { ...((comp.rgpdSettings || {}) as Record<string, any>), cmpConfig: parsed.data };
      await db
        .update(companySettings)
        .set({ rgpdSettings: rgpd, updatedAt: new Date() })
        .where(eq(companySettings.id, comp.id));
      await logEmployeeAction(req, 'update', 'rgpd_cmp', 'Configuration bandeau cookies RGPD (CMP) mise à jour');
      return res.json({ ok: true, cmpConfig: parsed.data });
    } catch (err) {
      console.error('[PUT /api/rgpd/cmp-config]', err);
      return res.status(500).json({ error: 'Erreur sauvegarde bandeau cookies.' });
    }
  });

  return r;
}
