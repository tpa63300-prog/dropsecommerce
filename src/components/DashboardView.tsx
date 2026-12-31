import React, { useEffect, useState } from 'react';
import {
  BootstrapData,
  MARKETPLACE_LABELS,
  formatEur,
  type ConsumableActiveAlertsResponse,
} from '../types/erp.ts';
import { apiFetch } from '../lib/api.ts';
import { ArrowRight, AlertTriangle, Package, ShoppingCart, TrendingUp, Layers, Sparkles, Boxes } from 'lucide-react';
import { AnalyticsProDashboard } from './AnalyticsProDashboard.tsx';
import {
  TikTokLiveStatsPanel,
  type TikTokFinancialStats,
  type TikTokSessionStatRow,
} from './TikTokLiveStatsPanel.tsx';

interface DashboardViewProps {
  data: BootstrapData;
  onNavigate: (section: string, subId?: number) => void;
  onConfigureAnalyticsModule?: () => void;
  onOpenTikTokLive?: () => void;
  consumablesAlerts?: ConsumableActiveAlertsResponse | null;
  onOpenConsumables?: () => void;
}

const DashboardTikTokStatsBlock: React.FC<{ onOpenFullscreen?: () => void }> = ({ onOpenFullscreen }) => {
  const [payload, setPayload] = useState<{
    activeSessionId: number | null;
    globalStats: TikTokFinancialStats;
    sessionStats: TikTokSessionStatRow[];
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    apiFetch<{
      activeSessionId: number | null;
      globalStats: TikTokFinancialStats;
      sessionStats: TikTokSessionStatRow[];
    }>('/api/tiktok/stats')
      .then((res) => {
        if (!cancelled && res?.globalStats && Array.isArray(res.sessionStats)) {
          setPayload(res);
        }
      })
      .catch(() => {
        // Silencieux si le module n'est pas encore initialisé
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!payload) return null;
  return (
    <TikTokLiveStatsPanel
      globalStats={payload.globalStats}
      sessionStats={payload.sessionStats}
      activeSessionId={payload.activeSessionId}
      compact
      onOpenFullscreen={onOpenFullscreen}
      title="Performances & Statistiques TikTok Live (par session et global)"
    />
  );
};

export const DashboardView: React.FC<DashboardViewProps> = ({
  data,
  onNavigate,
  onConfigureAnalyticsModule,
  onOpenTikTokLive,
  consumablesAlerts,
  onOpenConsumables,
}) => {
  const hasTikTokMod = data.modules.some((m) => m.code === 'tiktok_shop');
  const aiHubMod = data.modules.find((m) => m.code === 'ai_central_hub');
  const aiCfg = (aiHubMod?.config || {}) as Record<string, any>;
  const telem = data.aiTelemetry;
  const activeModel = String(telem?.activeModel || aiCfg.activeModel || data.aiSettings?.defaultModel || 'gemini-4-hydrogen');
  const modelLabel = telem?.activeModelMeta?.label || activeModel;
  const isNewModel = Boolean(telem?.activeModelMeta?.isNew);
  const billingMode = telem?.effectiveBillingMode || (aiCfg.billingMode === 'paid' ? 'paid' : 'free');
  const callsToday = telem?.callsToday ?? Number(aiCfg.callsToday || 0);
  const freeTokLimit = telem?.freeDailyTokenLimit ?? 500_000;
  const freeTokUsed = telem?.freeTokensUsedToday ?? Number(aiCfg.tokensToday || 0);
  const freeTokRemaining = telem?.freeTokensRemainingToday ?? Math.max(0, freeTokLimit - freeTokUsed);
  const freeReqLimit = telem?.freeDailyRequestLimit ?? Number(aiCfg.freeDailyQuota || 1500);
  const paidTokensMonth = telem?.paidTokensMonth ?? Number(aiCfg.tokensMonth || 0);
  const spentMonthEur = telem?.spentMonthEur ?? Number(aiCfg.estimatedSpendEur ?? 0);
  const monthlyBudgetEur = telem?.monthlyBudgetLimitEur ?? Number(aiCfg.monthlyBudgetEur ?? 50);
  const remainingBudgetEur = telem?.remainingBudgetEur ?? Math.max(0, monthlyBudgetEur - spentMonthEur);

  const aiCreditsBanner = (
    <div className="bg-gradient-to-r from-indigo-50 via-blue-50 to-white border border-indigo-200 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-3">
        <div className="w-9 h-9 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0">
          <Sparkles className="w-4 h-4" />
        </div>
        <div>
          <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold text-slate-900">
            <span>Moteur IA actif :</span>
            <span className="font-mono px-2 py-0.5 rounded bg-indigo-100 text-indigo-800">{modelLabel}</span>
            {isNewModel && (
              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase bg-amber-100 text-amber-800 border border-amber-200">
                Nouveau
              </span>
            )}
            <span
              className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                billingMode === 'paid'
                  ? 'bg-purple-100 text-purple-800 border border-purple-200'
                  : 'bg-emerald-100 text-emerald-800 border border-emerald-200'
              }`}
            >
              {billingMode === 'paid' ? 'Payant (Google Cloud)' : 'Gratuit (Google AI)'}
            </span>
          </div>
          <div className="text-[11px] text-slate-600 mt-0.5">
            {billingMode === 'paid' ? (
              <>
                Tokens payants (mois) :{' '}
                <strong className="font-mono text-slate-900">{paidTokensMonth.toLocaleString('fr-FR')}</strong> · Montant utilisé :{' '}
                <strong className="font-mono text-amber-700">{spentMonthEur.toFixed(4)} €</strong> · Reste avant limite Google :{' '}
                <strong className="font-mono text-emerald-700">{remainingBudgetEur.toFixed(2)} €</strong>{' '}
                <span className="text-slate-400">(/ {monthlyBudgetEur.toFixed(2)} €)</span>
              </>
            ) : (
              <>
                Tokens gratuits (24h) :{' '}
                <strong className="font-mono text-indigo-700">{freeTokUsed.toLocaleString('fr-FR')}</strong> utilisés ·{' '}
                <strong className="font-mono text-emerald-700">{freeTokRemaining.toLocaleString('fr-FR')}</strong> restants{' '}
                <span className="text-slate-400">
                  (sur {freeTokLimit.toLocaleString('fr-FR')} tok · {callsToday}/{freeReqLimit} req)
                </span>
              </>
            )}
          </div>
        </div>
      </div>

      <button
        type="button"
        onClick={() => onNavigate('sales_tools', undefined)}
        className="px-3 py-1.5 bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer shrink-0"
      >
        <span>Gérer Modèles, Quotas &amp; Aide IA</span>
        <ArrowRight className="w-3.5 h-3.5" />
      </button>
    </div>
  );

  const showConsumablesWidget = Boolean(
    consumablesAlerts?.shouldShowToCurrentEmployee &&
      consumablesAlerts.displayLocations.includes('dashboard_widget') &&
      consumablesAlerts.lowStockItems.length > 0
  );

  const consumablesWidgetCard = showConsumablesWidget && consumablesAlerts ? (
    <div className="bg-amber-50 border border-amber-300 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-start gap-3 min-w-0">
        <div className="w-9 h-9 rounded-lg bg-amber-600 text-white flex items-center justify-center shrink-0">
          <Boxes className="w-4 h-4" />
        </div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-amber-950">
            <span>Alertes stock bas Consommables ({consumablesAlerts.lowStockItems.length})</span>
            <span className="px-1.5 py-0.5 rounded bg-red-100 text-red-800 border border-red-200 text-[10px] font-bold">
              Réapprovisionnement conseillé
            </span>
          </div>
          <div className="text-[11px] text-amber-900 mt-1 flex flex-wrap gap-x-3 gap-y-1">
            {consumablesAlerts.lowStockItems.slice(0, 4).map((it) => (
              <span key={it.id} className="inline-flex items-center gap-1">
                <span className="font-semibold">{it.name}</span> :{' '}
                <strong className="font-mono text-red-700">
                  {it.stockCurrent} restant{it.stockCurrent > 1 ? 's' : ''}
                </strong>
                {it.stockIncoming > 0 ? (
                  <span className="text-emerald-800 font-mono">(+{it.stockIncoming} en arrivage)</span>
                ) : null}
              </span>
            ))}
            {consumablesAlerts.lowStockItems.length > 4 && (
              <span className="text-amber-800 font-semibold">
                +{consumablesAlerts.lowStockItems.length - 4} autre(s)
              </span>
            )}
          </div>
        </div>
      </div>
      <button
        type="button"
        onClick={() => (onOpenConsumables ? onOpenConsumables() : onNavigate('sales_tools'))}
        className="px-3 py-1.5 bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer shrink-0"
      >
        <span>Gérer les Consommables</span>
        <ArrowRight className="w-3.5 h-3.5" />
      </button>
    </div>
  ) : null;

  const analyticsMod = data.modules.find((m) => m.code === 'analytics_pro');
  if (analyticsMod && analyticsMod.isEnabled && analyticsMod.config?.replaceDashboard !== false) {
    return (
      <div className="space-y-4">
        {aiCreditsBanner}
        {consumablesWidgetCard}
        {hasTikTokMod && <DashboardTikTokStatsBlock onOpenFullscreen={onOpenTikTokLive} />}
        <AnalyticsProDashboard
          data={data}
          module={analyticsMod}
          onNavigate={onNavigate}
          onConfigureModule={onConfigureAnalyticsModule}
        />
      </div>
    );
  }
  const totalRevenueTtc = data.orders.reduce((acc, o) => acc + (o.totalTtc || 0), 0);
  const totalMarginHt = data.orders.reduce((acc, o) => acc + (o.estimatedMarginHt || 0), 0);
  const totalSubtotalHt = data.orders.reduce((acc, o) => acc + (o.subtotalHt || 0), 0);
  const avgMarginRate = totalSubtotalHt > 0 ? (totalMarginHt / totalSubtotalHt) * 100 : 0;

  const pendingOrders = data.orders.filter(
    (o) => !o.status?.isDelivered && o.status?.code !== 'cancelled'
  );
  const activeModulesCount = data.modules.filter((m) => m.isEnabled).length;
  const activeLangsCount = data.languages.filter((l) => l.isActive).length;

  // Répartition par canal marketplace
  const channelCounts: Record<string, { count: number; revenue: number }> = {};
  for (const order of data.orders) {
    const key = order.marketplaceSource || 'boutique_directe';
    if (!channelCounts[key]) channelCounts[key] = { count: 0, revenue: 0 };
    channelCounts[key].count += 1;
    channelCounts[key].revenue += order.totalTtc;
  }

  // Produits nécessitant attention stock (interne faible ou rupture virtuelle)
  const stockAlerts = data.products.filter((p) => {
    const netVirtual = Math.max(0, p.virtualStock - p.bufferStock);
    return p.internalStock <= p.lowStockThreshold || netVirtual === 0;
  });

  // Lignes de commande dropshipping à transmettre
  const dropshipToPush = data.orders.flatMap((o) =>
    o.items
      .filter((i) => i.stockSource === 'supplier_virtual' && i.supplierOrderStatus === 'a_transmettre')
      .map((i) => ({ order: o, item: i }))
  );

  return (
    <div className="space-y-6">
      {aiCreditsBanner}
      {consumablesWidgetCard}
      {hasTikTokMod && <DashboardTikTokStatsBlock onOpenFullscreen={onOpenTikTokLive} />}

      {/* Ligne KPI 4 colonnes */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
            <span>Chiffre d’affaires TTC</span>
            <ShoppingCart className="w-4 h-4 text-slate-400" />
          </div>
          <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {formatEur(totalRevenueTtc)}
          </div>
          <div className="mt-2 text-xs text-slate-500">
            {data.orders.length} commandes · {pendingOrders.length} en cours
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
            <span>Marge nette estimée HT</span>
            <TrendingUp className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {formatEur(totalMarginHt)}
          </div>
          <div className="mt-2 text-xs text-emerald-700 font-medium tabular-nums">
            Taux moyen {avgMarginRate.toFixed(1)} % sur CA HT
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
            <span>Catalogue & Multilingue</span>
            <Package className="w-4 h-4 text-slate-400" />
          </div>
          <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {data.products.filter((p) => !p.isDraft).length} <span className="text-sm font-normal text-slate-500 font-sans">produits</span>
          </div>
          <div className="mt-2 text-xs text-slate-500">
            {activeLangsCount} langues actives · {data.suppliers.length} fournisseurs
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
            <span>Connecteurs & Modules</span>
            <Layers className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {activeModulesCount} / {data.modules.length}
          </div>
          <div className="mt-2 text-xs text-slate-500">
            Modules actifs · Prêt pour Sunsky Online
          </div>
        </div>
      </div>

      {/* Grille principale 2 colonnes */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Commandes récentes (2/3) */}
        <div className="xl:col-span-2 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Dernières commandes centralisées (OMS)</h2>
              <p className="text-xs text-slate-500">Toutes sources marketplaces et boutique directe confondues</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('orders')}
              className="text-xs font-medium text-blue-700 hover:text-blue-800 flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Voir toutes</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Référence</th>
                  <th className="py-2.5 px-4">Client & Canal</th>
                  <th className="py-2.5 px-4">Origine stock</th>
                  <th className="py-2.5 px-4">Statut</th>
                  <th className="py-2.5 px-4 text-right">Total TTC</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {data.orders.slice(0, 6).map((order) => {
                  const hasDropship = order.items.some((i) => i.stockSource === 'supplier_virtual');
                  const hasInternal = order.items.some((i) => i.stockSource === 'internal');
                  const stockLabel = hasDropship && hasInternal
                    ? 'Mixte (Dépôt + Fourn.)'
                    : hasDropship
                      ? 'Stock virtuel fournisseur'
                      : 'Stock interne';
                  return (
                    <tr
                      key={order.id}
                      onClick={() => onNavigate('orders', order.id)}
                      className="hover:bg-slate-50 cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-4 font-mono text-xs font-semibold text-blue-700 whitespace-nowrap">
                        {order.reference}
                      </td>
                      <td className="py-3 px-4">
                        <div className="text-sm font-medium text-slate-900">
                          {order.customer ? `${order.customer.firstName} ${order.customer.lastName}` : 'Client invité'}
                        </div>
                        <div className="text-xs text-slate-500">
                          {MARKETPLACE_LABELS[order.marketplaceSource] || order.marketplaceSource}
                          {order.marketplaceOrderId ? ` · ${order.marketplaceOrderId}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">{stockLabel}</td>
                      <td className="py-3 px-4">
                        <span
                          className="inline-block px-2 py-0.5 rounded text-xs font-semibold"
                          style={{
                            backgroundColor: order.status?.color || '#E2E8F0',
                            color: order.status?.textColor || '#1E293B',
                          }}
                        >
                          {order.status?.name || 'Non défini'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-sm font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                        {formatEur(order.totalTtc)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Colonne latérale : Actions Dropshipping + Canaux */}
        <div className="space-y-6">
          {/* Commandes dropshipping à transmettre */}
          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-slate-900">Expéditions fournisseur en attente</h3>
              <span className="font-mono text-xs font-semibold text-amber-700 tabular-nums">
                {dropshipToPush.length} ligne(s)
              </span>
            </div>
            {dropshipToPush.length === 0 ? (
              <p className="text-xs text-slate-500">Aucune commande fournisseur en attente de transmission.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {dropshipToPush.map(({ order, item }) => {
                  const sup = data.suppliers.find((s) => s.id === item.supplierId);
                  return (
                    <div key={item.id} className="py-2.5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 truncate">{item.productName}</div>
                        <div className="text-xs text-slate-500">
                          {order.reference} · {sup?.name || 'Fournisseur'} · Qté {item.quantity}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onNavigate('orders', order.id)}
                        className="px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Traiter
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Répartition par canal marketplace */}
          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <h3 className="text-sm font-semibold text-slate-900 mb-3">Ventes par canal</h3>
            <div className="space-y-3">
              {Object.entries(channelCounts).map(([channel, stats]) => {
                const pct = totalRevenueTtc > 0 ? Math.round((stats.revenue / totalRevenueTtc) * 100) : 0;
                return (
                  <div key={channel}>
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="font-medium text-slate-700">
                        {MARKETPLACE_LABELS[channel] || channel}
                      </span>
                      <span className="font-mono text-slate-600 tabular-nums">
                        {formatEur(stats.revenue)} ({stats.count})
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div className="h-full bg-blue-600 rounded-full" style={{ width: `${Math.max(4, pct)}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Alertes stocks */}
          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <div className="flex items-center gap-2 mb-3">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              <h3 className="text-sm font-semibold text-slate-900">Veille stock interne & tampon</h3>
            </div>
            <div className="divide-y divide-slate-100">
              {stockAlerts.slice(0, 4).map((p) => {
                const vendableVirtual = Math.max(0, p.virtualStock - p.bufferStock);
                return (
                  <div key={p.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-medium text-slate-800 truncate">{p.name}</div>
                      <div className="text-slate-500 font-mono">
                        Interne: {p.internalStock} · Virtuel net: {vendableVirtual} (tampon {p.bufferStock})
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate('catalog')}
                      className="text-blue-700 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Ouvrir
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
