import express, { type NextFunction, type Request, type Response } from 'express';
import net from 'net';
import { and, count, desc, eq, gte, ilike, lt, lte, or, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { createPool, db } from '../db/index.ts';
import {
  companySettings,
  customers,
  orders,
  pageViews,
  visitorActivityLogs,
  visitorSessions,
  type VisitorCartItemSnapshot,
} from '../db/schema.ts';
import type { AuthRequest } from '../middleware/auth.ts';

let visitorTablesVerified = false;
let visitorTablesPromise: Promise<void> | null = null;

function extractPgErrorMessage(err: unknown): string {
  if (!err || typeof err !== 'object') return 'Erreur base de données visiteurs.';
  const e = err as { message?: string; cause?: { message?: string; code?: string } };
  const causeMsg = e.cause?.message;
  if (causeMsg && e.message && !e.message.includes(causeMsg)) {
    return `${causeMsg} (${e.message.slice(0, 120)})`;
  }
  return causeMsg || e.message || 'Erreur base de données visiteurs.';
}

export async function ensureVisitorTablesReady(force = false): Promise<void> {
  if (visitorTablesVerified && !force) return;
  if (visitorTablesPromise && !force) return visitorTablesPromise;

  visitorTablesPromise = (async () => {
    const pool = createPool();
    const client = await pool.connect();
    try {
      const colCheck = await client.query<{ table_name: string; column_name: string }>(
        `SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name IN ('visitor_sessions', 'visitor_activity_logs')`
      );
      const sessionCols = new Set(
        colCheck.rows.filter((r) => r.table_name === 'visitor_sessions').map((r) => r.column_name)
      );
      const logCols = new Set(
        colCheck.rows.filter((r) => r.table_name === 'visitor_activity_logs').map((r) => r.column_name)
      );

      const requiredSessionCols = [
        'landing_url',
        'utm_source',
        'utm_medium',
        'utm_campaign',
        'behavior_stage',
        'behavior_label',
        'cart_items_json',
        'exit_path',
        'exited_at',
      ];
      const hasAllSessionCols = sessionCols.size > 0 && requiredSessionCols.every((c) => sessionCols.has(c));
      const hasAllLogCols = logCols.size > 0 && logCols.has('details');

      if (hasAllSessionCols && hasAllLogCols) {
        visitorTablesVerified = true;
        return;
      }

      const stmts = [
        `CREATE TABLE IF NOT EXISTS "visitor_sessions" ("id" serial PRIMARY KEY NOT NULL, "session_key" text NOT NULL UNIQUE, "visitor_type" text DEFAULT 'human' NOT NULL, "bot_name" text DEFAULT '' NOT NULL, "bot_category" text DEFAULT '' NOT NULL, "customer_id" integer REFERENCES "customers"("id") ON DELETE SET NULL, "customer_name" text DEFAULT '' NOT NULL, "customer_email" text DEFAULT '' NOT NULL, "ip_address" text DEFAULT '' NOT NULL, "country_code" text DEFAULT '' NOT NULL, "country_name" text DEFAULT '' NOT NULL, "region" text DEFAULT '' NOT NULL, "city" text DEFAULT '' NOT NULL, "latitude" double precision, "longitude" double precision, "isp" text DEFAULT '' NOT NULL, "user_agent" text DEFAULT '' NOT NULL, "device_type" text DEFAULT 'desktop' NOT NULL, "browser" text DEFAULT '' NOT NULL, "os" text DEFAULT '' NOT NULL, "language_iso" text DEFAULT 'fr' NOT NULL, "source" text DEFAULT 'direct' NOT NULL, "referrer" text DEFAULT '' NOT NULL, "landing_url" text DEFAULT '' NOT NULL, "utm_source" text DEFAULT '' NOT NULL, "utm_medium" text DEFAULT '' NOT NULL, "utm_campaign" text DEFAULT '' NOT NULL, "entry_path" text DEFAULT '/' NOT NULL, "current_path" text DEFAULT '/' NOT NULL, "current_page_title" text DEFAULT '' NOT NULL, "current_page_type" text DEFAULT 'home' NOT NULL, "current_product_id" integer, "behavior_stage" text DEFAULT 'browsing' NOT NULL, "behavior_label" text DEFAULT '' NOT NULL, "page_views_count" integer DEFAULT 1 NOT NULL, "cart_items_count" integer DEFAULT 0 NOT NULL, "cart_total_ttc" double precision DEFAULT 0 NOT NULL, "cart_items_json" jsonb DEFAULT '[]'::jsonb NOT NULL, "exit_path" text DEFAULT '' NOT NULL, "exited_at" timestamp, "first_seen_at" timestamp DEFAULT now() NOT NULL, "last_seen_at" timestamp DEFAULT now() NOT NULL)`,
        `ALTER TABLE "visitor_sessions" ADD COLUMN IF NOT EXISTS "landing_url" text DEFAULT '' NOT NULL`,
        `ALTER TABLE "visitor_sessions" ADD COLUMN IF NOT EXISTS "utm_source" text DEFAULT '' NOT NULL`,
        `ALTER TABLE "visitor_sessions" ADD COLUMN IF NOT EXISTS "utm_medium" text DEFAULT '' NOT NULL`,
        `ALTER TABLE "visitor_sessions" ADD COLUMN IF NOT EXISTS "utm_campaign" text DEFAULT '' NOT NULL`,
        `ALTER TABLE "visitor_sessions" ADD COLUMN IF NOT EXISTS "behavior_stage" text DEFAULT 'browsing' NOT NULL`,
        `ALTER TABLE "visitor_sessions" ADD COLUMN IF NOT EXISTS "behavior_label" text DEFAULT '' NOT NULL`,
        `ALTER TABLE "visitor_sessions" ADD COLUMN IF NOT EXISTS "cart_items_json" jsonb DEFAULT '[]'::jsonb NOT NULL`,
        `ALTER TABLE "visitor_sessions" ADD COLUMN IF NOT EXISTS "exit_path" text DEFAULT '' NOT NULL`,
        `ALTER TABLE "visitor_sessions" ADD COLUMN IF NOT EXISTS "exited_at" timestamp`,
        `CREATE INDEX IF NOT EXISTS "idx_visitor_sessions_last_seen" ON "visitor_sessions" USING btree ("last_seen_at")`,
        `CREATE INDEX IF NOT EXISTS "idx_visitor_sessions_type" ON "visitor_sessions" USING btree ("visitor_type")`,
        `CREATE INDEX IF NOT EXISTS "idx_visitor_sessions_customer" ON "visitor_sessions" USING btree ("customer_id")`,
        `CREATE INDEX IF NOT EXISTS "idx_visitor_sessions_ip" ON "visitor_sessions" USING btree ("ip_address")`,
        `CREATE TABLE IF NOT EXISTS "visitor_activity_logs" ("id" serial PRIMARY KEY NOT NULL, "session_id" integer REFERENCES "visitor_sessions"("id") ON DELETE CASCADE, "session_key" text NOT NULL, "visitor_type" text DEFAULT 'human' NOT NULL, "bot_name" text DEFAULT '' NOT NULL, "customer_id" integer, "customer_email" text DEFAULT '' NOT NULL, "ip_address" text DEFAULT '' NOT NULL, "location_label" text DEFAULT '' NOT NULL, "country_code" text DEFAULT '' NOT NULL, "page_type" text DEFAULT 'home' NOT NULL, "path" text DEFAULT '/' NOT NULL, "page_title" text DEFAULT '' NOT NULL, "product_id" integer, "category_id" integer, "referrer" text DEFAULT '' NOT NULL, "user_agent" text DEFAULT '' NOT NULL, "device_type" text DEFAULT 'desktop' NOT NULL, "duration_sec" integer DEFAULT 0 NOT NULL, "event_type" text DEFAULT 'pageview' NOT NULL, "details" text DEFAULT '' NOT NULL, "created_at" timestamp DEFAULT now() NOT NULL)`,
        `ALTER TABLE "visitor_activity_logs" ADD COLUMN IF NOT EXISTS "details" text DEFAULT '' NOT NULL`,
        `CREATE INDEX IF NOT EXISTS "idx_visitor_logs_created" ON "visitor_activity_logs" USING btree ("created_at")`,
        `CREATE INDEX IF NOT EXISTS "idx_visitor_logs_session" ON "visitor_activity_logs" USING btree ("session_key")`,
        `CREATE INDEX IF NOT EXISTS "idx_visitor_logs_type" ON "visitor_activity_logs" USING btree ("visitor_type")`,
        `CREATE INDEX IF NOT EXISTS "idx_visitor_logs_customer" ON "visitor_activity_logs" USING btree ("customer_id")`,
      ];
      for (const s of stmts) {
        await client.query(s);
      }
      visitorTablesVerified = true;
    } catch (err) {
      console.warn('[visitor-tracker] ensureVisitorTablesReady warning:', extractPgErrorMessage(err));
    } finally {
      client.release();
      visitorTablesPromise = null;
    }
  })();

  return visitorTablesPromise;
}

export interface VisitorTrackerSettings {
  enabled: boolean;
  onlineWindowSec: number;
  refreshIntervalSec: number;
  heartbeatIntervalSec: number;
  trackBots: boolean;
  trackHeartbeatsInLogs: boolean;
  retentionDays: number;
  geoLookupEnabled: boolean;
  ignoredIps: string;
}

export const DEFAULT_VISITOR_TRACKER_SETTINGS: VisitorTrackerSettings = {
  enabled: true,
  onlineWindowSec: 120,
  refreshIntervalSec: 10,
  heartbeatIntervalSec: 25,
  trackBots: true,
  trackHeartbeatsInLogs: false,
  retentionDays: 90,
  geoLookupEnabled: true,
  ignoredIps: '',
};

const visitorSettingsSchema = z.object({
  enabled: z.boolean().optional(),
  onlineWindowSec: z.number().int().min(15).max(3600).optional(),
  refreshIntervalSec: z.number().int().min(3).max(3600).optional(),
  heartbeatIntervalSec: z.number().int().min(5).max(300).optional(),
  trackBots: z.boolean().optional(),
  trackHeartbeatsInLogs: z.boolean().optional(),
  retentionDays: z.number().int().min(1).max(3650).optional(),
  geoLookupEnabled: z.boolean().optional(),
  ignoredIps: z.string().max(2000).optional(),
});

// Cache court pour éviter de relire company_settings à chaque hit storefront
let cachedTrackerSettings: { data: VisitorTrackerSettings; loadedAt: number } | null = null;

export async function getVisitorTrackerSettings(forceRefresh = false): Promise<VisitorTrackerSettings> {
  if (!forceRefresh && cachedTrackerSettings && Date.now() - cachedTrackerSettings.loadedAt < 15_000) {
    return cachedTrackerSettings.data;
  }
  try {
    const [comp] = await db.select().from(companySettings).limit(1);
    const ws = (comp?.workspaceModulesConfig as Record<string, any>) || {};
    const raw = (ws._visitorTrackerSettings as Partial<VisitorTrackerSettings>) || {};
    const merged: VisitorTrackerSettings = {
      enabled: raw.enabled !== false,
      onlineWindowSec: Math.max(15, Math.min(3600, Number(raw.onlineWindowSec ?? DEFAULT_VISITOR_TRACKER_SETTINGS.onlineWindowSec))),
      refreshIntervalSec: Math.max(3, Math.min(3600, Number(raw.refreshIntervalSec ?? DEFAULT_VISITOR_TRACKER_SETTINGS.refreshIntervalSec))),
      heartbeatIntervalSec: Math.max(5, Math.min(300, Number(raw.heartbeatIntervalSec ?? DEFAULT_VISITOR_TRACKER_SETTINGS.heartbeatIntervalSec))),
      trackBots: raw.trackBots !== false,
      trackHeartbeatsInLogs: Boolean(raw.trackHeartbeatsInLogs),
      retentionDays: Math.max(1, Math.min(3650, Number(raw.retentionDays ?? DEFAULT_VISITOR_TRACKER_SETTINGS.retentionDays))),
      geoLookupEnabled: raw.geoLookupEnabled !== false,
      ignoredIps: String(raw.ignoredIps || ''),
    };
    cachedTrackerSettings = { data: merged, loadedAt: Date.now() };
    return merged;
  } catch {
    return DEFAULT_VISITOR_TRACKER_SETTINGS;
  }
}

export async function saveVisitorTrackerSettings(patch: Partial<VisitorTrackerSettings>): Promise<VisitorTrackerSettings> {
  const current = await getVisitorTrackerSettings(true);
  const next: VisitorTrackerSettings = {
    ...current,
    ...patch,
    onlineWindowSec: Math.max(15, Math.min(3600, Number(patch.onlineWindowSec ?? current.onlineWindowSec))),
    refreshIntervalSec: Math.max(3, Math.min(3600, Number(patch.refreshIntervalSec ?? current.refreshIntervalSec))),
    heartbeatIntervalSec: Math.max(5, Math.min(300, Number(patch.heartbeatIntervalSec ?? current.heartbeatIntervalSec))),
    retentionDays: Math.max(1, Math.min(3650, Number(patch.retentionDays ?? current.retentionDays))),
    ignoredIps: patch.ignoredIps !== undefined ? String(patch.ignoredIps).trim() : current.ignoredIps,
  };
  const [comp] = await db.select().from(companySettings).limit(1);
  if (comp) {
    const ws = (comp.workspaceModulesConfig as Record<string, any>) || {};
    await db
      .update(companySettings)
      .set({
        workspaceModulesConfig: { ...ws, _visitorTrackerSettings: next },
        updatedAt: new Date(),
      })
      .where(eq(companySettings.id, comp.id));
  }
  cachedTrackerSettings = { data: next, loadedAt: Date.now() };
  return next;
}

export function extractClientIp(req: Request): string {
  const candidates: string[] = [];
  const cf = req.headers['cf-connecting-ip'];
  const trueClient = req.headers['true-client-ip'];
  const xff = req.headers['x-forwarded-for'];
  const xReal = req.headers['x-real-ip'];
  if (typeof cf === 'string' && cf.trim()) candidates.push(cf.trim());
  if (typeof trueClient === 'string' && trueClient.trim()) candidates.push(trueClient.trim());
  if (typeof xff === 'string' && xff.trim()) {
    for (const part of xff.split(',')) {
      if (part.trim()) candidates.push(part.trim());
    }
  }
  if (typeof xReal === 'string' && xReal.trim()) candidates.push(xReal.trim());
  if (req.ip) candidates.push(req.ip);
  if (req.socket?.remoteAddress) candidates.push(req.socket.remoteAddress);

  for (const raw of candidates) {
    let clean = raw.replace(/^::ffff:/i, '').trim();
    // Strip port if IPv4:port
    if (/^\d{1,3}(\.\d{1,3}){3}:\d+$/.test(clean)) {
      clean = clean.split(':')[0];
    }
    if (net.isIP(clean)) return clean;
  }
  return '127.0.0.1';
}

function isLocalOrPrivateIp(ip: string): boolean {
  if (!ip) return true;
  if (ip === '127.0.0.1' || ip === '::1' || ip === 'localhost') return true;
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  const low = ip.toLowerCase();
  if (low.startsWith('fc') || low.startsWith('fd') || low.startsWith('fe80:')) return true;
  return false;
}

export interface AgentClassification {
  visitorType: 'human' | 'bot' | 'suspicious';
  botName: string;
  botCategory: 'search_engine' | 'ai_crawler' | 'social_preview' | 'seo_tool' | 'monitoring' | 'scraper' | '';
  deviceType: 'desktop' | 'mobile' | 'tablet' | 'bot';
  browser: string;
  os: string;
}

const KNOWN_BOT_SIGNATURES: Array<{
  pattern: RegExp;
  name: string;
  category: AgentClassification['botCategory'];
  type: 'bot' | 'suspicious';
}> = [
  // Search engines
  { pattern: /Google-InspectionTool/i, name: 'Google Inspection Tool', category: 'search_engine', type: 'bot' },
  { pattern: /AdsBot-Google/i, name: 'Google AdsBot', category: 'search_engine', type: 'bot' },
  { pattern: /Mediapartners-Google/i, name: 'Google AdSense Bot', category: 'search_engine', type: 'bot' },
  { pattern: /Storebot-Google/i, name: 'Google Storebot', category: 'search_engine', type: 'bot' },
  { pattern: /Googlebot-Image/i, name: 'Googlebot Images', category: 'search_engine', type: 'bot' },
  { pattern: /Googlebot-Video/i, name: 'Googlebot Video', category: 'search_engine', type: 'bot' },
  { pattern: /Googlebot/i, name: 'Googlebot', category: 'search_engine', type: 'bot' },
  { pattern: /Bingbot|bingpreview/i, name: 'Bingbot (Microsoft)', category: 'search_engine', type: 'bot' },
  { pattern: /DuckDuckBot/i, name: 'DuckDuckBot', category: 'search_engine', type: 'bot' },
  { pattern: /Applebot-Extended/i, name: 'Applebot Extended (AI)', category: 'ai_crawler', type: 'bot' },
  { pattern: /Applebot/i, name: 'Applebot', category: 'search_engine', type: 'bot' },
  { pattern: /YandexBot|YandexImages/i, name: 'YandexBot', category: 'search_engine', type: 'bot' },
  { pattern: /Baiduspider/i, name: 'Baiduspider', category: 'search_engine', type: 'bot' },
  { pattern: /Qwantify/i, name: 'Qwantify', category: 'search_engine', type: 'bot' },
  { pattern: /Slurp/i, name: 'Yahoo! Slurp', category: 'search_engine', type: 'bot' },
  { pattern: /PetalBot/i, name: 'PetalBot (Huawei)', category: 'search_engine', type: 'bot' },

  // AI Crawlers
  { pattern: /OAI-SearchBot/i, name: 'OpenAI SearchBot', category: 'ai_crawler', type: 'bot' },
  { pattern: /ChatGPT-User/i, name: 'ChatGPT User Fetcher', category: 'ai_crawler', type: 'bot' },
  { pattern: /GPTBot/i, name: 'GPTBot (OpenAI)', category: 'ai_crawler', type: 'bot' },
  { pattern: /ClaudeBot|Claude-Web|anthropic-ai/i, name: 'ClaudeBot (Anthropic)', category: 'ai_crawler', type: 'bot' },
  { pattern: /PerplexityBot/i, name: 'PerplexityBot', category: 'ai_crawler', type: 'bot' },
  { pattern: /Google-Extended/i, name: 'Google-Extended (Gemini AI)', category: 'ai_crawler', type: 'bot' },
  { pattern: /Bytespider/i, name: 'Bytespider (TikTok/ByteDance)', category: 'ai_crawler', type: 'bot' },
  { pattern: /CCBot/i, name: 'CommonCrawl (CCBot)', category: 'ai_crawler', type: 'bot' },

  // Social previews
  { pattern: /meta-externalagent|facebookexternalhit|Facebot/i, name: 'Meta / Facebook Crawler', category: 'social_preview', type: 'bot' },
  { pattern: /Twitterbot/i, name: 'X / Twitterbot', category: 'social_preview', type: 'bot' },
  { pattern: /LinkedInBot/i, name: 'LinkedInBot', category: 'social_preview', type: 'bot' },
  { pattern: /WhatsApp/i, name: 'WhatsApp Preview', category: 'social_preview', type: 'bot' },
  { pattern: /Discordbot/i, name: 'Discordbot', category: 'social_preview', type: 'bot' },
  { pattern: /Slackbot/i, name: 'Slackbot', category: 'social_preview', type: 'bot' },
  { pattern: /TelegramBot/i, name: 'TelegramBot', category: 'social_preview', type: 'bot' },
  { pattern: /Pinterestbot/i, name: 'Pinterestbot', category: 'social_preview', type: 'bot' },

  // SEO tools
  { pattern: /AhrefsBot/i, name: 'AhrefsBot', category: 'seo_tool', type: 'bot' },
  { pattern: /SemrushBot/i, name: 'SemrushBot', category: 'seo_tool', type: 'bot' },
  { pattern: /MJ12bot/i, name: 'Majestic MJ12bot', category: 'seo_tool', type: 'bot' },
  { pattern: /DotBot/i, name: 'Moz DotBot', category: 'seo_tool', type: 'bot' },
  { pattern: /Screaming Frog/i, name: 'Screaming Frog SEO', category: 'seo_tool', type: 'bot' },
  { pattern: /DataForSeoBot/i, name: 'DataForSeoBot', category: 'seo_tool', type: 'bot' },
  { pattern: /SeznamBot/i, name: 'SeznamBot', category: 'seo_tool', type: 'bot' },

  // Monitoring & automated scrapers
  { pattern: /UptimeRobot/i, name: 'UptimeRobot', category: 'monitoring', type: 'bot' },
  { pattern: /Pingdom/i, name: 'Pingdom Monitor', category: 'monitoring', type: 'bot' },
  { pattern: /Lighthouse|PageSpeed/i, name: 'Google Lighthouse / PageSpeed', category: 'monitoring', type: 'bot' },
  { pattern: /HeadlessChrome|Playwright|Puppeteer|Selenium|PhantomJS/i, name: 'Navigateur Automatisé / Headless', category: 'scraper', type: 'suspicious' },
  { pattern: /^(curl|wget|python-requests|python-urllib|httpx|aiohttp|axios|node-fetch|Go-http-client|Java|okhttp)/i, name: 'Script HTTP / CLI', category: 'scraper', type: 'suspicious' },
  { pattern: /(bot|crawler|spider|scraper|slurp|fetcher|archiver)/i, name: 'Robot Web générique', category: 'scraper', type: 'bot' },
];

export function classifyVisitorAgent(userAgentRaw: string): AgentClassification {
  const ua = String(userAgentRaw || '').trim();
  for (const sig of KNOWN_BOT_SIGNATURES) {
    if (sig.pattern.test(ua)) {
      return {
        visitorType: sig.type,
        botName: sig.name,
        botCategory: sig.category,
        deviceType: 'bot',
        browser: sig.name,
        os: 'Bot / Crawler',
      };
    }
  }

  // Human device/browser/OS extraction
  const isTablet = /iPad|Tablet|PlayBook|Silk|(Android(?!.*Mobile))/i.test(ua);
  const isMobile = !isTablet && /Mobile|iPhone|iPod|Android|Windows Phone|BlackBerry|Opera Mini/i.test(ua);
  const deviceType: AgentClassification['deviceType'] = isTablet ? 'tablet' : isMobile ? 'mobile' : 'desktop';

  let browser = 'Navigateur web';
  if (/Edg\//i.test(ua)) browser = 'Microsoft Edge';
  else if (/OPR\/|Opera/i.test(ua)) browser = 'Opera';
  else if (/SamsungBrowser/i.test(ua)) browser = 'Samsung Internet';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Chrome\/|CriOS/i.test(ua) && !/Edg/i.test(ua)) browser = 'Google Chrome';
  else if (/Safari\//i.test(ua) && !/Chrome|CriOS/i.test(ua)) browser = 'Apple Safari';

  let os = 'Système inconnu';
  if (/Windows NT 10\.0|Windows NT 11\.0/i.test(ua)) os = 'Windows 10/11';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS / iPadOS';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/CrOS/i.test(ua)) os = 'ChromeOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  return {
    visitorType: 'human',
    botName: '',
    botCategory: '',
    deviceType,
    browser,
    os,
  };
}

interface GeoInfo {
  countryCode: string;
  countryName: string;
  region: string;
  city: string;
  latitude: number | null;
  longitude: number | null;
  isp: string;
}

const geoCache = new Map<string, { data: GeoInfo; cachedAt: number }>();

const COUNTRY_CODE_LABELS: Record<string, string> = {
  FR: 'France',
  BE: 'Belgique',
  CH: 'Suisse',
  LU: 'Luxembourg',
  DE: 'Allemagne',
  ES: 'Espagne',
  IT: 'Italie',
  GB: 'Royaume-Uni',
  NL: 'Pays-Bas',
  PT: 'Portugal',
  US: 'États-Unis',
  CA: 'Canada',
  MA: 'Maroc',
  TN: 'Tunisie',
  DZ: 'Algérie',
  CN: 'Chine',
  IE: 'Irlande',
  PL: 'Pologne',
  SE: 'Suède',
};

export async function resolveGeoLocation(req: Request, ip: string, geoLookupEnabled = true): Promise<GeoInfo> {
  // Check CDN/Cloud headers first (AppEngine / Cloud Run / Cloudflare / Vercel)
  const hCountry = String(
    req.headers['cf-ipcountry'] ||
      req.headers['x-appengine-country'] ||
      req.headers['x-vercel-ip-country'] ||
      ''
  )
    .trim()
    .toUpperCase();
  const hRegion = String(
    req.headers['x-appengine-region'] || req.headers['x-vercel-ip-country-region'] || ''
  ).trim();
  const hCity = String(
    req.headers['x-appengine-city'] || req.headers['x-vercel-ip-city'] || ''
  ).trim();
  const hLatLon = String(req.headers['x-appengine-citylatlong'] || '').trim();
  let hdrLat: number | null = null;
  let hdrLon: number | null = null;
  if (hLatLon.includes(',')) {
    const [la, lo] = hLatLon.split(',').map(Number);
    if (Number.isFinite(la) && Number.isFinite(lo)) {
      hdrLat = la;
      hdrLon = lo;
    }
  }

  if (isLocalOrPrivateIp(ip)) {
    return {
      countryCode: hCountry && hCountry !== 'ZZ' ? hCountry : 'LOC',
      countryName: (hCountry && COUNTRY_CODE_LABELS[hCountry]) || 'Réseau local',
      region: hRegion,
      city: hCity || 'Localhost / Interne',
      latitude: hdrLat,
      longitude: hdrLon,
      isp: 'Réseau privé',
    };
  }

  const cached = geoCache.get(ip);
  if (cached && Date.now() - cached.cachedAt < 24 * 3600_000) {
    return cached.data;
  }

  const fallbackHeaderGeo: GeoInfo = {
    countryCode: hCountry && hCountry !== 'ZZ' && hCountry !== 'XX' ? hCountry : '',
    countryName: COUNTRY_CODE_LABELS[hCountry] || hCountry || '',
    region: hRegion,
    city: hCity ? decodeURIComponent(hCity) : '',
    latitude: hdrLat,
    longitude: hdrLon,
    isp: '',
  };

  if (!geoLookupEnabled) {
    return fallbackHeaderGeo;
  }

  try {
    const res = await fetch(
      `http://ip-api.com/json/${encodeURIComponent(ip)}?fields=status,country,countryCode,regionName,city,lat,lon,isp&lang=fr`,
      { signal: AbortSignal.timeout(1300) }
    );
    if (res.ok) {
      const j = (await res.json()) as any;
      if (j?.status === 'success') {
        const info: GeoInfo = {
          countryCode: String(j.countryCode || fallbackHeaderGeo.countryCode || '').toUpperCase(),
          countryName: String(j.country || fallbackHeaderGeo.countryName || ''),
          region: String(j.regionName || fallbackHeaderGeo.region || ''),
          city: String(j.city || fallbackHeaderGeo.city || ''),
          latitude: Number.isFinite(Number(j.lat)) ? Number(j.lat) : fallbackHeaderGeo.latitude,
          longitude: Number.isFinite(Number(j.lon)) ? Number(j.lon) : fallbackHeaderGeo.longitude,
          isp: String(j.isp || ''),
        };
        if (geoCache.size > 2000) geoCache.clear();
        geoCache.set(ip, { data: info, cachedAt: Date.now() });
        return info;
      }
    }
  } catch {
    // fallback silencieux
  }

  return fallbackHeaderGeo;
}

export function formatLocationLabel(geo: { city?: string; region?: string; countryName?: string; countryCode?: string }): string {
  const parts = [geo.city, geo.region, geo.countryName || geo.countryCode].filter(
    (x): x is string => Boolean(x && x.trim())
  );
  return parts.length > 0 ? Array.from(new Set(parts)).join(', ') : 'Localisation inconnue';
}

function isIpIgnored(ip: string, ignoredCsv: string): boolean {
  if (!ignoredCsv.trim()) return false;
  const list = ignoredCsv
    .split(/[\s,;]+/)
    .map((x) => x.trim())
    .filter(Boolean);
  return list.includes(ip);
}

interface RecordVisitInput {
  req: Request;
  sessionKey: string;
  pageType: string;
  path: string;
  pageTitle: string;
  productId?: number | null;
  categoryId?: number | null;
  languageIso?: string;
  source?: string;
  referrer?: string;
  landingUrl?: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  behaviorStage?: string;
  behaviorLabel?: string;
  durationSec?: number;
  customerId?: number | null;
  customerEmail?: string;
  customerName?: string;
  cartItemsCount?: number;
  cartTotalTtc?: number;
  cartItems?: VisitorCartItemSnapshot[];
  exitPath?: string;
  isExit?: boolean;
  details?: string;
  eventType: 'pageview' | 'heartbeat' | 'cart_update' | 'registering' | 'checkout' | 'paying' | 'exit' | 'bot_hit';
}

export async function recordVisitorEvent(input: RecordVisitInput): Promise<{ tracked: boolean; visitorType?: string }> {
  await ensureVisitorTablesReady();
  const settings = await getVisitorTrackerSettings(false);
  if (!settings.enabled) return { tracked: false };

  const ip = extractClientIp(input.req);
  if (isIpIgnored(ip, settings.ignoredIps)) {
    return { tracked: false };
  }

  const ua = String(input.req.headers['user-agent'] || '');
  const agent = classifyVisitorAgent(ua);
  if (agent.visitorType !== 'human' && !settings.trackBots) {
    return { tracked: false };
  }

  const geo = await resolveGeoLocation(input.req, ip, settings.geoLookupEnabled);
  const locationLabel = formatLocationLabel(geo);

  // Verify customerId if provided
  let resolvedCustomerId: number | null = input.customerId ?? null;
  let resolvedCustomerName = String(input.customerName || '').trim().slice(0, 140);
  let resolvedCustomerEmail = String(input.customerEmail || '').trim().slice(0, 180);

  if (resolvedCustomerId && (!resolvedCustomerName || !resolvedCustomerEmail)) {
    try {
      const [cust] = await db
        .select({
          id: customers.id,
          firstName: customers.firstName,
          lastName: customers.lastName,
          email: customers.email,
        })
        .from(customers)
        .where(eq(customers.id, resolvedCustomerId))
        .limit(1);
      if (cust) {
        resolvedCustomerName = `${cust.firstName || ''} ${cust.lastName || ''}`.trim() || cust.email;
        resolvedCustomerEmail = cust.email;
      } else {
        resolvedCustomerId = null;
      }
    } catch {
      resolvedCustomerId = null;
    }
  }

  const sessionKey = String(input.sessionKey || '').trim().slice(0, 120) || `ip-${ip}-${agent.botName || 'anon'}`.slice(0, 120);
  const now = new Date();
  const cleanPath = String(input.path || '/').slice(0, 300);
  const cleanTitle = String(input.pageTitle || '').slice(0, 240);
  const cleanPageType = String(input.pageType || 'home').slice(0, 40);
  const cleanBehaviorStage = String(input.behaviorStage || (cleanPageType === 'product' ? 'viewing_product' : cleanPageType === 'cart' ? 'cart' : 'browsing')).slice(0, 60);
  const cleanBehaviorLabel = String(input.behaviorLabel || '').slice(0, 160);
  const cleanCartItems: VisitorCartItemSnapshot[] | undefined = Array.isArray(input.cartItems)
    ? input.cartItems.slice(0, 40).map((it) => ({
        productId: Number(it.productId || 0),
        variantId: it.variantId ?? null,
        sku: String(it.sku || '').slice(0, 80),
        name: String(it.name || 'Produit').slice(0, 160),
        variantLabel: it.variantLabel ? String(it.variantLabel).slice(0, 120) : undefined,
        qty: Math.max(1, Number(it.qty || 1)),
        unitPriceTtc: Math.max(0, Number(it.unitPriceTtc || 0)),
      }))
    : undefined;
  const isPageNav = input.eventType === 'pageview' || input.eventType === 'bot_hit';
  const cleanExitPath = input.exitPath ? String(input.exitPath).slice(0, 500) : input.isExit ? cleanPath : '';

  const [existing] = await db
    .select()
    .from(visitorSessions)
    .where(eq(visitorSessions.sessionKey, sessionKey))
    .limit(1);

  let sessionId: number;
  if (existing) {
    const [updated] = await db
      .update(visitorSessions)
      .set({
        visitorType: agent.visitorType,
        botName: agent.botName || existing.botName,
        botCategory: agent.botCategory || existing.botCategory,
        customerId: resolvedCustomerId ?? existing.customerId,
        customerName: resolvedCustomerName || existing.customerName,
        customerEmail: resolvedCustomerEmail || existing.customerEmail,
        ipAddress: ip,
        countryCode: geo.countryCode || existing.countryCode,
        countryName: geo.countryName || existing.countryName,
        region: geo.region || existing.region,
        city: geo.city || existing.city,
        latitude: geo.latitude ?? existing.latitude,
        longitude: geo.longitude ?? existing.longitude,
        isp: geo.isp || existing.isp,
        userAgent: ua.slice(0, 500) || existing.userAgent,
        deviceType: agent.deviceType,
        browser: agent.browser || existing.browser,
        os: agent.os || existing.os,
        languageIso: (input.languageIso || existing.languageIso || 'fr').slice(0, 10),
        source: existing.source && existing.source !== 'direct' ? existing.source : (input.source || existing.source || 'direct'),
        referrer: existing.referrer || (input.referrer ? String(input.referrer).slice(0, 500) : ''),
        landingUrl: existing.landingUrl || (input.landingUrl ? String(input.landingUrl).slice(0, 600) : ''),
        utmSource: existing.utmSource || (input.utmSource ? String(input.utmSource).slice(0, 120) : ''),
        utmMedium: existing.utmMedium || (input.utmMedium ? String(input.utmMedium).slice(0, 120) : ''),
        utmCampaign: existing.utmCampaign || (input.utmCampaign ? String(input.utmCampaign).slice(0, 160) : ''),
        currentPath: cleanPath,
        currentPageTitle: cleanTitle || existing.currentPageTitle,
        currentPageType: cleanPageType,
        currentProductId: input.productId !== undefined ? input.productId : existing.currentProductId,
        behaviorStage: cleanBehaviorStage || existing.behaviorStage,
        behaviorLabel: cleanBehaviorLabel || existing.behaviorLabel,
        pageViewsCount: isPageNav ? existing.pageViewsCount + 1 : existing.pageViewsCount,
        cartItemsCount: input.cartItemsCount !== undefined ? Math.max(0, input.cartItemsCount) : existing.cartItemsCount,
        cartTotalTtc: input.cartTotalTtc !== undefined ? Math.max(0, input.cartTotalTtc) : existing.cartTotalTtc,
        cartItemsJson: cleanCartItems !== undefined ? cleanCartItems : existing.cartItemsJson,
        exitPath: cleanExitPath || existing.exitPath,
        exitedAt: input.isExit ? now : (input.eventType === 'pageview' ? null : existing.exitedAt),
        lastSeenAt: now,
      })
      .where(eq(visitorSessions.id, existing.id))
      .returning({ id: visitorSessions.id });
    sessionId = updated?.id ?? existing.id;
  } else {
    const [inserted] = await db
      .insert(visitorSessions)
      .values({
        sessionKey,
        visitorType: agent.visitorType,
        botName: agent.botName,
        botCategory: agent.botCategory,
        customerId: resolvedCustomerId,
        customerName: resolvedCustomerName,
        customerEmail: resolvedCustomerEmail,
        ipAddress: ip,
        countryCode: geo.countryCode,
        countryName: geo.countryName,
        region: geo.region,
        city: geo.city,
        latitude: geo.latitude,
        longitude: geo.longitude,
        isp: geo.isp,
        userAgent: ua.slice(0, 500),
        deviceType: agent.deviceType,
        browser: agent.browser,
        os: agent.os,
        languageIso: (input.languageIso || 'fr').slice(0, 10),
        source: input.source || 'direct',
        referrer: String(input.referrer || '').slice(0, 500),
        landingUrl: String(input.landingUrl || '').slice(0, 600),
        utmSource: String(input.utmSource || '').slice(0, 120),
        utmMedium: String(input.utmMedium || '').slice(0, 120),
        utmCampaign: String(input.utmCampaign || '').slice(0, 160),
        entryPath: cleanPath,
        currentPath: cleanPath,
        currentPageTitle: cleanTitle,
        currentPageType: cleanPageType,
        currentProductId: input.productId ?? null,
        behaviorStage: cleanBehaviorStage,
        behaviorLabel: cleanBehaviorLabel,
        pageViewsCount: 1,
        cartItemsCount: Math.max(0, Number(input.cartItemsCount || 0)),
        cartTotalTtc: Math.max(0, Number(input.cartTotalTtc || 0)),
        cartItemsJson: cleanCartItems || [],
        exitPath: cleanExitPath,
        exitedAt: input.isExit ? now : null,
        firstSeenAt: now,
        lastSeenAt: now,
      })
      .returning({ id: visitorSessions.id });
    sessionId = inserted.id;
  }

  // Write detailed activity log entry (skip heartbeat flood unless explicitly enabled)
  if (input.eventType !== 'heartbeat' || settings.trackHeartbeatsInLogs) {
    await db.insert(visitorActivityLogs).values({
      sessionId,
      sessionKey,
      visitorType: agent.visitorType,
      botName: agent.botName,
      customerId: resolvedCustomerId ?? existing?.customerId ?? null,
      customerEmail: resolvedCustomerEmail || existing?.customerEmail || '',
      ipAddress: ip,
      locationLabel,
      countryCode: geo.countryCode || existing?.countryCode || '',
      pageType: cleanPageType,
      path: cleanPath,
      pageTitle: cleanTitle,
      productId: input.productId ?? null,
      categoryId: input.categoryId ?? null,
      referrer: String(input.referrer || '').slice(0, 500),
      userAgent: ua.slice(0, 500),
      deviceType: agent.deviceType,
      durationSec: Math.max(0, Number(input.durationSec || 0)),
      eventType: input.eventType,
      details: String(input.details || cleanBehaviorLabel || '').slice(0, 400),
    });
  }

  return { tracked: true, visitorType: agent.visitorType };
}

// Middleware passif : capture les robots (Googlebot, Bingbot, GPTBot...) qui lisent le HTML/XML sans exécuter JS
const botHitCooldownMap = new Map<string, number>();

export function passiveBotTrackerMiddleware(req: Request, _res: Response, next: NextFunction) {
  if (req.method !== 'GET') return next();
  if (cachedTrackerSettings && !cachedTrackerSettings.data.enabled) return next();
  const p = req.path || '/';
  if (
    p.startsWith('/api/') ||
    p.startsWith('/admin') ||
    p.startsWith('/assets/') ||
    p.startsWith('/@vite') ||
    p.startsWith('/src/') ||
    p.startsWith('/node_modules/') ||
    /\.(js|css|png|jpg|jpeg|webp|gif|svg|ico|woff2?|ttf|map)$/i.test(p)
  ) {
    return next();
  }

  const ua = String(req.headers['user-agent'] || '');
  const agent = classifyVisitorAgent(ua);
  if (agent.visitorType === 'human') return next();

  const ip = extractClientIp(req);
  const cooldownKey = `${ip}|${agent.botName}|${p}`;
  const now = Date.now();
  const last = botHitCooldownMap.get(cooldownKey) || 0;
  if (now - last < 8000) return next();
  if (botHitCooldownMap.size > 3000) botHitCooldownMap.clear();
  botHitCooldownMap.set(cooldownKey, now);

  const sessionKey = `bot:${(agent.botName || 'crawler').toLowerCase().replace(/[^a-z0-9]+/g, '-')}:${ip}`.slice(0, 120);
  void recordVisitorEvent({
    req,
    sessionKey,
    pageType: p === '/' ? 'home' : p.startsWith('/produit') ? 'product' : p.startsWith('/categorie') ? 'category' : 'cms',
    path: p,
    pageTitle: `Crawl robot (${p})`,
    languageIso: 'fr',
    source: 'seo',
    referrer: String(req.headers.referer || ''),
    eventType: 'bot_hit',
  }).catch(() => {});

  next();
}

// ============================================================================
// PUBLIC STOREFRONT TRACKING ROUTER (/api/storefront)
// ============================================================================
const cartItemSnapshotSchema = z.object({
  productId: z.number().int().nonnegative(),
  variantId: z.number().int().nullable().optional(),
  sku: z.string().max(80).default(''),
  name: z.string().max(160).default('Produit'),
  variantLabel: z.string().max(120).optional(),
  qty: z.number().int().min(1).max(999).default(1),
  unitPriceTtc: z.number().min(0).max(999999).default(0),
});

export function createPublicVisitorTrackingRouter() {
  const router = express.Router();

  router.get('/tracker-config', async (_req, res) => {
    const s = await getVisitorTrackerSettings(false);
    res.json({
      enabled: s.enabled,
      heartbeatIntervalSec: s.heartbeatIntervalSec,
    });
  });

  router.post('/track-view', async (req, res) => {
    const parsed = z
      .object({
        pageType: z.string().min(1).max(40).default('home'),
        path: z.string().min(1).max(300).default('/'),
        pageTitle: z.string().max(240).default(''),
        productId: z.number().int().positive().nullable().optional(),
        categoryId: z.number().int().positive().nullable().optional(),
        languageIso: z.string().max(10).default('fr'),
        source: z.string().max(30).default('direct'),
        referrer: z.string().max(500).default(''),
        landingUrl: z.string().max(600).default(''),
        utmSource: z.string().max(120).default(''),
        utmMedium: z.string().max(120).default(''),
        utmCampaign: z.string().max(160).default(''),
        behaviorStage: z.string().max(60).optional(),
        behaviorLabel: z.string().max(160).optional(),
        sessionKey: z.string().max(120).default(''),
        durationSec: z.number().int().min(0).max(7200).default(0),
        customerId: z.number().int().positive().nullable().optional(),
        customerName: z.string().max(140).default(''),
        customerEmail: z.string().max(180).default(''),
        cartItemsCount: z.number().int().min(0).max(9999).optional(),
        cartTotalTtc: z.number().min(0).max(9999999).optional(),
        cartItems: z.array(cartItemSnapshotSchema).max(40).optional(),
        analyticsConsent: z.boolean().optional(),
        details: z.string().max(400).optional(),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({ error: 'Données de visite invalides.' });
    }

    try {
      const settings = await getVisitorTrackerSettings(false);
      if (!settings.enabled) {
        return res.json({ ok: true, disabled: true });
      }
      const d = parsed.data;
      const safePageType = ['home', 'product', 'category', 'cms', 'cart', 'checkout', 'search', 'contact', 'account'].includes(d.pageType)
        ? d.pageType
        : 'home';
      const safeSource = ['direct', 'seo', 'ads', 'marketplace', 'social', 'newsletter', 'referral', 'other'].includes(d.source)
        ? d.source
        : 'direct';
      const legacySource = ['direct', 'seo', 'marketplace', 'social', 'newsletter', 'other'].includes(safeSource) ? safeSource : 'other';

      const tasks: Promise<any>[] = [
        recordVisitorEvent({
          req,
          sessionKey: d.sessionKey,
          pageType: safePageType,
          path: d.path,
          pageTitle: d.pageTitle,
          productId: d.productId ?? null,
          categoryId: d.categoryId ?? null,
          languageIso: d.languageIso,
          source: safeSource,
          referrer: d.referrer,
          landingUrl: d.landingUrl,
          utmSource: d.utmSource,
          utmMedium: d.utmMedium,
          utmCampaign: d.utmCampaign,
          behaviorStage: d.behaviorStage,
          behaviorLabel: d.behaviorLabel,
          durationSec: d.durationSec,
          customerId: d.customerId ?? null,
          customerName: d.customerName,
          customerEmail: d.customerEmail,
          cartItemsCount: d.cartItemsCount,
          cartTotalTtc: d.cartTotalTtc,
          cartItems: d.cartItems,
          details: d.details,
          eventType: 'pageview',
        }),
      ];

      if (d.analyticsConsent !== false) {
        tasks.push(
          db.insert(pageViews).values({
            pageType: safePageType,
            path: d.path.slice(0, 300),
            pageTitle: d.pageTitle.slice(0, 240),
            productId: d.productId ?? null,
            categoryId: d.categoryId ?? null,
            languageIso: d.languageIso.slice(0, 10).toLowerCase(),
            source: legacySource,
            sessionKey: d.sessionKey.slice(0, 80),
            durationSec: d.durationSec,
          })
        );
      }

      await Promise.all(tasks);
      res.status(201).json({ ok: true });
    } catch (err) {
      console.error('[track-view] error:', err);
      res.status(500).json({ error: extractPgErrorMessage(err) });
    }
  });

  router.post('/track-heartbeat', async (req, res) => {
    const parsed = z
      .object({
        sessionKey: z.string().min(4).max(120),
        pageType: z.string().max(40).default('home'),
        path: z.string().max(300).default('/'),
        pageTitle: z.string().max(240).default(''),
        productId: z.number().int().positive().nullable().optional(),
        categoryId: z.number().int().positive().nullable().optional(),
        languageIso: z.string().max(10).default('fr'),
        behaviorStage: z.string().max(60).optional(),
        behaviorLabel: z.string().max(160).optional(),
        customerId: z.number().int().positive().nullable().optional(),
        customerName: z.string().max(140).default(''),
        customerEmail: z.string().max(180).default(''),
        cartItemsCount: z.number().int().min(0).max(9999).optional(),
        cartTotalTtc: z.number().min(0).max(9999999).optional(),
        cartItems: z.array(cartItemSnapshotSchema).max(40).optional(),
        exitPath: z.string().max(500).optional(),
        isExit: z.boolean().optional(),
        details: z.string().max(400).optional(),
        eventType: z.enum(['heartbeat', 'cart_update', 'registering', 'checkout', 'paying', 'exit']).default('heartbeat'),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({ error: 'Heartbeat invalide.' });
    }

    try {
      const settings = await getVisitorTrackerSettings(false);
      if (!settings.enabled) {
        return res.json({ ok: true, disabled: true });
      }
      const d = parsed.data;
      await recordVisitorEvent({
        req,
        sessionKey: d.sessionKey,
        pageType: d.pageType,
        path: d.path,
        pageTitle: d.pageTitle,
        productId: d.productId ?? null,
        categoryId: d.categoryId ?? null,
        languageIso: d.languageIso,
        behaviorStage: d.behaviorStage,
        behaviorLabel: d.behaviorLabel,
        customerId: d.customerId ?? null,
        customerName: d.customerName,
        customerEmail: d.customerEmail,
        cartItemsCount: d.cartItemsCount,
        cartTotalTtc: d.cartTotalTtc,
        cartItems: d.cartItems,
        exitPath: d.exitPath,
        isExit: d.isExit || d.eventType === 'exit',
        details: d.details,
        eventType: d.eventType,
      });
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: extractPgErrorMessage(err) });
    }
  });

  // POST /api/storefront/track-exit — Compatible navigator.sendBeacon (JSON ou text/plain)
  router.post('/track-exit', express.text({ type: '*/*', limit: '32kb' }), async (req, res) => {
    try {
      const settings = await getVisitorTrackerSettings(false);
      if (!settings.enabled) return res.status(204).end();
      const rawBody = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
      const parsed = z
        .object({
          sessionKey: z.string().min(4).max(120),
          path: z.string().max(300).default('/'),
          pageTitle: z.string().max(240).default(''),
          pageType: z.string().max(40).default('home'),
          exitPath: z.string().max(500).default('/'),
          behaviorStage: z.string().max(60).optional(),
          behaviorLabel: z.string().max(160).optional(),
          customerId: z.number().int().positive().nullable().optional(),
          customerEmail: z.string().max(180).default(''),
          cartItemsCount: z.number().int().min(0).max(9999).optional(),
          cartTotalTtc: z.number().min(0).max(9999999).optional(),
          details: z.string().max(400).optional(),
        })
        .safeParse(rawBody);
      if (!parsed.success) return res.status(204).end();
      const d = parsed.data;
      await recordVisitorEvent({
        req,
        sessionKey: d.sessionKey,
        pageType: d.pageType,
        path: d.path,
        pageTitle: d.pageTitle,
        behaviorStage: d.behaviorStage,
        behaviorLabel: d.behaviorLabel,
        customerId: d.customerId ?? null,
        customerEmail: d.customerEmail,
        cartItemsCount: d.cartItemsCount,
        cartTotalTtc: d.cartTotalTtc,
        exitPath: d.exitPath || d.path,
        isExit: true,
        details: d.details || `Page de sortie : ${d.exitPath || d.path}`,
        eventType: 'exit',
      });
    } catch {
      // ignore beacon errors silently
    }
    res.status(204).end();
  });

  return router;
}

// ============================================================================
// ADMIN VISITOR TRACKING ROUTER (/api/visitors/*)
// ============================================================================
function computePeriodStart(period: string, startDate?: string, endDate?: string): { start?: Date; end?: Date } {
  const now = new Date();
  if (period === 'custom') {
    const start = startDate ? new Date(`${startDate}T00:00:00.000Z`) : undefined;
    const end = endDate ? new Date(`${endDate}T23:59:59.999Z`) : undefined;
    return {
      start: start && !Number.isNaN(start.getTime()) ? start : undefined,
      end: end && !Number.isNaN(end.getTime()) ? end : undefined,
    };
  }
  if (period === 'all') return {};
  const d = new Date(now);
  if (period === 'today') {
    d.setHours(0, 0, 0, 0);
    return { start: d };
  }
  if (period === '24h') {
    return { start: new Date(now.getTime() - 24 * 3600_000) };
  }
  if (period === '7d') {
    return { start: new Date(now.getTime() - 7 * 86400_000) };
  }
  if (period === '30d') {
    return { start: new Date(now.getTime() - 30 * 86400_000) };
  }
  if (period === '90d') {
    return { start: new Date(now.getTime() - 90 * 86400_000) };
  }
  return { start: new Date(now.getTime() - 7 * 86400_000) };
}

export function createVisitorTrackingAdminRouter(
  enforcePermission: (req: AuthRequest, res: Response, mod: string, action: 'read' | 'write' | 'delete') => boolean,
  logEmployeeAction: (req: AuthRequest, action: string, resource: string, details: string) => Promise<void>
) {
  const router = express.Router();

  // GET /api/visitors/live
  router.get('/visitors/live', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'sales_tools', 'read') && !enforcePermission(req, res, 'orders', 'read')) {
      return;
    }
    try {
      await ensureVisitorTablesReady();
      const settings = await getVisitorTrackerSettings(false);
      const overrideWin = Number(req.query.windowSec);
      const windowSec = Number.isFinite(overrideWin) && overrideWin >= 15 && overrideWin <= 3600
        ? overrideWin
        : settings.onlineWindowSec;

      const cutoff = new Date(Date.now() - windowSec * 1000);
      const onlineRows = await db
        .select()
        .from(visitorSessions)
        .where(gte(visitorSessions.lastSeenAt, cutoff))
        .orderBy(desc(visitorSessions.lastSeenAt))
        .limit(400);

      const recentEvents = await db
        .select()
        .from(visitorActivityLogs)
        .orderBy(desc(visitorActivityLogs.createdAt))
        .limit(50);

      const humansOnline = onlineRows.filter((r) => r.visitorType === 'human');
      const botsOnline = onlineRows.filter((r) => r.visitorType !== 'human');
      const customersOnline = humansOnline.filter((r) => Boolean(r.customerId));
      const anonymousOnline = humansOnline.filter((r) => !r.customerId);
      const activeCarts = humansOnline.filter((r) => Number(r.cartItemsCount || 0) > 0);
      const activeCartsValueTtc = activeCarts.reduce((s, r) => s + Number(r.cartTotalTtc || 0), 0);
      const registeringOnline = humansOnline.filter((r) => r.behaviorStage === 'registering' || r.behaviorStage === 'logging_in').length;
      const payingOnline = humansOnline.filter((r) => ['checkout', 'paying', 'payment_module_redirect'].includes(r.behaviorStage)).length;

      // Today quick counters
      const startToday = new Date();
      startToday.setHours(0, 0, 0, 0);
      const [todayStats] = await db
        .select({
          totalSessionsToday: count(),
          humansToday: sql<number>`count(*) filter (where ${visitorSessions.visitorType} = 'human')`,
          botsToday: sql<number>`count(*) filter (where ${visitorSessions.visitorType} != 'human')`,
          customersToday: sql<number>`count(*) filter (where ${visitorSessions.customerId} is not null)`,
        })
        .from(visitorSessions)
        .where(gte(visitorSessions.lastSeenAt, startToday));

      res.json({
        windowSec,
        serverTime: new Date().toISOString(),
        callerIp: extractClientIp(req),
        settings,
        counts: {
          totalOnline: onlineRows.length,
          humansOnline: humansOnline.length,
          customersOnline: customersOnline.length,
          anonymousOnline: anonymousOnline.length,
          botsOnline: botsOnline.length,
          activeCartsCount: activeCarts.length,
          activeCartsValueTtc: Number(activeCartsValueTtc.toFixed(2)),
          registeringOnline,
          payingOnline,
          totalSessionsToday: Number(todayStats?.totalSessionsToday || 0),
          humansToday: Number(todayStats?.humansToday || 0),
          botsToday: Number(todayStats?.botsToday || 0),
          customersToday: Number(todayStats?.customersToday || 0),
        },
        sessions: onlineRows,
        recentEvents,
      });
    } catch (e: unknown) {
      res.status(500).json({ error: extractPgErrorMessage(e) });
    }
  });

  // GET /api/visitors/sessions — Historique filtrable + statistiques par période
  router.get('/visitors/sessions', async (req: AuthRequest, res) => {
    try {
      await ensureVisitorTablesReady();
      const typeFilter = String(req.query.type || 'all'); // all | human | bot | customer | suspicious
      const period = String(req.query.period || '7d');
      const startDate = req.query.startDate ? String(req.query.startDate) : undefined;
      const endDate = req.query.endDate ? String(req.query.endDate) : undefined;
      const search = String(req.query.search || '').trim();
      const limit = Math.min(500, Math.max(20, Number(req.query.limit || 200)));

      const bounds = computePeriodStart(period, startDate, endDate);
      const conds: SQL[] = [];
      if (bounds.start) conds.push(gte(visitorSessions.lastSeenAt, bounds.start));
      if (bounds.end) conds.push(lte(visitorSessions.lastSeenAt, bounds.end));

      if (typeFilter === 'human') {
        conds.push(eq(visitorSessions.visitorType, 'human'));
      } else if (typeFilter === 'bot') {
        conds.push(sql`${visitorSessions.visitorType} != 'human'`);
      } else if (typeFilter === 'suspicious') {
        conds.push(eq(visitorSessions.visitorType, 'suspicious'));
      } else if (typeFilter === 'customer') {
        conds.push(sql`${visitorSessions.customerId} is not null`);
      }

      if (search) {
        const pattern = `%${search}%`;
        const searchOr = or(
          ilike(visitorSessions.ipAddress, pattern),
          ilike(visitorSessions.customerName, pattern),
          ilike(visitorSessions.customerEmail, pattern),
          ilike(visitorSessions.botName, pattern),
          ilike(visitorSessions.city, pattern),
          ilike(visitorSessions.countryName, pattern),
          ilike(visitorSessions.currentPath, pattern),
          ilike(visitorSessions.currentPageTitle, pattern)
        );
        if (searchOr) conds.push(searchOr);
      }

      const rows = conds.length > 0
        ? await db.select().from(visitorSessions).where(and(...conds)).orderBy(desc(visitorSessions.lastSeenAt)).limit(limit)
        : await db.select().from(visitorSessions).orderBy(desc(visitorSessions.lastSeenAt)).limit(limit);

      // Compute summary on matched period
      const uniqueIps = new Set(rows.map((r) => r.ipAddress).filter(Boolean)).size;
      const humansCount = rows.filter((r) => r.visitorType === 'human').length;
      const botsCount = rows.filter((r) => r.visitorType !== 'human').length;
      const customersCount = rows.filter((r) => Boolean(r.customerId)).length;
      const totalPageViews = rows.reduce((s, r) => s + Number(r.pageViewsCount || 0), 0);

      const botMap = new Map<string, { name: string; category: string; count: number; pages: number }>();
      const countryMap = new Map<string, { code: string; name: string; count: number }>();
      const pageMap = new Map<string, { path: string; title: string; count: number }>();
      const deviceMap = new Map<string, number>();

      for (const r of rows) {
        if (r.visitorType !== 'human') {
          const bName = r.botName || 'Robot générique';
          const cur = botMap.get(bName) || { name: bName, category: r.botCategory || 'bot', count: 0, pages: 0 };
          cur.count += 1;
          cur.pages += Number(r.pageViewsCount || 1);
          botMap.set(bName, cur);
        }
        const cKey = r.countryCode || '—';
        const cCur = countryMap.get(cKey) || { code: cKey, name: r.countryName || cKey, count: 0 };
        cCur.count += 1;
        countryMap.set(cKey, cCur);

        const pKey = r.currentPath || '/';
        const pCur = pageMap.get(pKey) || { path: pKey, title: r.currentPageTitle || pKey, count: 0 };
        pCur.count += 1;
        pageMap.set(pKey, pCur);

        deviceMap.set(r.deviceType || 'desktop', (deviceMap.get(r.deviceType || 'desktop') || 0) + 1);
      }

      res.json({
        sessions: rows,
        summary: {
          totalSessions: rows.length,
          uniqueIps,
          humansCount,
          botsCount,
          customersCount,
          totalPageViews,
          topBots: Array.from(botMap.values()).sort((a, b) => b.count - a.count).slice(0, 12),
          topCountries: Array.from(countryMap.values()).sort((a, b) => b.count - a.count).slice(0, 12),
          topCurrentPages: Array.from(pageMap.values()).sort((a, b) => b.count - a.count).slice(0, 12),
          byDevice: Array.from(deviceMap.entries()).map(([device, count]) => ({ device, count })),
        },
      });
    } catch (e: unknown) {
      res.status(500).json({ error: extractPgErrorMessage(e) });
    }
  });

  // GET /api/visitors/sessions/:id/history — Parcours complet d'un visiteur / client / robot
  router.get('/visitors/sessions/:id/history', async (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Identifiant session invalide.' });
    }
    try {
      await ensureVisitorTablesReady();
      const [session] = await db.select().from(visitorSessions).where(eq(visitorSessions.id, id)).limit(1);
      if (!session) return res.status(404).json({ error: 'Session introuvable.' });

      const history = await db
        .select()
        .from(visitorActivityLogs)
        .where(eq(visitorActivityLogs.sessionKey, session.sessionKey))
        .orderBy(desc(visitorActivityLogs.createdAt))
        .limit(300);

      let customerDetails: { id: number; name: string; email: string; phone: string; city: string; ordersCount: number; totalSpentTtc: number } | null = null;
      if (session.customerId) {
        const [cust] = await db.select().from(customers).where(eq(customers.id, session.customerId)).limit(1);
        if (cust) {
          const custOrders = await db
            .select({ id: orders.id, totalTtc: orders.totalTtc })
            .from(orders)
            .where(eq(orders.customerId, cust.id));
          customerDetails = {
            id: cust.id,
            name: `${cust.firstName || ''} ${cust.lastName || ''}`.trim() || cust.email,
            email: cust.email,
            phone: cust.phone || '',
            city: cust.city || '',
            ordersCount: custOrders.length,
            totalSpentTtc: Number(custOrders.reduce((s, o) => s + Number(o.totalTtc || 0), 0).toFixed(2)),
          };
        }
      }

      res.json({ session, customerDetails, history });
    } catch (e: unknown) {
      res.status(500).json({ error: extractPgErrorMessage(e) });
    }
  });

  // GET /api/visitors/logs — Journaux bruts des passages pages & robots
  router.get('/visitors/logs', async (req: AuthRequest, res) => {
    try {
      await ensureVisitorTablesReady();
      const typeFilter = String(req.query.type || 'all');
      const period = String(req.query.period || '7d');
      const startDate = req.query.startDate ? String(req.query.startDate) : undefined;
      const endDate = req.query.endDate ? String(req.query.endDate) : undefined;
      const search = String(req.query.search || '').trim();
      const limit = Math.min(600, Math.max(20, Number(req.query.limit || 250)));

      const bounds = computePeriodStart(period, startDate, endDate);
      const conds: SQL[] = [];
      if (bounds.start) conds.push(gte(visitorActivityLogs.createdAt, bounds.start));
      if (bounds.end) conds.push(lte(visitorActivityLogs.createdAt, bounds.end));

      if (typeFilter === 'human') conds.push(eq(visitorActivityLogs.visitorType, 'human'));
      else if (typeFilter === 'bot') conds.push(sql`${visitorActivityLogs.visitorType} != 'human'`);
      else if (typeFilter === 'customer') conds.push(sql`${visitorActivityLogs.customerId} is not null`);

      if (search) {
        const pattern = `%${search}%`;
        const searchOr = or(
          ilike(visitorActivityLogs.ipAddress, pattern),
          ilike(visitorActivityLogs.customerEmail, pattern),
          ilike(visitorActivityLogs.botName, pattern),
          ilike(visitorActivityLogs.path, pattern),
          ilike(visitorActivityLogs.pageTitle, pattern),
          ilike(visitorActivityLogs.locationLabel, pattern),
          ilike(visitorActivityLogs.details, pattern)
        );
        if (searchOr) conds.push(searchOr);
      }

      const logs = conds.length > 0
        ? await db.select().from(visitorActivityLogs).where(and(...conds)).orderBy(desc(visitorActivityLogs.createdAt)).limit(limit)
        : await db.select().from(visitorActivityLogs).orderBy(desc(visitorActivityLogs.createdAt)).limit(limit);

      res.json({ logs });
    } catch (e: unknown) {
      res.status(500).json({ error: extractPgErrorMessage(e) });
    }
  });

  // GET / PUT /api/visitors/settings
  router.get('/visitors/settings', async (_req: AuthRequest, res) => {
    const settings = await getVisitorTrackerSettings(false);
    res.json({ settings });
  });

  router.put('/visitors/settings', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'sales_tools', 'write') && !enforcePermission(req, res, 'settings', 'write')) {
      return;
    }
    const parsed = visitorSettingsSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Paramètres de suivi invalides.', details: parsed.error.flatten() });
    }
    try {
      const updated = await saveVisitorTrackerSettings(parsed.data);
      await logEmployeeAction(
        req,
        'update',
        'visitor_tracker_settings',
        `Paramétrage Visiteurs en ligne enregistré (rafraîchissement ${updated.refreshIntervalSec}s, fenêtre live ${updated.onlineWindowSec}s)`
      );
      res.json({ settings: updated });
    } catch (e: unknown) {
      res.status(500).json({ error: e instanceof Error ? e.message : 'Erreur sauvegarde paramètres.' });
    }
  });

  // DELETE /api/visitors/sessions/:id — Supprimer une session individuelle + ses logs
  router.delete('/visitors/sessions/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'delete')) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID invalide.' });
    try {
      await db.delete(visitorSessions).where(eq(visitorSessions.id, id));
      res.json({ ok: true });
    } catch (e: unknown) {
      res.status(500).json({ error: e instanceof Error ? e.message : 'Erreur suppression session.' });
    }
  });

  // POST /api/visitors/purge — Suppression ciblée par période (logs & optionnellement sessions)
  router.post('/visitors/purge', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'delete')) return;
    const parsed = z
      .object({
        target: z.enum(['logs', 'sessions', 'both']).default('both'),
        visitorType: z.enum(['all', 'human', 'bot']).default('all'),
        mode: z.enum(['all', 'older_than_days', 'date_range']),
        olderThanDays: z.number().min(0).max(3650).optional(),
        startDate: z.string().optional(),
        endDate: z.string().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Paramètres de purge invalides.' });
    }

    const { target, visitorType, mode, olderThanDays, startDate, endDate } = parsed.data;
    try {
      const buildDateCond = (col: any): SQL | undefined => {
        if (mode === 'all') return undefined;
        if (mode === 'older_than_days') {
          const days = Number(olderThanDays ?? 0);
          if (days <= 0) return undefined;
          return lt(col, new Date(Date.now() - days * 86400_000));
        }
        const conds: SQL[] = [];
        if (startDate) {
          const d = new Date(`${startDate}T00:00:00.000Z`);
          if (!Number.isNaN(d.getTime())) conds.push(gte(col, d));
        }
        if (endDate) {
          const d = new Date(`${endDate}T23:59:59.999Z`);
          if (!Number.isNaN(d.getTime())) conds.push(lte(col, d));
        }
        return conds.length > 1 ? and(...conds) : conds[0];
      };

      const buildTypeCond = (col: any): SQL | undefined => {
        if (visitorType === 'human') return eq(col, 'human');
        if (visitorType === 'bot') return sql`${col} != 'human'`;
        return undefined;
      };

      let deletedLogs = 0;
      let deletedSessions = 0;

      if (target === 'logs' || target === 'both') {
        const c1 = buildDateCond(visitorActivityLogs.createdAt);
        const c2 = buildTypeCond(visitorActivityLogs.visitorType);
        const whereCond = c1 && c2 ? and(c1, c2) : c1 || c2;
        const rows = whereCond
          ? await db.delete(visitorActivityLogs).where(whereCond).returning({ id: visitorActivityLogs.id })
          : await db.delete(visitorActivityLogs).returning({ id: visitorActivityLogs.id });
        deletedLogs = rows.length;
      }

      if (target === 'sessions' || target === 'both') {
        const c1 = buildDateCond(visitorSessions.lastSeenAt);
        const c2 = buildTypeCond(visitorSessions.visitorType);
        const whereCond = c1 && c2 ? and(c1, c2) : c1 || c2;
        const rows = whereCond
          ? await db.delete(visitorSessions).where(whereCond).returning({ id: visitorSessions.id })
          : await db.delete(visitorSessions).returning({ id: visitorSessions.id });
        deletedSessions = rows.length;
      }

      await logEmployeeAction(
        req,
        'purge',
        'visitor_logs',
        `Purge visiteurs [${target} / ${visitorType} / ${mode}] : ${deletedLogs} log(s), ${deletedSessions} session(s) supprimée(s)`
      );

      res.json({ ok: true, deletedLogs, deletedSessions, totalDeleted: deletedLogs + deletedSessions });
    } catch (e: unknown) {
      res.status(500).json({ error: e instanceof Error ? e.message : 'Erreur purge logs visiteurs.' });
    }
  });

  return router;
}
