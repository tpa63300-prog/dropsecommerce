import { Router } from 'express';
import dns from 'dns/promises';
import net from 'net';
import { z } from 'zod';
import { asc, desc, eq } from 'drizzle-orm';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { db } from '../db/index.ts';
import {
  externalScrapeSites,
  externalScrapeDrafts,
  externalScrapeLogs,
  marginRules,
  products,
  productImages,
  productVariants,
  taxRules,
  brands,
  categories,
  companySettings,
  type ExternalScrapeVariant,
} from '../db/schema.ts';
import {
  resolveProductCategoryClassification,
  validateProductRequiredFields,
} from '../lib/productRequiredFields.ts';
import type { AuthRequest } from '../middleware/auth.ts';
import {
  calculateProductPricing,
  calculateWithMarginRule,
  evaluateMarginRuleMatch,
  findBestMarginRule,
  normalizeDomain,
} from './pricing.ts';
import { recordAiUsage } from './ai.ts';
import { resolveAutoEanForProduct } from './growthModulesRoutes.ts';
import { resolveAutoMpnForProduct } from './mpnService.ts';

type EnforcePermFn = (req: AuthRequest, res: any, resource: string, action: 'read' | 'write' | 'delete') => boolean;
type LogEmpFn = (req: AuthRequest, action: string, resource: string, details: string) => Promise<void>;

// =========================================================================
// SSRF PROTECTION: STRICT PUBLIC URL & DNS VALIDATION
// =========================================================================
function isPrivateOrReservedIp(ip: string): boolean {
  const cleaned = ip.toLowerCase().trim();
  if (cleaned.startsWith('::ffff:')) {
    return isPrivateOrReservedIp(cleaned.slice(7));
  }
  if (net.isIPv4(cleaned)) {
    const parts = cleaned.split('.').map(Number);
    if (parts.length !== 4 || parts.some((p) => Number.isNaN(p))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true; // link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // multicast / reserved
    return false;
  }
  if (net.isIPv6(cleaned)) {
    if (
      cleaned === '::' ||
      cleaned === '::1' ||
      cleaned.startsWith('fc') ||
      cleaned.startsWith('fd') ||
      cleaned.startsWith('fe8') ||
      cleaned.startsWith('fe9') ||
      cleaned.startsWith('fea') ||
      cleaned.startsWith('feb') ||
      cleaned.startsWith('ff')
    ) {
      return true;
    }
    return false;
  }
  return true;
}

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata.google.internal',
  'metadata',
  '169.254.169.254',
]);

async function assertSafeExternalUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('URL invalide. Veuillez fournir un lien HTTP ou HTTPS complet.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Seuls les liens HTTP et HTTPS publics sont autorisés.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('Les identifiants intégrés dans une URL ne sont pas autorisés.');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    BLOCKED_HOSTNAMES.has(host) ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost')
  ) {
    throw new Error('Cette adresse réseau n’est pas autorisée pour le scraping externe.');
  }
  if (net.isIP(host) && isPrivateOrReservedIp(host)) {
    throw new Error('Les adresses IP privées ou internes sont bloquées.');
  }
  const resolved = await dns.lookup(host, { all: true });
  if (!resolved.length || resolved.some((entry) => isPrivateOrReservedIp(entry.address))) {
    throw new Error('Adresse distante refusée : seuls les sites publics Internet peuvent être analysés.');
  }
  return parsed;
}

async function safeFetchHtml(rawUrl: string): Promise<{ finalUrl: string; html: string; status: number }> {
  let currentUrl = rawUrl;
  const MAX_REDIRECTS = 3;
  const MAX_BYTES = 2 * 1024 * 1024;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const safeUrl = await assertSafeExternalUrl(currentUrl);
    const response = await fetch(safeUrl.toString(), {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(12000),
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'fr-FR,fr;q=0.9,en-US;q=0.8,en;q=0.7',
      },
    });

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) break;
      currentUrl = new URL(location, safeUrl).toString();
      continue;
    }

    if (!response.ok) {
      throw new Error(`Le site externe a répondu avec le code HTTP ${response.status}.`);
    }

    const contentLength = Number(response.headers.get('content-length') || '0');
    if (contentLength > MAX_BYTES) {
      throw new Error('La page distante dépasse la taille maximale autorisée (2 Mo).');
    }

    const buf = await response.arrayBuffer();
    if (buf.byteLength > MAX_BYTES) {
      throw new Error('Le contenu téléchargé dépasse 2 Mo.');
    }

    const html = new TextDecoder('utf-8', { fatal: false }).decode(buf);
    return { finalUrl: safeUrl.toString(), html, status: response.status };
  }

  throw new Error('Trop de redirections sur l’URL cible.');
}

// =========================================================================
// HTML / JSON-LD / OPENGRAPH / AI PRODUCT EXTRACTOR
// =========================================================================
function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&euro;/gi, '€')
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(Number(num)))
    .replace(/\s+/g, ' ')
    .trim();
}

function stripHtmlTags(html: string): string {
  return decodeHtmlEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
      .replace(/<iframe[\s\S]*?<\/iframe>/gi, ' ')
      .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|li|h1|h2|h3|h4|tr)>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
  );
}

function sanitizeImageUrl(raw: string, baseUrl: string): string {
  const cleaned = String(raw || '').trim();
  if (!cleaned || cleaned.startsWith('data:') || cleaned.startsWith('javascript:')) return '';
  try {
    const resolved = new URL(cleaned, baseUrl);
    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') return '';
    return resolved.toString();
  } catch {
    return '';
  }
}

function parsePriceNumber(val: unknown): number {
  if (typeof val === 'number' && Number.isFinite(val)) return Math.max(0, Number(val.toFixed(2)));
  const s = String(val || '').replace(/\s+/g, '').replace(/[€$£]/g, '');
  const match = s.match(/(\d+(?:[.,]\d{1,2})?)/);
  if (!match) return 0;
  const parsed = Number(match[1].replace(',', '.'));
  return Number.isFinite(parsed) && parsed >= 0 ? Number(parsed.toFixed(2)) : 0;
}

function extractMeta(html: string, keys: string[]): string {
  for (const key of keys) {
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re1 = new RegExp(`<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']+)["']`, 'i');
    const re2 = new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${escaped}["']`, 'i');
    const m = html.match(re1) || html.match(re2);
    if (m?.[1]) return decodeHtmlEntities(m[1]);
  }
  return '';
}

function collectJsonLdProducts(html: string): any[] {
  const found: any[] = [];
  const regex = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(html)) !== null) {
    const raw = (m[1] || '').trim();
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw);
      const stack = Array.isArray(parsed) ? [...parsed] : [parsed];
      while (stack.length > 0) {
        const node = stack.pop();
        if (!node || typeof node !== 'object') continue;
        if (Array.isArray(node['@graph'])) stack.push(...node['@graph']);
        const typeVal = node['@type'];
        const types = Array.isArray(typeVal) ? typeVal : [typeVal];
        if (types.some((t) => typeof t === 'string' && t.toLowerCase().includes('product'))) {
          found.push(node);
        }
      }
    } catch {
      // ignore malformed ld+json block
    }
  }
  return found;
}

interface ScrapedProductData {
  name: string;
  brandName: string;
  sku: string;
  ean13: string;
  shortDescription: string;
  description: string;
  priceTtc: number;
  taxRate: number;
  currency: string;
  availability: 'in_stock' | 'out_of_stock' | 'preorder' | 'unknown';
  stockQuantity: number;
  images: string[];
  variants: ExternalScrapeVariant[];
  specifications: Record<string, string>;
  extractionMethod: 'jsonld' | 'html_heuristics' | 'ai_enhanced' | 'manual_fallback';
}

function extractFromHtmlHeuristics(html: string, pageUrl: string, defaultTaxRate = 20): ScrapedProductData {
  const ldProducts = collectJsonLdProducts(html);
  const primaryLd = ldProducts[0] || null;

  let name = '';
  let brandName = '';
  let sku = '';
  let ean13 = '';
  let shortDescription = '';
  let description = '';
  let priceTtc = 0;
  let currency = 'EUR';
  let availability: 'in_stock' | 'out_of_stock' | 'preorder' | 'unknown' = 'unknown';
  let stockQuantity = 10;
  const imageSet = new Set<string>();
  const variants: ExternalScrapeVariant[] = [];
  const specifications: Record<string, string> = {};

  if (primaryLd) {
    if (typeof primaryLd.name === 'string') name = decodeHtmlEntities(primaryLd.name);
    if (typeof primaryLd.sku === 'string') sku = primaryLd.sku.trim();
    if (typeof primaryLd.gtin13 === 'string') ean13 = primaryLd.gtin13.replace(/\D/g, '').slice(0, 13);
    else if (typeof primaryLd.gtin === 'string') ean13 = primaryLd.gtin.replace(/\D/g, '').slice(0, 13);
    if (typeof primaryLd.brand === 'string') brandName = decodeHtmlEntities(primaryLd.brand);
    else if (primaryLd.brand?.name) brandName = decodeHtmlEntities(String(primaryLd.brand.name));
    if (typeof primaryLd.description === 'string') description = stripHtmlTags(primaryLd.description);

    const ldImages = Array.isArray(primaryLd.image)
      ? primaryLd.image
      : primaryLd.image
        ? [primaryLd.image]
        : [];
    for (const img of ldImages) {
      const urlStr = typeof img === 'string' ? img : img?.url || img?.contentUrl || '';
      const clean = sanitizeImageUrl(urlStr, pageUrl);
      if (clean) imageSet.add(clean);
    }

    const offersRaw = primaryLd.offers;
    const offersList = Array.isArray(offersRaw)
      ? offersRaw
      : offersRaw?.offers && Array.isArray(offersRaw.offers)
        ? offersRaw.offers
        : offersRaw
          ? [offersRaw]
          : [];

    for (const offer of offersList) {
      if (!offer || typeof offer !== 'object') continue;
      const p = parsePriceNumber(offer.price ?? offer.lowPrice);
      if (p > 0 && priceTtc === 0) priceTtc = p;
      if (offer.priceCurrency) currency = String(offer.priceCurrency).toUpperCase().slice(0, 5);
      const av = String(offer.availability || '').toLowerCase();
      if (av.includes('instock')) availability = 'in_stock';
      else if (av.includes('outofstock') || av.includes('soldout')) {
        availability = 'out_of_stock';
        stockQuantity = 0;
      } else if (av.includes('preorder')) availability = 'preorder';

      if (offersList.length > 1 && (offer.name || offer.sku || p > 0)) {
        variants.push({
          label: decodeHtmlEntities(String(offer.name || offer.sku || `Modèle ${variants.length + 1}`)),
          attributes: { Modèle: decodeHtmlEntities(String(offer.name || `Option ${variants.length + 1}`)) },
          priceTtc: p || priceTtc,
          stockQuantity: av.includes('outofstock') ? 0 : 10,
          availability: av.includes('outofstock') ? 'out_of_stock' : 'in_stock',
          sku: String(offer.sku || `${sku || 'EXT'}-V${variants.length + 1}`),
          ean13: String(offer.gtin13 || '').replace(/\D/g, '').slice(0, 13),
        });
      }
    }

    if (Array.isArray(primaryLd.hasVariant)) {
      for (const hv of primaryLd.hasVariant) {
        if (!hv || typeof hv !== 'object') continue;
        const attrs: Record<string, string> = {};
        if (hv.color) attrs['Couleur'] = decodeHtmlEntities(String(hv.color));
        if (hv.size) attrs['Taille'] = decodeHtmlEntities(String(hv.size));
        const label =
          decodeHtmlEntities(String(hv.name || '')) ||
          Object.values(attrs).join(' / ') ||
          `Déclinaison ${variants.length + 1}`;
        const vPrice = parsePriceNumber(hv.offers?.price ?? hv.price) || priceTtc;
        const vAv = String(hv.offers?.availability || '').toLowerCase();
        variants.push({
          label,
          attributes: Object.keys(attrs).length ? attrs : { Modèle: label },
          priceTtc: vPrice,
          stockQuantity: vAv.includes('outofstock') ? 0 : 10,
          availability: vAv.includes('outofstock') ? 'out_of_stock' : 'in_stock',
          sku: String(hv.sku || `${sku || 'EXT'}-V${variants.length + 1}`),
          ean13: String(hv.gtin13 || '').replace(/\D/g, '').slice(0, 13),
          imageUrl: sanitizeImageUrl(typeof hv.image === 'string' ? hv.image : hv.image?.url || '', pageUrl) || undefined,
        });
      }
    }
  }

  // OpenGraph / Meta / Title fallbacks
  if (!name) {
    name =
      extractMeta(html, ['og:title', 'twitter:title']) ||
      decodeHtmlEntities((html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1] || '').replace(/<[^>]+>/g, '')) ||
      decodeHtmlEntities(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '');
  }
  if (!brandName) {
    brandName = extractMeta(html, ['product:brand', 'og:site_name']);
  }
  const ogDesc = extractMeta(html, ['og:description', 'description', 'twitter:description']);
  if (!shortDescription && ogDesc) shortDescription = ogDesc.slice(0, 320);
  if (!description && ogDesc) description = ogDesc;
  if (!shortDescription && description) shortDescription = description.slice(0, 280);

  if (priceTtc === 0) {
    const metaPrice = extractMeta(html, ['product:price:amount', 'og:price:amount', 'twitter:data1']);
    priceTtc = parsePriceNumber(metaPrice);
  }
  if (priceTtc === 0) {
    const itempropPrice = html.match(/itemprop=["']price["'][^>]+content=["']([^"']+)["']/i)?.[1];
    if (itempropPrice) priceTtc = parsePriceNumber(itempropPrice);
  }
  if (priceTtc === 0) {
    const euroMatch = html.match(/(\d{1,4}[.,]\d{2})\s*(?:€|&euro;|EUR)/i);
    if (euroMatch) priceTtc = parsePriceNumber(euroMatch[1]);
  }

  // Availability heuristics from visible text
  if (availability === 'unknown') {
    const lowerText = stripHtmlTags(html).slice(0, 12000).toLowerCase();
    if (/rupture de stock|indisponible|épuisé|out of stock|sold out/.test(lowerText)) {
      availability = 'out_of_stock';
      stockQuantity = 0;
    } else if (/en stock|disponible|in stock|expédié sous/.test(lowerText)) {
      availability = 'in_stock';
      stockQuantity = 10;
    }
  }

  // Tax rate hint (TVA 20%, 10%, 5.5%)
  let taxRate = defaultTaxRate;
  const tvaMatch = html.match(/tva\s*(?:à|de|:)?\s*(20|10|5[.,]5|2[.,]1)\s*%/i);
  if (tvaMatch) {
    taxRate = Number(tvaMatch[1].replace(',', '.')) || defaultTaxRate;
  }

  // Images from OG + <img> tags
  const ogImg = sanitizeImageUrl(extractMeta(html, ['og:image', 'twitter:image']), pageUrl);
  if (ogImg) imageSet.add(ogImg);
  const imgRegex = /<img[^>]+(?:src|data-src|data-original)=["']([^"']+)["'][^>]*>/gi;
  let imgMatch: RegExpExecArray | null;
  while ((imgMatch = imgRegex.exec(html)) !== null && imageSet.size < 12) {
    const candidate = sanitizeImageUrl(imgMatch[1], pageUrl);
    if (
      candidate &&
      !/logo|icon|sprite|avatar|pixel|blank|placeholder|favicon|badge|payment/i.test(candidate) &&
      /\.(jpg|jpeg|png|webp|avif)(\?|$)/i.test(candidate)
    ) {
      imageSet.add(candidate);
    }
  }

  // Select options for simple color/size/model variants if none from JSON-LD
  if (variants.length === 0) {
    const selectRegex = /<select[^>]+(?:name|id|aria-label)=["']([^"']*(?:color|couleur|size|taille|model|modèle|variant|option)[^"']*)["'][^>]*>([\s\S]*?)<\/select>/gi;
    let sMatch: RegExpExecArray | null;
    while ((sMatch = selectRegex.exec(html)) !== null && variants.length < 15) {
      const rawAttr = sMatch[1].toLowerCase();
      const attrName = rawAttr.includes('color') || rawAttr.includes('couleur')
        ? 'Couleur'
        : rawAttr.includes('size') || rawAttr.includes('taille')
          ? 'Taille'
          : 'Modèle';
      const optRegex = /<option[^>]*>([\s\S]*?)<\/option>/gi;
      let oMatch: RegExpExecArray | null;
      while ((oMatch = optRegex.exec(sMatch[2])) !== null && variants.length < 15) {
        const optText = decodeHtmlEntities(oMatch[1].replace(/<[^>]+>/g, ''));
        if (!optText || /choisir|sélectionner|select|--/i.test(optText) || optText.length > 60) continue;
        variants.push({
          label: `${attrName}: ${optText}`,
          attributes: { [attrName]: optText },
          priceTtc,
          stockQuantity: availability === 'out_of_stock' ? 0 : 10,
          availability: availability === 'out_of_stock' ? 'out_of_stock' : 'in_stock',
          sku: `${sku || 'EXT'}-V${variants.length + 1}`,
          ean13: '',
        });
      }
    }
  }

  return {
    name: name.slice(0, 220),
    brandName: brandName.slice(0, 120),
    sku: sku.slice(0, 80),
    ean13,
    shortDescription: shortDescription.slice(0, 500),
    description: description.slice(0, 5000),
    priceTtc,
    taxRate,
    currency,
    availability,
    stockQuantity,
    images: Array.from(imageSet).slice(0, 12),
    variants,
    specifications,
    extractionMethod: primaryLd ? 'jsonld' : 'html_heuristics',
  };
}

async function enrichWithGeminiIfHelpful(
  extracted: ScrapedProductData,
  html: string,
  pageUrl: string,
  employeeEmail: string
): Promise<ScrapedProductData> {
  if (!process.env.GEMINI_API_KEY) return extracted;
  // Use Gemini when key fields are incomplete or user explicitly asked for AI enrichment
  const textSnippet = stripHtmlTags(html).slice(0, 9000);
  if (textSnippet.length < 80) return extracted;

  try {
    const ai = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    const model = 'gemini-4-hydrogen';
    const response = await ai.models.generateContent({
      model,
      contents: `Analyse cet extrait de page produit e-commerce (${pageUrl}) et extrais les informations produit en français.
Données déjà détectées : ${JSON.stringify({
        name: extracted.name,
        priceTtc: extracted.priceTtc,
        brandName: extracted.brandName,
        availability: extracted.availability,
        variantsCount: extracted.variants.length,
      })}

Extrait texte de la page :
${textSnippet}`,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            name: { type: Type.STRING },
            brandName: { type: Type.STRING },
            sku: { type: Type.STRING },
            ean13: { type: Type.STRING },
            shortDescription: { type: Type.STRING },
            description: { type: Type.STRING },
            priceTtc: { type: Type.NUMBER },
            taxRate: { type: Type.NUMBER },
            availability: { type: Type.STRING },
            stockQuantity: { type: Type.NUMBER },
            variants: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  label: { type: Type.STRING },
                  attributeName: { type: Type.STRING },
                  attributeValue: { type: Type.STRING },
                  priceTtc: { type: Type.NUMBER },
                },
              },
            },
          },
        },
      },
    });
    await recordAiUsage('external_product_scrape', model, response, employeeEmail);
    const parsed = JSON.parse(response.text || '{}');
    const mergedVariants: ExternalScrapeVariant[] =
      extracted.variants.length > 0
        ? extracted.variants
        : Array.isArray(parsed.variants)
          ? parsed.variants.slice(0, 15).map((v: any, idx: number) => ({
              label: String(v.label || `${v.attributeName || 'Modèle'}: ${v.attributeValue || idx + 1}`).slice(0, 120),
              attributes: {
                [String(v.attributeName || 'Modèle').slice(0, 40)]: String(v.attributeValue || v.label || `Opt ${idx + 1}`).slice(0, 60),
              },
              priceTtc: parsePriceNumber(v.priceTtc) || extracted.priceTtc || parsePriceNumber(parsed.priceTtc),
              stockQuantity: 10,
              availability: 'in_stock' as const,
              sku: `${extracted.sku || parsed.sku || 'EXT'}-V${idx + 1}`,
              ean13: '',
            }))
          : [];

    const avRaw = String(parsed.availability || '').toLowerCase();
    const resolvedAv =
      extracted.availability !== 'unknown'
        ? extracted.availability
        : avRaw.includes('out') || avRaw.includes('rupture')
          ? 'out_of_stock'
          : avRaw.includes('in') || avRaw.includes('stock')
            ? 'in_stock'
            : 'unknown';

    return {
      ...extracted,
      name: extracted.name || String(parsed.name || '').slice(0, 220),
      brandName: extracted.brandName || String(parsed.brandName || '').slice(0, 120),
      sku: extracted.sku || String(parsed.sku || '').slice(0, 80),
      ean13: extracted.ean13 || String(parsed.ean13 || '').replace(/\D/g, '').slice(0, 13),
      shortDescription:
        (parsed.shortDescription && String(parsed.shortDescription).length > 20
          ? String(parsed.shortDescription)
          : extracted.shortDescription
        ).slice(0, 500),
      description:
        (parsed.description && String(parsed.description).length > extracted.description.length
          ? String(parsed.description)
          : extracted.description
        ).slice(0, 5000),
      priceTtc: extracted.priceTtc > 0 ? extracted.priceTtc : parsePriceNumber(parsed.priceTtc),
      taxRate: parsed.taxRate && Number(parsed.taxRate) > 0 && Number(parsed.taxRate) <= 30 ? Number(parsed.taxRate) : extracted.taxRate,
      availability: resolvedAv,
      stockQuantity:
        resolvedAv === 'out_of_stock'
          ? 0
          : extracted.stockQuantity || Math.max(1, Math.round(Number(parsed.stockQuantity) || 10)),
      variants: mergedVariants,
      extractionMethod: 'ai_enhanced',
    };
  } catch (err) {
    console.warn('[External scraper] Gemini enrichment skipped:', err);
    return extracted;
  }
}

function slugify(str: string): string {
  return (str || 'produit-externe')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

async function ensureSiteRecord(domain: string, baseUrl: string, customName?: string) {
  const cleanDomain = normalizeDomain(domain);
  const existing = await db.select().from(externalScrapeSites).where(eq(externalScrapeSites.domain, cleanDomain)).limit(1);
  if (existing[0]) return existing[0];
  const inferredName =
    (customName || '').trim() ||
    cleanDomain
      .split('.')[0]
      .replace(/[-_]+/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase());
  const [created] = await db
    .insert(externalScrapeSites)
    .values({
      name: inferredName || cleanDomain,
      domain: cleanDomain,
      baseUrl: baseUrl || `https://${cleanDomain}`,
      syncEnabled: true,
      priceSyncFrequency: '24h',
      availabilitySyncFrequency: '6h',
      stockQtySyncFrequency: '12h',
      autoUpdateProductPrice: true,
      autoDisableOutOfStock: true,
      defaultTaxRate: 20,
      defaultShippingCostHt: 0,
      currency: 'EUR',
    })
    .returning();
  return created;
}

// =========================================================================
// ROUTER FACTORY
// =========================================================================
export function createExternalScraperAdminRouter(
  enforcePermission: EnforcePermFn,
  logEmployeeAction: LogEmpFn
) {
  const router = Router();

  const frequencyEnum = z.enum(['1h', '3h', '6h', '12h', '24h', 'weekly', 'manual']);

  // -----------------------------------------------------------------------
  // 1. SCRAPE EXTERNAL PRODUCT URL -> CREATE DRAFT IN OUTILS ADMIN
  // -----------------------------------------------------------------------
  router.post('/external-scraper/scrape', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    const schema = z.object({
      url: z.string().min(5),
      siteName: z.string().optional().default(''),
      pastedHtml: z.string().max(1_500_000).optional().default(''),
      useAiEnrichment: z.boolean().optional().default(true),
      categoryId: z.number().nullable().optional(),
      shippingCostHt: z.number().min(0).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Veuillez renseigner une URL produit valide.' });
    }

    const { url, siteName, pastedHtml, useAiEnrichment } = parsed.data;
    let warning = '';
    let finalUrl = url.trim();
    let domain = '';

    try {
      const safeParsedUrl = await assertSafeExternalUrl(finalUrl);
      finalUrl = safeParsedUrl.toString();
      domain = normalizeDomain(safeParsedUrl.hostname);
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'URL externe non autorisée.' });
    }

    const site = await ensureSiteRecord(domain, `https://${domain}`, siteName);
    let html = pastedHtml || '';
    if (!html) {
      try {
        const fetched = await safeFetchHtml(finalUrl);
        finalUrl = fetched.finalUrl;
        html = fetched.html;
      } catch (err: any) {
        warning = `${err?.message || 'Accès direct bloqué par le site externe.'} Brouillon pré-créé pour édition manuelle ou collage HTML.`;
      }
    }

    let extracted: ScrapedProductData;
    if (html) {
      extracted = extractFromHtmlHeuristics(html, finalUrl, site.defaultTaxRate || 20);
      if (useAiEnrichment && (!extracted.name || extracted.priceTtc === 0 || !extracted.description || extracted.variants.length === 0)) {
        extracted = await enrichWithGeminiIfHelpful(
          extracted,
          html,
          finalUrl,
          req.employee?.email || 'admin'
        );
      }
    } else {
      const pathSlug = decodeURIComponent(new URL(finalUrl).pathname.split('/').filter(Boolean).pop() || '')
        .replace(/\.html?$/i, '')
        .replace(/[-_]+/g, ' ')
        .trim();
      extracted = {
        name: pathSlug ? pathSlug.charAt(0).toUpperCase() + pathSlug.slice(1) : `Produit importé (${domain})`,
        brandName: site.name,
        sku: `EXT-${Date.now().toString().slice(-6)}`,
        ean13: '',
        shortDescription: '',
        description: '',
        priceTtc: 0,
        taxRate: site.defaultTaxRate || 20,
        currency: site.currency || 'EUR',
        availability: 'unknown',
        stockQuantity: 10,
        images: [],
        variants: [],
        specifications: {},
        extractionMethod: 'manual_fallback',
      };
    }

    const taxRate = extracted.taxRate || site.defaultTaxRate || 20;
    const priceTtcScraped = Number((extracted.priceTtc || 0).toFixed(2));
    const priceHtScraped = Number((priceTtcScraped / (1 + taxRate / 100)).toFixed(2));
    const shippingCostHt = parsed.data.shippingCostHt ?? site.defaultShippingCostHt ?? 0;

    // Match best margin rule for external site
    const allRules = await db.select().from(marginRules).orderBy(asc(marginRules.priority));
    const { rule: matchedRule } = findBestMarginRule(allRules, {
      sourceType: 'external_site',
      purchasePriceHt: priceHtScraped,
      supplierShippingCostHt: shippingCostHt,
      externalSiteDomain: domain,
      categoryId: parsed.data.categoryId ?? null,
      inStock: extracted.availability !== 'out_of_stock',
      stockQty: extracted.stockQuantity,
      hasVariants: extracted.variants.length > 0,
      isPack: false,
      productName: extracted.name,
      sku: extracted.sku,
    });

    const fallbackSiteRule = site.defaultMarginRuleId
      ? allRules.find((r) => r.id === site.defaultMarginRuleId) || null
      : null;
    const activeRule = matchedRule || fallbackSiteRule;

    const pricing = activeRule
      ? calculateWithMarginRule(activeRule, {
          purchasePriceHt: priceHtScraped,
          supplierShippingCostHt: shippingCostHt,
          taxRate,
        })
      : calculateProductPricing({
          purchasePriceHt: priceHtScraped,
          supplierShippingCostHt: shippingCostHt,
          taxRate,
          calcType: 'percentage',
          ruleValue: 35,
          includeSupplierShipping: true,
          freeShippingByAddingCost: false,
          roundingRule: '0.90',
        });

    const autoSku =
      extracted.sku ||
      `EXT-${domain.slice(0, 4).toUpperCase().replace(/[^A-Z0-9]/g, 'X')}-${Date.now().toString().slice(-5)}`;

    const [draft] = await db
      .insert(externalScrapeDrafts)
      .values({
        siteId: site.id,
        siteName: site.name,
        siteDomain: domain,
        sourceUrl: finalUrl,
        status: 'draft',
        sku: autoSku,
        ean13: extracted.ean13,
        name: extracted.name || `Produit ${domain}`,
        brandName: extracted.brandName,
        shortDescription: extracted.shortDescription,
        description: extracted.description,
        priceTtcScraped,
        priceHtScraped,
        taxRate,
        currency: extracted.currency || 'EUR',
        shippingCostHt,
        availability: extracted.availability,
        stockQuantity: extracted.stockQuantity,
        categoryId: parsed.data.categoryId ?? null,
        marginRuleId: activeRule?.id ?? null,
        salePriceHt: pricing.salePriceHt,
        salePriceTtc: pricing.salePriceTtc,
        marginAmount: pricing.marginAmount,
        marginPercent: pricing.marginPercent,
        images: extracted.images,
        variants: extracted.variants,
        specifications: extracted.specifications,
        rawMeta: {
          extractionMethod: extracted.extractionMethod,
          matchedRuleName: activeRule?.name || 'Marge par défaut (+35%)',
          warning,
        },
        syncEnabled: true,
        lastScrapedAt: new Date(),
        createdBy: req.employee?.name || req.employee?.email || 'Admin',
      })
      .returning();

    await db.insert(externalScrapeLogs).values({
      siteId: site.id,
      siteDomain: domain,
      draftId: draft.id,
      action: 'scrape',
      status: warning ? 'warning' : 'success',
      message: warning || `Produit scrapé (${extracted.extractionMethod}) : ${draft.name} — ${priceTtcScraped}€ TTC`,
      changes: {
        imagesCount: extracted.images.length,
        variantsCount: extracted.variants.length,
        priceTtcScraped,
        salePriceTtc: pricing.salePriceTtc,
        appliedRule: activeRule?.name || null,
      },
    });

    await logEmployeeAction(req, 'create', 'external_scrape', `Scraping externe (${domain}) : ${draft.name}`);
    res.status(201).json({ draft, site, appliedRule: activeRule, warning });
  });

  // -----------------------------------------------------------------------
  // 2. DRAFTS CRUD & PUBLISH TO CATALOGUE
  // -----------------------------------------------------------------------
  router.put('/external-scraper/drafts/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID brouillon invalide.' });

    const variantSchema = z.object({
      label: z.string().default(''),
      attributes: z.record(z.string(), z.string()).default({}),
      priceTtc: z.number().min(0).default(0),
      stockQuantity: z.number().int().min(0).default(0),
      availability: z.enum(['in_stock', 'out_of_stock', 'preorder', 'unknown']).default('in_stock'),
      sku: z.string().default(''),
      ean13: z.string().default(''),
      imageUrl: z.string().optional(),
    });

    const schema = z.object({
      name: z.string().min(1).optional(),
      sku: z.string().optional(),
      ean13: z.string().optional(),
      brandName: z.string().optional(),
      shortDescription: z.string().optional(),
      description: z.string().optional(),
      priceTtcScraped: z.number().min(0).optional(),
      priceHtScraped: z.number().min(0).optional(),
      taxRate: z.number().min(0).max(50).optional(),
      shippingCostHt: z.number().min(0).optional(),
      availability: z.enum(['in_stock', 'out_of_stock', 'preorder', 'unknown']).optional(),
      stockQuantity: z.number().int().min(0).optional(),
      categoryId: z.number().nullable().optional(),
      subCategoryId: z.number().nullable().optional(),
      brandId: z.number().nullable().optional(),
      marginRuleId: z.number().nullable().optional(),
      salePriceHt: z.number().min(0).optional(),
      salePriceTtc: z.number().min(0).optional(),
      images: z.array(z.string()).optional(),
      variants: z.array(variantSchema).optional(),
      syncEnabled: z.boolean().optional(),
      status: z.enum(['draft', 'published', 'archived']).optional(),
      recalculatePricing: z.boolean().optional(),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Données brouillon invalides.' });

    const [existing] = await db.select().from(externalScrapeDrafts).where(eq(externalScrapeDrafts.id, id)).limit(1);
    if (!existing) return res.status(404).json({ error: 'Brouillon introuvable.' });

    const d = parsed.data;
    const taxRate = d.taxRate ?? existing.taxRate;
    const priceTtcScraped = d.priceTtcScraped ?? existing.priceTtcScraped;
    const priceHtScraped =
      d.priceHtScraped !== undefined
        ? d.priceHtScraped
        : Number((priceTtcScraped / (1 + taxRate / 100)).toFixed(2));
    const shippingCostHt = d.shippingCostHt ?? existing.shippingCostHt;

    let salePriceHt = d.salePriceHt ?? existing.salePriceHt;
    let salePriceTtc = d.salePriceTtc ?? existing.salePriceTtc;
    let marginAmount = existing.marginAmount;
    let marginPercent = existing.marginPercent;
    let marginRuleId = d.marginRuleId !== undefined ? d.marginRuleId : existing.marginRuleId;

    if (d.recalculatePricing || d.marginRuleId !== undefined || d.priceTtcScraped !== undefined || d.shippingCostHt !== undefined) {
      const allRules = await db.select().from(marginRules).orderBy(asc(marginRules.priority));
      let selectedRule = marginRuleId ? allRules.find((r) => r.id === marginRuleId) || null : null;
      if (!selectedRule) {
        const best = findBestMarginRule(allRules, {
          sourceType: 'external_site',
          purchasePriceHt: priceHtScraped,
          supplierShippingCostHt: shippingCostHt,
          externalSiteDomain: existing.siteDomain,
          categoryId: d.categoryId !== undefined ? d.categoryId : existing.categoryId,
          brandId: d.brandId !== undefined ? d.brandId : existing.brandId,
          inStock: (d.availability ?? existing.availability) !== 'out_of_stock',
          stockQty: d.stockQuantity ?? existing.stockQuantity,
          hasVariants: (d.variants ?? existing.variants).length > 0,
          productName: d.name ?? existing.name,
          sku: d.sku ?? existing.sku,
        });
        selectedRule = best.rule;
        marginRuleId = selectedRule?.id ?? null;
      }
      const p = selectedRule
        ? calculateWithMarginRule(selectedRule, {
            purchasePriceHt: priceHtScraped,
            supplierShippingCostHt: shippingCostHt,
            taxRate,
          })
        : calculateProductPricing({
            purchasePriceHt: priceHtScraped,
            supplierShippingCostHt: shippingCostHt,
            taxRate,
            calcType: 'percentage',
            ruleValue: 35,
            includeSupplierShipping: true,
            freeShippingByAddingCost: false,
            roundingRule: '0.90',
          });
      salePriceHt = p.salePriceHt;
      salePriceTtc = p.salePriceTtc;
      marginAmount = p.marginAmount;
      marginPercent = p.marginPercent;
    }

    const [updated] = await db
      .update(externalScrapeDrafts)
      .set({
        name: d.name ?? existing.name,
        sku: d.sku ?? existing.sku,
        ean13: d.ean13 ?? existing.ean13,
        brandName: d.brandName ?? existing.brandName,
        shortDescription: d.shortDescription ?? existing.shortDescription,
        description: d.description ?? existing.description,
        priceTtcScraped,
        priceHtScraped,
        taxRate,
        shippingCostHt,
        availability: d.availability ?? existing.availability,
        stockQuantity: d.stockQuantity ?? existing.stockQuantity,
        categoryId: d.categoryId !== undefined ? d.categoryId : existing.categoryId,
        subCategoryId: d.subCategoryId !== undefined ? d.subCategoryId : existing.subCategoryId,
        brandId: d.brandId !== undefined ? d.brandId : existing.brandId,
        marginRuleId,
        salePriceHt,
        salePriceTtc,
        marginAmount,
        marginPercent,
        images: d.images ?? existing.images,
        variants: d.variants ?? existing.variants,
        syncEnabled: d.syncEnabled ?? existing.syncEnabled,
        status: d.status ?? existing.status,
        updatedAt: new Date(),
      })
      .where(eq(externalScrapeDrafts.id, id))
      .returning();

    res.json(updated);
  });

  router.delete('/external-scraper/drafts/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'delete')) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID invalide.' });
    await db.delete(externalScrapeDrafts).where(eq(externalScrapeDrafts.id, id));
    await logEmployeeAction(req, 'delete', 'external_scrape_draft', `Brouillon scraping #${id} supprimé`);
    res.json({ deleted: true });
  });

  router.post('/external-scraper/drafts/:id/publish', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID brouillon invalide.' });

    const [draft] = await db.select().from(externalScrapeDrafts).where(eq(externalScrapeDrafts.id, id)).limit(1);
    if (!draft) return res.status(404).json({ error: 'Brouillon scraping introuvable.' });

    try {
      const [defaultTax] = await db.select().from(taxRules).orderBy(asc(taxRules.id)).limit(1);
      const allTax = await db.select().from(taxRules);
      const matchedTax = allTax.find((t) => Math.abs(t.rate - draft.taxRate) < 0.2) || defaultTax || null;

      let brandId = draft.brandId;
      if (!brandId && draft.brandName.trim()) {
        const allBrands = await db.select().from(brands);
        const foundBrand = allBrands.find(
          (b) => b.name.toLowerCase() === draft.brandName.trim().toLowerCase()
        );
        if (foundBrand) {
          brandId = foundBrand.id;
        } else {
          const [createdBrand] = await db
            .insert(brands)
            .values({
              name: draft.brandName.trim(),
              slug: `${slugify(draft.brandName)}-${Date.now().toString().slice(-3)}`,
              isActive: true,
            })
            .returning();
          brandId = createdBrand.id;
        }
      }

      const [existingProds, existingVars] = await Promise.all([
        db.select({
          sku: products.sku,
          ean13: products.ean13,
          manufacturerCode: products.manufacturerCode,
          supplierSku: products.supplierSku,
          supplierEan13: products.supplierEan13,
          supplierMpn: products.supplierMpn,
          externalProductId: products.externalProductId,
        }).from(products),
        db.select({
          sku: productVariants.sku,
          ean13: productVariants.ean13,
          manufacturerCode: productVariants.manufacturerCode,
          supplierSku: productVariants.supplierSku,
          supplierEan13: productVariants.supplierEan13,
          supplierMpn: productVariants.supplierMpn,
        }).from(productVariants),
      ]);
      const catalogSkus = new Set(
        [
          ...existingProds.map((p) => (p.sku || '').trim().toUpperCase()),
          ...existingProds.map((p) => (p.supplierSku || '').trim().toUpperCase()),
          ...existingProds.map((p) => (p.externalProductId || '').trim().toUpperCase()),
          ...existingVars.map((v) => (v.sku || '').trim().toUpperCase()),
          ...existingVars.map((v) => (v.supplierSku || '').trim().toUpperCase()),
        ].filter(Boolean)
      );
      const catalogEans = new Set(
        [
          ...existingProds.map((p) => (p.ean13 || '').trim().toUpperCase()),
          ...existingProds.map((p) => (p.supplierEan13 || '').trim().toUpperCase()),
          ...existingVars.map((v) => (v.ean13 || '').trim().toUpperCase()),
          ...existingVars.map((v) => (v.supplierEan13 || '').trim().toUpperCase()),
        ].filter(Boolean)
      );
      const catalogMpns = new Set(
        [
          ...existingProds.map((p) => (p.manufacturerCode || '').trim().toUpperCase()),
          ...existingProds.map((p) => (p.supplierMpn || '').trim().toUpperCase()),
          ...existingVars.map((v) => (v.manufacturerCode || '').trim().toUpperCase()),
          ...existingVars.map((v) => (v.supplierMpn || '').trim().toUpperCase()),
        ].filter(Boolean)
      );
      const draftMainSku = (draft.sku || '').trim().toUpperCase();
      const draftMainEan = (draft.ean13 || '').trim().toUpperCase();
      const draftMainSupMpn = String((req.body?.supplierMpn ?? (draft as any).mpn ?? '')).trim().toUpperCase();
      const draftVariantsList = Array.isArray(draft.variants) ? (draft.variants as ExternalScrapeVariant[]) : [];
      const hasDupScraped =
        (draftMainSku && catalogSkus.has(draftMainSku)) ||
        draftVariantsList.some((v) => v.sku && catalogSkus.has(String(v.sku).trim().toUpperCase()));
      const hasDupEan =
        (draftMainEan && catalogEans.has(draftMainEan)) ||
        draftVariantsList.some((v) => v.ean13 && catalogEans.has(String(v.ean13).trim().toUpperCase()));
      const hasDupMpn =
        (draftMainSupMpn && catalogMpns.has(draftMainSupMpn)) ||
        draftVariantsList.some((v) => (v as any).mpn && catalogMpns.has(String((v as any).mpn).trim().toUpperCase()));
      if (hasDupScraped || hasDupEan || hasDupMpn) {
        return res.status(409).json({
          error: hasDupScraped
            ? 'Import bloqué : Doublon SKU déjà présent dans le catalogue'
            : hasDupEan
            ? 'Import bloqué : Doublon EAN-13 déjà présent dans le catalogue'
            : 'Import bloqué : Doublon MPN déjà présent dans le catalogue',
        });
      }

      const uniqueSku = (draft.sku || '').trim() || `EXT-${draft.id}-${Date.now().toString().slice(-4)}`;
      const resolvedEan = await resolveAutoEanForProduct({
        providedEan: draft.ean13,
        supplierId: null,
        isVariant: false,
      });
      const autoGenerateMpn = Boolean(req.body?.autoGenerateMpn);

      const [allCats, compRows] = await Promise.all([
        db.select({ id: categories.id, parentId: categories.parentId }).from(categories),
        db.select({ productRequiredFieldsConfig: companySettings.productRequiredFieldsConfig }).from(companySettings).limit(1),
      ]);
      const resolvedCats = resolveProductCategoryClassification(
        {
          categoryId: draft.categoryId,
          subCategoryId: draft.subCategoryId,
        },
        allCats
      );

      const reqCheck = validateProductRequiredFields(
        {
          sku: uniqueSku,
          ean13: resolvedEan.ean13,
          name: draft.name,
          shortDescription: draft.shortDescription,
          description: draft.description,
          categoryId: resolvedCats.categoryId,
          subCategoryId: resolvedCats.subCategoryId,
          categoryIds: resolvedCats.categoryIds,
          defaultCategoryId: resolvedCats.defaultCategoryId,
          brandId,
          taxRuleId: matchedTax?.id ?? null,
          purchasePriceHt: draft.priceHtScraped,
          salePriceHt: draft.salePriceHt,
          salePriceTtc: draft.salePriceTtc,
          weightKg: 0.3,
          selectedCarrierIds: [],
          internalStock: 0,
          images: (draft.images || []).map((url) => ({ url })),
          variants: draft.variants || [],
        },
        compRows[0]?.productRequiredFieldsConfig,
        'import'
      );
      if (!reqCheck.valid) {
        return res.status(400).json({ error: reqCheck.message, missingFields: reqCheck.missing });
      }

      const resolvedMpn = await resolveAutoMpnForProduct({
        providedMpn: '',
        source: 'import',
        sku: uniqueSku,
        brandId,
        categoryId: resolvedCats.categoryId,
        forceGenerate: autoGenerateMpn,
      });
      const isAvailable = draft.availability !== 'out_of_stock' && draft.stockQuantity > 0;
      const [createdProduct] = await db
        .insert(products)
        .values({
          sku: uniqueSku,
          ean13: resolvedEan.ean13,
          manufacturerCode: resolvedMpn,
          supplierSku: (draft.sku || '').trim(),
          supplierEan13: (draft.ean13 || '').trim(),
          supplierMpn: String(req.body?.supplierMpn ?? (draft as any).mpn ?? '').trim(),
          name: draft.name,
          slug: `${slugify(draft.name)}-${Date.now().toString().slice(-4)}`,
          shortDescription: draft.shortDescription,
          description: draft.description,
          metaTitle: draft.name.slice(0, 60),
          metaDescription: (draft.shortDescription || draft.description || draft.name).slice(0, 155),
          categoryId: resolvedCats.categoryId,
          subCategoryId: resolvedCats.subCategoryId,
          categoryIds: resolvedCats.categoryIds,
          defaultCategoryId: resolvedCats.defaultCategoryId,
          brandId,
          taxRuleId: matchedTax?.id ?? null,
          marginRuleId: draft.marginRuleId,
          purchasePriceHt: draft.priceHtScraped,
          supplierShippingCostHt: draft.shippingCostHt,
          includeShippingInPrice: true,
          salePriceHt: draft.salePriceHt,
          salePriceTtc: draft.salePriceTtc,
          marginAmount: draft.marginAmount,
          marginPercent: draft.marginPercent,
          internalStock: 0,
          virtualStock: Math.max(0, draft.stockQuantity),
          bufferStock: 0,
          stockActivationMode: 'virtual_only',
          isDraft: false,
          isActive: isAvailable,
          sourceModule: `external_scrape:${draft.siteDomain}`,
          externalProductId: draft.sourceUrl,
          translations: {},
        })
        .returning();

      if (draft.images.length > 0) {
        await db.insert(productImages).values(
          draft.images.slice(0, 12).map((url, idx) => ({
            productId: createdProduct.id,
            url,
            metaTitle: draft.name,
            altText: `${draft.name} - vue ${idx + 1}`,
            legend: draft.name,
            isCover: idx === 0,
            position: idx,
          }))
        );
      }

      if (draft.variants.length > 0) {
        const allRules = await db.select().from(marginRules).orderBy(asc(marginRules.priority));
        const activeRule = draft.marginRuleId ? allRules.find((r) => r.id === draft.marginRuleId) || null : null;
        const preparedVariants = [];
        for (let idx = 0; idx < draft.variants.length; idx++) {
          const v = draft.variants[idx];
          const vPurchaseHt = Number(((v.priceTtc || draft.priceTtcScraped) / (1 + draft.taxRate / 100)).toFixed(2));
          const vPricing = activeRule
            ? calculateWithMarginRule(activeRule, {
                purchasePriceHt: vPurchaseHt,
                supplierShippingCostHt: draft.shippingCostHt,
                taxRate: draft.taxRate,
              })
            : {
                salePriceHt: draft.salePriceHt,
                salePriceTtc: draft.salePriceTtc,
              };
          const vEan = await resolveAutoEanForProduct({
            providedEan: v.ean13 || '',
            supplierId: null,
            productId: createdProduct.id,
            isVariant: true,
          });
          const vMpn = await resolveAutoMpnForProduct({
            providedMpn: '',
            source: 'variant',
            sku: `${uniqueSku}-V${idx + 1}`,
            brandId,
            categoryId: resolvedCats.categoryId,
            forceGenerate: autoGenerateMpn,
          });
          preparedVariants.push({
            productId: createdProduct.id,
            sku: `${uniqueSku}-V${idx + 1}`,
            ean13: vEan.ean13,
            manufacturerCode: vMpn,
            supplierSku: (v.sku || '').trim(),
            supplierEan13: (v.ean13 || '').trim(),
            supplierMpn: String((v as any).mpn || '').trim(),
            label: v.label || `Option ${idx + 1}`,
            attributes: v.attributes || {},
            purchasePriceHt: vPurchaseHt,
            supplierShippingCostHt: draft.shippingCostHt,
            salePriceHt: vPricing.salePriceHt,
            salePriceTtc: vPricing.salePriceTtc,
            internalStock: 0,
            virtualStock: Math.max(0, v.stockQuantity ?? 10),
            bufferStock: 0,
            stockActivationMode: 'virtual_only',
            weightKg: 0.5,
            isDefault: idx === 0,
            isActive: v.availability !== 'out_of_stock',
          });
        }
        await db.insert(productVariants).values(preparedVariants);
      }

      const [updatedDraft] = await db
        .update(externalScrapeDrafts)
        .set({
          status: 'published',
          publishedProductId: createdProduct.id,
          updatedAt: new Date(),
        })
        .where(eq(externalScrapeDrafts.id, draft.id))
        .returning();

      await db.insert(externalScrapeLogs).values({
        siteId: draft.siteId,
        siteDomain: draft.siteDomain,
        draftId: draft.id,
        productId: createdProduct.id,
        action: 'publish',
        status: 'success',
        message: `Produit publié au catalogue : ${createdProduct.name} (#${createdProduct.id})`,
        changes: { productId: createdProduct.id, salePriceTtc: createdProduct.salePriceTtc },
      });

      await logEmployeeAction(req, 'publish', 'external_scrape', `Produit scraping publié au catalogue : ${createdProduct.name}`);
      res.status(201).json({ product: createdProduct, draft: updatedDraft });
    } catch (err: any) {
      console.error('Publish external scrape draft error:', err);
      res.status(500).json({ error: err?.message || 'Erreur lors de la publication au catalogue.' });
    }
  });

  // -----------------------------------------------------------------------
  // 3. EXTERNAL SITES & UPDATE FREQUENCIES CRUD
  // -----------------------------------------------------------------------
  const siteSchema = z.object({
    name: z.string().min(1),
    domain: z.string().min(3),
    baseUrl: z.string().default(''),
    syncEnabled: z.boolean().default(true),
    priceSyncFrequency: frequencyEnum.default('24h'),
    availabilitySyncFrequency: frequencyEnum.default('6h'),
    stockQtySyncFrequency: frequencyEnum.default('12h'),
    autoUpdateProductPrice: z.boolean().default(true),
    autoDisableOutOfStock: z.boolean().default(true),
    defaultTaxRate: z.number().min(0).max(50).default(20),
    defaultShippingCostHt: z.number().min(0).default(0),
    defaultMarginRuleId: z.number().nullable().optional(),
    currency: z.string().default('EUR'),
    notes: z.string().default(''),
    isActive: z.boolean().default(true),
  });

  router.post('/external-scraper/sites', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    const parsed = siteSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Paramètres du site externe invalides.' });
    const cleanDomain = normalizeDomain(parsed.data.domain);
    if (!cleanDomain) return res.status(400).json({ error: 'Nom de domaine invalide.' });
    try {
      const [row] = await db
        .insert(externalScrapeSites)
        .values({
          ...parsed.data,
          domain: cleanDomain,
          baseUrl: parsed.data.baseUrl || `https://${cleanDomain}`,
          defaultMarginRuleId: parsed.data.defaultMarginRuleId ?? null,
        })
        .returning();
      await logEmployeeAction(req, 'create', 'external_scrape_site', `Site externe ajouté : ${row.name} (${row.domain})`);
      res.status(201).json(row);
    } catch (err: any) {
      res.status(400).json({ error: 'Ce domaine existe déjà ou est invalide.' });
    }
  });

  router.put('/external-scraper/sites/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID invalide.' });
    const parsed = siteSchema.partial().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Paramètres invalides.' });

    const updates: Record<string, any> = { ...parsed.data, updatedAt: new Date() };
    if (updates.domain) updates.domain = normalizeDomain(updates.domain);

    const [row] = await db
      .update(externalScrapeSites)
      .set(updates)
      .where(eq(externalScrapeSites.id, id))
      .returning();
    if (!row) return res.status(404).json({ error: 'Site introuvable.' });
    await logEmployeeAction(req, 'update', 'external_scrape_site', `Site externe mis à jour : ${row.name} (${row.domain})`);
    res.json(row);
  });

  router.delete('/external-scraper/sites/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'delete')) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID invalide.' });
    await db.delete(externalScrapeSites).where(eq(externalScrapeSites.id, id));
    res.json({ deleted: true });
  });

  // -----------------------------------------------------------------------
  // 4. SYNC / MONITOR PRICES, AVAILABILITY & STOCK QUANTITIES
  // -----------------------------------------------------------------------
  async function syncSingleDraft(draft: typeof externalScrapeDrafts.$inferSelect, site: typeof externalScrapeSites.$inferSelect | null) {
    const allRules = await db.select().from(marginRules).orderBy(asc(marginRules.priority));
    const fetched = await safeFetchHtml(draft.sourceUrl);
    const extracted = extractFromHtmlHeuristics(fetched.html, fetched.finalUrl, draft.taxRate || site?.defaultTaxRate || 20);

    const newPriceTtc = extracted.priceTtc > 0 ? extracted.priceTtc : draft.priceTtcScraped;
    const taxRate = draft.taxRate || 20;
    const newPriceHt = Number((newPriceTtc / (1 + taxRate / 100)).toFixed(2));
    const newAvailability = extracted.availability !== 'unknown' ? extracted.availability : draft.availability;
    const newStockQty = newAvailability === 'out_of_stock' ? 0 : extracted.stockQuantity || draft.stockQuantity;
    const priceChanged = Math.abs(newPriceTtc - draft.priceTtcScraped) >= 0.01;

    const { rule: bestRule } = findBestMarginRule(allRules, {
      sourceType: 'external_site',
      purchasePriceHt: newPriceHt,
      supplierShippingCostHt: draft.shippingCostHt,
      externalSiteDomain: draft.siteDomain,
      categoryId: draft.categoryId,
      brandId: draft.brandId,
      inStock: newAvailability !== 'out_of_stock',
      stockQty: newStockQty,
      hasVariants: draft.variants.length > 0,
      productName: draft.name,
      sku: draft.sku,
    });
    const activeRule =
      bestRule ||
      (draft.marginRuleId ? allRules.find((r) => r.id === draft.marginRuleId) || null : null) ||
      (site?.defaultMarginRuleId ? allRules.find((r) => r.id === site.defaultMarginRuleId) || null : null);

    const pricing = activeRule
      ? calculateWithMarginRule(activeRule, {
          purchasePriceHt: newPriceHt,
          supplierShippingCostHt: draft.shippingCostHt,
          taxRate,
        })
      : {
          salePriceHt: draft.salePriceHt,
          salePriceTtc: draft.salePriceTtc,
          marginAmount: draft.marginAmount,
          marginPercent: draft.marginPercent,
        };

    await db
      .update(externalScrapeDrafts)
      .set({
        priceTtcScraped: newPriceTtc,
        priceHtScraped: newPriceHt,
        availability: newAvailability,
        stockQuantity: newStockQty,
        marginRuleId: activeRule?.id ?? draft.marginRuleId,
        salePriceHt: pricing.salePriceHt,
        salePriceTtc: pricing.salePriceTtc,
        marginAmount: pricing.marginAmount,
        marginPercent: pricing.marginPercent,
        lastScrapedAt: new Date(),
        lastPriceChangeAt: priceChanged ? new Date() : draft.lastPriceChangeAt,
        lastSyncError: '',
        updatedAt: new Date(),
      })
      .where(eq(externalScrapeDrafts.id, draft.id));

    if (draft.publishedProductId) {
      const productPatch: Record<string, any> = {
        virtualStock: newStockQty,
        updatedAt: new Date(),
      };
      if (site?.autoUpdateProductPrice !== false) {
        productPatch.purchasePriceHt = newPriceHt;
        productPatch.salePriceHt = pricing.salePriceHt;
        productPatch.salePriceTtc = pricing.salePriceTtc;
        productPatch.marginAmount = pricing.marginAmount;
        productPatch.marginPercent = pricing.marginPercent;
      }
      if (site?.autoDisableOutOfStock !== false) {
        productPatch.isActive = newAvailability !== 'out_of_stock' && newStockQty > 0;
      }
      await db.update(products).set(productPatch).where(eq(products.id, draft.publishedProductId));
    }

    return {
      draftId: draft.id,
      productId: draft.publishedProductId,
      oldPriceTtc: draft.priceTtcScraped,
      newPriceTtc,
      newSalePriceTtc: pricing.salePriceTtc,
      availability: newAvailability,
      stockQuantity: newStockQty,
      priceChanged,
    };
  }

  router.post('/external-scraper/sites/:id/sync', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID site invalide.' });

    const [site] = await db.select().from(externalScrapeSites).where(eq(externalScrapeSites.id, id)).limit(1);
    if (!site) return res.status(404).json({ error: 'Site externe introuvable.' });

    const drafts = await db
      .select()
      .from(externalScrapeDrafts)
      .where(eq(externalScrapeDrafts.siteDomain, site.domain));
    const activeDrafts = drafts.filter((d) => d.syncEnabled && d.status !== 'archived');

    let updatedCount = 0;
    let errorCount = 0;
    const results: any[] = [];

    for (const draft of activeDrafts) {
      try {
        const r = await syncSingleDraft(draft, site);
        updatedCount++;
        results.push(r);
      } catch (err: any) {
        errorCount++;
        await db
          .update(externalScrapeDrafts)
          .set({ lastSyncError: err?.message || 'Échec sync', updatedAt: new Date() })
          .where(eq(externalScrapeDrafts.id, draft.id));
      }
    }

    const status = errorCount === 0 ? 'success' : updatedCount > 0 ? 'warning' : 'error';
    const message = `${updatedCount}/${activeDrafts.length} produit(s) synchronisé(s) sur ${site.domain}${errorCount ? ` (${errorCount} erreur(s))` : ''}.`;

    await db
      .update(externalScrapeSites)
      .set({
        lastSyncedAt: new Date(),
        lastSyncStatus: status,
        lastSyncMessage: message,
        updatedAt: new Date(),
      })
      .where(eq(externalScrapeSites.id, site.id));

    await db.insert(externalScrapeLogs).values({
      siteId: site.id,
      siteDomain: site.domain,
      action: 'sync_site',
      status,
      message,
      changes: { updatedCount, errorCount, total: activeDrafts.length },
    });

    await logEmployeeAction(req, 'sync', 'external_scrape_site', message);
    res.json({ siteId: site.id, updatedCount, errorCount, message, results });
  });

  router.post('/external-scraper/sync-all', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    const sites = await db.select().from(externalScrapeSites);
    const enabledSites = sites.filter((s) => s.isActive && s.syncEnabled);
    let totalUpdated = 0;
    let totalErrors = 0;

    for (const site of enabledSites) {
      const drafts = await db
        .select()
        .from(externalScrapeDrafts)
        .where(eq(externalScrapeDrafts.siteDomain, site.domain));
      const activeDrafts = drafts.filter((d) => d.syncEnabled && d.status !== 'archived');
      let siteUpdated = 0;
      let siteErrors = 0;
      for (const draft of activeDrafts) {
        try {
          await syncSingleDraft(draft, site);
          siteUpdated++;
          totalUpdated++;
        } catch (err: any) {
          siteErrors++;
          totalErrors++;
          await db
            .update(externalScrapeDrafts)
            .set({ lastSyncError: err?.message || 'Échec sync', updatedAt: new Date() })
            .where(eq(externalScrapeDrafts.id, draft.id));
        }
      }
      await db
        .update(externalScrapeSites)
        .set({
          lastSyncedAt: new Date(),
          lastSyncStatus: siteErrors === 0 ? 'success' : siteUpdated > 0 ? 'warning' : 'error',
          lastSyncMessage: `${siteUpdated}/${activeDrafts.length} synchronisé(s)`,
          updatedAt: new Date(),
        })
        .where(eq(externalScrapeSites.id, site.id));
    }

    const message = `Synchronisation globale terminée : ${totalUpdated} produit(s) mis à jour, ${totalErrors} erreur(s).`;
    await logEmployeeAction(req, 'sync', 'external_scrape_all', message);
    res.json({ totalUpdated, totalErrors, sitesProcessed: enabledSites.length, message });
  });

  // -----------------------------------------------------------------------
  // 5. MARGIN RULES SIMULATOR & BULK CATALOG RECALCULATION
  // -----------------------------------------------------------------------
  router.post('/margin-rules/simulate', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'read')) return;
    const schema = z.object({
      sourceType: z.enum(['dropshipping_supplier', 'external_site', 'manual']).default('dropshipping_supplier'),
      purchasePriceHt: z.number().min(0),
      supplierShippingCostHt: z.number().min(0).default(0),
      taxRate: z.number().min(0).max(50).default(20),
      supplierId: z.number().nullable().optional(),
      externalSiteDomain: z.string().default(''),
      categoryId: z.number().nullable().optional(),
      subCategoryId: z.number().nullable().optional(),
      brandId: z.number().nullable().optional(),
      inStock: z.boolean().default(true),
      stockQty: z.number().int().min(0).default(10),
      hasVariants: z.boolean().default(false),
      isPack: z.boolean().default(false),
      weightKg: z.number().min(0).default(0.5),
      productName: z.string().default(''),
      sku: z.string().default(''),
      warehouseCountryIso: z.string().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Paramètres de simulation invalides.' });

    const allRules = await db.select().from(marginRules).orderBy(asc(marginRules.priority));
    const evaluations = allRules.map((rule) => ({
      ruleId: rule.id,
      ruleName: rule.name,
      priority: rule.priority,
      sourceType: rule.sourceType,
      isActive: rule.isActive,
      evaluation: evaluateMarginRuleMatch(rule, parsed.data),
    }));

    const { rule: winner, evaluation: winnerEval } = findBestMarginRule(allRules, parsed.data);
    const pricing = winner
      ? calculateWithMarginRule(winner, {
          purchasePriceHt: parsed.data.purchasePriceHt,
          supplierShippingCostHt: parsed.data.supplierShippingCostHt,
          taxRate: parsed.data.taxRate,
        })
      : null;

    res.json({ winner, winnerEvaluation: winnerEval, pricing, evaluations });
  });

  router.post('/margin-rules/recalculate', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    const schema = z.object({
      sourceType: z.enum(['all', 'dropshipping_supplier', 'external_site', 'manual']).default('all'),
      supplierId: z.number().nullable().optional(),
      externalSiteDomain: z.string().default(''),
      categoryId: z.number().nullable().optional(),
    });
    const parsed = schema.safeParse(req.body || {});
    if (!parsed.success) return res.status(400).json({ error: 'Filtres invalides.' });

    const [allRules, allProducts, allVariants, allTax] = await Promise.all([
      db.select().from(marginRules).orderBy(asc(marginRules.priority)),
      db.select().from(products),
      db.select().from(productVariants),
      db.select().from(taxRules),
    ]);

    const taxById = new Map(allTax.map((t) => [t.id, t.rate]));
    const variantsByProduct = new Map<number, number>();
    for (const v of allVariants) {
      variantsByProduct.set(v.productId, (variantsByProduct.get(v.productId) || 0) + 1);
    }

    let updatedCount = 0;
    let skippedCount = 0;
    const filterDomain = normalizeDomain(parsed.data.externalSiteDomain || '');

    for (const p of allProducts) {
      const isExternal = (p.sourceModule || '').startsWith('external_scrape:');
      const prodDomain = isExternal ? (p.sourceModule || '').replace('external_scrape:', '') : '';
      const prodSource: 'external_site' | 'dropshipping_supplier' | 'manual' = isExternal
        ? 'external_site'
        : p.defaultSupplierId
          ? 'dropshipping_supplier'
          : 'manual';

      if (parsed.data.sourceType !== 'all' && prodSource !== parsed.data.sourceType) {
        skippedCount++;
        continue;
      }
      if (parsed.data.supplierId && p.defaultSupplierId !== parsed.data.supplierId) {
        skippedCount++;
        continue;
      }
      if (filterDomain && !prodDomain.includes(filterDomain)) {
        skippedCount++;
        continue;
      }
      if (parsed.data.categoryId && p.categoryId !== parsed.data.categoryId) {
        skippedCount++;
        continue;
      }

      const totalStock = (p.internalStock || 0) + (p.virtualStock || 0);
      const { rule: bestRule } = findBestMarginRule(allRules, {
        sourceType: prodSource,
        purchasePriceHt: p.purchasePriceHt,
        supplierShippingCostHt: p.supplierShippingCostHt,
        supplierId: p.defaultSupplierId,
        externalSiteDomain: prodDomain,
        categoryId: p.categoryId,
        subCategoryId: p.subCategoryId,
        brandId: p.brandId,
        inStock: totalStock > 0,
        stockQty: totalStock,
        hasVariants: (variantsByProduct.get(p.id) || 0) > 0,
        isPack: p.isPack,
        weightKg: p.weightKg,
        productName: p.name,
        sku: p.sku,
        warehouseCountryIso: p.supplierWarehouseStocks?.[0]?.countryCode || '',
      });

      if (!bestRule) {
        skippedCount++;
        continue;
      }

      const taxRate = (p.taxRuleId ? taxById.get(p.taxRuleId) : undefined) ?? 20;
      const pricing = calculateWithMarginRule(bestRule, {
        purchasePriceHt: p.purchasePriceHt,
        supplierShippingCostHt: p.supplierShippingCostHt,
        taxRate,
      });

      await db
        .update(products)
        .set({
          marginRuleId: bestRule.id,
          salePriceHt: pricing.salePriceHt,
          salePriceTtc: pricing.salePriceTtc,
          marginAmount: pricing.marginAmount,
          marginPercent: pricing.marginPercent,
          updatedAt: new Date(),
        })
        .where(eq(products.id, p.id));
      updatedCount++;
    }

    const message = `Recalcul terminé : ${updatedCount} produit(s) mis à jour, ${skippedCount} ignoré(s).`;
    await logEmployeeAction(req, 'recalculate', 'margin_rules', message);
    res.json({ updatedCount, skippedCount, message });
  });

  // -----------------------------------------------------------------------
  // 6. QUICK LIST ENDPOINT FOR REFRESHING SCRAPING DATA
  // -----------------------------------------------------------------------
  router.get('/external-scraper/overview', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'read')) return;
    const [sites, drafts, logs] = await Promise.all([
      db.select().from(externalScrapeSites).orderBy(desc(externalScrapeSites.updatedAt)),
      db.select().from(externalScrapeDrafts).orderBy(desc(externalScrapeDrafts.updatedAt)),
      db.select().from(externalScrapeLogs).orderBy(desc(externalScrapeLogs.createdAt)).limit(100),
    ]);
    res.json({ sites, drafts, logs });
  });

  return router;
}
