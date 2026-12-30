import React from 'react';
import { HighlightText } from './HighlightText.tsx';

export interface ProductIdentifiersStackProps {
  sku?: string | null;
  supplierSku?: string | null;
  ean13?: string | null;
  supplierEan13?: string | null;
  mpn?: string | null;
  supplierMpn?: string | null;
  query?: string | null;
  variantsCount?: number;
  className?: string;
}

/**
 * Affiche les identifiants boutique & fournisseur empilés dans l'ordre strict :
 *   1) SKU boutique . SKU fournisseur (fond gris, texte plus petit)
 *   2) EAN boutique . EAN fournisseur (fond gris, texte plus petit)
 *   3) MPN boutique . MPN fournisseur (fond gris, texte plus petit)
 * Surligne en jaune toute correspondance avec `query` (boutique ou fournisseur).
 */
export const ProductIdentifiersStack: React.FC<ProductIdentifiersStackProps> = ({
  sku,
  supplierSku,
  ean13,
  supplierEan13,
  mpn,
  supplierMpn,
  query,
  variantsCount,
  className = '',
}) => {
  const cleanSku = (sku || '').trim();
  const cleanSupSku = (supplierSku || '').trim();
  const cleanEan = (ean13 || '').trim();
  const cleanSupEan = (supplierEan13 || '').trim();
  const cleanMpn = (mpn || '').trim();
  const cleanSupMpn = (supplierMpn || '').trim();

  const hasSkuRow = Boolean(cleanSku || cleanSupSku);
  const hasEanRow = Boolean(cleanEan || cleanSupEan);
  const hasMpnRow = Boolean(cleanMpn || cleanSupMpn);

  if (!hasSkuRow && !hasEanRow && !hasMpnRow && !(variantsCount && variantsCount > 0)) {
    return null;
  }

  return (
    <div className={`flex flex-col gap-0.5 mt-1 ${className}`}>
      {hasSkuRow && (
        <div className="flex flex-wrap items-center gap-1 font-mono text-[11px] leading-tight text-slate-700">
          <span className="font-sans text-[10px] font-medium text-slate-400">SKU</span>
          <span className="font-semibold text-slate-800">
            {cleanSku ? <HighlightText text={cleanSku} query={query} /> : <span className="text-slate-300">—</span>}
          </span>
          {cleanSupSku && (
            <>
              <span className="text-slate-400 font-sans">.</span>
              <span
                title="SKU fournisseur"
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-200/90 border border-slate-300/80 text-slate-700 font-mono text-[9.5px] leading-none"
              >
                <span className="font-sans text-slate-500">Fourn.</span>
                <HighlightText text={cleanSupSku} query={query} />
              </span>
            </>
          )}
        </div>
      )}

      {hasEanRow && (
        <div className="flex flex-wrap items-center gap-1 font-mono text-[11px] leading-tight text-slate-600">
          <span className="font-sans text-[10px] font-medium text-slate-400">EAN</span>
          <span>
            {cleanEan ? <HighlightText text={cleanEan} query={query} /> : <span className="text-slate-300">—</span>}
          </span>
          {cleanSupEan && (
            <>
              <span className="text-slate-400 font-sans">.</span>
              <span
                title="EAN fournisseur"
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-200/90 border border-slate-300/80 text-slate-700 font-mono text-[9.5px] leading-none"
              >
                <span className="font-sans text-slate-500">Fourn.</span>
                <HighlightText text={cleanSupEan} query={query} />
              </span>
            </>
          )}
        </div>
      )}

      {hasMpnRow && (
        <div className="flex flex-wrap items-center gap-1 font-mono text-[11px] leading-tight text-indigo-700">
          <span className="font-sans text-[10px] font-medium text-indigo-400">MPN</span>
          <span>
            {cleanMpn ? <HighlightText text={cleanMpn} query={query} /> : <span className="text-slate-300">—</span>}
          </span>
          {cleanSupMpn && (
            <>
              <span className="text-slate-400 font-sans">.</span>
              <span
                title="MPN fournisseur"
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-200/90 border border-slate-300/80 text-slate-700 font-mono text-[9.5px] leading-none"
              >
                <span className="font-sans text-slate-500">Fourn.</span>
                <HighlightText text={cleanSupMpn} query={query} />
              </span>
            </>
          )}
        </div>
      )}

      {variantsCount !== undefined && variantsCount > 0 && (
        <div className="text-[10px] font-sans text-slate-400 leading-tight">
          {variantsCount} déclinaison{variantsCount > 1 ? 's' : ''}
        </div>
      )}
    </div>
  );
};
