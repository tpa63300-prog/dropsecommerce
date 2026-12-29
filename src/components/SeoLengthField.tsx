import React from 'react';

export const GOOGLE_PRODUCT_TITLE_MAX = 70;
export const PRESTASHOP_PRODUCT_TITLE_MAX = 128;
export const GOOGLE_META_TITLE_MAX = 60;
export const GOOGLE_META_DESC_MAX = 155;

export function stripMetaSpecialChars(raw: string): string {
  if (!raw) return '';
  return String(raw)
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, ' et ')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;|&gt;/gi, ' ')
    .replace(/&#\d+;/g, ' ')
    .replace(/&[a-z]+;/gi, ' ')
    .replace(/[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}\u{2300}-\u{23FF}\u{FE00}-\u{FE0F}\u{200D}]/gu, '')
    .replace(/[•·▪▸►▶✓✔★☆◆◇■□●○※†‡§¶~^|`<>[\]{}\\]/g, ' ')
    .replace(/\s{2,}/g, ' ');
}

export function getSeoInputClasses(length: number, max: number, baseClass = 'w-full px-3 py-2 text-sm border rounded-md transition-colors'): string {
  if (length > max) {
    return `${baseClass} bg-red-100 border-red-500 text-red-950 font-medium focus:border-red-600 focus:ring-red-500`;
  }
  return `${baseClass} bg-white border-slate-300`;
}

export const SeoCounterBadge: React.FC<{
  length: number;
  max: number;
  label: string;
}> = ({ length, max, label }) => {
  const over = length > max;
  return (
    <span
      className={`text-[11px] font-semibold font-mono px-2 py-0.5 rounded border whitespace-nowrap ${
        over
          ? 'bg-red-100 text-red-800 border-red-300'
          : 'bg-slate-50 text-slate-600 border-slate-200'
      }`}
    >
      {length} / {label}
      {over ? ' · Dépassé' : ''}
    </span>
  );
};
