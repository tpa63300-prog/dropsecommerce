import { MARKETPLACE_LABELS, type MarketplaceStockEntry, type RefundMode } from '../types/erp';

export interface MarketplaceVisualMeta {
  code: string;
  name: string;
  shortTag: string;
  bgColor: string;
  textColor: string;
  borderColor: string;
}

const CUSTOM_MARKETPLACE_META: Record<string, Omit<MarketplaceVisualMeta, 'code' | 'name'>> = {
  amazon: { shortTag: 'AMZ', bgColor: '#FFF7ED', textColor: '#C2410C', borderColor: '#FDBA74' },
  cdiscount: { shortTag: 'CDIS', bgColor: '#EFF6FF', textColor: '#1D4ED8', borderColor: '#93C5FD' },
  ebay: { shortTag: 'eBay', bgColor: '#FEF2F2', textColor: '#B91C1C', borderColor: '#FCA5A5' },
  fnac: { shortTag: 'FNAC', bgColor: '#FEFCE8', textColor: '#A16207', borderColor: '#FDE047' },
  darty: { shortTag: 'DRT', bgColor: '#FEF2F2', textColor: '#DC2626', borderColor: '#FCA5A5' },
  rakuten: { shortTag: 'RKT', bgColor: '#FDF2F8', textColor: '#BE185D', borderColor: '#F9A8D4' },
  leroy_merlin: { shortTag: 'LM', bgColor: '#F0FDF4', textColor: '#15803D', borderColor: '#86EFAC' },
  manomano: { shortTag: 'MM', bgColor: '#ECFEFF', textColor: '#0E7490', borderColor: '#67E8F9' },
  la_redoute: { shortTag: 'LR', bgColor: '#F8FAFC', textColor: '#0F172A', borderColor: '#CBD5E1' },
  boulanger: { shortTag: 'BLG', bgColor: '#FFF7ED', textColor: '#EA580C', borderColor: '#FDBA74' },
  conforama: { shortTag: 'CONF', bgColor: '#FEF2F2', textColor: '#B91C1C', borderColor: '#FCA5A5' },
  but: { shortTag: 'BUT', bgColor: '#FEF2F2', textColor: '#DC2626', borderColor: '#FCA5A5' },
  carrefour: { shortTag: 'CRF', bgColor: '#EFF6FF', textColor: '#1D4ED8', borderColor: '#93C5FD' },
  auchan: { shortTag: 'AUC', bgColor: '#FEF2F2', textColor: '#DC2626', borderColor: '#FCA5A5' },
  leclerc: { shortTag: 'ELC', bgColor: '#EFF6FF', textColor: '#1E40AF', borderColor: '#93C5FD' },
  backmarket: { shortTag: 'BM', bgColor: '#F0FDF4', textColor: '#166534', borderColor: '#86EFAC' },
  decathlon: { shortTag: 'DEC', bgColor: '#EFF6FF', textColor: '#0369A1', borderColor: '#7DD3FC' },
  zalando: { shortTag: 'ZAL', bgColor: '#FFF7ED', textColor: '#EA580C', borderColor: '#FDBA74' },
  otto: { shortTag: 'OTTO', bgColor: '#FEF2F2', textColor: '#B91C1C', borderColor: '#FCA5A5' },
  kaufland: { shortTag: 'KAUF', bgColor: '#FEF2F2', textColor: '#991B1B', borderColor: '#FCA5A5' },
  bol_com: { shortTag: 'BOL', bgColor: '#EFF6FF', textColor: '#1D4ED8', borderColor: '#93C5FD' },
  allegro: { shortTag: 'ALG', bgColor: '#FFF7ED', textColor: '#EA580C', borderColor: '#FDBA74' },
  temu: { shortTag: 'TEMU', bgColor: '#FFF7ED', textColor: '#C2410C', borderColor: '#FDBA74' },
  aliexpress: { shortTag: 'ALI', bgColor: '#FEF2F2', textColor: '#DC2626', borderColor: '#FCA5A5' },
  tiktok_shop: { shortTag: 'TT', bgColor: '#F8FAFC', textColor: '#0F172A', borderColor: '#CBD5E1' },
  etsy: { shortTag: 'ETSY', bgColor: '#FFF7ED', textColor: '#C2410C', borderColor: '#FDBA74' },
  miravia: { shortTag: 'MRV', bgColor: '#FDF2F8', textColor: '#9D174D', borderColor: '#F9A8D4' },
  worten: { shortTag: 'WRT', bgColor: '#FEF2F2', textColor: '#DC2626', borderColor: '#FCA5A5' },
};

export function normalizeMarketplaceCode(raw: string | null | undefined): string {
  const s = (raw || '').trim().toLowerCase().replace(/^mp_/, '');
  if (!s) return '';
  if (s.startsWith('amazon')) return 'amazon';
  if (s.startsWith('cdiscount') || s.includes('octopia')) return 'cdiscount';
  if (s.startsWith('ebay')) return 'ebay';
  if (s.startsWith('fnac_be')) return 'fnac_be';
  if (s.startsWith('fnac')) return 'fnac';
  if (s.startsWith('darty')) return 'darty';
  if (s.startsWith('rakuten')) return 'rakuten';
  if (s.startsWith('manomano')) return 'manomano';
  if (s.startsWith('leroy_merlin') || s.includes('adeo')) return 'leroy_merlin';
  if (s.startsWith('temu')) return 'temu';
  if (s.startsWith('aliexpress')) return 'aliexpress';
  if (s.startsWith('zalando')) return 'zalando';
  if (s.startsWith('bol')) return 'bol_com';
  return s;
}

export function getMarketplaceVisualMeta(code: string | null | undefined): MarketplaceVisualMeta {
  const raw = (code || '').trim().toLowerCase();
  const normalized = normalizeMarketplaceCode(raw);
  const name = MARKETPLACE_LABELS[raw] || MARKETPLACE_LABELS[normalized] || (raw ? raw.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) : 'Marketplace');
  const style = CUSTOM_MARKETPLACE_META[raw] || CUSTOM_MARKETPLACE_META[normalized];
  if (style) {
    return { code: raw || normalized, name, ...style };
  }
  const shortTag = name
    .replace(/[^A-Za-z0-9 ]/g, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w.slice(0, 2).toUpperCase())
    .join('')
    .slice(0, 4) || 'MKT';
  return {
    code: raw || normalized,
    name,
    shortTag,
    bgColor: '#F5F3FF',
    textColor: '#6D28D9',
    borderColor: '#C4B5FD',
  };
}

export function getAllSelectableMarketplaces(): { code: string; name: string }[] {
  return Object.entries(MARKETPLACE_LABELS)
    .filter(([k]) => k !== 'boutique_directe' && k !== 'sur_place')
    .map(([code, name]) => ({ code, name }));
}

export function findMarketplaceStockEntry(
  entries: MarketplaceStockEntry[] | undefined | null,
  marketplaceCode: string | null | undefined,
  matchByFamily = true,
): MarketplaceStockEntry | undefined {
  if (!entries || entries.length === 0 || !marketplaceCode) return undefined;
  const raw = marketplaceCode.trim().toLowerCase().replace(/^mp_/, '');
  const exact = entries.find((e) => (e.marketplaceCode || '').trim().toLowerCase().replace(/^mp_/, '') === raw);
  if (exact) return exact;
  if (!matchByFamily) return undefined;
  const norm = normalizeMarketplaceCode(raw);
  return entries.find((e) => normalizeMarketplaceCode(e.marketplaceCode) === norm);
}

export function sumMarketplaceStock(entries: MarketplaceStockEntry[] | undefined | null): number {
  if (!entries || entries.length === 0) return 0;
  return entries.reduce((sum, e) => sum + Math.max(0, Number(e.quantity) || 0), 0);
}

export const REFUND_MODE_LABELS: Record<RefundMode, string> = {
  none: 'Aucun (statut standard)',
  virement_rib: 'Virement bancaire (RIB client)',
  cheque: 'Chèque bancaire',
  cb: 'Carte bancaire (CB / TPE)',
  paypal: 'PayPal',
  avoir: 'Avoir client / Bon d’achat',
  especes: 'Espèces / Caisse',
  autre: 'Autre mode de remboursement',
};

export function isSafeHttpUrl(raw: string | null | undefined): boolean {
  if (!raw || typeof raw !== 'string') return false;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}
