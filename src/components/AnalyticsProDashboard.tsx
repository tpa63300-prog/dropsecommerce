import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BootstrapData,
  ErpModule,
  MARKETPLACE_LABELS,
  formatEur,
} from '../types/erp.ts';
import { getMarketplaceVisualMeta } from '../lib/marketplaceMeta.ts';
import { apiFetch } from '../lib/api.ts';
import { LogPeriodPurgeBar } from './LogPeriodPurgeBar.tsx';
import {
  BarChart3,
  TrendingUp,
  ShoppingCart,
  Package,
  Users,
  Eye,
  Sparkles,
  ShieldAlert,
  Truck,
  Globe2,
  Settings,
  RefreshCw,
  Download,
  Printer,
  ArrowRight,
  ExternalLink,
  Layers,
  Award,
  Tag,
  FileText,
  Mail,
  Percent,
  Calendar,
  AlertTriangle,
  Wallet,
} from 'lucide-react';

interface AnalyticsOverviewResponse {
  period: string;
  year: number;
  channel: string;
  availableYears: number[];
  kpis: {
    revenueTtc: number;
    revenueHt: number;
    shippingHt: number;
    taxTotal: number;
    marginHt: number;
    marginRate: number;
    avgBasketTtc: number;
    ordersCount: number;
    totalOrdersWithCancelled: number;
    cancelledCount: number;
    unitsSold: number;
    deliveryRate: number;
    cancelRate: number;
    refundedTotal: number;
    customersTotal: number;
    newCustomersCount: number;
    repeatCustomersCount: number;
    conversionRate: number;
  };
  byYear: {
    year: number;
    orders: number;
    cancelled: number;
    revenueTtc: number;
    revenueHt: number;
    marginHt: number;
    units: number;
    views: number;
    aiTokens: number;
  }[];
  monthly: {
    monthIndex: number;
    label: string;
    orders: number;
    revenueTtc: number;
    marginHt: number;
    views: number;
    aiTokens: number;
  }[];
  byMarketplace: {
    code: string;
    orders: number;
    revenueTtc: number;
    marginHt: number;
    avgBasket: number;
    sharePct: number;
  }[];
  bySupplier: {
    supplierId: number | null;
    name: string;
    countryIso: string;
    orders: number;
    units: number;
    revenueTtc: number;
    costHt: number;
    marginHt: number;
  }[];
  stockSourceBreakdown: { label: string; units: number; revenueTtc: number }[];
  topProducts: {
    productId: number | null;
    sku: string;
    name: string;
    units: number;
    revenueTtc: number;
    costHt: number;
    marginHt: number;
    orders: number;
  }[];
  topCategories: {
    categoryId: number | null;
    name: string;
    units: number;
    revenueTtc: number;
    marginHt: number;
    productCount: number;
  }[];
  topBrands: {
    brandId: number | null;
    name: string;
    units: number;
    revenueTtc: number;
    marginHt: number;
    productCount: number;
  }[];
  topCustomers: {
    customerId: number | null;
    name: string;
    email: string;
    city: string;
    countryIso: string;
    source: string;
    orders: number;
    revenueTtc: number;
    avgBasket: number;
    lastOrderAt: string;
  }[];
  traffic: {
    totalViews: number;
    uniqueSessions: number;
    topPages: {
      path: string;
      title: string;
      pageType: string;
      productId: number | null;
      views: number;
      avgDurationSec: number;
    }[];
    topViewedProducts: {
      path: string;
      title: string;
      pageType: string;
      productId: number | null;
      views: number;
      avgDurationSec: number;
    }[];
    bySource: { source: string; count: number }[];
    byPageType: { pageType: string; count: number }[];
    byLanguage: { lang: string; count: number }[];
  };
  ai: {
    totalCalls: number;
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    estimatedCostEur: number;
    currentMonthTokens: number;
    monthlyBudget: number;
    byFeature: {
      feature: string;
      calls: number;
      promptTokens: number;
      completionTokens: number;
      totalTokens: number;
      costEur: number;
    }[];
    byModel: { model: string; calls: number; totalTokens: number; costEur: number }[];
    byEmployee: { employee: string; calls: number; totalTokens: number }[];
  };
  payments: {
    byMethod: { name: string; count: number; revenueTtc: number }[];
    avgRiskScore: number | null;
    evaluatedCount: number;
    highRiskOrders: number;
    refundedTotal: number;
    refundsByMode: { mode: string; count: number; amount: number }[];
  };
  logistics: {
    byCarrier: { name: string; count: number; shippingHt: number }[];
    byCountry: { iso: string; count: number; revenueTtc: number }[];
  };
  stock: {
    publishedProducts: number;
    activeProducts: number;
    draftProductsCount: number;
    supplierDraftsPending: number;
    internalUnits: number;
    internalValueCostHt: number;
    internalValueSaleTtc: number;
    virtualUnits: number;
    marketplaceUnits: number;
    lowStockCount: number;
  };
  operations: {
    documentsCount: number;
    invoicesCount: number;
    deliverySlipsCount: number;
    creditSlipsCount: number;
    activePromotions: number;
    totalPromoUses: number;
    newsletterActive: number;
    newsletterTotal: number;
    topEmployees: { name: string; count: number }[];
  };
}

interface AnalyticsProDashboardProps {
  data: BootstrapData;
  module: ErpModule;
  onNavigate: (section: string, subId?: number) => void;
  onConfigureModule?: () => void;
}

const PERIOD_OPTIONS: { value: string; label: string }[] = [
  { value: '7d', label: '7 derniers jours' },
  { value: '30d', label: '30 derniers jours' },
  { value: '90d', label: '90 derniers jours' },
  { value: 'ytd', label: 'Année en cours (YTD)' },
  { value: 'year', label: 'Année sélectionnée' },
  { value: 'all', label: 'Tout l’historique' },
];

const FEATURE_LABELS: Record<string, string> = {
  product_seo: 'SEO & Fiches produits',
  category_mapping: 'Mapping catégories',
  sav_reply: 'Réponses SAV client',
  chat_assistant: 'Assistant IA Back-office',
  supplier_import: 'Studio pré-import fournisseur',
  manual_studio: 'Notices & manuels IA',
  translation: 'Traductions multilingues',
  accounting_ocr: 'Scan OCR comptabilité',
};

const PAGE_TYPE_LABELS: Record<string, string> = {
  home: 'Accueil',
  product: 'Fiche produit',
  category: 'Catégorie',
  promotions: 'Promotions',
  cms: 'Page CMS',
  cart: 'Panier / Checkout',
  contact: 'Contact',
  account: 'Compte client',
  other: 'Autre',
};

const REFUND_MODE_LABELS: Record<string, string> = {
  virement_rib: 'Virement bancaire (RIB)',
  cheque: 'Chèque',
  carte_bancaire: 'Carte bancaire / PSP',
  paypal: 'PayPal',
  avoir_boutique: 'Avoir boutique',
  marketplace: 'Via Marketplace',
  autre: 'Autre mode',
};

type ChartMetric = 'revenueTtc' | 'marginHt' | 'orders' | 'views' | 'aiTokens';

const CHART_METRIC_META: Record<
  ChartMetric,
  { label: string; color: string; bg: string; format: (v: number) => string }
> = {
  revenueTtc: {
    label: 'CA TTC',
    color: '#2563EB',
    bg: 'bg-blue-600',
    format: (v) => formatEur(v),
  },
  marginHt: {
    label: 'Marge HT',
    color: '#059669',
    bg: 'bg-emerald-600',
    format: (v) => formatEur(v),
  },
  orders: {
    label: 'Commandes',
    color: '#4F46E5',
    bg: 'bg-indigo-600',
    format: (v) => `${Math.round(v)}`,
  },
  views: {
    label: 'Visites vitrine',
    color: '#D97706',
    bg: 'bg-amber-600',
    format: (v) => v.toLocaleString('fr-FR'),
  },
  aiTokens: {
    label: 'Tokens IA',
    color: '#7C3AED',
    bg: 'bg-violet-600',
    format: (v) => v.toLocaleString('fr-FR'),
  },
};

function fmtInt(n: number): string {
  return Math.round(n || 0).toLocaleString('fr-FR');
}

function fmtCompact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)} M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)} k`;
  return String(Math.round(n));
}

export const AnalyticsProDashboard: React.FC<AnalyticsProDashboardProps> = ({
  data,
  module,
  onNavigate,
  onConfigureModule,
}) => {
  const cfg = module.config || {};
  const isShown = (key: string, fallback = true) =>
    cfg[key] === undefined ? fallback : Boolean(cfg[key]);

  const currentYear = new Date().getFullYear();
  const [period, setPeriod] = useState<string>(String(cfg.defaultPeriod || 'ytd'));
  const [year, setYear] = useState<number>(currentYear);
  const [channel, setChannel] = useState<string>('all');
  const [chartMetric, setChartMetric] = useState<ChartMetric>('revenueTtc');
  const [stats, setStats] = useState<AnalyticsOverviewResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const loadStats = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        period,
        year: String(year),
        channel,
      });
      const res = await apiFetch<AnalyticsOverviewResponse>(`/api/analytics/overview?${qs.toString()}`);
      setStats(res);
    } catch (e: any) {
      setError(e?.message || 'Impossible de charger les statistiques.');
    } finally {
      setLoading(false);
    }
  }, [period, year, channel]);

  useEffect(() => {
    void loadStats();
  }, [loadStats]);

  const availableChannels = useMemo(() => {
    const set = new Set<string>(['boutique_directe']);
    for (const o of data.orders) {
      if (o.marketplaceSource) set.add(o.marketplaceSource);
    }
    return Array.from(set).sort();
  }, [data.orders]);

  const annualTarget = Math.max(0, Number(cfg.annualRevenueTargetEur || 0));
  const selectedYearRow = stats?.byYear.find((y) => y.year === year);
  const targetPct =
    annualTarget > 0 && selectedYearRow
      ? Math.min(100, Math.round((selectedYearRow.revenueTtc / annualTarget) * 100))
      : 0;

  const handleExportCsv = () => {
    if (!stats) return;
    const rows: string[][] = [
      ['Section', 'Libellé', 'Volume / Qté', 'CA TTC (€)', 'Marge HT (€)', 'Détail'],
      ['KPI', 'Chiffre affaires TTC', String(stats.kpis.ordersCount), String(stats.kpis.revenueTtc), String(stats.kpis.marginHt), `Taux marge ${stats.kpis.marginRate}%`],
      ['KPI', 'Panier moyen TTC', String(stats.kpis.unitsSold), String(stats.kpis.avgBasketTtc), '', `Conversion ${stats.kpis.conversionRate}%`],
      ['KPI', 'Visites vitrine', String(stats.traffic.totalViews), '', '', `${stats.traffic.uniqueSessions} sessions uniques`],
      ['KPI', 'Tokens IA', String(stats.ai.totalTokens), '', '', `${stats.ai.totalCalls} appels (~${stats.ai.estimatedCostEur.toFixed(4)} €)`],
      ...stats.byYear.map((y) => ['Année', String(y.year), String(y.orders), y.revenueTtc.toFixed(2), y.marginHt.toFixed(2), `${y.views} visites / ${y.aiTokens} tokens`]),
      ...stats.byMarketplace.map((m) => ['Marketplace', MARKETPLACE_LABELS[m.code] || m.code, String(m.orders), m.revenueTtc.toFixed(2), m.marginHt.toFixed(2), `${m.sharePct.toFixed(1)}%`]),
      ...stats.bySupplier.map((s) => ['Fournisseur', s.name, String(s.units), s.revenueTtc.toFixed(2), s.marginHt.toFixed(2), `${s.orders} commandes`]),
      ...stats.topProducts.map((p) => ['Top Produit', `${p.name} (${p.sku})`, String(p.units), p.revenueTtc.toFixed(2), p.marginHt.toFixed(2), `${p.orders} lignes`]),
      ...stats.topCategories.map((c) => ['Top Catégorie', c.name, String(c.units), c.revenueTtc.toFixed(2), c.marginHt.toFixed(2), `${c.productCount} produits`]),
      ...stats.topBrands.map((b) => ['Top Marque', b.name, String(b.units), b.revenueTtc.toFixed(2), b.marginHt.toFixed(2), `${b.productCount} produits`]),
      ...stats.topCustomers.map((c) => ['Top Client', c.name, String(c.orders), c.revenueTtc.toFixed(2), '', `${c.city} (${c.countryIso})`]),
      ...stats.traffic.topPages.map((p) => ['Page visitée', p.title, String(p.views), '', '', p.path]),
      ...stats.ai.byFeature.map((f) => ['Tokens IA', FEATURE_LABELS[f.feature] || f.feature, String(f.totalTokens), '', '', `${f.calls} appels (~${f.costEur.toFixed(4)} €)`]),
    ];
    const csv = '\uFEFF' + rows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(';')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `statistiques-360-${period}-${year}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const monthlyMax = useMemo(() => {
    if (!stats) return 1;
    const vals = stats.monthly.map((m) => Number(m[chartMetric] || 0));
    return Math.max(1, ...vals);
  }, [stats, chartMetric]);

  const metricMeta = CHART_METRIC_META[chartMetric];
  const aiBudgetPct =
    stats && stats.ai.monthlyBudget > 0
      ? Math.min(100, Math.round((stats.ai.currentMonthTokens / stats.ai.monthlyBudget) * 100))
      : 0;

  return (
    <div className="space-y-6">
      {/* Barre de pilotage Analytics Pro */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center shrink-0">
            <BarChart3 className="w-5 h-5 text-blue-700" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base font-bold text-slate-900">
                Statistiques & Analytics Pro 360°
              </h2>
              <span className="px-2 py-0.5 text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 rounded">
                Module actif · v{module.version}
              </span>
            </div>
            <p className="text-xs text-slate-500">
              Données temps réel PostgreSQL · Ventes, Marketplaces, Fournisseurs, Visites vitrine, Tokens IA & Stocks
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <select
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
            className="text-xs bg-white border border-slate-300 rounded-md px-2.5 py-1.5 font-medium text-slate-700"
            title="Période d’analyse"
          >
            {PERIOD_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <select
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
            className="text-xs bg-white border border-slate-300 rounded-md px-2.5 py-1.5 font-medium text-slate-700 font-mono"
            title="Année du graphique mensuel"
          >
            {(stats?.availableYears || [currentYear]).map((yr) => (
              <option key={yr} value={yr}>
                {yr}
              </option>
            ))}
          </select>

          <select
            value={channel}
            onChange={(e) => setChannel(e.target.value)}
            className="text-xs bg-white border border-slate-300 rounded-md px-2.5 py-1.5 font-medium text-slate-700"
            title="Filtrer par canal"
          >
            <option value="all">Tous les canaux</option>
            {availableChannels.map((ch) => (
              <option key={ch} value={ch}>
                {MARKETPLACE_LABELS[ch] || ch}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => void loadStats()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer disabled:opacity-50"
            title="Actualiser"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Actualiser</span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={!stats}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Imprimer</span>
          </button>

          {onConfigureModule && (
            <button
              type="button"
              onClick={onConfigureModule}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md cursor-pointer"
            >
              <Settings className="w-3.5 h-3.5" />
              <span>Configurer</span>
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-800 text-xs rounded-lg px-4 py-3 flex items-center justify-between">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadStats()}
            className="underline font-semibold cursor-pointer"
          >
            Réessayer
          </button>
        </div>
      )}

      {!stats && loading ? (
        <div className="bg-white border border-slate-200 rounded-lg p-12 text-center text-sm text-slate-500">
          Calcul des statistiques 360° en cours…
        </div>
      ) : stats ? (
        <>
          {/* Objectif annuel (si défini dans config) */}
          {annualTarget > 0 && (
            <div className="bg-white border border-slate-200 rounded-lg px-5 py-3.5 flex flex-wrap items-center justify-between gap-4">
              <div className="text-xs">
                <span className="font-semibold text-slate-900">Objectif CA annuel {year} : </span>
                <span className="font-mono font-bold text-blue-700">
                  {formatEur(selectedYearRow?.revenueTtc || 0)}
                </span>
                <span className="text-slate-500"> / {formatEur(annualTarget)}</span>
              </div>
              <div className="flex-1 min-w-[200px] max-w-md flex items-center gap-3">
                <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-blue-600 rounded-full transition-all"
                    style={{ width: `${Math.max(2, targetPct)}%` }}
                  />
                </div>
                <span className="text-xs font-mono font-bold text-slate-800 tabular-nums w-10 text-right">
                  {targetPct} %
                </span>
              </div>
            </div>
          )}

          {/* 8 KPIs principaux */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="flex items-center justify-between text-xs text-slate-500 mb-1.5">
                <span>Chiffre d’affaires TTC</span>
                <ShoppingCart className="w-4 h-4 text-blue-600" />
              </div>
              <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
                {formatEur(stats.kpis.revenueTtc)}
              </div>
              <div className="mt-1.5 text-xs text-slate-500 flex items-center justify-between">
                <span>HT : {formatEur(stats.kpis.revenueHt)}</span>
                <span>TVA : {formatEur(stats.kpis.taxTotal)}</span>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="flex items-center justify-between text-xs text-slate-500 mb-1.5">
                <span>Marge nette HT</span>
                <TrendingUp className="w-4 h-4 text-emerald-600" />
              </div>
              <div className="text-2xl font-bold text-emerald-700 font-mono tabular-nums">
                {formatEur(stats.kpis.marginHt)}
              </div>
              <div className="mt-1.5 text-xs text-emerald-700 font-medium tabular-nums">
                Taux de marge : {stats.kpis.marginRate.toFixed(1)} % · Port HT : {formatEur(stats.kpis.shippingHt)}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="flex items-center justify-between text-xs text-slate-500 mb-1.5">
                <span>Commandes & Panier moyen</span>
                <Package className="w-4 h-4 text-indigo-600" />
              </div>
              <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
                {fmtInt(stats.kpis.ordersCount)}{' '}
                <span className="text-xs font-normal text-slate-500 font-sans">
                  ({fmtInt(stats.kpis.unitsSold)} articles)
                </span>
              </div>
              <div className="mt-1.5 text-xs text-slate-500 flex items-center justify-between">
                <span>Panier : {formatEur(stats.kpis.avgBasketTtc)}</span>
                <span>Annulées : {stats.kpis.cancelledCount} ({stats.kpis.cancelRate}%)</span>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="flex items-center justify-between text-xs text-slate-500 mb-1.5">
                <span>Clients & Fidélité</span>
                <Users className="w-4 h-4 text-cyan-600" />
              </div>
              <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
                {fmtInt(stats.kpis.customersTotal)}{' '}
                <span className="text-xs font-normal text-slate-500 font-sans">comptes</span>
              </div>
              <div className="mt-1.5 text-xs text-slate-500 flex items-center justify-between">
                <span>Nouveaux : +{fmtInt(stats.kpis.newCustomersCount)}</span>
                <span>Récurrents : {fmtInt(stats.kpis.repeatCustomersCount)}</span>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="flex items-center justify-between text-xs text-slate-500 mb-1.5">
                <span>Trafic site vitrine</span>
                <Eye className="w-4 h-4 text-amber-600" />
              </div>
              <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
                {fmtInt(stats.traffic.totalViews)}{' '}
                <span className="text-xs font-normal text-slate-500 font-sans">pages vues</span>
              </div>
              <div className="mt-1.5 text-xs text-slate-500 flex items-center justify-between">
                <span>{fmtInt(stats.traffic.uniqueSessions)} sessions</span>
                <span>Conv. : {stats.kpis.conversionRate.toFixed(2)} %</span>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="flex items-center justify-between text-xs text-slate-500 mb-1.5">
                <span>Consommation IA (Tokens)</span>
                <Sparkles className="w-4 h-4 text-violet-600" />
              </div>
              <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
                {fmtCompact(stats.ai.totalTokens)}{' '}
                <span className="text-xs font-normal text-slate-500 font-sans">tokens</span>
              </div>
              <div className="mt-1.5 text-xs text-slate-500 flex items-center justify-between">
                <span>{fmtInt(stats.ai.totalCalls)} appels</span>
                <span>Coût est. : {stats.ai.estimatedCostEur.toFixed(4)} €</span>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="flex items-center justify-between text-xs text-slate-500 mb-1.5">
                <span>Livraison & Remboursements</span>
                <Truck className="w-4 h-4 text-teal-600" />
              </div>
              <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
                {stats.kpis.deliveryRate.toFixed(1)} %{' '}
                <span className="text-xs font-normal text-slate-500 font-sans">livrées</span>
              </div>
              <div className="mt-1.5 text-xs text-slate-500">
                Remboursé : <span className="font-mono font-medium text-rose-700">{formatEur(stats.kpis.refundedTotal)}</span>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="flex items-center justify-between text-xs text-slate-500 mb-1.5">
                <span>Catalogue & Brouillons</span>
                <Layers className="w-4 h-4 text-slate-500" />
              </div>
              <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
                {fmtInt(stats.stock.publishedProducts)}{' '}
                <span className="text-xs font-normal text-slate-500 font-sans">publiés</span>
              </div>
              <div className="mt-1.5 text-xs text-slate-500 flex items-center justify-between">
                <span>{stats.stock.activeProducts} en ligne</span>
                <span>
                  {stats.stock.draftProductsCount + stats.stock.supplierDraftsPending} brouillon(s)
                </span>
              </div>
            </div>
          </div>

          {/* Évolution mensuelle SVG + Comparatif multi-années */}
          {isShown('showRevenueCharts') && (
            <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
              <div className="xl:col-span-2 bg-white border border-slate-200 rounded-lg p-5">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Évolution mensuelle — {year} ({metricMeta.label})
                    </h3>
                    <p className="text-xs text-slate-500">
                      Cliquez sur un indicateur pour basculer la courbe et les barres
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1 bg-slate-100 p-1 rounded-md">
                    {(Object.keys(CHART_METRIC_META) as ChartMetric[]).map((mKey) => (
                      <button
                        key={mKey}
                        type="button"
                        onClick={() => setChartMetric(mKey)}
                        className={`px-2 py-1 text-[11px] font-medium rounded cursor-pointer transition-colors ${
                          chartMetric === mKey
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {CHART_METRIC_META[mKey].label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Responsive SVG Bar + Trend Line Chart */}
                <div className="w-full overflow-x-auto">
                  <svg viewBox="0 0 720 230" className="w-full min-w-[520px] h-56">
                    {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                      const y = 190 - ratio * 160;
                      const labelVal = monthlyMax * ratio;
                      return (
                        <g key={ratio}>
                          <line x1="56" y1={y} x2="706" y2={y} stroke="#E2E8F0" strokeDasharray="3 3" />
                          <text x="50" y={y + 4} textAnchor="end" fontSize="10" fill="#64748B">
                            {chartMetric === 'revenueTtc' || chartMetric === 'marginHt'
                              ? `${fmtCompact(labelVal)}€`
                              : fmtCompact(labelVal)}
                          </text>
                        </g>
                      );
                    })}

                    {stats.monthly.map((m, idx) => {
                      const val = Number(m[chartMetric] || 0);
                      const barH = Math.max(val > 0 ? 4 : 0, (val / monthlyMax) * 160);
                      const slotW = (706 - 62) / 12;
                      const barW = Math.max(18, slotW - 18);
                      const x = 62 + idx * slotW + (slotW - barW) / 2;
                      const y = 190 - barH;
                      return (
                        <g key={m.monthIndex}>
                          <rect
                            x={x}
                            y={y}
                            width={barW}
                            height={barH}
                            rx="4"
                            fill={metricMeta.color}
                            opacity="0.85"
                          >
                            <title>{`${m.label} ${year} : ${metricMeta.format(val)}`}</title>
                          </rect>
                          {val > 0 && (
                            <text
                              x={x + barW / 2}
                              y={Math.max(18, y - 5)}
                              textAnchor="middle"
                              fontSize="9"
                              fontWeight="600"
                              fill="#334155"
                            >
                              {fmtCompact(val)}
                            </text>
                          )}
                          <text
                            x={x + barW / 2}
                            y="210"
                            textAnchor="middle"
                            fontSize="11"
                            fill="#475569"
                          >
                            {m.label}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                </div>
              </div>

              {/* Comparatif par année */}
              <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col">
                <div className="flex items-center gap-2 mb-3">
                  <Calendar className="w-4 h-4 text-blue-600" />
                  <h3 className="text-sm font-bold text-slate-900">Comparatif par année</h3>
                </div>
                <div className="overflow-x-auto flex-1">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        <th className="py-2 pr-2">Année</th>
                        <th className="py-2 px-1.5 text-right">Cmd</th>
                        <th className="py-2 px-1.5 text-right">CA TTC</th>
                        <th className="py-2 pl-1.5 text-right">Marge HT</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {stats.byYear.map((yr) => (
                        <tr
                          key={yr.year}
                          onClick={() => setYear(yr.year)}
                          className={`cursor-pointer hover:bg-slate-50 ${
                            yr.year === year ? 'bg-blue-50/70 font-semibold' : ''
                          }`}
                        >
                          <td className="py-2.5 pr-2 font-mono text-slate-900">
                            {yr.year}
                            <div className="text-[10px] text-slate-400 font-sans font-normal">
                              {fmtInt(yr.views)} visites · {fmtCompact(yr.aiTokens)} tok.
                            </div>
                          </td>
                          <td className="py-2.5 px-1.5 text-right font-mono tabular-nums text-slate-700">
                            {yr.orders}
                          </td>
                          <td className="py-2.5 px-1.5 text-right font-mono tabular-nums text-slate-900">
                            {formatEur(yr.revenueTtc)}
                          </td>
                          <td className="py-2.5 pl-1.5 text-right font-mono tabular-nums text-emerald-700">
                            {formatEur(yr.marginHt)}
                          </td>
                        </tr>
                      ))}
                      {stats.byYear.length === 0 && (
                        <tr>
                          <td colSpan={4} className="py-6 text-center text-slate-400">
                            Aucune donnée annuelle.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* Ventes par Marketplace & par Fournisseur */}
          {(isShown('showMarketplaces') || isShown('showSuppliers')) && (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
              {isShown('showMarketplaces') && (
                <div className="bg-white border border-slate-200 rounded-lg p-5">
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2">
                      <Globe2 className="w-4 h-4 text-blue-600" />
                      <h3 className="text-sm font-bold text-slate-900">Ventes par Marketplace & Canal</h3>
                    </div>
                    <span className="text-xs text-slate-500">{stats.byMarketplace.length} canal(aux)</span>
                  </div>
                  {stats.byMarketplace.length === 0 ? (
                    <p className="text-xs text-slate-400 py-6 text-center">Aucune vente sur la période.</p>
                  ) : (
                    <div className="space-y-3">
                      {stats.byMarketplace.map((mp) => {
                        const meta = getMarketplaceVisualMeta(mp.code);
                        return (
                          <div key={mp.code} className="space-y-1">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className="px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 border"
                                  style={{
                                    backgroundColor: meta.bgColor,
                                    color: meta.textColor,
                                    borderColor: meta.borderColor,
                                  }}
                                >
                                  {meta.shortTag}
                                </span>
                                <span className="font-medium text-slate-800 truncate">
                                  {MARKETPLACE_LABELS[mp.code] || mp.code}
                                </span>
                                <span className="text-[11px] text-slate-400">({mp.orders} cmd)</span>
                              </div>
                              <div className="text-right font-mono tabular-nums shrink-0">
                                <span className="font-semibold text-slate-900">{formatEur(mp.revenueTtc)}</span>
                                <span className="text-[11px] text-slate-500 ml-1.5">
                                  ({mp.sharePct.toFixed(1)}%)
                                </span>
                              </div>
                            </div>
                            <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                              <div
                                className="h-full rounded-full"
                                style={{
                                  width: `${Math.max(3, mp.sharePct)}%`,
                                  backgroundColor: meta.textColor || '#2563EB',
                                }}
                              />
                            </div>
                            <div className="flex items-center justify-between text-[10px] text-slate-400">
                              <span>Panier moyen : {formatEur(mp.avgBasket)}</span>
                              <span className="text-emerald-700">Marge HT : {formatEur(mp.marginHt)}</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {isShown('showSuppliers') && (
                <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Package className="w-4 h-4 text-indigo-600" />
                      <h3 className="text-sm font-bold text-slate-900">Ventes par Fournisseur Dropshipping</h3>
                    </div>
                    <span className="text-xs text-slate-500">{stats.bySupplier.length} source(s)</span>
                  </div>

                  {/* Répartition origine de stock */}
                  <div className="grid grid-cols-3 gap-2">
                    {stats.stockSourceBreakdown.map((src) => (
                      <div key={src.label} className="bg-slate-50 border border-slate-200 rounded-md p-2.5">
                        <div className="text-[10px] text-slate-500 truncate" title={src.label}>
                          {src.label}
                        </div>
                        <div className="text-xs font-bold font-mono text-slate-900 mt-0.5">
                          {formatEur(src.revenueTtc)}
                        </div>
                        <div className="text-[10px] text-slate-500">{fmtInt(src.units)} unité(s)</div>
                      </div>
                    ))}
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-500">
                          <th className="py-2 pr-2">Fournisseur</th>
                          <th className="py-2 px-1.5 text-right">Qté</th>
                          <th className="py-2 px-1.5 text-right">CA TTC</th>
                          <th className="py-2 pl-1.5 text-right">Marge HT</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {stats.bySupplier.map((s, idx) => (
                          <tr key={`${s.supplierId ?? s.name}-${idx}`}>
                            <td className="py-2 pr-2 font-medium text-slate-800">
                              {s.name}{' '}
                              <span className="text-[10px] text-slate-400 font-mono">({s.countryIso})</span>
                            </td>
                            <td className="py-2 px-1.5 text-right font-mono tabular-nums">{s.units}</td>
                            <td className="py-2 px-1.5 text-right font-mono tabular-nums font-semibold">
                              {formatEur(s.revenueTtc)}
                            </td>
                            <td className="py-2 pl-1.5 text-right font-mono tabular-nums text-emerald-700">
                              {formatEur(s.marginHt)}
                            </td>
                          </tr>
                        ))}
                        {stats.bySupplier.length === 0 && (
                          <tr>
                            <td colSpan={4} className="py-6 text-center text-slate-400">
                              Aucune vente fournisseur sur la période.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Top Produits & Top Clients */}
          {(isShown('showTopProducts') || isShown('showTopCustomers')) && (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
              {isShown('showTopProducts') && (
                <div className="bg-white border border-slate-200 rounded-lg p-5">
                  <div className="flex items-center gap-2 mb-3">
                    <Award className="w-4 h-4 text-amber-600" />
                    <h3 className="text-sm font-bold text-slate-900">Top Produits vendus</h3>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-500">
                          <th className="py-2 pr-2">Produit</th>
                          <th className="py-2 px-1.5 text-right">Qté</th>
                          <th className="py-2 px-1.5 text-right">CA TTC</th>
                          <th className="py-2 pl-1.5 text-right">Marge HT</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {stats.topProducts.map((p, i) => (
                          <tr key={`${p.sku}-${i}`}>
                            <td className="py-2 pr-2 min-w-[180px]">
                              {p.productId ? (
                                <a
                                  href={`/?editProduct=${p.productId}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="font-medium text-blue-700 hover:underline inline-flex items-center gap-1"
                                >
                                  <span className="truncate max-w-[230px]">{p.name}</span>
                                  <ExternalLink className="w-3 h-3 shrink-0" />
                                </a>
                              ) : (
                                <span className="font-medium text-slate-800">{p.name}</span>
                              )}
                              <div className="text-[10px] font-mono text-slate-400">{p.sku}</div>
                            </td>
                            <td className="py-2 px-1.5 text-right font-mono tabular-nums">{p.units}</td>
                            <td className="py-2 px-1.5 text-right font-mono tabular-nums font-semibold">
                              {formatEur(p.revenueTtc)}
                            </td>
                            <td className="py-2 pl-1.5 text-right font-mono tabular-nums text-emerald-700">
                              {formatEur(p.marginHt)}
                            </td>
                          </tr>
                        ))}
                        {stats.topProducts.length === 0 && (
                          <tr>
                            <td colSpan={4} className="py-6 text-center text-slate-400">
                              Aucun produit vendu sur la période.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {isShown('showTopCustomers') && (
                <div className="bg-white border border-slate-200 rounded-lg p-5">
                  <div className="flex items-center gap-2 mb-3">
                    <Users className="w-4 h-4 text-cyan-600" />
                    <h3 className="text-sm font-bold text-slate-900">Meilleurs clients</h3>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-500">
                          <th className="py-2 pr-2">Client</th>
                          <th className="py-2 px-1.5 text-right">Cmd</th>
                          <th className="py-2 px-1.5 text-right">Panier moy.</th>
                          <th className="py-2 pl-1.5 text-right">Total TTC</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {stats.topCustomers.map((c, i) => (
                          <tr key={`${c.customerId ?? c.email}-${i}`}>
                            <td className="py-2 pr-2">
                              <div className="font-medium text-slate-900">{c.name}</div>
                              <div className="text-[10px] text-slate-400">
                                {c.city ? `${c.city} (${c.countryIso})` : c.countryIso} ·{' '}
                                {MARKETPLACE_LABELS[c.source] || c.source}
                              </div>
                            </td>
                            <td className="py-2 px-1.5 text-right font-mono tabular-nums">{c.orders}</td>
                            <td className="py-2 px-1.5 text-right font-mono tabular-nums text-slate-600">
                              {formatEur(c.avgBasket)}
                            </td>
                            <td className="py-2 pl-1.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                              {formatEur(c.revenueTtc)}
                            </td>
                          </tr>
                        ))}
                        {stats.topCustomers.length === 0 && (
                          <tr>
                            <td colSpan={4} className="py-6 text-center text-slate-400">
                              Aucun client sur la période.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Top Catégories & Top Marques */}
          {(isShown('showTopCategories') || isShown('showTopBrands')) && (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
              {isShown('showTopCategories') && (
                <div className="bg-white border border-slate-200 rounded-lg p-5">
                  <div className="flex items-center gap-2 mb-3">
                    <Layers className="w-4 h-4 text-blue-600" />
                    <h3 className="text-sm font-bold text-slate-900">Meilleures catégories</h3>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-500">
                          <th className="py-2 pr-2">Catégorie</th>
                          <th className="py-2 px-1.5 text-right">Catalogue</th>
                          <th className="py-2 px-1.5 text-right">Vendus</th>
                          <th className="py-2 px-1.5 text-right">CA TTC</th>
                          <th className="py-2 pl-1.5 text-right">Marge HT</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {stats.topCategories.map((c, i) => (
                          <tr key={`${c.categoryId ?? c.name}-${i}`}>
                            <td className="py-2 pr-2 font-medium text-slate-800">{c.name}</td>
                            <td className="py-2 px-1.5 text-right font-mono text-slate-500">{c.productCount}</td>
                            <td className="py-2 px-1.5 text-right font-mono">{c.units}</td>
                            <td className="py-2 px-1.5 text-right font-mono font-semibold">{formatEur(c.revenueTtc)}</td>
                            <td className="py-2 pl-1.5 text-right font-mono text-emerald-700">{formatEur(c.marginHt)}</td>
                          </tr>
                        ))}
                        {stats.topCategories.length === 0 && (
                          <tr>
                            <td colSpan={5} className="py-6 text-center text-slate-400">
                              Aucune vente par catégorie.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {isShown('showTopBrands') && (
                <div className="bg-white border border-slate-200 rounded-lg p-5">
                  <div className="flex items-center gap-2 mb-3">
                    <Tag className="w-4 h-4 text-emerald-600" />
                    <h3 className="text-sm font-bold text-slate-900">Meilleures marques</h3>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-500">
                          <th className="py-2 pr-2">Marque</th>
                          <th className="py-2 px-1.5 text-right">Catalogue</th>
                          <th className="py-2 px-1.5 text-right">Vendus</th>
                          <th className="py-2 px-1.5 text-right">CA TTC</th>
                          <th className="py-2 pl-1.5 text-right">Marge HT</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {stats.topBrands.map((b, i) => (
                          <tr key={`${b.brandId ?? b.name}-${i}`}>
                            <td className="py-2 pr-2 font-medium text-slate-800">{b.name}</td>
                            <td className="py-2 px-1.5 text-right font-mono text-slate-500">{b.productCount}</td>
                            <td className="py-2 px-1.5 text-right font-mono">{b.units}</td>
                            <td className="py-2 px-1.5 text-right font-mono font-semibold">{formatEur(b.revenueTtc)}</td>
                            <td className="py-2 pl-1.5 text-right font-mono text-emerald-700">{formatEur(b.marginHt)}</td>
                          </tr>
                        ))}
                        {stats.topBrands.length === 0 && (
                          <tr>
                            <td colSpan={5} className="py-6 text-center text-slate-400">
                              Aucune vente par marque.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Pages les plus visitées & Consommation Tokens IA */}
          {(isShown('showPageVisits') || isShown('showAiTokens')) && (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
              {isShown('showPageVisits') && (
                <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Eye className="w-4 h-4 text-amber-600" />
                      <h3 className="text-sm font-bold text-slate-900">Pages les plus visitées (Vitrine)</h3>
                    </div>
                    <span className="text-xs font-mono text-slate-500">
                      {fmtInt(stats.traffic.totalViews)} vues · {fmtInt(stats.traffic.uniqueSessions)} sessions
                    </span>
                  </div>

                  {stats.traffic.bySource.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {stats.traffic.bySource.slice(0, 5).map((s) => (
                        <span
                          key={s.source}
                          className="px-2 py-0.5 text-[11px] bg-amber-50 border border-amber-200 text-amber-900 rounded font-medium"
                        >
                          {s.source} : {fmtInt(s.count)}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-500">
                          <th className="py-2 pr-2">Page</th>
                          <th className="py-2 px-1.5">Type</th>
                          <th className="py-2 pl-1.5 text-right">Vues</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {stats.traffic.topPages.map((pg, i) => (
                          <tr key={`${pg.path}-${i}`}>
                            <td className="py-2 pr-2">
                              <div className="font-medium text-slate-800 truncate max-w-[250px]">{pg.title}</div>
                              <div className="text-[10px] font-mono text-slate-400 truncate max-w-[250px]">
                                {pg.path}
                              </div>
                            </td>
                            <td className="py-2 px-1.5 text-[11px] text-slate-600">
                              {PAGE_TYPE_LABELS[pg.pageType] || pg.pageType}
                            </td>
                            <td className="py-2 pl-1.5 text-right font-mono font-semibold text-slate-900">
                              {fmtInt(pg.views)}
                            </td>
                          </tr>
                        ))}
                        {stats.traffic.topPages.length === 0 && (
                          <tr>
                            <td colSpan={3} className="py-6 text-center text-slate-400">
                              Les visites s’enregistrent automatiquement dès qu’un visiteur navigue sur la boutique.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {isShown('showAiTokens') && (
                <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-violet-600" />
                      <h3 className="text-sm font-bold text-slate-900">Statistiques Tokens IA</h3>
                    </div>
                    <span className="text-xs font-mono font-semibold text-violet-700">
                      ~{stats.ai.estimatedCostEur.toFixed(4)} €
                    </span>
                  </div>

                  {/* Budget mensuel */}
                  <div className="bg-violet-50/70 border border-violet-200 rounded-md p-3">
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="font-medium text-violet-950">Quota mensuel en cours</span>
                      <span className="font-mono font-semibold text-violet-900 tabular-nums">
                        {fmtInt(stats.ai.currentMonthTokens)} / {fmtInt(stats.ai.monthlyBudget)} ({aiBudgetPct}%)
                      </span>
                    </div>
                    <div className="w-full h-2 bg-violet-100 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          aiBudgetPct >= 90 ? 'bg-rose-600' : aiBudgetPct >= 70 ? 'bg-amber-500' : 'bg-violet-600'
                        }`}
                        style={{ width: `${Math.max(aiBudgetPct > 0 ? 3 : 0, aiBudgetPct)}%` }}
                      />
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-[10px] text-violet-800">
                      <span>Entrée : {fmtInt(stats.ai.promptTokens)} tok.</span>
                      <span>Sortie : {fmtInt(stats.ai.completionTokens)} tok.</span>
                      <span>Total période : {fmtInt(stats.ai.totalTokens)} tok.</span>
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-500">
                          <th className="py-2 pr-2">Fonction IA</th>
                          <th className="py-2 px-1.5 text-right">Appels</th>
                          <th className="py-2 px-1.5 text-right">Tokens</th>
                          <th className="py-2 pl-1.5 text-right">Coût est.</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {stats.ai.byFeature.map((f) => (
                          <tr key={f.feature}>
                            <td className="py-2 pr-2 font-medium text-slate-800">
                              {FEATURE_LABELS[f.feature] || f.feature}
                            </td>
                            <td className="py-2 px-1.5 text-right font-mono">{f.calls}</td>
                            <td className="py-2 px-1.5 text-right font-mono font-semibold">
                              {fmtInt(f.totalTokens)}
                            </td>
                            <td className="py-2 pl-1.5 text-right font-mono text-slate-600">
                              {f.costEur.toFixed(4)} €
                            </td>
                          </tr>
                        ))}
                        {stats.ai.byFeature.length === 0 && (
                          <tr>
                            <td colSpan={4} className="py-6 text-center text-slate-400">
                              Aucun appel IA enregistré sur cette période.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                  <div className="pt-2 border-t border-slate-100 flex items-center justify-end">
                    <LogPeriodPurgeBar
                      section="ai_usage_logs"
                      sectionLabel="Journaux Tokens IA"
                      onPurged={loadStats}
                      compact
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Paiements / Risque Fraude & Transporteurs / Pays */}
          {(isShown('showPaymentsAndRisk') || isShown('showCarriersAndCountries')) && (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
              {isShown('showPaymentsAndRisk') && (
                <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Wallet className="w-4 h-4 text-emerald-600" />
                      <h3 className="text-sm font-bold text-slate-900">Paiements, Risque fraude & Remboursements</h3>
                    </div>
                    {stats.payments.avgRiskScore !== null && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-mono px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                        <ShieldAlert className="w-3 h-3 text-amber-600" />
                        Score moy. : {stats.payments.avgRiskScore}/100 ({stats.payments.highRiskOrders} élevé)
                      </span>
                    )}
                  </div>
                  <div className="space-y-2">
                    {stats.payments.byMethod.map((pm) => (
                      <div key={pm.name} className="flex items-center justify-between text-xs py-1 border-b border-slate-100 last:border-0">
                        <span className="font-medium text-slate-800">{pm.name}</span>
                        <span className="font-mono text-slate-700 tabular-nums">
                          {formatEur(pm.revenueTtc)} <span className="text-slate-400">({pm.count})</span>
                        </span>
                      </div>
                    ))}
                    {stats.payments.byMethod.length === 0 && (
                      <p className="text-xs text-slate-400 text-center py-4">Aucun paiement sur la période.</p>
                    )}
                  </div>
                  {stats.payments.refundsByMode.length > 0 && (
                    <div className="pt-2 border-t border-slate-200">
                      <div className="text-xs font-semibold text-rose-700 mb-1.5">
                        Remboursements par mode ({formatEur(stats.payments.refundedTotal)})
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {stats.payments.refundsByMode.map((r) => (
                          <span key={r.mode} className="px-2 py-1 text-[11px] bg-rose-50 border border-rose-200 text-rose-800 rounded">
                            {REFUND_MODE_LABELS[r.mode] || r.mode} : {formatEur(r.amount)} ({r.count})
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {isShown('showCarriersAndCountries') && (
                <div className="bg-white border border-slate-200 rounded-lg p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <div className="flex items-center gap-2 mb-2.5">
                      <Truck className="w-4 h-4 text-teal-600" />
                      <h3 className="text-sm font-bold text-slate-900">Transporteurs</h3>
                    </div>
                    <div className="space-y-2">
                      {stats.logistics.byCarrier.map((car) => (
                        <div key={car.name} className="flex items-center justify-between text-xs py-1 border-b border-slate-100 last:border-0">
                          <span className="text-slate-800 truncate pr-2">{car.name}</span>
                          <span className="font-mono text-slate-600 shrink-0">
                            {car.count} · {formatEur(car.shippingHt)}
                          </span>
                        </div>
                      ))}
                      {stats.logistics.byCarrier.length === 0 && (
                        <p className="text-xs text-slate-400 py-3">Aucune expédition.</p>
                      )}
                    </div>
                  </div>
                  <div>
                    <div className="flex items-center gap-2 mb-2.5">
                      <Globe2 className="w-4 h-4 text-blue-600" />
                      <h3 className="text-sm font-bold text-slate-900">Pays de livraison</h3>
                    </div>
                    <div className="space-y-2">
                      {stats.logistics.byCountry.map((co) => (
                        <div key={co.iso} className="flex items-center justify-between text-xs py-1 border-b border-slate-100 last:border-0">
                          <span className="font-mono font-semibold text-slate-800">{co.iso}</span>
                          <span className="font-mono text-slate-600">
                            {formatEur(co.revenueTtc)} ({co.count})
                          </span>
                        </div>
                      ))}
                      {stats.logistics.byCountry.length === 0 && (
                        <p className="text-xs text-slate-400 py-3">Aucun pays.</p>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Valorisation Stocks & Activité Équipe / Documents / Promos */}
          {(isShown('showStockValuation') || isShown('showTeamAndDocs')) && (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
              {isShown('showStockValuation') && (
                <div className="bg-white border border-slate-200 rounded-lg p-5">
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-600" />
                      <h3 className="text-sm font-bold text-slate-900">Valorisation des stocks (Catalogue publié)</h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate('catalog')}
                      className="text-xs text-blue-700 hover:underline cursor-pointer"
                    >
                      Ouvrir Catalogue
                    </button>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded">
                      <div className="text-slate-500">Stock interne</div>
                      <div className="text-base font-bold font-mono text-slate-900 mt-0.5">
                        {fmtInt(stats.stock.internalUnits)} u.
                      </div>
                    </div>
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded">
                      <div className="text-slate-500">Valeur achat HT</div>
                      <div className="text-base font-bold font-mono text-slate-900 mt-0.5">
                        {formatEur(stats.stock.internalValueCostHt)}
                      </div>
                    </div>
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded">
                      <div className="text-slate-500">Valeur vente TTC</div>
                      <div className="text-base font-bold font-mono text-emerald-700 mt-0.5">
                        {formatEur(stats.stock.internalValueSaleTtc)}
                      </div>
                    </div>
                    <div className="p-3 bg-blue-50/70 border border-blue-200 rounded">
                      <div className="text-blue-800">Virtuel fournisseur</div>
                      <div className="text-base font-bold font-mono text-blue-900 mt-0.5">
                        {fmtInt(stats.stock.virtualUnits)} u.
                      </div>
                    </div>
                    <div className="p-3 bg-indigo-50/70 border border-indigo-200 rounded">
                      <div className="text-indigo-800">Stock Marketplaces</div>
                      <div className="text-base font-bold font-mono text-indigo-900 mt-0.5">
                        {fmtInt(stats.stock.marketplaceUnits)} u.
                      </div>
                    </div>
                    <div className="p-3 bg-amber-50/70 border border-amber-200 rounded">
                      <div className="text-amber-800">Alertes seuil bas</div>
                      <div className="text-base font-bold font-mono text-amber-900 mt-0.5">
                        {fmtInt(stats.stock.lowStockCount)} prod.
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {isShown('showTeamAndDocs') && (
                <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
                  <h3 className="text-sm font-bold text-slate-900">Documents PDF, Promos, Newsletter & Équipe</h3>
                  <div className="grid grid-cols-3 gap-2 text-xs">
                    <div className="p-2.5 bg-slate-50 border border-slate-200 rounded">
                      <div className="flex items-center gap-1 text-slate-500">
                        <FileText className="w-3.5 h-3.5" /> Documents
                      </div>
                      <div className="font-mono font-bold text-slate-900 text-sm mt-0.5">
                        {fmtInt(stats.operations.documentsCount)}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {stats.operations.invoicesCount} fact. · {stats.operations.creditSlipsCount} av.
                      </div>
                    </div>
                    <div className="p-2.5 bg-slate-50 border border-slate-200 rounded">
                      <div className="flex items-center gap-1 text-slate-500">
                        <Percent className="w-3.5 h-3.5" /> Promos actives
                      </div>
                      <div className="font-mono font-bold text-slate-900 text-sm mt-0.5">
                        {stats.operations.activePromotions}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {fmtInt(stats.operations.totalPromoUses)} utilisations
                      </div>
                    </div>
                    <div className="p-2.5 bg-slate-50 border border-slate-200 rounded">
                      <div className="flex items-center gap-1 text-slate-500">
                        <Mail className="w-3.5 h-3.5" /> Newsletter
                      </div>
                      <div className="font-mono font-bold text-slate-900 text-sm mt-0.5">
                        {fmtInt(stats.operations.newsletterActive)}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        / {fmtInt(stats.operations.newsletterTotal)} inscrits
                      </div>
                    </div>
                  </div>

                  {stats.operations.topEmployees.length > 0 && (
                    <div className="pt-2 border-t border-slate-100">
                      <div className="text-[11px] font-semibold text-slate-600 mb-1.5">
                        Activité employés (journal admin)
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {stats.operations.topEmployees.map((emp) => (
                          <span
                            key={emp.name}
                            className="px-2 py-0.5 text-[11px] bg-slate-100 text-slate-700 rounded"
                          >
                            {emp.name} : <strong className="font-mono">{emp.count}</strong>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Dernières commandes */}
          {isShown('showRecentOrders') && (
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">Dernières commandes centralisées (OMS)</h3>
                <button
                  type="button"
                  onClick={() => onNavigate('orders')}
                  className="text-xs font-medium text-blue-700 hover:text-blue-800 inline-flex items-center gap-1 cursor-pointer"
                >
                  <span>Voir toutes</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                      <th className="py-2 px-4">Référence</th>
                      <th className="py-2 px-4">Client & Canal</th>
                      <th className="py-2 px-4">Paiement</th>
                      <th className="py-2 px-4">Statut</th>
                      <th className="py-2 px-4 text-right">Total TTC</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.orders.slice(0, 6).map((o) => (
                      <tr
                        key={o.id}
                        onClick={() => onNavigate('orders', o.id)}
                        className="hover:bg-slate-50 cursor-pointer"
                      >
                        <td className="py-2.5 px-4 font-mono font-semibold text-blue-700">{o.reference}</td>
                        <td className="py-2.5 px-4">
                          <span className="font-medium text-slate-900">
                            {o.customer ? `${o.customer.firstName} ${o.customer.lastName}` : 'Client invité'}
                          </span>{' '}
                          <span className="text-slate-400">
                            · {MARKETPLACE_LABELS[o.marketplaceSource] || o.marketplaceSource}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-slate-600">{o.paymentMethodName || '—'}</td>
                        <td className="py-2.5 px-4">
                          <span
                            className="inline-block px-2 py-0.5 rounded text-[11px] font-semibold"
                            style={{
                              backgroundColor: o.status?.color || '#E2E8F0',
                              color: o.status?.textColor || '#1E293B',
                            }}
                          >
                            {o.status?.name || 'Non défini'}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono font-semibold text-slate-900 tabular-nums">
                          {formatEur(o.totalTtc)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      ) : null}
    </div>
  );
};
