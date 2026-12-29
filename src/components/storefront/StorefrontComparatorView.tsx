import React from 'react';
import { SafeRichHtmlDisplay } from '../RichHtmlEditor.tsx';
import { ArrowLeft, CheckCircle2, Scale, ShoppingCart, Star, Trash2, X } from 'lucide-react';

export interface ComparableProduct {
  id: number;
  sku: string;
  ean13?: string;
  name: string;
  slug: string;
  shortDescription?: string;
  brandName?: string;
  categoryName?: string;
  salePriceTtc: number;
  promoPriceTtc?: number;
  stockQty: number;
  weightKg?: number;
  warrantyName?: string;
  conditionName?: string;
  ratingAvg?: number;
  reviewCount?: number;
  imageUrl?: string;
}

interface TrayProps {
  products: ComparableProduct[];
  maxItems: number;
  accentColor?: string;
  formatPrice: (eur: number) => string;
  onRemove: (id: number) => void;
  onClear: () => void;
  onOpenComparePage: () => void;
}

export const StorefrontComparatorTray: React.FC<TrayProps> = ({
  products,
  maxItems,
  accentColor = '#2563EB',
  formatPrice,
  onRemove,
  onClear,
  onOpenComparePage,
}) => {
  if (products.length === 0) return null;
  return (
    <div className="fixed bottom-4 right-4 left-4 sm:left-auto z-50 max-w-2xl bg-slate-900 text-white rounded-2xl shadow-2xl border border-slate-700 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Scale className="w-4 h-4 text-amber-400" />
          <span className="text-xs font-bold">
            Comparateur ({products.length}/{maxItems})
          </span>
        </div>
        <div className="flex items-center gap-2 overflow-x-auto">
          {products.map((p) => (
            <div
              key={p.id}
              className="flex items-center gap-1.5 bg-slate-800 border border-slate-700 rounded-lg px-2 py-1 text-[11px] max-w-[140px]"
            >
              {p.imageUrl && (
                <img
                  src={p.imageUrl}
                  alt={p.name}
                  className="w-5 h-5 rounded object-cover shrink-0"
                  loading="lazy"
                />
              )}
              <span className="truncate">{p.name}</span>
              <button
                type="button"
                onClick={() => onRemove(p.id)}
                className="text-slate-400 hover:text-white cursor-pointer shrink-0"
                title="Retirer"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onClear}
            className="text-[11px] text-slate-400 hover:text-white cursor-pointer"
          >
            Vider
          </button>
          <button
            type="button"
            onClick={onOpenComparePage}
            style={{ backgroundColor: accentColor }}
            className="px-3.5 py-1.5 rounded-lg text-xs font-bold text-white hover:opacity-95 cursor-pointer"
          >
            Comparer →
          </button>
        </div>
      </div>
    </div>
  );
};

interface PageProps {
  products: ComparableProduct[];
  showPriceDiff?: boolean;
  showSpecs?: boolean;
  showRatings?: boolean;
  showStock?: boolean;
  accentColor?: string;
  formatPrice: (eur: number) => string;
  onRemove: (id: number) => void;
  onClear: () => void;
  onOpenProduct: (id: number) => void;
  onAddToCart: (id: number) => void;
  onBackHome: () => void;
}

export const StorefrontComparatorPage: React.FC<PageProps> = ({
  products,
  showPriceDiff = true,
  showSpecs = true,
  showRatings = true,
  showStock = true,
  accentColor = '#2563EB',
  formatPrice,
  onRemove,
  onClear,
  onOpenProduct,
  onAddToCart,
  onBackHome,
}) => {
  const effectivePrice = (p: ComparableProduct) =>
    p.promoPriceTtc && p.promoPriceTtc < p.salePriceTtc ? p.promoPriceTtc : p.salePriceTtc;

  const lowestPrice = products.length > 0 ? Math.min(...products.map(effectivePrice)) : 0;

  return (
    <div className="max-w-7xl mx-auto px-4 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 mb-2 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Retour au catalogue
          </button>
          <h1 className="text-2xl font-extrabold text-slate-900 flex items-center gap-2">
            <Scale className="w-6 h-6 text-blue-600" />
            Comparateur de produits ({products.length})
          </h1>
        </div>
        {products.length > 0 && (
          <button
            type="button"
            onClick={onClear}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Vider le comparateur
          </button>
        )}
      </div>

      {products.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-3">
          <Scale className="w-10 h-10 text-slate-300 mx-auto" />
          <div className="text-base font-bold text-slate-800">Aucun produit sélectionné à comparer</div>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Cliquez sur le bouton « Comparer » présent sur les fiches et cartes produits du catalogue pour comparer jusqu’à 4 articles côte à côte.
          </p>
          <button
            type="button"
            onClick={onBackHome}
            style={{ backgroundColor: accentColor }}
            className="px-4 py-2 rounded-lg text-white text-xs font-bold cursor-pointer"
          >
            Parcourir le catalogue
          </button>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto shadow-sm">
          <table className="w-full text-left border-collapse min-w-[680px]">
            <thead>
              <tr className="border-b border-slate-200">
                <th className="p-4 w-44 text-xs font-bold uppercase tracking-wider text-slate-500 bg-slate-50">
                  Critère
                </th>
                {products.map((p) => (
                  <th key={p.id} className="p-4 align-top border-l border-slate-200 min-w-[200px]">
                    <div className="flex justify-end mb-2">
                      <button
                        type="button"
                        onClick={() => onRemove(p.id)}
                        className="p-1 text-slate-400 hover:text-rose-600 rounded cursor-pointer"
                        title="Retirer du comparateur"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenProduct(p.id)}
                      className="block w-full text-left group cursor-pointer"
                    >
                      <div className="h-36 bg-slate-50 rounded-xl flex items-center justify-center overflow-hidden mb-3">
                        {p.imageUrl ? (
                          <img
                            src={p.imageUrl}
                            alt={p.name}
                            className="h-full w-full object-contain p-2 group-hover:scale-105 transition"
                            loading="lazy"
                          />
                        ) : (
                          <span className="text-xs text-slate-400">Sans photo</span>
                        )}
                      </div>
                      <div className="text-sm font-bold text-slate-900 group-hover:text-blue-600 line-clamp-2">
                        {p.name}
                      </div>
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {/* Prix */}
              <tr>
                <td className="p-3.5 font-bold text-slate-700 bg-slate-50">Prix TTC</td>
                {products.map((p) => {
                  const price = effectivePrice(p);
                  const isCheapest = products.length > 1 && price === lowestPrice;
                  const diff = price - lowestPrice;
                  return (
                    <td key={p.id} className="p-3.5 border-l border-slate-200">
                      <div className="flex items-baseline gap-2">
                        <span className="text-lg font-extrabold text-slate-900">{formatPrice(price)}</span>
                        {p.promoPriceTtc && p.promoPriceTtc < p.salePriceTtc && (
                          <span className="text-xs line-through text-slate-400">{formatPrice(p.salePriceTtc)}</span>
                        )}
                      </div>
                      {showPriceDiff && products.length > 1 && (
                        <div className="mt-1">
                          {isCheapest ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold text-[10px]">
                              <CheckCircle2 className="w-3 h-3" /> Meilleur prix
                            </span>
                          ) : (
                            <span className="text-[11px] text-slate-500">+{formatPrice(diff)} vs meilleur prix</span>
                          )}
                        </div>
                      )}
                    </td>
                  );
                })}
              </tr>

              {/* Disponibilité */}
              {showStock && (
                <tr>
                  <td className="p-3.5 font-bold text-slate-700 bg-slate-50">Disponibilité</td>
                  {products.map((p) => (
                    <td key={p.id} className="p-3.5 border-l border-slate-200">
                      {p.stockQty > 0 ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-bold">
                          <CheckCircle2 className="w-3.5 h-3.5" /> En stock ({p.stockQty} disp.)
                        </span>
                      ) : (
                        <span className="text-rose-600 font-semibold">Rupture temporaire</span>
                      )}
                    </td>
                  ))}
                </tr>
              )}

              {/* Marque */}
              <tr>
                <td className="p-3.5 font-bold text-slate-700 bg-slate-50">Marque</td>
                {products.map((p) => (
                  <td key={p.id} className="p-3.5 border-l border-slate-200 font-semibold text-slate-800">
                    {p.brandName || '—'}
                  </td>
                ))}
              </tr>

              {/* Catégorie */}
              <tr>
                <td className="p-3.5 font-bold text-slate-700 bg-slate-50">Catégorie</td>
                {products.map((p) => (
                  <td key={p.id} className="p-3.5 border-l border-slate-200 text-slate-700">
                    {p.categoryName || '—'}
                  </td>
                ))}
              </tr>

              {/* Avis clients */}
              {showRatings && (
                <tr>
                  <td className="p-3.5 font-bold text-slate-700 bg-slate-50">Avis clients</td>
                  {products.map((p) => (
                    <td key={p.id} className="p-3.5 border-l border-slate-200">
                      {p.reviewCount && p.reviewCount > 0 ? (
                        <span className="inline-flex items-center gap-1 font-bold text-amber-600">
                          <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                          {(p.ratingAvg || 0).toFixed(1)}/5 ({p.reviewCount} avis)
                        </span>
                      ) : (
                        <span className="text-slate-400">Pas encore d’avis</span>
                      )}
                    </td>
                  ))}
                </tr>
              )}

              {/* Caractéristiques & EAN */}
              {showSpecs && (
                <>
                  <tr>
                    <td className="p-3.5 font-bold text-slate-700 bg-slate-50">Garantie & État</td>
                    {products.map((p) => (
                      <td key={p.id} className="p-3.5 border-l border-slate-200 text-slate-700">
                        <div>{p.warrantyName || 'Garantie légale 2 ans'}</div>
                        {p.conditionName && <div className="text-[11px] text-slate-500">{p.conditionName}</div>}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="p-3.5 font-bold text-slate-700 bg-slate-50">Poids / Référence</td>
                    {products.map((p) => (
                      <td key={p.id} className="p-3.5 border-l border-slate-200 text-slate-600 font-mono text-[11px]">
                        <div>SKU : {p.sku}</div>
                        {p.ean13 && <div>EAN : {p.ean13}</div>}
                        {p.weightKg ? <div>Poids : {p.weightKg} kg</div> : null}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="p-3.5 font-bold text-slate-700 bg-slate-50">Résumé</td>
                    {products.map((p) => (
                      <td key={p.id} className="p-3.5 border-l border-slate-200 text-slate-600 leading-relaxed">
                        {p.shortDescription ? (
                          <SafeRichHtmlDisplay html={p.shortDescription} className="[&_p]:mb-1 [&_p:last-child]:mb-0" />
                        ) : (
                          '—'
                        )}
                      </td>
                    ))}
                  </tr>
                </>
              )}

              {/* CTA */}
              <tr>
                <td className="p-3.5 font-bold text-slate-700 bg-slate-50">Action</td>
                {products.map((p) => (
                  <td key={p.id} className="p-3.5 border-l border-slate-200">
                    <button
                      type="button"
                      disabled={p.stockQty <= 0}
                      onClick={() => onAddToCart(p.id)}
                      style={{ backgroundColor: accentColor }}
                      className="w-full py-2 px-3 rounded-lg text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:opacity-95 disabled:opacity-40 cursor-pointer"
                    >
                      <ShoppingCart className="w-3.5 h-3.5" />
                      {p.stockQty > 0 ? 'Ajouter au panier' : 'Indisponible'}
                    </button>
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
