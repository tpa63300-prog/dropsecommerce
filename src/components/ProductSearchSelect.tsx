import React, { useMemo, useState, useRef, useEffect } from 'react';
import { Check, ChevronDown, Package, Search, X } from 'lucide-react';
import type { Product } from '../types/erp.ts';

interface Props {
  products: Product[];
  value: number | null;
  onChange: (productId: number | null, product: Product | null) => void;
  freeOptionLabel?: string;
  placeholder?: string;
  includeDrafts?: boolean;
  className?: string;
}

export const ProductSearchSelect: React.FC<Props> = ({
  products,
  value,
  onChange,
  freeOptionLabel = 'Sans produit (création libre)',
  placeholder = 'Rechercher par SKU ou nom de produit...',
  includeDrafts = false,
  className = '',
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const eligibleProducts = useMemo(
    () => (includeDrafts ? products : products.filter((p) => !p.isDraft)),
    [products, includeDrafts]
  );

  const selectedProduct = useMemo(
    () => (value != null ? products.find((p) => p.id === value) || null : null),
    [products, value]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return eligibleProducts.slice(0, 60);
    return eligibleProducts
      .filter(
        (p) =>
          p.sku.toLowerCase().includes(q) ||
          p.name.toLowerCase().includes(q) ||
          (p.ean13 || '').toLowerCase().includes(q) ||
          (p.manufacturerCode || '').toLowerCase().includes(q)
      )
      .slice(0, 60);
  }, [eligibleProducts, query]);

  const totalMatches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return eligibleProducts.length;
    return eligibleProducts.filter(
      (p) =>
        p.sku.toLowerCase().includes(q) ||
        p.name.toLowerCase().includes(q) ||
        (p.ean13 || '').toLowerCase().includes(q) ||
        (p.manufacturerCode || '').toLowerCase().includes(q)
    ).length;
  }, [eligibleProducts, query]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  return (
    <div ref={wrapperRef} className={`relative ${className}`}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full px-3 py-2 text-left text-xs bg-white border border-slate-300 hover:border-blue-500 rounded-md flex items-center justify-between gap-2 cursor-pointer focus:outline-none focus:border-blue-600"
      >
        <span className="truncate flex items-center gap-1.5 min-w-0">
          <Package className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          {selectedProduct ? (
            <span className="truncate text-slate-900 font-medium">
              <span className="font-mono text-blue-700 font-semibold">[{selectedProduct.sku}]</span>{' '}
              {selectedProduct.name}
              {!selectedProduct.isActive ? ' (Désactivé)' : ''}
            </span>
          ) : (
            <span className="text-slate-600 font-medium">{freeOptionLabel}</span>
          )}
        </span>
        <span className="flex items-center gap-1 shrink-0">
          {selectedProduct && (
            <span
              role="button"
              tabIndex={0}
              onClick={(e) => {
                e.stopPropagation();
                onChange(null, null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.stopPropagation();
                  onChange(null, null);
                }
              }}
              className="p-0.5 text-slate-400 hover:text-slate-700 rounded"
              title="Passer en création libre (sans produit)"
            >
              <X className="w-3.5 h-3.5" />
            </span>
          )}
          <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
        </span>
      </button>

      {open && (
        <div className="absolute z-50 mt-1 w-full bg-white border border-slate-200 rounded-lg shadow-xl overflow-hidden">
          <div className="p-2 border-b border-slate-100 bg-slate-50">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={placeholder}
                className="w-full pl-8 pr-7 py-1.5 text-xs bg-white border border-slate-300 rounded focus:outline-none focus:border-blue-600"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
            <div className="mt-1 flex items-center justify-between text-[10px] text-slate-500 px-0.5">
              <span>Tapez une référence SKU, EAN ou partie du nom</span>
              <span className="font-mono">
                {totalMatches} résultat{totalMatches > 1 ? 's' : ''}
                {totalMatches > 60 ? ' (60 affichés)' : ''}
              </span>
            </div>
          </div>

          <div className="max-h-64 overflow-y-auto divide-y divide-slate-50">
            <button
              type="button"
              onClick={() => {
                onChange(null, null);
                setOpen(false);
                setQuery('');
              }}
              className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 hover:bg-amber-50 cursor-pointer ${
                value === null ? 'bg-amber-50/70 font-semibold text-amber-900' : 'text-slate-700'
              }`}
            >
              <span>— {freeOptionLabel} —</span>
              {value === null && <Check className="w-3.5 h-3.5 text-amber-700 shrink-0" />}
            </button>

            {filtered.length === 0 ? (
              <div className="px-3 py-5 text-center text-xs text-slate-400">
                Aucun produit trouvé pour « {query} ».
              </div>
            ) : (
              filtered.map((p) => {
                const isSelected = value === p.id;
                const thumb = p.images?.find((i) => i.isCover)?.url || p.images?.[0]?.url;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      onChange(p.id, p);
                      setOpen(false);
                      setQuery('');
                    }}
                    className={`w-full px-3 py-2 text-left text-xs flex items-center gap-2.5 hover:bg-blue-50 cursor-pointer ${
                      isSelected ? 'bg-blue-50/80' : ''
                    }`}
                  >
                    {thumb ? (
                      <img
                        src={thumb}
                        alt={p.name}
                        referrerPolicy="no-referrer"
                        className="w-7 h-7 rounded object-cover border border-slate-200 shrink-0"
                      />
                    ) : (
                      <div className="w-7 h-7 rounded bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 shrink-0">
                        <Package className="w-3.5 h-3.5" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="font-medium text-slate-900 truncate">{p.name}</div>
                      <div className="text-[11px] font-mono text-slate-500 flex items-center gap-1.5">
                        <span className="text-blue-700 font-semibold">{p.sku}</span>
                        <span>· {p.salePriceTtc.toFixed(2)} € TTC</span>
                        {!p.isActive && <span className="text-amber-700 font-sans">(Désactivé)</span>}
                      </div>
                    </div>
                    {isSelected && <Check className="w-3.5 h-3.5 text-blue-700 shrink-0" />}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
