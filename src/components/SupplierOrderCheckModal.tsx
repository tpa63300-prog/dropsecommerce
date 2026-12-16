import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Truck,
  Package,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  TrendingUp,
  Zap,
  Layers,
  Send,
  RefreshCw,
  ShieldCheck,
  MapPin,
  Store,
  Box,
  Globe,
  ExternalLink,
  Search,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import {
  formatEur,
  type Order,
  type OrderSupplierCheckResponse,
  type OrderItemSupplierCheck,
  type SupplierCandidateOption,
  type SupplierCarrierQuote,
  type SupplierCheckStrategyPlan,
} from '../types/erp';
import { isNonEuOrChinaSupplier, sanitizeAddressForSupplierApi } from '../lib/asciiSanitizer';

interface SupplierOrderCheckModalProps {
  order: Order;
  canWrite: boolean;
  onClose: () => void;
  onOrdersCreated: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  onOpenManualOrder?: (prefill: { supplierName?: string; supplierOrderUrl?: string; warehouseCountry?: string; notes?: string }) => void;
}

interface LineSelectionState {
  action: 'order_supplier' | 'use_internal' | 'use_marketplace' | 'skip';
  supplierId: number | null;
  quantity: number;
}

interface SupplierCartConfig {
  carrierId: string;
  blindDropshipping: boolean;
  notes: string;
}

function safeHref(url?: string | null): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') return parsed.toString();
    return null;
  } catch {
    return null;
  }
}

function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

const ELIGIBILITY_BADGES: Record<
  OrderItemSupplierCheck['eligibility'],
  { label: string; cls: string }
> = {
  dropship_ready: {
    label: 'À commander fournisseur',
    cls: 'bg-blue-50 text-blue-800 border-blue-200',
  },
  internal_available: {
    label: 'Stock interne dispo',
    cls: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  marketplace_available: {
    label: 'Stock Marketplace dispo',
    cls: 'bg-purple-50 text-purple-800 border-purple-200',
  },
  already_ordered: {
    label: 'Déjà commandé fournisseur',
    cls: 'bg-slate-100 text-slate-700 border-slate-300',
  },
  no_supplier_available: {
    label: 'Aucun fournisseur lié',
    cls: 'bg-amber-50 text-amber-800 border-amber-200',
  },
};

export const SupplierOrderCheckModal: React.FC<SupplierOrderCheckModalProps> = ({
  order,
  canWrite,
  onClose,
  onOrdersCreated,
  onToast,
  onOpenManualOrder,
}) => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [checkData, setCheckData] = useState<(OrderSupplierCheckResponse & { rioIossConfig?: { rioNumber?: string; iossEnabled?: boolean } }) | null>(null);
  const [activeStrategy, setActiveStrategy] = useState<SupplierCheckStrategyPlan['id'] | 'custom'>('best_compromise');
  const [selections, setSelections] = useState<Record<number, LineSelectionState>>({});
  const [cartConfigs, setCartConfigs] = useState<Record<number, SupplierCartConfig>>({});
  const [submittingSupplierId, setSubmittingSupplierId] = useState<number | 'all' | null>(null);

  // Sourcing IA alternatif en cas de rupture (Item J)
  const [sourcingLine, setSourcingLine] = useState<OrderItemSupplierCheck | null>(null);
  const [sourcingLoading, setSourcingLoading] = useState(false);
  const [sourcingResult, setSourcingResult] = useState<{
    summary: string;
    matches: {
      supplierPlatform: string;
      productTitle: string;
      estimatedPriceEur: number;
      shippingOrigin: string;
      estimatedDays: string;
      matchConfidence: string;
      reason: string;
      directUrl: string;
    }[];
  } | null>(null);

  const handleFindSimilarSuppliers = async (line: OrderItemSupplierCheck) => {
    setSourcingLine(line);
    setSourcingLoading(true);
    setSourcingResult(null);
    try {
      const res = await apiFetch<any>(`/api/orders/${order.id}/find-similar-suppliers`, {
        method: 'POST',
        body: JSON.stringify({
          productName: line.productName,
          variantLabel: line.variantLabel || '',
          sku: line.sku || '',
          imageUrl: line.imageUrl || '',
          purchasePriceHt: line.candidates[0]?.unitPurchaseHt || line.unitSaleHt * 0.45,
          quantity: Math.max(1, line.remainingQty || line.quantityOrdered),
        }),
      });
      setSourcingResult(res);
    } catch (err: any) {
      onToast(err.message || 'Erreur lors de la recherche IA de fournisseurs alternatifs.', 'error');
    } finally {
      setSourcingLoading(false);
    }
  };

  const applyStrategy = (
    data: OrderSupplierCheckResponse,
    strategyId: SupplierCheckStrategyPlan['id']
  ) => {
    const plan = data.strategies.find((s) => s.id === strategyId) || data.strategies[0];
    if (!plan) return;
    const nextSel: Record<number, LineSelectionState> = {};
    const nextCarts: Record<number, SupplierCartConfig> = {};

    for (const line of data.lines) {
      const a = plan.assignments[line.orderItemId];
      if (!a || line.remainingQty <= 0) {
        nextSel[line.orderItemId] = {
          action: 'skip',
          supplierId: null,
          quantity: line.remainingQty,
        };
      } else {
        nextSel[line.orderItemId] = {
          action: a.action,
          supplierId: a.supplierId,
          quantity: Math.max(1, line.remainingQty),
        };
        if (a.action === 'order_supplier' && a.supplierId && !nextCarts[a.supplierId]) {
          const cand = line.candidates.find((c) => c.supplierId === a.supplierId);
          nextCarts[a.supplierId] = {
            carrierId: a.carrierId || cand?.carriers[0]?.id || '',
            blindDropshipping: true,
            notes: '',
          };
        }
      }
    }

    setSelections(nextSel);
    setCartConfigs((prev) => ({ ...prev, ...nextCarts }));
    setActiveStrategy(strategyId);
  };

  const runCheck = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<OrderSupplierCheckResponse>(
        `/api/orders/${order.id}/supplier-check`,
        { method: 'POST' }
      );
      setCheckData(res);
      applyStrategy(res, res.recommendedStrategyId || 'best_compromise');
    } catch (err: any) {
      setError(err.message || 'Impossible d’analyser les produits de la commande.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void runCheck();
  }, [order.id]);

  // Grouper dynamiquement les lignes choisies par fournisseur pour former les paniers virtuels
  const virtualCarts = useMemo(() => {
    if (!checkData) return [];
    const map = new Map<
      number,
      {
        supplierId: number;
        supplier: SupplierCandidateOption;
        items: {
          line: OrderItemSupplierCheck;
          candidate: SupplierCandidateOption;
          quantity: number;
          subtotalPurchaseHt: number;
          subtotalSaleHt: number;
        }[];
        totalWeightKg: number;
        itemsTotalHt: number;
        saleTotalHt: number;
        carriers: SupplierCarrierQuote[];
        selectedCarrier: SupplierCarrierQuote | null;
        shippingCostHt: number;
        totalHt: number;
        totalTtc: number;
        estimatedMarginHt: number;
        estimatedMarginPercent: number;
        blindDropshipping: boolean;
        notes: string;
      }
    >();

    for (const line of checkData.lines) {
      const sel = selections[line.orderItemId];
      if (!sel || sel.action !== 'order_supplier' || !sel.supplierId || sel.quantity <= 0) continue;
      const cand = line.candidates.find((c) => c.supplierId === sel.supplierId);
      if (!cand) continue;

      const qty = Math.min(sel.quantity, Math.max(1, line.remainingQty || line.quantityOrdered));
      const subtotalPurchaseHt = round2(cand.unitPurchaseHt * qty);
      const subtotalSaleHt = round2(line.unitSaleHt * qty);

      const existing = map.get(cand.supplierId);
      if (existing) {
        existing.items.push({ line, candidate: cand, quantity: qty, subtotalPurchaseHt, subtotalSaleHt });
        existing.totalWeightKg = round2(existing.totalWeightKg + line.weightKg * qty);
        existing.itemsTotalHt = round2(existing.itemsTotalHt + subtotalPurchaseHt);
        existing.saleTotalHt = round2(existing.saleTotalHt + subtotalSaleHt);
      } else {
        const cfg = cartConfigs[cand.supplierId] || {
          carrierId: cand.carriers[0]?.id || '',
          blindDropshipping: true,
          notes: '',
        };
        const selectedCarrier =
          cand.carriers.find((c) => c.id === cfg.carrierId) || cand.carriers[0] || null;
        map.set(cand.supplierId, {
          supplierId: cand.supplierId,
          supplier: cand,
          items: [{ line, candidate: cand, quantity: qty, subtotalPurchaseHt, subtotalSaleHt }],
          totalWeightKg: round2(line.weightKg * qty),
          itemsTotalHt: subtotalPurchaseHt,
          saleTotalHt: subtotalSaleHt,
          carriers: cand.carriers,
          selectedCarrier,
          shippingCostHt: selectedCarrier ? selectedCarrier.priceHt : cand.baseShippingHt,
          totalHt: 0,
          totalTtc: 0,
          estimatedMarginHt: 0,
          estimatedMarginPercent: 0,
          blindDropshipping: cfg.blindDropshipping,
          notes: cfg.notes,
        });
      }
    }

    return Array.from(map.values()).map((cart) => {
      const cfg = cartConfigs[cart.supplierId];
      const selectedCarrier =
        (cfg?.carrierId ? cart.carriers.find((c) => c.id === cfg.carrierId) : null) ||
        cart.carriers[0] ||
        null;
      const shippingCostHt = round2(selectedCarrier ? selectedCarrier.priceHt : cart.supplier.baseShippingHt);
      const totalHt = round2(cart.itemsTotalHt + shippingCostHt);
      const totalTtc = round2(totalHt * 1.2);
      const estimatedMarginHt = round2(cart.saleTotalHt - totalHt);
      const estimatedMarginPercent =
        cart.saleTotalHt > 0 ? round2((estimatedMarginHt / cart.saleTotalHt) * 100) : 0;

      return {
        ...cart,
        selectedCarrier,
        shippingCostHt,
        totalHt,
        totalTtc,
        estimatedMarginHt,
        estimatedMarginPercent,
        blindDropshipping: cfg ? cfg.blindDropshipping : true,
        notes: cfg ? cfg.notes : '',
      };
    });
  }, [checkData, selections, cartConfigs]);

  const globalSummary = useMemo(() => {
    const totalSaleHt = round2(virtualCarts.reduce((s, c) => s + c.saleTotalHt, 0));
    const totalPurchaseHt = round2(virtualCarts.reduce((s, c) => s + c.itemsTotalHt, 0));
    const totalShippingHt = round2(virtualCarts.reduce((s, c) => s + c.shippingCostHt, 0));
    const totalCostHt = round2(totalPurchaseHt + totalShippingHt);
    const totalMarginHt = round2(totalSaleHt - totalCostHt);
    const totalMarginPct = totalSaleHt > 0 ? round2((totalMarginHt / totalSaleHt) * 100) : 0;
    const totalUnits = virtualCarts.reduce(
      (s, c) => s + c.items.reduce((acc, i) => acc + i.quantity, 0),
      0
    );
    return {
      totalSaleHt,
      totalPurchaseHt,
      totalShippingHt,
      totalCostHt,
      totalMarginHt,
      totalMarginPct,
      totalUnits,
    };
  }, [virtualCarts]);

  const updateLineSelection = (orderItemId: number, patch: Partial<LineSelectionState>) => {
    setActiveStrategy('custom');
    setSelections((prev) => {
      const cur = prev[orderItemId] || { action: 'skip', supplierId: null, quantity: 1 };
      const next = { ...cur, ...patch };
      if (next.action === 'order_supplier' && next.supplierId && checkData) {
        const line = checkData.lines.find((l) => l.orderItemId === orderItemId);
        const cand = line?.candidates.find((c) => c.supplierId === next.supplierId);
        if (cand && !cartConfigs[cand.supplierId]) {
          setCartConfigs((cp) => ({
            ...cp,
            [cand.supplierId]: {
              carrierId: cand.carriers[0]?.id || '',
              blindDropshipping: true,
              notes: '',
            },
          }));
        }
      }
      return { ...prev, [orderItemId]: next };
    });
  };

  const updateCartConfig = (supplierId: number, patch: Partial<SupplierCartConfig>) => {
    setActiveStrategy('custom');
    setCartConfigs((prev) => {
      const cur = prev[supplierId] || { carrierId: '', blindDropshipping: true, notes: '' };
      return { ...prev, [supplierId]: { ...cur, ...patch } };
    });
  };

  const dispatchCarts = async (targetSupplierId: number | 'all') => {
    if (!canWrite) {
      onToast('Droits insuffisants pour passer des commandes fournisseurs.', 'error');
      return;
    }
    const targetCarts =
      targetSupplierId === 'all'
        ? virtualCarts
        : virtualCarts.filter((c) => c.supplierId === targetSupplierId);

    if (targetCarts.length === 0) {
      onToast('Aucun panier fournisseur sélectionné à envoyer.', 'error');
      return;
    }

    setSubmittingSupplierId(targetSupplierId);
    try {
      const payload = {
        carts: targetCarts.map((c) => ({
          supplierId: c.supplierId,
          warehouseCountry: c.supplier.warehouseCountry || 'FR',
          carrierName: c.selectedCarrier?.carrierName || 'Livraison Standard',
          carrierService: c.selectedCarrier?.serviceName || '',
          shippingCostHt: c.shippingCostHt,
          estimatedDaysMin: c.selectedCarrier?.estimatedDaysMin ?? 2,
          estimatedDaysMax: c.selectedCarrier?.estimatedDaysMax ?? 5,
          blindDropshipping: c.blindDropshipping,
          notes: c.notes,
          items: c.items.map((it) => ({
            orderItemId: it.line.orderItemId,
            quantity: it.quantity,
            unitPurchaseHt: it.candidate.unitPurchaseHt,
            supplierSku: it.candidate.supplierSku,
            supplierProductUrl: it.candidate.supplierProductUrl,
          })),
        })),
      };

      const res = await apiFetch<{ createdCount: number; purchaseOrders: any[] }>(
        `/api/orders/${order.id}/supplier-orders`,
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      );

      onToast(
        `${res.createdCount} commande(s) fournisseur envoyée(s) avec succès et journalisée(s) dans la note privée.`
      );
      await onOrdersCreated();

      if (targetSupplierId === 'all' || virtualCarts.length <= 1) {
        onClose();
      } else {
        await runCheck();
      }
    } catch (err: any) {
      onToast(err.message || 'Erreur lors de la transmission fournisseur.', 'error');
    } finally {
      setSubmittingSupplierId(null);
    }
  };

  const strategyIcon = (id: SupplierCheckStrategyPlan['id']) => {
    switch (id) {
      case 'best_compromise':
        return <Sparkles className="w-4 h-4 text-blue-700" />;
      case 'best_margin':
        return <TrendingUp className="w-4 h-4 text-emerald-700" />;
      case 'fastest_delivery':
        return <Zap className="w-4 h-4 text-amber-600" />;
      case 'single_supplier':
        return <Layers className="w-4 h-4 text-indigo-700" />;
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5">
      <div className="bg-slate-50 rounded-xl shadow-2xl border border-slate-200 w-full max-w-7xl max-h-[93vh] flex flex-col overflow-hidden">
        {/* En-tête Modale */}
        <div className="bg-white border-b border-slate-200 px-5 py-4 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Truck className="w-5 h-5 text-blue-700" />
                <span>Check produits & Optimisation commandes fournisseurs</span>
              </h2>
              <span className="px-2 py-0.5 text-xs font-mono font-semibold bg-slate-100 text-slate-800 border border-slate-200 rounded">
                {order.reference}
              </span>
              {checkData && (
                <span className="px-2 py-0.5 text-xs font-medium bg-blue-50 text-blue-800 border border-blue-200 rounded inline-flex items-center gap-1">
                  <MapPin className="w-3 h-3" />
                  Destination : {order.shippingAddress?.postalCode} {order.shippingAddress?.city} ({checkData.shippingCountryIso})
                </span>
              )}
              {checkData?.rioIossConfig?.rioNumber && (
                <span className="px-2 py-0.5 text-xs font-mono font-semibold bg-amber-50 text-amber-900 border border-amber-200 rounded">
                  RIO/IOSS Chine : {checkData.rioIossConfig.rioNumber}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Comparez automatiquement vos stocks (interne, marketplaces, virtuel), tous les fournisseurs principaux & alternatifs et leurs tarifs de port API. Groupez chez un fournisseur ou répartissez librement.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => runCheck()}
              disabled={loading}
              className="px-3 py-1.5 text-xs font-medium border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Actualiser le check</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
              aria-label="Fermer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Corps scrollable */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {loading ? (
            <div className="py-16 flex flex-col items-center justify-center gap-3 text-slate-600">
              <RefreshCw className="w-7 h-7 animate-spin text-blue-700" />
              <div className="text-sm font-semibold">
                Analyse des stocks, fournisseurs principaux/alternatifs et tarifs de port API en cours…
              </div>
              <div className="text-xs text-slate-500">
                Calcul du meilleur compromis marge / frais de port mutualisés / délai de livraison.
              </div>
            </div>
          ) : error ? (
            <div className="p-4 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          ) : checkData ? (
            <>
              {/* 1. STRATÉGIES OPTIMALES EN 1 CLIC */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                    Propositions d’optimisation en 1 clic
                  </h3>
                  {activeStrategy === 'custom' && (
                    <span className="text-[11px] font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded">
                      Répartition personnalisée active
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {checkData.strategies.map((st) => {
                    const isSelected = activeStrategy === st.id;
                    return (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => applyStrategy(checkData, st.id)}
                        className={`text-left p-3.5 rounded-lg border transition cursor-pointer ${
                          isSelected
                            ? 'bg-blue-50/70 border-blue-600 ring-2 ring-blue-100'
                            : 'bg-white border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900">
                            {strategyIcon(st.id)}
                            <span>{st.label}</span>
                          </span>
                          {st.id === checkData.recommendedStrategyId && (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 bg-blue-700 text-white rounded">
                              TOP
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 leading-snug mb-2.5">
                          {st.description}
                        </p>
                        <div className="grid grid-cols-2 gap-1.5 pt-2 border-t border-slate-200/80 text-[11px]">
                          <div>
                            <span className="text-slate-500 block">Coût + Port HT</span>
                            <span className="font-mono font-bold text-slate-900">
                              {formatEur(st.totalCostHt)}
                            </span>
                          </div>
                          <div className="text-right">
                            <span className="text-slate-500 block">Marge nette est.</span>
                            <span
                              className={`font-mono font-bold ${
                                st.estimatedMarginHt >= 0 ? 'text-emerald-700' : 'text-red-700'
                              }`}
                            >
                              {formatEur(st.estimatedMarginHt)} ({st.estimatedMarginPercent}%)
                            </span>
                          </div>
                          <div className="text-slate-600">
                            {st.supplierCount} fournisseur(s)
                          </div>
                          <div className="text-right text-slate-600">
                            Délai max : {st.maxDeliveryDays || '—'} j
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 2. ANALYSE PAR PRODUIT / DÉCLINAISON */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                    Produits & Déclinaisons de la commande ({checkData.lines.length})
                  </h3>
                  <span className="text-[11px] text-slate-500">
                    Choisissez librement de commander chaque produit chez son fournisseur principal, un fournisseur alternatif, ou depuis votre stock.
                  </span>
                </div>

                <div className="space-y-3">
                  {checkData.lines.map((line) => {
                    const sel = selections[line.orderItemId] || {
                      action: 'skip',
                      supplierId: null,
                      quantity: line.remainingQty,
                    };
                    const badge = ELIGIBILITY_BADGES[line.eligibility];
                    const selectedCand = line.candidates.find((c) => c.supplierId === sel.supplierId) || null;

                    return (
                      <div
                        key={line.orderItemId}
                        className="bg-white border border-slate-200 rounded-lg p-4 space-y-3"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="flex items-start gap-3 min-w-0">
                            {line.imageUrl ? (
                              <img
                                src={line.imageUrl}
                                alt={line.productName}
                                className="w-12 h-12 rounded-md object-cover border border-slate-200 shrink-0"
                              />
                            ) : (
                              <div className="w-12 h-12 rounded-md bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 shrink-0">
                                <Package className="w-5 h-5" />
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-bold text-slate-900">
                                  {line.productName}
                                </span>
                                {line.variantLabel && (
                                  <span className="px-2 py-0.5 text-[11px] font-semibold bg-indigo-50 text-indigo-800 border border-indigo-200 rounded">
                                    {line.variantLabel}
                                  </span>
                                )}
                                <span className={`px-2 py-0.5 text-[11px] font-semibold border rounded ${badge.cls}`}>
                                  {badge.label}
                                </span>
                              </div>
                              <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                                <span className="font-mono">SKU : {line.sku}</span>
                                <span>
                                  Qté commandée : <strong className="text-slate-900">{line.quantityOrdered}</strong>
                                </span>
                                {line.alreadyOrderedQty > 0 && (
                                  <span className="text-emerald-700 font-semibold">
                                    Déjà commandé fournisseur : {line.alreadyOrderedQty}
                                  </span>
                                )}
                                <span>
                                  Prix vendu : <strong className="font-mono text-slate-900">{formatEur(line.unitSaleHt)} HT</strong> ({formatEur(line.unitSaleTtc)} TTC)
                                </span>
                              </div>

                              {/* Barre de stocks détaillés */}
                              <div className="flex flex-wrap items-center gap-2 mt-2 text-[11px]">
                                <span
                                  className={`px-2 py-0.5 rounded border inline-flex items-center gap-1 ${
                                    line.internalStock >= line.remainingQty && line.remainingQty > 0
                                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800 font-semibold'
                                      : 'bg-slate-50 border-slate-200 text-slate-600'
                                  }`}
                                >
                                  <Box className="w-3 h-3" />
                                  Stock interne : <strong>{line.internalStock}</strong>
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded border inline-flex items-center gap-1 ${
                                    line.marketplaceStock > 0
                                      ? 'bg-purple-50 border-purple-200 text-purple-800 font-semibold'
                                      : 'bg-slate-50 border-slate-200 text-slate-600'
                                  }`}
                                >
                                  <Store className="w-3 h-3" />
                                  Stock Marketplaces : <strong>{line.marketplaceStock}</strong>
                                  {line.marketplaceCode ? ` (${line.marketplaceCode})` : ''}
                                </span>
                                <span className="px-2 py-0.5 rounded border bg-blue-50/70 border-blue-200 text-blue-800 inline-flex items-center gap-1">
                                  <Globe className="w-3 h-3" />
                                  Stock virtuel : <strong>{line.virtualStock}</strong> (tampon {line.bufferStock})
                                </span>
                              </div>
                            </div>
                          </div>

                          {/* Choix d'action pour cette ligne */}
                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <select
                              value={sel.action}
                              disabled={line.remainingQty <= 0}
                              onChange={(e) => {
                                const action = e.target.value as LineSelectionState['action'];
                                updateLineSelection(line.orderItemId, {
                                  action,
                                  supplierId:
                                    action === 'order_supplier'
                                      ? sel.supplierId || line.candidates[0]?.supplierId || null
                                      : null,
                                  quantity: Math.max(1, line.remainingQty),
                                });
                              }}
                              className="px-2.5 py-1.5 text-xs font-semibold border border-slate-300 rounded-md bg-white disabled:opacity-50"
                            >
                              <option value="order_supplier" disabled={line.candidates.length === 0}>
                                Commander chez fournisseur
                              </option>
                              <option value="use_internal">
                                Expédier depuis stock interne ({line.internalStock})
                              </option>
                              <option value="use_marketplace">
                                Stock chez Marketplace ({line.marketplaceStock})
                              </option>
                              <option value="skip">Ne pas commander (ignorer)</option>
                            </select>

                            {sel.action === 'order_supplier' && line.remainingQty > 0 && (
                              <div className="flex items-center gap-1 text-xs">
                                <span className="text-slate-500">Qté :</span>
                                <input
                                  type="number"
                                  min={1}
                                  max={line.remainingQty}
                                  value={sel.quantity}
                                  onChange={(e) =>
                                    updateLineSelection(line.orderItemId, {
                                      quantity: Math.max(
                                        1,
                                        Math.min(line.remainingQty, Number(e.target.value) || 1)
                                      ),
                                    })
                                  }
                                  className="w-16 px-2 py-1.5 text-xs font-mono border border-slate-300 rounded-md bg-white text-center"
                                />
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 bg-slate-50 border border-slate-200/80 rounded px-3 py-1.5">
                          <span>{line.eligibilityReason}</span>
                          <button
                            type="button"
                            onClick={() => handleFindSimilarSuppliers(line)}
                            className={`px-2.5 py-1 rounded font-semibold inline-flex items-center gap-1.5 cursor-pointer transition ${
                              line.candidates.every((c) => c.usableStock < Math.max(1, line.remainingQty))
                                ? 'bg-amber-600 hover:bg-amber-700 text-white'
                                : 'bg-white hover:bg-violet-50 text-violet-800 border border-violet-300'
                            }`}
                          >
                            <Search className="w-3 h-3" />
                            <span>Rupture ? Chercher produit identique chez d’autres fournisseurs (IA)</span>
                          </button>
                        </div>

                        {/* Grille de comparaison des fournisseurs (Principal + Alternatifs) */}
                        {sel.action === 'order_supplier' && line.remainingQty > 0 && line.candidates.length > 0 && (
                          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-1">
                            {line.candidates.map((cand) => {
                              const isChosen = sel.supplierId === cand.supplierId;
                              const cheapestCarrier = cand.carriers[0];
                              const prodUrl = safeHref(cand.supplierProductUrl);
                              return (
                                <div
                                  key={cand.supplierId}
                                  onClick={() =>
                                    updateLineSelection(line.orderItemId, {
                                      action: 'order_supplier',
                                      supplierId: cand.supplierId,
                                    })
                                  }
                                  className={`p-3 rounded-lg border text-xs transition cursor-pointer ${
                                    isChosen
                                      ? 'bg-blue-50/70 border-blue-600 ring-2 ring-blue-100'
                                      : 'bg-white border-slate-200 hover:border-blue-300'
                                  }`}
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="font-bold text-slate-900 flex flex-wrap items-center gap-1.5">
                                      <span>{cand.supplierName}</span>
                                      {cand.isPrimary ? (
                                        <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-blue-700 text-white rounded">
                                          Principal
                                        </span>
                                      ) : (
                                        <span className="px-1.5 py-0.5 text-[10px] font-medium bg-slate-100 text-slate-700 border border-slate-200 rounded">
                                          Alternatif
                                        </span>
                                      )}
                                    </div>
                                    <span className="px-1.5 py-0.5 text-[10px] font-mono font-semibold bg-slate-100 text-slate-700 rounded">
                                      Entrepôt {cand.warehouseCountry}
                                    </span>
                                  </div>

                                  <div className="mt-2 grid grid-cols-2 gap-1.5 text-[11px]">
                                    <div>
                                      <span className="text-slate-500">Achat HT :</span>{' '}
                                      <strong className="font-mono text-slate-900">
                                        {formatEur(cand.unitPurchaseHt)}
                                      </strong>
                                    </div>
                                    <div className="text-right">
                                      <span className="text-slate-500">Marge/u :</span>{' '}
                                      <strong
                                        className={`font-mono ${
                                          cand.unitMarginHt >= 0 ? 'text-emerald-700' : 'text-red-700'
                                        }`}
                                      >
                                        {formatEur(cand.unitMarginHt)} ({cand.unitMarginPercent}%)
                                      </strong>
                                    </div>
                                    <div>
                                      <span className="text-slate-500">Port dès :</span>{' '}
                                      <strong className="font-mono text-slate-800">
                                        {formatEur(cheapestCarrier?.priceHt ?? cand.baseShippingHt)}
                                      </strong>
                                    </div>
                                    <div className="text-right">
                                      <span className="text-slate-500">Stock :</span>{' '}
                                      <strong
                                        className={
                                          cand.usableStock >= sel.quantity
                                            ? 'text-emerald-700'
                                            : 'text-red-700'
                                        }
                                      >
                                        {cand.usableStock} u.
                                      </strong>
                                    </div>
                                  </div>

                                  <div className="mt-2 pt-1.5 border-t border-slate-200/70 flex items-center justify-between text-[10px] text-slate-500">
                                    <span>
                                      {cand.dispatchMode === 'api'
                                        ? `API ${cand.apiEnabled ? 'connectée' : 'prête'}`
                                        : 'Commande portail/email'}{' '}
                                      · {cheapestCarrier ? `${cheapestCarrier.estimatedDaysMin}–${cheapestCarrier.estimatedDaysMax}j` : `${cand.leadTimeDays}j`}
                                    </span>
                                    {prodUrl && (
                                      <a
                                        href={prodUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        onClick={(e) => e.stopPropagation()}
                                        className="text-blue-700 hover:underline inline-flex items-center gap-0.5 font-medium"
                                      >
                                        <span>Voir</span>
                                        <ExternalLink className="w-2.5 h-2.5" />
                                      </a>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {sel.action === 'order_supplier' && selectedCand && (
                          <div className="text-[11px] text-blue-800 flex items-center gap-1.5">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>
                              Assigné au panier virtuel <strong>{selectedCand.supplierName}</strong> (SKU fournisseur :{' '}
                              <span className="font-mono">{selectedCand.supplierSku}</span>).
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* 3. PANIERS FOURNISSEURS VIRTUELS (REGROUPÉS PAR FOURNISSEUR CHOISI) */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                    Paniers fournisseurs virtuels prêts à commander ({virtualCarts.length})
                  </h3>
                  <span className="text-[11px] text-slate-500">
                    Les articles assignés au même fournisseur sont regroupés dans un seul panier (1 seul frais de port).
                  </span>
                </div>

                {virtualCarts.length === 0 ? (
                  <div className="bg-white border border-dashed border-slate-300 rounded-lg p-6 text-center text-xs text-slate-500">
                    Aucun article sélectionné pour commande chez un fournisseur. Sélectionnez « Commander chez fournisseur » sur au moins un produit ci-dessus.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {virtualCarts.map((cart) => (
                      <div
                        key={cart.supplierId}
                        className="bg-white border-2 border-blue-200 rounded-xl p-4 space-y-3.5 shadow-xs flex flex-col justify-between"
                      >
                        <div className="space-y-3">
                          {/* Header Panier Fournisseur */}
                          <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-200 pb-3">
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="text-sm font-bold text-slate-900">
                                  {cart.supplier.supplierName}
                                </span>
                                <span className="px-2 py-0.5 text-[10px] font-semibold bg-blue-50 text-blue-800 border border-blue-200 rounded">
                                  {cart.supplier.dispatchMode === 'api'
                                    ? 'Envoi API Automatique'
                                    : 'Envoi Portail / Email'}
                                </span>
                                <span className="px-1.5 py-0.5 text-[10px] font-mono bg-slate-100 text-slate-700 rounded">
                                  {cart.supplier.warehouseCountry}
                                </span>
                                {cart.supplier.warehouseCountry === 'CN' && checkData?.rioIossConfig?.rioNumber && (
                                  <span className="px-1.5 py-0.5 text-[10px] font-mono font-semibold bg-amber-50 text-amber-900 border border-amber-200 rounded">
                                    RIO auto : {checkData.rioIossConfig.rioNumber}
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-500 mt-0.5">
                                {cart.items.length} ligne(s) · Poids estimé : {cart.totalWeightKg} kg · Livraison directe chez{' '}
                                <strong>
                                  {order.shippingAddress?.firstName} {order.shippingAddress?.lastName} ({order.shippingAddress?.city})
                                </strong>
                              </div>
                            </div>
                          </div>

                          {/* Aperçu Translittération ASCII pour fournisseurs Chine / hors UE */}
                          {(cart.supplier.warehouseCountry === 'CN' || isNonEuOrChinaSupplier({ name: cart.supplier.supplierName })) && (() => {
                            const asciiPreview = sanitizeAddressForSupplierApi(order.shippingAddress, true);
                            return (
                              <div className="bg-amber-50/80 border border-amber-200 rounded-md p-2.5 text-[11px] space-y-1">
                                <div className="flex flex-wrap items-center justify-between gap-1.5">
                                  <span className="font-bold text-amber-900">
                                    Conversion ASCII automatique (expédition Chine / hors UE)
                                  </span>
                                  <span className="px-1.5 py-0.5 rounded bg-white border border-amber-200 text-[10px] font-semibold text-amber-800">
                                    {asciiPreview.hasChanges
                                      ? `${asciiPreview.changes.length} champ(s) nettoyé(s)`
                                      : 'Déjà 100 % ASCII'}
                                  </span>
                                </div>
                                {asciiPreview.hasChanges ? (
                                  <div className="space-y-1 pt-0.5">
                                    {asciiPreview.changes.map((c) => (
                                      <div key={c.field} className="bg-white border border-amber-200/70 rounded px-2 py-1 font-mono text-[10px] flex flex-wrap items-center gap-1">
                                        <span className="font-sans text-slate-500">{c.label} :</span>
                                        <span className="line-through text-red-600">{c.before}</span>
                                        <span className="text-slate-400">→</span>
                                        <span className="font-semibold text-emerald-700">{c.after}</span>
                                      </div>
                                    ))}
                                  </div>
                                ) : (
                                  <div className="text-[10px] text-emerald-800">
                                    Aucun caractère accentué ou spécial détecté : l’adresse client sera transmise telle quelle à l’API.
                                  </div>
                                )}
                              </div>
                            );
                          })()}

                          {/* Articles dans ce panier fournisseur */}
                          <div className="divide-y divide-slate-100 border border-slate-200 rounded-md overflow-hidden text-xs">
                            {cart.items.map((it) => (
                              <div
                                key={it.line.orderItemId}
                                className="px-3 py-2 flex items-center justify-between gap-2 bg-slate-50/50"
                              >
                                <div className="min-w-0">
                                  <div className="font-semibold text-slate-900 truncate">
                                    {it.quantity}× {it.line.productName}
                                    {it.line.variantLabel ? ` (${it.line.variantLabel})` : ''}
                                  </div>
                                  <div className="text-[10px] text-slate-500 font-mono">
                                    Réf. fournisseur : {it.candidate.supplierSku} · {formatEur(it.candidate.unitPurchaseHt)} HT/u
                                  </div>
                                </div>
                                <div className="font-mono font-bold text-slate-900 shrink-0">
                                  {formatEur(it.subtotalPurchaseHt)} HT
                                </div>
                              </div>
                            ))}
                          </div>

                          {/* Choix du transporteur API pour ce fournisseur */}
                          <div className="space-y-1.5">
                            <label className="block text-[11px] font-bold text-slate-700">
                              Transporteur & Tarif de port fournisseur (API)
                            </label>
                            <div className="space-y-1.5">
                              {cart.carriers.map((car) => {
                                const selected = cart.selectedCarrier?.id === car.id;
                                return (
                                  <label
                                    key={car.id}
                                    className={`flex items-center justify-between gap-2 px-3 py-2 rounded-md border text-xs cursor-pointer ${
                                      selected
                                        ? 'bg-blue-50 border-blue-500 text-blue-950'
                                        : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-700'
                                    }`}
                                  >
                                    <div className="flex items-center gap-2">
                                      <input
                                        type="radio"
                                        name={`carrier_${cart.supplierId}`}
                                        checked={selected}
                                        onChange={() =>
                                          updateCartConfig(cart.supplierId, { carrierId: car.id })
                                        }
                                      />
                                      <div>
                                        <span className="font-semibold">{car.carrierName}</span>
                                        <span className="text-slate-500"> · {car.serviceName}</span>
                                        <div className="text-[10px] text-slate-500">
                                          Délai estimé : {car.estimatedDaysMin} à {car.estimatedDaysMax} jours ouvrés
                                          {car.tracked ? ' · Colis suivi' : ''}
                                        </div>
                                      </div>
                                    </div>
                                    <span className="font-mono font-bold shrink-0">
                                      {formatEur(car.priceHt)} HT
                                    </span>
                                  </label>
                                );
                              })}
                            </div>
                          </div>

                          {/* Options blind dropshipping + note */}
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                            <label className="flex items-center gap-2 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-md px-3 py-2 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={cart.blindDropshipping}
                                onChange={(e) =>
                                  updateCartConfig(cart.supplierId, {
                                    blindDropshipping: e.target.checked,
                                  })
                                }
                              />
                              <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                              <span className="text-[11px] font-medium">
                                Expédition neutre (sans facture fournisseur)
                              </span>
                            </label>
                            <input
                              type="text"
                              value={cart.notes}
                              onChange={(e) =>
                                updateCartConfig(cart.supplierId, { notes: e.target.value })
                              }
                              placeholder="Note optionnelle au fournisseur…"
                              className="px-3 py-2 text-xs border border-slate-200 rounded-md bg-white"
                            />
                          </div>
                        </div>

                        {/* Totaux & CTA individuel */}
                        <div className="pt-3 border-t border-slate-200 space-y-2.5">
                          <div className="grid grid-cols-3 gap-2 text-xs bg-slate-50 p-2.5 rounded-md border border-slate-200">
                            <div>
                              <span className="text-[10px] text-slate-500 block">Produits + Port HT</span>
                              <span className="font-mono font-bold text-slate-900">
                                {formatEur(cart.itemsTotalHt)} + {formatEur(cart.shippingCostHt)}
                              </span>
                            </div>
                            <div className="text-center">
                              <span className="text-[10px] text-slate-500 block">Total Fournisseur</span>
                              <span className="font-mono font-bold text-blue-900">
                                {formatEur(cart.totalHt)} HT
                              </span>
                            </div>
                            <div className="text-right">
                              <span className="text-[10px] text-slate-500 block">Marge nette est.</span>
                              <span
                                className={`font-mono font-bold ${
                                  cart.estimatedMarginHt >= 0 ? 'text-emerald-700' : 'text-red-700'
                                }`}
                              >
                                {formatEur(cart.estimatedMarginHt)} ({cart.estimatedMarginPercent}%)
                              </span>
                            </div>
                          </div>

                          <button
                            type="button"
                            disabled={submittingSupplierId !== null || !canWrite}
                            onClick={() => dispatchCarts(cart.supplierId)}
                            className="w-full py-2 px-3 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-md inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            <Send className="w-3.5 h-3.5" />
                            <span>
                              {submittingSupplierId === cart.supplierId
                                ? 'Envoi en cours…'
                                : `Commander uniquement chez ${cart.supplier.supplierName} (${formatEur(cart.totalHt)} HT)`}
                            </span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : null}
        </div>

        {/* Pied de modale sticky avec récap global et envoi multi-fournisseurs */}
        <div className="bg-white border-t border-slate-200 px-5 py-3.5 flex flex-wrap items-center justify-between gap-4 shrink-0">
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <div>
              <span className="text-slate-500">Commandes à créer :</span>{' '}
              <strong className="text-slate-900">{virtualCarts.length} fournisseur(s)</strong> ({globalSummary.totalUnits} u.)
            </div>
            <div>
              <span className="text-slate-500">Total achats + ports HT :</span>{' '}
              <strong className="font-mono text-slate-900">{formatEur(globalSummary.totalCostHt)}</strong>
            </div>
            <div>
              <span className="text-slate-500">Marge nette estimée :</span>{' '}
              <strong
                className={`font-mono ${
                  globalSummary.totalMarginHt >= 0 ? 'text-emerald-700' : 'text-red-700'
                }`}
              >
                {formatEur(globalSummary.totalMarginHt)} ({globalSummary.totalMarginPct}%)
              </strong>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium border border-slate-300 text-slate-700 hover:bg-slate-50 rounded-md cursor-pointer"
            >
              Annuler
            </button>
            <button
              type="button"
              disabled={virtualCarts.length === 0 || submittingSupplierId !== null || !canWrite}
              onClick={() => dispatchCarts('all')}
              className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              <span>
                {submittingSupplierId === 'all'
                  ? 'Transmission API en cours…'
                  : virtualCarts.length > 1
                    ? `Valider & Envoyer les ${virtualCarts.length} commandes fournisseurs via API`
                    : 'Valider & Envoyer la commande fournisseur via API'}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Sous-modale Sourcing IA Alternatif (Rupture fournisseur) */}
      {sourcingLine && (
        <div className="fixed inset-0 z-[60] bg-slate-900/70 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl shadow-2xl max-w-3xl w-full max-h-[85vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 bg-amber-50 border-b border-amber-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                {sourcingLine.imageUrl && (
                  <img
                    src={sourcingLine.imageUrl}
                    alt={sourcingLine.productName}
                    className="w-10 h-10 rounded object-cover border border-amber-200 shrink-0"
                  />
                )}
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-amber-950 truncate">
                    Sourcing IA alternatif — {sourcingLine.productName}
                  </h3>
                  <p className="text-[11px] text-amber-900/80">
                    Recherche de produits identiques ou équivalents sur d’autres fournisseurs/plateformes pour ne jamais bloquer la commande.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSourcingLine(null)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
              {sourcingLoading ? (
                <div className="py-12 text-center space-y-2 text-slate-600">
                  <RefreshCw className="w-6 h-6 animate-spin text-amber-600 mx-auto" />
                  <div className="font-semibold">Recherche en cours sur les plateformes fournisseurs & marketplaces…</div>
                  <div className="text-[11px] text-slate-400">Analyse par titre, référence et visuel produit</div>
                </div>
              ) : sourcingResult ? (
                <>
                  {sourcingResult.summary && (
                    <div className="p-3 bg-blue-50 border border-blue-200 rounded-md text-blue-950">
                      {sourcingResult.summary}
                    </div>
                  )}
                  {sourcingResult.matches.length === 0 ? (
                    <div className="py-8 text-center text-slate-500">
                      Aucune piste directe identifiée pour cette recherche. Essayez une commande manuelle.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {sourcingResult.matches.map((m, idx) => {
                        const href = safeHref(m.directUrl);
                        return (
                          <div
                            key={idx}
                            className="p-3.5 border border-slate-200 rounded-lg bg-slate-50/50 space-y-2"
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-bold text-slate-900">{m.supplierPlatform}</span>
                                  <span
                                    className={`px-1.5 py-0.5 text-[10px] font-semibold rounded border ${
                                      m.matchConfidence === 'identique'
                                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                        : m.matchConfidence === 'tres_similaire'
                                          ? 'bg-blue-50 text-blue-800 border-blue-200'
                                          : 'bg-slate-100 text-slate-700 border-slate-200'
                                    }`}
                                  >
                                    {m.matchConfidence === 'identique'
                                      ? 'Produit identique'
                                      : m.matchConfidence === 'tres_similaire'
                                        ? 'Très similaire'
                                        : 'Alternatif'}
                                  </span>
                                  <span className="px-1.5 py-0.5 text-[10px] font-mono bg-white border border-slate-200 rounded">
                                    Origine {m.shippingOrigin} · {m.estimatedDays}
                                  </span>
                                </div>
                                <div className="font-medium text-slate-800 mt-1">{m.productTitle}</div>
                              </div>
                              {m.estimatedPriceEur > 0 && (
                                <div className="font-mono font-bold text-blue-900 text-sm shrink-0">
                                  ~{formatEur(m.estimatedPriceEur)}
                                </div>
                              )}
                            </div>
                            {m.reason && <p className="text-[11px] text-slate-600">{m.reason}</p>}
                            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200/80">
                              {href ? (
                                <a
                                  href={href}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-blue-700 hover:underline font-semibold inline-flex items-center gap-1"
                                >
                                  <span>Voir l’offre chez {m.supplierPlatform}</span>
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              ) : (
                                <span />
                              )}
                              {onOpenManualOrder && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSourcingLine(null);
                                    onOpenManualOrder({
                                      supplierName: m.supplierPlatform,
                                      supplierOrderUrl: href || '',
                                      warehouseCountry: m.shippingOrigin === 'CN' ? 'CN' : m.shippingOrigin === 'FR' ? 'FR' : 'EU',
                                      notes: `Sourcing alternatif IA suite rupture : ${m.productTitle}`,
                                    });
                                  }}
                                  className="px-2.5 py-1 bg-slate-900 hover:bg-slate-800 text-white rounded text-[11px] font-semibold cursor-pointer"
                                >
                                  Commander manuellement ici
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              ) : null}
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => setSourcingLine(null)}
                className="px-4 py-1.5 bg-white border border-slate-300 text-slate-700 text-xs font-semibold rounded-md cursor-pointer"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
