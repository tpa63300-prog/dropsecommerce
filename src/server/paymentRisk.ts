import crypto from 'crypto';
import net from 'net';
import type { Request } from 'express';
import type { OrderPaymentDetails } from '../db/schema.ts';
import { CONNECTOR_REGISTRY } from './connectors.ts';

const EPHEMERAL_FALLBACK_KEY = crypto.randomBytes(32).toString('hex');
const PAYMENT_TOKEN_SECRET =
  process.env.PAYMENT_TOKEN_SECRET ||
  process.env.DATABASE_URL ||
  EPHEMERAL_FALLBACK_KEY;

const DISPOSABLE_DOMAINS = new Set([
  'yopmail.com',
  'mailinator.com',
  'tempmail.com',
  'guerrillamail.com',
  '10minutemail.com',
  'trashmail.com',
  'sharklasers.com',
]);

export function signPaymentToken(orderId: number, transactionId: string): string {
  return crypto
    .createHmac('sha256', PAYMENT_TOKEN_SECRET)
    .update(`${orderId}:${transactionId}`)
    .digest('hex');
}

export function verifyPaymentToken(orderId: number, transactionId: string, token: string): boolean {
  const expected = signPaymentToken(orderId, transactionId);
  if (token.length !== expected.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(token, 'utf8'), Buffer.from(expected, 'utf8'));
  } catch {
    return false;
  }
}

export function extractClientIp(req: Request): string {
  const candidates = [
    req.headers['cf-connecting-ip'],
    req.headers['x-forwarded-for'],
    req.headers['x-real-ip'],
    req.socket?.remoteAddress,
    req.ip,
  ];

  for (const raw of candidates) {
    if (!raw) continue;
    const str = Array.isArray(raw) ? raw[0] : String(raw);
    const first = str.split(',')[0]?.trim() || '';
    if (!first) continue;
    let cleaned = first.replace(/^::ffff:/i, '');
    // Strip IPv4:port if present
    if (/^\d+\.\d+\.\d+\.\d+:\d+$/.test(cleaned)) {
      cleaned = cleaned.split(':')[0];
    }
    if (net.isIP(cleaned) !== 0) {
      return cleaned;
    }
  }
  return '127.0.0.1';
}

export function isPrivateIp(ip: string): boolean {
  const lower = ip.toLowerCase().replace(/^::ffff:/, '');
  if (net.isIPv4(lower)) {
    const [a, b] = lower.split('.').map(Number);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (net.isIPv6(lower)) {
    if (lower === '::1' || lower === '::') return true;
    if (lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80') || lower.startsWith('ff')) {
      return true;
    }
    return false;
  }
  return true;
}

export interface IpGeoInfo {
  ipAddress: string;
  countryCode: string;
  countryName: string;
  region: string;
  city: string;
  postalCode: string;
  isp: string;
  isProxyOrVpn: boolean;
}

export async function lookupIpGeolocation(ipAddress: string): Promise<IpGeoInfo> {
  if (net.isIP(ipAddress) === 0 || isPrivateIp(ipAddress)) {
    return {
      ipAddress,
      countryCode: 'FR',
      countryName: 'France (Réseau privé / local)',
      region: 'Réseau local',
      city: 'Local / Proxy interne',
      postalCode: '',
      isp: 'Infrastructure locale',
      isProxyOrVpn: false,
    };
  }

  try {
    // Fixed trusted HTTPS geolocation endpoint, strictly validated IP literal (no hostname/SSRF)
    const resp = await fetch(`https://ipwho.is/${encodeURIComponent(ipAddress)}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(2500),
    });
    if (resp.ok) {
      const data: any = await resp.json();
      if (data && data.success !== false) {
        return {
          ipAddress,
          countryCode: String(data.country_code || 'XX').toUpperCase(),
          countryName: String(data.country || 'Inconnu'),
          region: String(data.region || '-'),
          city: String(data.city || '-'),
          postalCode: String(data.postal || ''),
          isp: String(data.connection?.isp || data.connection?.org || '-'),
          isProxyOrVpn: Boolean(data.security?.proxy || data.security?.vpn || data.security?.tor),
        };
      }
    }
  } catch {
    // Never block checkout on geolocation timeout
  }

  return {
    ipAddress,
    countryCode: 'XX',
    countryName: 'Non résolu',
    region: '-',
    city: '-',
    postalCode: '',
    isp: '-',
    isProxyOrVpn: false,
  };
}

export function computePaymentRiskScore(params: {
  geo: IpGeoInfo;
  shippingCountryIso: string;
  totalTtc: number;
  isGuest: boolean;
  email: string;
  paymentCategory: string;
  priorOrdersCount: number;
}): { riskScore: number; riskLevel: 'faible' | 'modere' | 'eleve'; riskFactors: string[] } {
  let score = 8;
  const factors: string[] = [];

  const shipIso = (params.shippingCountryIso || 'FR').toUpperCase();
  const ipIso = (params.geo.countryCode || '').toUpperCase();

  if (ipIso && ipIso !== 'XX') {
    if (ipIso !== shipIso) {
      score += 32;
      factors.push(`Écart géographique : IP détectée en ${ipIso} pour une livraison en ${shipIso} (+32)`);
    } else {
      factors.push(`Pays IP (${ipIso}) cohérent avec le pays de livraison (${shipIso})`);
    }
  } else {
    score += 10;
    factors.push('Géolocalisation IP non résolue (+10)');
  }

  if (params.geo.isProxyOrVpn) {
    score += 28;
    factors.push('Connexion via VPN, Proxy ou réseau anonyme détectée (+28)');
  }

  if (params.totalTtc >= 500) {
    score += 20;
    factors.push(`Montant commande élevé (${params.totalTtc.toFixed(2)} € TTC) (+20)`);
  } else if (params.totalTtc >= 250) {
    score += 10;
    factors.push(`Montant commande intermédiaire (${params.totalTtc.toFixed(2)} € TTC) (+10)`);
  }

  if (params.isGuest) {
    score += 10;
    factors.push('Commande passée en mode invité sans compte fidélisé (+10)');
  }

  if (params.priorOrdersCount === 0) {
    score += 8;
    factors.push('Première commande enregistrée pour ce client (+8)');
  } else {
    score = Math.max(0, score - 6);
    factors.push(`Client déjà connu (${params.priorOrdersCount} commande(s) antérieure(s)) (-6)`);
  }

  const emailDomain = (params.email.split('@')[1] || '').toLowerCase();
  if (DISPOSABLE_DOMAINS.has(emailDomain)) {
    score += 25;
    factors.push(`Domaine email temporaire/jetable (${emailDomain}) (+25)`);
  }

  if (params.paymentCategory === 'payment_offline') {
    score = Math.max(0, score - 5);
    factors.push('Moyen hors-ligne : encaissement vérifié en banque avant expédition (-5)');
  } else if (params.paymentCategory === 'payment_bnpl') {
    score += 6;
    factors.push('Paiement fractionné en plusieurs fois via organisme partenaire (+6)');
  } else {
    factors.push('Passerelle bancaire / wallet sécurisée 3D-Secure v2');
  }

  const finalScore = Math.max(0, Math.min(100, Math.round(score)));
  const riskLevel: 'faible' | 'modere' | 'eleve' =
    finalScore >= 60 ? 'eleve' : finalScore >= 30 ? 'modere' : 'faible';

  return { riskScore: finalScore, riskLevel, riskFactors: factors };
}

export function buildPaymentDetails(params: {
  methodCode: string;
  methodName: string;
  category: string;
  providerUrl?: string;
  transactionId: string;
  paidAt?: string;
  installments?: number;
  customerInfoText?: string;
  geo: IpGeoInfo;
  risk: { riskScore: number; riskLevel: 'faible' | 'modere' | 'eleve'; riskFactors: string[] };
}): OrderPaymentDetails {
  return {
    methodCode: params.methodCode,
    methodName: params.methodName,
    category: params.category,
    providerUrl: params.providerUrl,
    transactionId: params.transactionId,
    paidAt: params.paidAt,
    installments: params.installments,
    customerInfoText: params.customerInfoText,
    ipAddress: params.geo.ipAddress,
    countryCode: params.geo.countryCode,
    countryName: params.geo.countryName,
    region: params.geo.region,
    city: params.geo.city,
    postalCode: params.geo.postalCode,
    isp: params.geo.isp,
    isProxyOrVpn: params.geo.isProxyOrVpn,
    riskScore: params.risk.riskScore,
    riskLevel: params.risk.riskLevel,
    riskFactors: params.risk.riskFactors,
  };
}

export interface PublicPaymentMethod {
  code: string;
  name: string;
  category: string;
  displayLabel: string;
  description: string;
  customerInfoText: string;
  installments: number[];
  minAmount: number;
  maxAmount: number;
  partnerCheckoutUrl: string;
  enablePayIn4?: boolean;
  bankBeneficiary?: string;
  bankName?: string;
  bankIban?: string;
  bankBic?: string;
  chequePayableTo?: string;
  chequeAddress?: string;
}

/**
 * Strict allowlist projection for Storefront payment methods.
 * NEVER exposes API keys, HMAC keys, secrets, passwords, or certificates.
 */
export function projectPublicPaymentMethod(mod: {
  code: string;
  name: string;
  category: string;
  description: string;
  config: Record<string, unknown> | null;
}): PublicPaymentMethod {
  const cfg = (mod.config || {}) as Record<string, unknown>;
  const def = CONNECTOR_REGISTRY[mod.code];
  const defCfg = (def?.defaultConfig || {}) as Record<string, unknown>;

  const rawInst = String(cfg.installments ?? defCfg.installments ?? '');
  const installments = rawInst
    .split(',')
    .map((x) => Number(x.trim()))
    .filter((n) => Number.isInteger(n) && n >= 2 && n <= 36);

  return {
    code: mod.code,
    name: mod.name,
    category: mod.category,
    displayLabel: String(cfg.displayLabel || defCfg.displayLabel || mod.name),
    description: mod.description,
    customerInfoText: String(cfg.customerInfoText ?? defCfg.customerInfoText ?? ''),
    installments,
    minAmount: Number(cfg.minAmount ?? defCfg.minAmount ?? 0),
    maxAmount: Number(cfg.maxAmount ?? defCfg.maxAmount ?? 100000),
    partnerCheckoutUrl: def?.partnerCheckoutUrl || '',
    enablePayIn4: Boolean(cfg.enablePayIn4 ?? defCfg.enablePayIn4 ?? false),
    ...(mod.code === 'pay_virement'
      ? {
          bankBeneficiary: String(cfg.bankBeneficiary ?? defCfg.bankBeneficiary ?? ''),
          bankName: String(cfg.bankName ?? defCfg.bankName ?? ''),
          bankIban: String(cfg.bankIban ?? defCfg.bankIban ?? ''),
          bankBic: String(cfg.bankBic ?? defCfg.bankBic ?? ''),
        }
      : {}),
    ...(mod.code === 'pay_cheque'
      ? {
          chequePayableTo: String(cfg.chequePayableTo ?? defCfg.chequePayableTo ?? ''),
          chequeAddress: String(cfg.chequeAddress ?? defCfg.chequeAddress ?? ''),
        }
      : {}),
  };
}
