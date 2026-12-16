import React, { useMemo, useState } from 'react';
import { ErpModule, formatEur } from '../types/erp.ts';
import { Calculator, AlertTriangle, CheckCircle2, TrendingUp } from 'lucide-react';

interface PreImportMarginCheckerProps {
  purchasePriceHt: number;
  supplierShippingCostHt: number;
  includeShippingInCost?: boolean;
  taxRate: number;
  salePriceTtc: number;
  modules: ErpModule[];
  onApplyRecommendedPriceTtc?: (priceTtc: number) => void;
}

interface ChannelFeeRule {
  code: string;
  name: string;
  commissionPct: number;
  fixedFeeEur: number;
  monthlySubEur: number;
  monthlyOrders: number;
  isDirectSite?: boolean;
}

const MARKETPLACE_FEE_DEFAULTS: Record<string, { commissionPct: number; fixedFeeEur: number; monthlySubEur: number }> = {
  amazon_fr: { commissionPct: 15, fixedFeeEur: 0, monthlySubEur: 39 },
  amazon_eu: { commissionPct: 15, fixedFeeEur: 0, monthlySubEur: 39 },
  cdiscount: { commissionPct: 15, fixedFeeEur: 0, monthlySubEur: 39.99 },
  fnac_darty: { commissionPct: 14, fixedFeeEur: 0, monthlySubEur: 39.99 },
  ebay_fr: { commissionPct: 11.5, fixedFeeEur: 0.35, monthlySubEur: 19.95 },
  rakuten_fr: { commissionPct: 13.5, fixedFeeEur: 0.5, monthlySubEur: 39 },
  manomano: { commissionPct: 15, fixedFeeEur: 0, monthlySubEur: 49 },
  leroy_merlin: { commissionPct: 15, fixedFeeEur: 0, monthlySubEur: 39 },
  boulanger: { commissionPct: 14, fixedFeeEur: 0, monthlySubEur: 39 },
  conforama: { commissionPct: 15, fixedFeeEur: 0, monthlySubEur: 39 },
  but_fr: { commissionPct: 15, fixedFeeEur: 0, monthlySubEur: 39 },
  carrefour_fr: { commissionPct: 14, fixedFeeEur: 0, monthlySubEur: 39 },
  auchan_fr: { commissionPct: 14, fixedFeeEur: 0, monthlySubEur: 39 },
  tiktok_shop: { commissionPct: 8, fixedFeeEur: 0, monthlySubEur: 0 },
  temu_seller: { commissionPct: 10, fixedFeeEur: 0, monthlySubEur: 0 },
  aliexpress_seller: { commissionPct: 8, fixedFeeEur: 0, monthlySubEur: 0 },
  bol_com: { commissionPct: 14, fixedFeeEur: 0.99, monthlySubEur: 0 },
  kaufland_de: { commissionPct: 13.5, fixedFeeEur: 0, monthlySubEur: 39.95 },
  otto_de: { commissionPct: 15, fixedFeeEur: 0, monthlySubEur: 39.9 },
  zalando: { commissionPct: 18, fixedFeeEur: 0, monthlySubEur: 0 },
  decathlon_mkp: { commissionPct: 14, fixedFeeEur: 0, monthlySubEur: 39 },
};

export const PreImportMarginChecker: React.FC<PreImportMarginCheckerProps> = ({
  purchasePriceHt,
  supplierShippingCostHt,
  includeShippingInCost = true,
  taxRate,
  salePriceTtc,
  modules,
  onApplyRecommendedPriceTtc,
}) => {
  const [targetMarginPct, setTargetMarginPct] = useState<number>(22);
  const [paymentFeePct, setPaymentFeePct] = useState<number>(1.8);
  const [paymentFixedEur, setPaymentFixedEur] = useState<number>(0.25);
  const [defaultMonthlyOrders, setDefaultMonthlyOrders] = useState<number>(40);
  const [customOverrides, setCustomOverrides] = useState<
    Record<string, Partial<Pick<ChannelFeeRule, 'commissionPct' | 'fixedFeeEur' | 'monthlySubEur' | 'monthlyOrders'>>>
  >({});

  const channels: ChannelFeeRule[] = useMemo(() => {
    const activeMarketplaces = modules.filter(
      (m) => m.category === 'marketplace_connector' && m.isEnabled
    );
    const list: ChannelFeeRule[] = [
      {
        code: 'direct_site',
        name: 'Boutique directe (Site web)',
        commissionPct: paymentFeePct,
        fixedFeeEur: paymentFixedEur,
        monthlySubEur: 0,
        monthlyOrders: defaultMonthlyOrders,
        isDirectSite: true,
      },
    ];

    const sourceMarketplaces =
      activeMarketplaces.length > 0
        ? activeMarketplaces
        : modules
            .filter((m) => ['amazon_fr', 'cdiscount', 'fnac_darty', 'ebay_fr', 'tiktok_shop'].includes(m.code))
            .slice(0, 5);

    for (const mp of sourceMarketplaces) {
      const def = MARKETPLACE_FEE_DEFAULTS[mp.code] || {
        commissionPct: Number(mp.config?.commissionPercent ?? 14),
        fixedFeeEur: Number(mp.config?.fixedFeeEur ?? 0.3),
        monthlySubEur: Number(mp.config?.monthlySubscriptionEur ?? 39),
      };
      const ov = customOverrides[mp.code] || {};
      list.push({
        code: mp.code,
        name: mp.name,
        commissionPct: ov.commissionPct ?? Number(mp.config?.commissionPercent ?? def.commissionPct),
        fixedFeeEur: ov.fixedFeeEur ?? Number(mp.config?.fixedFeeEur ?? def.fixedFeeEur),
        monthlySubEur: ov.monthlySubEur ?? Number(mp.config?.monthlySubscriptionEur ?? def.monthlySubEur),
        monthlyOrders: ov.monthlyOrders ?? defaultMonthlyOrders,
      });
    }
    return list;
  }, [modules, paymentFeePct, paymentFixedEur, defaultMonthlyOrders, customOverrides]);

  const effectiveTaxRate = Math.max(0, Number(taxRate || 20));
  const salePriceHt = salePriceTtc > 0 ? salePriceTtc / (1 + effectiveTaxRate / 100) : 0;
  const totalCostHt = Number(purchasePriceHt || 0) + (includeShippingInCost ? Number(supplierShippingCostHt || 0) : 0);

  const rows = channels.map((ch) => {
    const commissionBase = ch.isDirectSite ? salePriceTtc : salePriceTtc;
    const commissionCost = (commissionBase * ch.commissionPct) / 100;
    const amortizedSub = ch.monthlyOrders > 0 ? ch.monthlySubEur / ch.monthlyOrders : ch.monthlySubEur;
    const totalChannelFees = commissionCost + ch.fixedFeeEur + amortizedSub;
    const netMarginEur = salePriceHt - totalCostHt - totalChannelFees;
    const netMarginPct = salePriceHt > 0 ? (netMarginEur / salePriceHt) * 100 : 0;

    // Prix TTC minimum conseillé pour atteindre targetMarginPct sur ce canal
    const denom = 1 / (1 + effectiveTaxRate / 100) - ch.commissionPct / 100 - targetMarginPct / 100 / (1 + effectiveTaxRate / 100);
    const minRecommendedTtc =
      denom > 0.05 ? Math.ceil(((totalCostHt + ch.fixedFeeEur + amortizedSub) / denom) * 10) / 10 - 0.01 : 0;

    const health: 'good' | 'warn' | 'loss' =
      netMarginEur <= 0 ? 'loss' : netMarginPct < 12 ? 'warn' : 'good';

    return {
      ...ch,
      commissionCost,
      amortizedSub,
      totalChannelFees,
      netMarginEur,
      netMarginPct,
      minRecommendedTtc: Math.max(0, minRecommendedTtc),
      health,
    };
  });

  const lossCount = rows.filter((r) => r.health === 'loss').length;

  const updateOverride = (
    code: string,
    field: 'commissionPct' | 'fixedFeeEur' | 'monthlySubEur' | 'monthlyOrders',
    val: number
  ) => {
    setCustomOverrides((prev) => ({
      ...prev,
      [code]: {
        ...(prev[code] || {}),
        [field]: Math.max(0, val),
      },
    }));
  };

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
            <Calculator className="w-4 h-4 text-blue-700" />
            <span>Contrôle des marges prévues — Site direct & Marketplaces (commissions % + abonnements mensuels)</span>
          </h4>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Base coût HT : <strong className="font-mono">{formatEur(totalCostHt)}</strong> · Prix de vente :{' '}
            <strong className="font-mono">{formatEur(salePriceTtc)} TTC</strong> ({formatEur(salePriceHt)} HT, TVA {effectiveTaxRate}%).
            Ajustez librement les % commissions, abonnements mensuels et volumes estimés.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px]">
          <label className="flex items-center gap-1.5 text-slate-600">
            <span>Volume/mois :</span>
            <input
              type="number"
              min={1}
              max={100000}
              value={defaultMonthlyOrders}
              onChange={(e) => setDefaultMonthlyOrders(Math.max(1, Number(e.target.value) || 1))}
              className="w-16 px-1.5 py-1 border border-slate-300 rounded font-mono text-right"
            />
          </label>
          <label className="flex items-center gap-1.5 text-slate-600">
            <span>Marge cible (%) :</span>
            <input
              type="number"
              min={5}
              max={80}
              value={targetMarginPct}
              onChange={(e) => setTargetMarginPct(Math.max(5, Number(e.target.value) || 20))}
              className="w-14 px-1.5 py-1 border border-slate-300 rounded font-mono text-right"
            />
          </label>
          <label className="flex items-center gap-1.5 text-slate-600">
            <span>Frais CB site (%) :</span>
            <input
              type="number"
              step="0.1"
              min={0}
              max={10}
              value={paymentFeePct}
              onChange={(e) => setPaymentFeePct(Math.max(0, Number(e.target.value) || 0))}
              className="w-14 px-1.5 py-1 border border-slate-300 rounded font-mono text-right"
            />
          </label>
          <label className="flex items-center gap-1.5 text-slate-600">
            <span>Fixe CB (€) :</span>
            <input
              type="number"
              step="0.05"
              min={0}
              max={5}
              value={paymentFixedEur}
              onChange={(e) => setPaymentFixedEur(Math.max(0, Number(e.target.value) || 0))}
              className="w-14 px-1.5 py-1 border border-slate-300 rounded font-mono text-right"
            />
          </label>
        </div>
      </div>

      {lossCount > 0 && (
        <div className="px-3 py-2 rounded bg-red-50 border border-red-200 text-[11px] text-red-800 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 text-red-600" />
          <span>
            Attention : à {formatEur(salePriceTtc)} TTC, <strong>{lossCount} canal(aux)</strong> génère(nt) une marge négative après commissions et abonnement mensuel amorti.
          </span>
        </div>
      )}

      <div className="overflow-x-auto border border-slate-200 rounded-md">
        <table className="w-full text-left border-collapse text-[11px]">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
              <th className="py-2 px-2.5 font-semibold">Canal de vente</th>
              <th className="py-2 px-2 font-semibold text-right">Com. (%)</th>
              <th className="py-2 px-2 font-semibold text-right">Fixe (€)</th>
              <th className="py-2 px-2 font-semibold text-right">Abo/mois (€)</th>
              <th className="py-2 px-2 font-semibold text-right">Frais total/cmd</th>
              <th className="py-2 px-2.5 font-semibold text-right">Marge nette (€)</th>
              <th className="py-2 px-2 font-semibold text-right">Marge (%)</th>
              <th className="py-2 px-2.5 font-semibold text-right">Prix TTC conseillé ({targetMarginPct}%)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((r) => (
              <tr key={r.code} className={r.isDirectSite ? 'bg-blue-50/40' : 'hover:bg-slate-50'}>
                <td className="py-2 px-2.5 font-semibold text-slate-900">
                  <div className="flex items-center gap-1.5">
                    {r.health === 'good' && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />}
                    {r.health === 'warn' && <TrendingUp className="w-3.5 h-3.5 text-amber-500 shrink-0" />}
                    {r.health === 'loss' && <AlertTriangle className="w-3.5 h-3.5 text-red-600 shrink-0" />}
                    <span>{r.name}</span>
                  </div>
                </td>
                <td className="py-1.5 px-2 text-right">
                  {r.isDirectSite ? (
                    <span className="font-mono">{r.commissionPct.toFixed(1)}%</span>
                  ) : (
                    <input
                      type="number"
                      step="0.5"
                      min={0}
                      max={60}
                      value={r.commissionPct}
                      onChange={(e) => updateOverride(r.code, 'commissionPct', Number(e.target.value) || 0)}
                      className="w-14 px-1.5 py-0.5 border border-slate-300 rounded font-mono text-right bg-white"
                    />
                  )}
                </td>
                <td className="py-1.5 px-2 text-right">
                  {r.isDirectSite ? (
                    <span className="font-mono">{formatEur(r.fixedFeeEur)}</span>
                  ) : (
                    <input
                      type="number"
                      step="0.05"
                      min={0}
                      max={20}
                      value={r.fixedFeeEur}
                      onChange={(e) => updateOverride(r.code, 'fixedFeeEur', Number(e.target.value) || 0)}
                      className="w-14 px-1.5 py-0.5 border border-slate-300 rounded font-mono text-right bg-white"
                    />
                  )}
                </td>
                <td className="py-1.5 px-2 text-right">
                  {r.isDirectSite ? (
                    <span className="text-slate-400">—</span>
                  ) : (
                    <input
                      type="number"
                      step="1"
                      min={0}
                      max={500}
                      value={r.monthlySubEur}
                      onChange={(e) => updateOverride(r.code, 'monthlySubEur', Number(e.target.value) || 0)}
                      className="w-16 px-1.5 py-0.5 border border-slate-300 rounded font-mono text-right bg-white"
                    />
                  )}
                </td>
                <td className="py-2 px-2 text-right font-mono text-slate-600">
                  {formatEur(r.totalChannelFees)}
                  {r.amortizedSub > 0 && (
                    <div className="text-[9px] text-slate-400">dont {formatEur(r.amortizedSub)} abo</div>
                  )}
                </td>
                <td
                  className={`py-2 px-2.5 text-right font-mono font-bold ${
                    r.health === 'loss'
                      ? 'text-red-600'
                      : r.health === 'warn'
                        ? 'text-amber-700'
                        : 'text-emerald-700'
                  }`}
                >
                  {formatEur(r.netMarginEur)}
                </td>
                <td
                  className={`py-2 px-2 text-right font-mono font-bold ${
                    r.health === 'loss'
                      ? 'text-red-600'
                      : r.health === 'warn'
                        ? 'text-amber-700'
                        : 'text-emerald-700'
                  }`}
                >
                  {r.netMarginPct.toFixed(1)} %
                </td>
                <td className="py-2 px-2.5 text-right">
                  {r.minRecommendedTtc > 0 ? (
                    onApplyRecommendedPriceTtc ? (
                      <button
                        type="button"
                        onClick={() => onApplyRecommendedPriceTtc(Number(r.minRecommendedTtc.toFixed(2)))}
                        className="px-2 py-0.5 rounded border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-800 font-mono font-semibold cursor-pointer"
                        title="Cliquer pour appliquer ce prix TTC"
                      >
                        {formatEur(r.minRecommendedTtc)}
                      </button>
                    ) : (
                      <span className="font-mono font-semibold text-slate-700">{formatEur(r.minRecommendedTtc)}</span>
                    )
                  ) : (
                    <span className="text-slate-400">—</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
