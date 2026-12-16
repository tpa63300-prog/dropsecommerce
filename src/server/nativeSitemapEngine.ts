import type { Request } from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  brands,
  categories,
  cmsPages,
  companySettings,
  languages,
  productImages,
  products,
  suppliers,
} from '../db/schema.ts';

export interface NativeSitemapConfig {
  includeProducts: boolean;
  includeCategories: boolean;
  includeBrands: boolean;
  includeCms: boolean;
  includeFacetPages: boolean;
  includeImages: boolean;
  includeHreflang: boolean;
  excludeOutOfStock: boolean;
  changefreq: 'hourly' | 'daily' | 'weekly' | 'monthly';
  excludedSlugs: string;
  customPublicBaseUrl: string;
  gscPropertyUrl: string;
  gscVerificationToken: string;
  gscSubmittedAt: string;
  gscNotes: string;
  lastGeneratedAt: string;
}

export const DEFAULT_NATIVE_SITEMAP_CONFIG: NativeSitemapConfig = {
  includeProducts: true,
  includeCategories: true,
  includeBrands: true,
  includeCms: true,
  includeFacetPages: true,
  includeImages: true,
  includeHreflang: true,
  excludeOutOfStock: false,
  changefreq: 'daily',
  excludedSlugs: '',
  customPublicBaseUrl: '',
  gscPropertyUrl: '',
  gscVerificationToken: '',
  gscSubmittedAt: '',
  gscNotes: '',
  lastGeneratedAt: '',
};

const GENERIC_FORBIDDEN_SUPPLIER_MARKERS = [
  'fournisseur',
  'fournisseurs',
  'supplier',
  'suppliers',
  'dropship',
  'dropshipping',
  'grossiste',
  'grossistes',
];

const MANDATORY_ROBOTS_DISALLOWS = [
  'Disallow: /api/',
  'Disallow: /admin',
  'Disallow: /admin-erp/',
  'Disallow: /fournisseur',
  'Disallow: /fournisseurs',
  'Disallow: /supplier',
  'Disallow: /suppliers',
  'Disallow: /dropship',
  'Disallow: /panier',
  'Disallow: /commande',
  'Disallow: /checkout',
  'Disallow: /compte',
];

export function xmlEscape(s: unknown): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function normalizeChangefreq(val: unknown): NativeSitemapConfig['changefreq'] {
  if (val === 'hourly' || val === 'daily' || val === 'weekly' || val === 'monthly') return val;
  return 'daily';
}

export function sanitizeSitemapConfig(raw?: Record<string, any> | null): NativeSitemapConfig {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    includeProducts: src.includeProducts !== false,
    includeCategories: src.includeCategories !== false,
    includeBrands: src.includeBrands !== false,
    includeCms: src.includeCms !== false,
    includeFacetPages: src.includeFacetPages !== false,
    includeImages: src.includeImages !== false,
    includeHreflang: src.includeHreflang !== false,
    excludeOutOfStock: Boolean(src.excludeOutOfStock),
    changefreq: normalizeChangefreq(src.changefreq),
    excludedSlugs: String(src.excludedSlugs || '').slice(0, 1000),
    customPublicBaseUrl: String(src.customPublicBaseUrl || '').trim().slice(0, 250),
    gscPropertyUrl: String(src.gscPropertyUrl || '').trim().slice(0, 250),
    gscVerificationToken: String(src.gscVerificationToken || '').trim().slice(0, 200),
    gscSubmittedAt: String(src.gscSubmittedAt || '').trim().slice(0, 64),
    gscNotes: String(src.gscNotes || '').trim().slice(0, 500),
    lastGeneratedAt: String(src.lastGeneratedAt || '').trim().slice(0, 64),
  };
}

export async function getNativeSitemapConfig(): Promise<{
  config: NativeSitemapConfig;
  companyRow: typeof companySettings.$inferSelect | null;
}> {
  const [comp] = await db.select().from(companySettings).limit(1);
  const uiCfg = (comp?.adminUiConfig as Record<string, any>) || {};
  const raw = uiCfg.nativeSitemapConfig || {};
  return {
    config: sanitizeSitemapConfig(raw),
    companyRow: comp || null,
  };
}

export async function saveNativeSitemapConfig(
  patch: Partial<NativeSitemapConfig>
): Promise<NativeSitemapConfig> {
  const [comp] = await db.select().from(companySettings).limit(1);
  if (!comp) {
    return sanitizeSitemapConfig(patch);
  }
  const uiCfg = (comp.adminUiConfig && typeof comp.adminUiConfig === 'object'
    ? { ...(comp.adminUiConfig as Record<string, any>) }
    : {}) as Record<string, any>;
  const merged = sanitizeSitemapConfig({
    ...(uiCfg.nativeSitemapConfig || {}),
    ...patch,
    lastGeneratedAt: new Date().toISOString(),
  });
  uiCfg.nativeSitemapConfig = merged;
  await db
    .update(companySettings)
    .set({ adminUiConfig: uiCfg as any, updatedAt: new Date() })
    .where(eq(companySettings.id, comp.id));
  return merged;
}

export function resolvePublicBaseUrl(
  req: Request | undefined,
  companyRow: typeof companySettings.$inferSelect | null,
  smCfg: NativeSitemapConfig,
  overrideBase?: string
): string {
  const shopUrls = ((companyRow?.adminUiConfig as Record<string, any>)?.shopUrlsConfig || {}) as Record<string, any>;
  const candidates = [
    overrideBase,
    smCfg.customPublicBaseUrl,
    smCfg.gscPropertyUrl,
    shopUrls.sslDomain,
    shopUrls.shopDomain,
    companyRow?.website,
    req?.get('host'),
    'https://www.maboutique.fr',
  ];

  for (const raw of candidates) {
    const cleaned = String(raw || '').trim();
    if (!cleaned) continue;
    // Ignore domain-property syntax like sc-domain:example.com -> convert to https://example.com
    if (cleaned.toLowerCase().startsWith('sc-domain:')) {
      const dom = cleaned.slice('sc-domain:'.length).trim().replace(/^\/+|\/+$/g, '');
      if (dom) return `https://${dom}`;
      continue;
    }
    const forceHttps = shopUrls.forceHttps !== false;
    if (/^https?:\/\//i.test(cleaned)) {
      const normalized = cleaned.replace(/\/+$/, '');
      if (forceHttps && normalized.startsWith('http://') && !normalized.includes('localhost')) {
        return `https://${normalized.slice('http://'.length)}`;
      }
      return normalized;
    }
    const hostClean = cleaned.replace(/^\/+|\/+$/g, '');
    if (!hostClean) continue;
    const isLocal = hostClean.startsWith('localhost') || hostClean.startsWith('127.0.0.1');
    const proto = isLocal ? (req?.protocol || 'http') : forceHttps ? 'https' : (req?.protocol || 'https');
    return `${proto}://${hostClean}`;
  }
  return 'https://www.maboutique.fr';
}

function extractDomainTokens(rawUrl: string): string[] {
  const s = String(rawUrl || '').trim();
  if (!s) return [];
  try {
    const parsed = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const parts = host.split('.').filter(Boolean);
    const out = [host];
    if (parts.length >= 2 && parts[0].length >= 4) {
      out.push(parts[0]);
    }
    return out;
  } catch {
    return [];
  }
}

export interface NativeSitemapBundle {
  baseUrl: string;
  sitemapUrl: string;
  robotsUrl: string;
  xml: string;
  robotsTxt: string;
  config: NativeSitemapConfig;
  counts: {
    totalUrls: number;
    staticPages: number;
    products: number;
    categories: number;
    brands: number;
    cms: number;
    facetPages: number;
    images: number;
    hreflangLanguages: number;
  };
  privacy: {
    suppliersProtectedCount: number;
    blockedTokensCount: number;
    filteredOutEntriesCount: number;
    suppliersExposed: 0;
  };
  lastGeneratedAt: string;
}

export async function buildNativeSitemapBundle(
  req?: Request,
  options?: { overrideBaseUrl?: string }
): Promise<NativeSitemapBundle> {
  const [{ config, companyRow }, allSuppliers, activeCats, activeBrands, activeProds, allImages, activeCms, activeLangs] =
    await Promise.all([
      getNativeSitemapConfig(),
      db
        .select({
          name: suppliers.name,
          code: suppliers.code,
          moduleCode: suppliers.moduleCode,
          website: suppliers.website,
        })
        .from(suppliers),
      db.select().from(categories).where(eq(categories.isActive, true)),
      db.select().from(brands).where(eq(brands.isActive, true)),
      db.select().from(products).where(eq(products.isActive, true)),
      db.select().from(productImages),
      db.select().from(cmsPages).where(eq(cmsPages.isActive, true)),
      db.select().from(languages).where(eq(languages.isActive, true)),
    ]);

  const baseUrl = resolvePublicBaseUrl(req, companyRow, config, options?.overrideBaseUrl);
  const sitemapUrl = `${baseUrl}/sitemap.xml`;
  const robotsUrl = `${baseUrl}/robots.txt`;

  // Construire le pare-feu strict anti-exposition fournisseurs pour Google
  const forbiddenTokenSet = new Set<string>(GENERIC_FORBIDDEN_SUPPLIER_MARKERS);
  const forbiddenImageHostSet = new Set<string>();

  for (const s of allSuppliers) {
    for (const rawTok of [s.name, s.code, s.moduleCode]) {
      const cleaned = String(rawTok || '').trim().toLowerCase();
      if (cleaned.length >= 3) {
        forbiddenTokenSet.add(cleaned);
        const slugified = cleaned.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
        if (slugified.length >= 4) forbiddenTokenSet.add(slugified);
      }
    }
    for (const domTok of extractDomainTokens(s.website)) {
      if (domTok.length >= 4) {
        forbiddenTokenSet.add(domTok);
        forbiddenImageHostSet.add(domTok);
      }
    }
  }
  const forbiddenTokens = Array.from(forbiddenTokenSet);

  let filteredOutEntriesCount = 0;

  const containsSupplierToken = (value: string): boolean => {
    const lower = String(value || '').toLowerCase();
    if (!lower) return false;
    return forbiddenTokens.some((tok) => lower.includes(tok));
  };

  const isSafePublicImageUrl = (rawUrl: string): string | null => {
    const u = String(rawUrl || '').trim();
    if (!u || u.startsWith('data:') || u.startsWith('blob:')) return null;
    if (u.startsWith('/')) {
      if (containsSupplierToken(u)) {
        filteredOutEntriesCount++;
        return null;
      }
      return `${baseUrl}${u}`;
    }
    if (!/^https?:\/\//i.test(u)) return null;
    const lower = u.toLowerCase();
    for (const host of forbiddenImageHostSet) {
      if (lower.includes(host)) {
        filteredOutEntriesCount++;
        return null;
      }
    }
    if (containsSupplierToken(lower)) {
      filteredOutEntriesCount++;
      return null;
    }
    return u;
  };

  const excludedSlugs = new Set(
    String(config.excludedSlugs || '')
      .split(/[\n,;]+/)
      .map((s) => s.trim().toLowerCase().replace(/^\/+/, ''))
      .filter(Boolean)
  );

  const isExcludedSlug = (slug: string): boolean => {
    const norm = slug.toLowerCase().replace(/^\/+/, '');
    if (!norm) return true;
    if (excludedSlugs.has(norm)) return true;
    for (const ex of excludedSlugs) {
      if (ex.length >= 3 && norm.includes(ex)) return true;
    }
    return false;
  };

  // Grouper les images par produit (triées par couverture puis position)
  const imagesByProductId = new Map<number, typeof allImages>();
  if (config.includeImages) {
    for (const img of allImages) {
      const list = imagesByProductId.get(img.productId) || [];
      list.push(img);
      imagesByProductId.set(img.productId, list);
    }
    for (const list of imagesByProductId.values()) {
      list.sort((a, b) => Number(b.isCover) - Number(a.isCover) || a.position - b.position);
    }
  }

  const activeIsoCodes = activeLangs
    .map((l) => String(l.isoCode || '').trim().toLowerCase())
    .filter((iso) => /^[a-z]{2}(-[a-z]{2})?$/.test(iso));
  const useHreflang = config.includeHreflang && activeIsoCodes.length > 1;

  const buildHreflangTags = (loc: string): string => {
    if (!useHreflang) return '';
    const sep = loc.includes('?') ? '&' : '?';
    const links = activeIsoCodes.map(
      (iso) => `    <xhtml:link rel="alternate" hreflang="${xmlEscape(iso)}" href="${xmlEscape(`${loc}${sep}lang=${iso}`)}" />`
    );
    links.push(`    <xhtml:link rel="alternate" hreflang="x-default" href="${xmlEscape(loc)}" />`);
    return '\n' + links.join('\n');
  };

  const todayIso = new Date().toISOString().slice(0, 10);
  const urlBlocks: string[] = [];

  let staticPagesCount = 0;
  let categoriesCount = 0;
  let brandsCount = 0;
  let facetPagesCount = 0;
  let productsCount = 0;
  let cmsCount = 0;
  let imagesCount = 0;

  // 1. Page d'accueil + pages publiques natives (jamais fournisseur)
  const staticPaths = [
    { path: '/', priority: '1.0', freq: 'daily' },
    { path: '/suivi-colis', priority: '0.6', freq: 'weekly' },
    { path: '/comparateur', priority: '0.6', freq: 'weekly' },
    { path: '/cartes-cadeaux', priority: '0.7', freq: 'weekly' },
  ];
  for (const sp of staticPaths) {
    const loc = sp.path === '/' ? `${baseUrl}/` : `${baseUrl}${sp.path}`;
    staticPagesCount++;
    urlBlocks.push(
      `  <url>\n    <loc>${xmlEscape(loc)}</loc>\n    <lastmod>${todayIso}</lastmod>\n    <changefreq>${sp.freq}</changefreq>\n    <priority>${sp.priority}</priority>${buildHreflangTags(loc)}\n  </url>`
    );
  }

  // 2. Catégories actives
  if (config.includeCategories) {
    for (const c of activeCats) {
      const slug = String(c.slug || '').trim();
      if (!slug || isExcludedSlug(slug)) continue;
      if (containsSupplierToken(slug) || containsSupplierToken(c.name || '')) {
        filteredOutEntriesCount++;
        continue;
      }
      const loc = `${baseUrl}/categorie/${encodeURIComponent(slug)}`;
      categoriesCount++;
      urlBlocks.push(
        `  <url>\n    <loc>${xmlEscape(loc)}</loc>\n    <lastmod>${todayIso}</lastmod>\n    <changefreq>${xmlEscape(config.changefreq)}</changefreq>\n    <priority>0.8</priority>${buildHreflangTags(loc)}\n  </url>`
      );
    }
  }

  // 3. Marques actives
  if (config.includeBrands) {
    for (const b of activeBrands) {
      const slug = String(b.slug || '').trim();
      if (!slug || isExcludedSlug(slug)) continue;
      if (containsSupplierToken(slug) || containsSupplierToken(b.name || '')) {
        filteredOutEntriesCount++;
        continue;
      }
      const loc = `${baseUrl}/marque/${encodeURIComponent(slug)}`;
      brandsCount++;
      urlBlocks.push(
        `  <url>\n    <loc>${xmlEscape(loc)}</loc>\n    <lastmod>${todayIso}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.75</priority>${buildHreflangTags(loc)}\n  </url>`
      );
    }
  }

  // 4. Pages à facettes SEO indexables (StorefrontMenusFiltersConfig)
  if (config.includeFacetPages) {
    const sfCfg = (companyRow?.storefrontConfig || {}) as Record<string, any>;
    const facetPages = Array.isArray(sfCfg?.menusFiltersConfig?.seoFacetPages)
      ? sfCfg.menusFiltersConfig.seoFacetPages
      : [];
    for (const fp of facetPages) {
      if (fp?.includeInSitemap === false) continue;
      const slug = String(fp?.slug || '').trim();
      if (!slug || isExcludedSlug(slug)) continue;
      if (containsSupplierToken(slug) || containsSupplierToken(String(fp?.title || ''))) {
        filteredOutEntriesCount++;
        continue;
      }
      const loc = `${baseUrl}/selection/${encodeURIComponent(slug)}`;
      facetPagesCount++;
      urlBlocks.push(
        `  <url>\n    <loc>${xmlEscape(loc)}</loc>\n    <lastmod>${todayIso}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.8</priority>${buildHreflangTags(loc)}\n  </url>`
      );
    }
  }

  // 5. Fiches produits actives (hors brouillons + anti-exposition fournisseurs strict + images sécurisées)
  if (config.includeProducts) {
    for (const p of activeProds) {
      if (p.isDraft) continue;
      if (config.excludeOutOfStock) {
        const availableStock = Number(p.internalStock || 0) + Math.max(0, Number(p.virtualStock || 0) - Number(p.bufferStock || 0));
        if (availableStock <= 0) continue;
      }
      const slug = String(p.slug || p.id).trim();
      if (!slug || isExcludedSlug(slug)) continue;
      if (containsSupplierToken(slug)) {
        filteredOutEntriesCount++;
        continue;
      }
      const loc = `${baseUrl}/produit/${encodeURIComponent(slug)}`;
      const lastmod = p.updatedAt ? new Date(p.updatedAt).toISOString().slice(0, 10) : todayIso;

      let imageXml = '';
      if (config.includeImages) {
        const pImgs = (imagesByProductId.get(p.id) || []).slice(0, 5);
        const safeTags: string[] = [];
        for (const im of pImgs) {
          const safeUrl = isSafePublicImageUrl(im.url);
          if (!safeUrl) continue;
          const rawTitle = String(im.altText || im.metaTitle || p.name || '').trim();
          const safeTitle = containsSupplierToken(rawTitle) ? '' : rawTitle;
          safeTags.push(
            safeTitle
              ? `    <image:image>\n      <image:loc>${xmlEscape(safeUrl)}</image:loc>\n      <image:title>${xmlEscape(safeTitle)}</image:title>\n    </image:image>`
              : `    <image:image>\n      <image:loc>${xmlEscape(safeUrl)}</image:loc>\n    </image:image>`
          );
          imagesCount++;
        }
        if (safeTags.length > 0) {
          imageXml = '\n' + safeTags.join('\n');
        }
      }

      productsCount++;
      urlBlocks.push(
        `  <url>\n    <loc>${xmlEscape(loc)}</loc>\n    <lastmod>${lastmod}</lastmod>\n    <changefreq>${xmlEscape(config.changefreq)}</changefreq>\n    <priority>0.9</priority>${buildHreflangTags(loc)}${imageXml}\n  </url>`
      );
    }
  }

  // 6. Pages CMS & légales actives
  if (config.includeCms) {
    for (const pg of activeCms) {
      const slug = String(pg.slug || '').trim();
      if (!slug || isExcludedSlug(slug)) continue;
      if (containsSupplierToken(slug) || containsSupplierToken(pg.title || '')) {
        filteredOutEntriesCount++;
        continue;
      }
      const loc = `${baseUrl}/page/${encodeURIComponent(slug)}`;
      cmsCount++;
      urlBlocks.push(
        `  <url>\n    <loc>${xmlEscape(loc)}</loc>\n    <lastmod>${todayIso}</lastmod>\n    <changefreq>monthly</changefreq>\n    <priority>0.5</priority>${buildHreflangTags(loc)}\n  </url>`
      );
    }
  }

  const namespaces = [
    'xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"',
    config.includeImages ? 'xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"' : '',
    useHreflang ? 'xmlns:xhtml="http://www.w3.org/1999/xhtml"' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<urlset ${namespaces}>`,
    ...urlBlocks,
    '</urlset>',
  ].join('\n');

  // Robots.txt unifié + protection stricte anti-exposition fournisseurs & back-office
  const shopUrls = ((companyRow?.adminUiConfig as Record<string, any>)?.shopUrlsConfig || {}) as Record<string, any>;
  const customRobots = String(shopUrls.customRobotsTxt || '').trim();
  let robotsTxt = '';
  if (customRobots) {
    const existingLines = customRobots.split(/\r?\n/);
    const lowerSet = new Set(existingLines.map((l) => l.trim().toLowerCase()));
    const extraSecurity: string[] = [];
    for (const rule of [
      'Disallow: /fournisseur',
      'Disallow: /fournisseurs',
      'Disallow: /supplier',
      'Disallow: /suppliers',
      'Disallow: /dropship',
      'Disallow: /api/',
    ]) {
      if (!lowerSet.has(rule.toLowerCase())) {
        extraSecurity.push(rule);
      }
    }
    const hasSitemapLine = existingLines.some((l) => /^sitemap:/i.test(l.trim()));
    robotsTxt = [
      ...existingLines,
      ...(extraSecurity.length > 0 ? ['', '# Protection native anti-exposition fournisseurs', ...extraSecurity] : []),
      ...(hasSitemapLine ? [] : ['', `Sitemap: ${sitemapUrl}`]),
    ].join('\n');
  } else {
    const adminPath = String(shopUrls.adminPath || '/admin-erp').replace(/^\/?/, '/');
    const disallowLines = Array.from(
      new Set([
        `Disallow: ${adminPath}`,
        ...MANDATORY_ROBOTS_DISALLOWS,
        'Disallow: /*?view=admin',
        'Disallow: /*?cart=',
        'Disallow: /*?checkout=',
        'Disallow: /*?account=',
      ])
    );
    robotsTxt = [
      '# Robots.txt natif — Confidentialité fournisseurs & SEO Google',
      'User-agent: *',
      ...disallowLines,
      'Allow: /',
      '',
      `Sitemap: ${sitemapUrl}`,
    ].join('\n');
  }

  return {
    baseUrl,
    sitemapUrl,
    robotsUrl,
    xml,
    robotsTxt,
    config,
    counts: {
      totalUrls: urlBlocks.length,
      staticPages: staticPagesCount,
      products: productsCount,
      categories: categoriesCount,
      brands: brandsCount,
      cms: cmsCount,
      facetPages: facetPagesCount,
      images: imagesCount,
      hreflangLanguages: useHreflang ? activeIsoCodes.length : 0,
    },
    privacy: {
      suppliersProtectedCount: allSuppliers.length,
      blockedTokensCount: forbiddenTokens.length,
      filteredOutEntriesCount,
      suppliersExposed: 0,
    },
    lastGeneratedAt: config.lastGeneratedAt || new Date().toISOString(),
  };
}
