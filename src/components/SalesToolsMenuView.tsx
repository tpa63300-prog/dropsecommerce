import React, { useEffect, useMemo, useState } from 'react';
import {
  Percent,
  Newspaper,
  Star,
  Sparkles,
  ShoppingCart,
  BellRing,
  Blocks,
  PackageCheck,
  PackagePlus,
  Users,
  Boxes,
} from 'lucide-react';
import type { BootstrapData } from '../types/erp.ts';
import type { DeleteRequest } from './ConfirmDeleteModal.tsx';
import { PromotionsNewsletterView } from './PromotionsNewsletterView.tsx';
import { ProductReviewsView } from './ProductReviewsView.tsx';
import { AiAssistantView } from './AiAssistantView.tsx';
import { AbandonedCartsAdminPanel } from './AbandonedCartsAdminPanel.tsx';
import { StockAlertsAdminPanel } from './StockAlertsAdminPanel.tsx';
import { WavePickingTab } from './WavePickingTab.tsx';
import { ShippingLabelsTab } from './ShippingLabelsTab.tsx';
import { OnlineVisitorsTab } from './OnlineVisitorsTab.tsx';
import { ConsumablesTab } from './ConsumablesTab.tsx';
import { CustomTabContentPanel } from './CustomTabContentPanel.tsx';
import { getAttachedTabModules, type AdminMenuId } from '../lib/modulePlacement.ts';
import { buildUnifiedMenuTabs, getTabButtonPresentation } from '../lib/adminMenus.ts';

export type SalesToolsTab =
  | 'promotions'
  | 'newsletter'
  | 'reviews'
  | 'ai'
  | 'abandoned_carts'
  | 'stock_alerts'
  | 'wave_picking'
  | 'shipping_labels'
  | 'online_visitors'
  | 'consumables';

interface Props {
  data: BootstrapData;
  externalTabId?: string | null;
  externalSubTabId?: string | null;
  initialShippingOrderId?: number | null;
  initialShippingWaveId?: number | null;
  onClearShippingFilter?: () => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  requestDelete: (req: DeleteRequest) => void;
  canWrite: boolean;
  canDelete: boolean;
  canWriteOrders?: boolean;
  canDeleteOrders?: boolean;
  consumablesLowStockBadgeCount?: number;
  roleName: string;
  onNavigateMenu: (menuId: AdminMenuId) => void;
}

const NATIVE_SALES_TOOL_IDS = new Set<string>([
  'promotions',
  'newsletter',
  'reviews',
  'ai',
  'abandoned_carts',
  'stock_alerts',
  'wave_picking',
  'shipping_labels',
  'online_visitors',
  'consumables',
]);

export const SalesToolsMenuView: React.FC<Props> = ({
  data,
  externalTabId,
  externalSubTabId,
  initialShippingOrderId,
  initialShippingWaveId,
  onClearShippingFilter,
  onRefresh,
  onToast,
  requestDelete,
  canWrite,
  canDelete,
  canWriteOrders,
  canDeleteOrders,
  consumablesLowStockBadgeCount,
  roleName,
  onNavigateMenu,
}) => {
  const uiCfg = data.company?.adminUiConfig;
  const hideHorizontalTabs = uiCfg?.navigationMode === 'sidebar_submenus';

  const pinnedModules = useMemo(
    () => getAttachedTabModules(data.modules || [], 'sales_tools', uiCfg),
    [data.modules, uiCfg]
  );

  const pendingReviewsCount = useMemo(
    () => (data.productReviews || []).filter((r) => r.status === 'pending').length,
    [data.productReviews]
  );

  const unifiedTabs = useMemo(
    () =>
      buildUnifiedMenuTabs(
        'sales_tools',
        [
          {
            id: 'promotions' as const,
            label: 'Promotions & Codes',
            icon: <Percent className="w-3.5 h-3.5" />,
          },
          {
            id: 'newsletter' as const,
            label: 'Newsletter',
            icon: <Newspaper className="w-3.5 h-3.5" />,
          },
          {
            id: 'reviews' as const,
            label: 'Évaluations',
            icon: <Star className="w-3.5 h-3.5" />,
            count: pendingReviewsCount > 0 ? pendingReviewsCount : undefined,
          },
          {
            id: 'ai' as const,
            label: 'IA / SEO',
            icon: <Sparkles className="w-3.5 h-3.5" />,
          },
          {
            id: 'abandoned_carts' as const,
            label: 'Paniers abandonnés',
            icon: <ShoppingCart className="w-3.5 h-3.5" />,
          },
          {
            id: 'stock_alerts' as const,
            label: 'Alertes retour en stock',
            icon: <BellRing className="w-3.5 h-3.5" />,
          },
          {
            id: 'wave_picking' as const,
            label: 'Préparation Chariot (Wave Picking)',
            icon: <PackageCheck className="w-3.5 h-3.5" />,
          },
          {
            id: 'shipping_labels' as const,
            label: 'Expéditions & Étiquettes',
            icon: <PackagePlus className="w-3.5 h-3.5" />,
          },
          {
            id: 'online_visitors' as const,
            label: 'Visiteurs en ligne',
            icon: <Users className="w-3.5 h-3.5" />,
          },
          {
            id: 'consumables' as const,
            label: 'Consommables',
            icon: <Boxes className="w-3.5 h-3.5" />,
            count:
              consumablesLowStockBadgeCount && consumablesLowStockBadgeCount > 0
                ? consumablesLowStockBadgeCount
                : undefined,
          },
        ],
        uiCfg,
        pinnedModules
      ),
    [uiCfg, pinnedModules, pendingReviewsCount, consumablesLowStockBadgeCount]
  );

  const [selectedTabId, setSelectedTabId] = useState<string>(() =>
    externalTabId && NATIVE_SALES_TOOL_IDS.has(externalTabId) ? externalTabId : 'promotions'
  );

  useEffect(() => {
    if (externalTabId) {
      setSelectedTabId(externalTabId);
    }
  }, [externalTabId]);

  useEffect(() => {
    const exists = unifiedTabs.some((t) => t.id === selectedTabId);
    if (!exists && unifiedTabs.length > 0) {
      setSelectedTabId(unifiedTabs[0].id);
    }
  }, [unifiedTabs, selectedTabId]);

  const activeTabItem = unifiedTabs.find((t) => t.id === selectedTabId) || unifiedTabs[0] || null;

  return (
    <div className="space-y-3">
      {!hideHorizontalTabs && (
        <div className="flex flex-wrap gap-1.5 bg-slate-100 p-1.5 rounded-lg border-2 border-slate-300/80 shadow-xs">
          {unifiedTabs.map((t) => {
            const isAct = activeTabItem?.id === t.id;
            const pres = getTabButtonPresentation(isAct, { bgColor: t.bgColor, textColor: t.textColor });
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSelectedTabId(t.id)}
                className={pres.className}
                style={pres.style}
              >
                {isAct && <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0" />}
                {t.kind === 'native' && t.icon}
                {t.kind === 'pinned_module' && <Blocks className="w-3.5 h-3.5" />}
                <span>{t.label}</span>
                {t.kind === 'native' && typeof t.count === 'number' && (
                  <span
                    className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
                      isAct ? 'bg-white/20 text-current font-bold' : 'bg-rose-100 text-rose-700 font-bold'
                    }`}
                  >
                    {t.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {activeTabItem && activeTabItem.kind !== 'native' ? (
        <CustomTabContentPanel
          menuId="sales_tools"
          customTab={activeTabItem.kind === 'custom' ? activeTabItem.customTab : null}
          pinnedModule={
            activeTabItem.kind === 'pinned_module'
              ? { module: activeTabItem.module, label: activeTabItem.label }
              : null
          }
          data={data}
          onRefresh={onRefresh}
          onToast={onToast}
          canWrite={canWrite}
          canDelete={canDelete}
          requestDelete={requestDelete}
          onNavigateMenu={onNavigateMenu}
        />
      ) : activeTabItem?.id === 'promotions' ? (
        <PromotionsNewsletterView
          data={data}
          forcedTab="promotions"
          onRefresh={onRefresh}
          onToast={(msg, type) => onToast(msg, type === 'error' ? 'error' : 'success')}
          onRequestDelete={requestDelete}
          canWrite={canWrite}
          canDelete={canDelete}
          roleName={roleName}
        />
      ) : activeTabItem?.id === 'newsletter' ? (
        <PromotionsNewsletterView
          data={data}
          forcedTab="newsletter"
          onRefresh={onRefresh}
          onToast={(msg, type) => onToast(msg, type === 'error' ? 'error' : 'success')}
          onRequestDelete={requestDelete}
          canWrite={canWrite}
          canDelete={canDelete}
          roleName={roleName}
        />
      ) : activeTabItem?.id === 'reviews' ? (
        <ProductReviewsView
          data={data}
          onRefresh={onRefresh}
          onToast={onToast}
          requestDelete={requestDelete}
          canWrite={canWrite}
          canDelete={canDelete}
        />
      ) : activeTabItem?.id === 'ai' ? (
        <AiAssistantView
          data={data}
          externalTabId={externalTabId === 'ai' ? externalSubTabId : null}
          onRefresh={onRefresh}
          onToast={onToast}
          canWrite={canWrite}
        />
      ) : activeTabItem?.id === 'abandoned_carts' ? (
        <AbandonedCartsAdminPanel
          data={data}
          onToast={onToast}
          requestDelete={requestDelete}
          canWrite={canWrite}
          canDelete={canDelete}
        />
      ) : activeTabItem?.id === 'stock_alerts' ? (
        <StockAlertsAdminPanel
          canWrite={canWrite}
          canDelete={canDelete}
          onToast={onToast}
          requestDelete={requestDelete}
        />
      ) : activeTabItem?.id === 'wave_picking' ? (
        <WavePickingTab
          data={data}
          onRefresh={onRefresh}
          onToast={onToast}
          requestDelete={requestDelete}
          canWrite={canWriteOrders ?? canWrite}
          canDelete={canDeleteOrders ?? canDelete}
          onOpenShippingLabels={(waveId) => {
            setSelectedTabId('shipping_labels');
            onNavigateMenu(`sales_tools:shipping_labels` as AdminMenuId);
            void onClearShippingFilter?.();
            if (typeof window !== 'undefined') {
              window.dispatchEvent(new CustomEvent('erp-open-shipping-wave', { detail: { waveId } }));
            }
          }}
        />
      ) : activeTabItem?.id === 'shipping_labels' ? (
        <ShippingLabelsTab
          data={data}
          initialOrderId={initialShippingOrderId}
          initialWaveId={initialShippingWaveId}
          onClearExternalFilter={onClearShippingFilter}
          onRefresh={onRefresh}
          onToast={onToast}
          requestDelete={requestDelete}
          canWrite={canWriteOrders ?? canWrite}
          canDelete={canDeleteOrders ?? canDelete}
        />
      ) : activeTabItem?.id === 'online_visitors' ? (
        <OnlineVisitorsTab
          onToast={onToast}
          requestDelete={requestDelete}
          canWrite={canWrite}
          canDelete={canDelete}
        />
      ) : activeTabItem?.id === 'consumables' ? (
        <ConsumablesTab
          data={data}
          onRefresh={onRefresh}
          onToast={onToast}
          requestDelete={requestDelete}
          canWrite={canWriteOrders ?? canWrite}
          canDelete={canDeleteOrders ?? canDelete}
        />
      ) : null}
    </div>
  );
};
