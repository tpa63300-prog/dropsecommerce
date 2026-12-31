import React, { useState, useEffect, useMemo, useDeferredValue, useRef } from 'react';
import { AdminPaginationBar } from './AdminPaginationBar.tsx';
import { AdminStickyActionBar } from './AdminStickyActionBar.tsx';
import {
  normalizePrivateNoteSpacing,
  prependPrivateNoteEntry,
} from '../lib/privateNoteFormat.ts';
import {
  BootstrapData,
  Order,
  OrderPaymentDetails,
  ErpDocument,
  OrderLayoutBlock,
  RefundMode,
  MARKETPLACE_LABELS,
  DOCUMENT_TYPE_LABELS,
  formatEur,
} from '../types/erp.ts';
import { apiFetch } from '../lib/api.ts';
import { formatDateFr, formatDateTimeFr } from '../lib/dateFormat.ts';
import { SortableTh, useTableSort } from './SortableTableHeader.tsx';
import { normalizeGridBlocks } from './OrderLayoutGridBuilder.tsx';
import {
  getMarketplaceVisualMeta,
  findMarketplaceStockEntry,
  REFUND_MODE_LABELS,
  isSafeHttpUrl,
} from '../lib/marketplaceMeta.ts';
import {
  Search,
  Plus,
  ArrowLeft,
  Truck,
  ExternalLink,
  Mail,
  FileText,
  Save,
  CheckCircle2,
  Printer,
  X,
  Trash2,
  Package,
  MapPin,
  Tag,
  CreditCard,
  ShieldAlert,
  ShieldCheck,
  Globe,
  Info,
  Landmark,
  MessageSquareText,
  RotateCcw,
  Building2,
  Copy,
  Check,
  Edit3,
  Store,
  Paperclip,
  Link2,
  Download,
  Upload,
  SlidersHorizontal,
  BookOpen,
  Film,
  Play,
  Send,
  ChevronDown,
  ChevronRight,
  History,
  Phone,
} from 'lucide-react';
import type { DeleteRequest } from './ConfirmDeleteModal.tsx';
import { PrintableDocumentModal } from './DocumentsView.tsx';
import { CustomerEditModal, type CustomerModalTab } from './CustomerEditModal.tsx';
import { SupplierOrdersSection } from './SupplierOrdersSection.tsx';
import { ListColumnsConfigModal } from './ListColumnsConfigModal.tsx';
import { VideoPreviewModal, type PreviewableVideo } from './VideoPreviewModal.tsx';
import { downloadProductManualPdf } from '../lib/pdfGenerator.ts';
import { resolveListColumns } from '../lib/listColumns.ts';
import { formatDualEurUsd } from '../lib/currency.ts';
import type { Customer } from '../types/erp.ts';
import { buildUnifiedMenuTabs, getTabButtonPresentation } from '../lib/adminMenus.ts';
import { getAttachedTabModules } from '../lib/modulePlacement.ts';
import { ModuleWorkspacePanel } from './ModuleWorkspacePanel.tsx';
import { HighlightText } from './HighlightText.tsx';
import { getMatchedSupplierIdentifiers } from '../lib/skuDuplicateCheck.ts';

interface OrdersViewProps {
  data: BootstrapData;
  externalTabId?: string | null;
  initialOrderId?: number | null;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  requestDelete: (req: DeleteRequest) => void;
  canWrite: boolean;
  canDelete: boolean;
  onNavigateMenu?: (menuId: string) => void;
  onOpenShippingHubForOrder?: (orderId: number) => void;
}

const DEFAULT_BLOCKS: OrderLayoutBlock[] = [
  { key: 'private_note', label: 'Note privée équipe (Prioritaire)', zone: 'top', order: 1, visible: true },
  { key: 'order_items', label: 'Produits commandés (par emplacement de stockage) & Commandes Fournisseurs', zone: 'left', order: 1, visible: true },
  { key: 'order_status_history', label: 'Statut de la commande & Historique', zone: 'left', order: 2, visible: true },
  { key: 'shipping_labels', label: 'Préparation colis, Emplacement dépôt & Étiquetage', zone: 'left', order: 3, visible: true },
  { key: 'payment_info', label: 'Paiement, IP réelle, Géolocalisation & Score risque', zone: 'right', order: 1, visible: true },
  { key: 'customer_info', label: 'Client & Adresse de livraison', zone: 'right', order: 2, visible: true },
  { key: 'shipping_tracking', label: 'Transporteur & Suivi colis', zone: 'right', order: 3, visible: true },
  { key: 'order_documents', label: 'Documents PDF liés', zone: 'bottom', order: 1, visible: true },
];

const getPaymentStatusMeta = (status?: string) => {
  switch (status) {
    case 'paye':
      return { label: 'Payé', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
    case 'en_attente_partenaire':
      return { label: 'En attente partenaire', cls: 'bg-amber-50 text-amber-800 border-amber-200' };
    case 'en_attente_cheque':
      return { label: 'En attente chèque', cls: 'bg-amber-50 text-amber-800 border-amber-200' };
    case 'en_attente_virement':
      return { label: 'En attente virement', cls: 'bg-amber-50 text-amber-800 border-amber-200' };
    case 'annule':
      return { label: 'Paiement annulé', cls: 'bg-red-50 text-red-700 border-red-200' };
    case 'rembourse':
      return { label: 'Remboursé', cls: 'bg-indigo-50 text-indigo-700 border-indigo-200' };
    default:
      return { label: status || 'En attente', cls: 'bg-slate-100 text-slate-600 border-slate-200' };
  }
};

const getRiskMeta = (score?: number | null) => {
  if (score === null || score === undefined) {
    return {
      label: 'Non évalué',
      level: 'inconnu',
      cls: 'bg-slate-100 text-slate-600 border-slate-200',
      barCls: 'bg-slate-400',
    };
  }
  if (score >= 60) {
    return {
      label: `Élevé (${score}/100)`,
      level: 'eleve',
      cls: 'bg-red-50 text-red-700 border-red-200',
      barCls: 'bg-red-600',
    };
  }
  if (score >= 30) {
    return {
      label: `Modéré (${score}/100)`,
      level: 'modere',
      cls: 'bg-amber-50 text-amber-800 border-amber-200',
      barCls: 'bg-amber-500',
    };
  }
  return {
    label: `Faible (${score}/100)`,
    level: 'faible',
    cls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    barCls: 'bg-emerald-600',
  };
};

const CARRIER_GUIDES: Record<string, { title: string; maxWeight: string; format: string; steps: string[] }> = {
  colissimo: {
    title: 'Colissimo Domicile / Point Retrait (La Poste)',
    maxWeight: 'Jusqu’à 30 kg · L+l+H ≤ 150 cm',
    format: 'Étiquette thermique 10 × 15 cm (collage à plat sur la face la plus large)',
    steps: [
      'Prélever les articles en stock dépôt via l’emplacement indiqué ci-dessus.',
      'Vérifier le poids total du colis et caler les produits fragiles.',
      'Imprimer l’étiquette 10×15 cm ci-dessous et la coller sans pli sur le code-barres.',
      'Scanner le n° de suivi (ex: 6A...) dans le bloc Transporteur et passer le statut à « Expédiée ».',
    ],
  },
  lettre_suivie: {
    title: 'Lettre Suivie La Poste (Petits articles)',
    maxWeight: 'Jusqu’à 3 kg · Épaisseur max 3 cm (boîte aux lettres)',
    format: 'Sticker suivi 3 cm ou étiquette 10 × 15 cm sur pochette bulle / boîte extra-plate',
    steps: [
      'Utiliser une enveloppe bulle ou boîte cartonnée de 3 cm d’épaisseur maximum.',
      'Coller l’étiquette adresse + code-barres Lettre Suivie sur la face avant.',
      'Saisir le numéro de suivi (ex: 1L...) pour déclencher l’email client.',
    ],
  },
  chronopost: {
    title: 'Chronopost Express 24h',
    maxWeight: 'Jusqu’à 30 kg · Remise contre signature ou Relais Pickup',
    format: 'Étiquette thermique 10 × 15 cm avec mention Express / Cut-off 15h',
    steps: [
      'Préparer en priorité avant l’heure limite d’enlèvement transporteur (15h00).',
      'Vérifier la présence obligatoire du numéro de téléphone et email destinataire.',
      'Imprimer et coller l’étiquette Chronopost puis confirmer la remise au chauffeur.',
    ],
  },
  mondial_relay: {
    title: 'Mondial Relay (Point Relais / Locker)',
    maxWeight: 'Jusqu’à 30 kg · Développé max 150 cm (Locker : 64×41×38 cm)',
    format: 'Étiquette A5 ou 10 × 15 cm avec code Point Relais visible',
    steps: [
      'Contrôler l’identifiant du Point Relais ou Locker sélectionné par le client.',
      'Imprimer l’étiquette avec code-barres lisible et déposer le colis en point partenaire.',
      'Conserver le récépissé de dépôt et renseigner le n° de suivi 8 chiffres.',
    ],
  },
};

export const OrdersView: React.FC<OrdersViewProps> = ({
  data,
  externalTabId,
  initialOrderId,
  onRefresh,
  onToast,
  requestDelete,
  canWrite,
  canDelete,
  onNavigateMenu,
  onOpenShippingHubForOrder,
}) => {
  const [activeTab, setActiveTab] = useState<string>(externalTabId || 'orders_list');
  const [search, setSearch] = useState('');
  const [channelFilter, setChannelFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedOrderId, setSelectedOrderId] = useState<number | null>(initialOrderId ?? null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<ErpDocument | null>(null);
  const [showColumnsModal, setShowColumnsModal] = useState(false);
  const [quickEditCustomer, setQuickEditCustomer] = useState<Customer | null>(null);

  const uiCfg = data.company?.adminUiConfig;
  const hideHorizontalTabs = uiCfg?.navigationMode === 'sidebar_submenus';
  const pinnedOrderModules = getAttachedTabModules(data.modules || [], 'orders', uiCfg);
  const unifiedOrderTabs = buildUnifiedMenuTabs(
    'orders',
    [
      { id: 'orders_list', label: 'Commandes' },
    ],
    uiCfg,
    pinnedOrderModules,
    { alwaysVisibleIds: ['orders_list'] }
  );

  useEffect(() => {
    if (externalTabId) {
      setActiveTab(externalTabId);
      if (externalTabId !== 'orders_list') {
        setSelectedOrderId(null);
      }
    }
  }, [externalTabId]);

  const activeOrderCols = resolveListColumns(
    'orders',
    data.company?.adminUiConfig?.listColumnsConfig
  ).filter((c) => c.visible);

  useEffect(() => {
    if (initialOrderId) {
      setActiveTab('orders_list');
      setSelectedOrderId(initialOrderId);
    }
  }, [initialOrderId]);

  const selectedOrder = useMemo(
    () => data.orders.find((o) => o.id === selectedOrderId) || null,
    [data.orders, selectedOrderId]
  );

  // Indexations O(1) pour éviter les .find() répétés sur les produits/fournisseurs par ligne de commande
  const supplierMap = useMemo(() => new Map(data.suppliers.map((s) => [s.id, s])), [data.suppliers]);
  const productMap = useMemo(() => new Map(data.products.map((p) => [p.id, p])), [data.products]);

  const deferredSearch = useDeferredValue(search);
  const [orderPage, setOrderPage] = useState(1);
  const [orderPageSize, setOrderPageSize] = useState(50);

  useEffect(() => {
    setOrderPage(1);
  }, [deferredSearch, channelFilter, statusFilter]);

  const filteredOrders = useMemo(() => {
    const q = deferredSearch.toLowerCase().trim();
    return data.orders.filter((o) => {
      const matchesItems =
        Boolean(q) &&
        (o.items || []).some((it) => {
          if ((it.sku || '').toLowerCase().includes(q) || (it.productName || '').toLowerCase().includes(q)) return true;
          const prod = (it.productId ? productMap.get(it.productId) : undefined) || data.products.find((p) => it.sku && p.sku === it.sku);
          if (!prod) return false;
          if (
            (prod.sku || '').toLowerCase().includes(q) ||
            (prod.ean13 || '').toLowerCase().includes(q) ||
            (prod.manufacturerCode || '').toLowerCase().includes(q) ||
            (prod.supplierSku || '').toLowerCase().includes(q) ||
            (prod.supplierEan13 || '').toLowerCase().includes(q) ||
            (prod.supplierMpn || '').toLowerCase().includes(q) ||
            (prod.supplierLinks || []).some((l) => (l.supplierSku || '').toLowerCase().includes(q))
          ) {
            return true;
          }
          const v = it.variantId ? prod.variants?.find((vv) => vv.id === it.variantId) : undefined;
          if (
            v &&
            ((v.sku || '').toLowerCase().includes(q) ||
              (v.ean13 || '').toLowerCase().includes(q) ||
              (v.manufacturerCode || '').toLowerCase().includes(q) ||
              (v.supplierSku || '').toLowerCase().includes(q) ||
              (v.supplierEan13 || '').toLowerCase().includes(q) ||
              (v.supplierMpn || '').toLowerCase().includes(q))
          ) {
            return true;
          }
          return false;
        });
      const matchesSearch =
        !q ||
        o.reference.toLowerCase().includes(q) ||
        o.marketplaceOrderId.toLowerCase().includes(q) ||
        o.trackingNumber.toLowerCase().includes(q) ||
        (o.customer && `${o.customer.firstName} ${o.customer.lastName}`.toLowerCase().includes(q)) ||
        matchesItems;
      const matchesChannel = channelFilter === 'all' || o.marketplaceSource === channelFilter;
      const matchesStatus = statusFilter === 'all' || String(o.statusId) === statusFilter;
      return matchesSearch && matchesChannel && matchesStatus;
    });
  }, [data.orders, data.products, productMap, deferredSearch, channelFilter, statusFilter]);

  const {
    sort: orderSort,
    toggleSort: toggleOrderSort,
    sortedItems: sortedFilteredOrders,
  } = useTableSort(
    filteredOrders,
    useMemo(
      () => ({
        reference: (o: Order) => o.reference,
        customer: (o: Order) => (o.customer ? `${o.customer.firstName} ${o.customer.lastName}` : ''),
        channel: (o: Order) => o.marketplaceSource || '',
        stock_source: (o: Order) => o.items.map((i) => i.stockSource).join(','),
        status: (o: Order) => o.status?.name || '',
        total_ttc: (o: Order) => o.totalTtc,
        margin: (o: Order) => o.estimatedMarginHt,
        date: (o: Order) => new Date(o.createdAt).getTime(),
        documents: (o: Order) => (o.documents || []).length,
        carrier: (o: Order) => o.carrier?.name || '',
      }),
      []
    )
  );

  const paginatedOrders = useMemo(() => {
    const start = (orderPage - 1) * orderPageSize;
    return sortedFilteredOrders.slice(start, start + orderPageSize);
  }, [sortedFilteredOrders, orderPage, orderPageSize]);

  const buildSyntheticDoc = (
    order: Order,
    type: 'purchase_order' | 'invoice' | 'delivery_slip' | 'credit_slip'
  ): ErpDocument => ({
    id: 0,
    type,
    number: `${
      type === 'purchase_order'
        ? 'CDE-2026-'
        : type === 'invoice'
          ? 'FA-2026-'
          : type === 'credit_slip'
            ? 'AV-2026-'
            : 'BL-2026-'
    }${String(order.id).padStart(4, '0')}`,
    orderId: order.id,
    customerId: order.customerId,
    status: order.status?.isPaid ? 'payee' : 'emise',
    totalHt: order.subtotalHt,
    taxTotal: order.taxTotal,
    totalTtc: order.totalTtc,
    issueDate: new Date(order.createdAt).toISOString().slice(0, 10),
    notes: '',
    isActive: true,
    createdAt: order.createdAt,
  });

  if (selectedOrder && activeTab === 'orders_list') {
    return (
      <OrderDetailView
        order={selectedOrder}
        data={data}
        onBack={() => setSelectedOrderId(null)}
        onRefresh={onRefresh}
        onToast={onToast}
        requestDelete={requestDelete}
        canWrite={canWrite}
        canDelete={canDelete}
        searchQuery={deferredSearch}
        onOpenShippingHubForOrder={onOpenShippingHubForOrder}
      />
    );
  }

  const activeUnifiedTab = unifiedOrderTabs.find((t) => t.id === activeTab) || unifiedOrderTabs[0];

  return (
    <div className="space-y-4">
      {!hideHorizontalTabs && unifiedOrderTabs.length > 1 && (
        <div className="bg-slate-100/90 border border-slate-200 rounded-lg p-1.5 flex items-center gap-1.5 overflow-x-auto">
          {unifiedOrderTabs.map((t) => {
            const isSel = activeUnifiedTab?.id === t.id;
            const pres = getTabButtonPresentation(isSel, {
              bgColor: t.bgColor,
              textColor: t.textColor,
            });
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={pres.className}
                style={pres.style}
              >
                {isSel && <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0" />}
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {activeUnifiedTab?.kind === 'pinned_module' ? (
        <ModuleWorkspacePanel
          module={activeUnifiedTab.module}
          displayTitle={activeUnifiedTab.label}
          data={data}
          onRefresh={onRefresh}
          onToast={onToast}
          canWrite={canWrite}
          canDelete={canDelete}
          requestDelete={requestDelete}
          onNavigateMenu={(menuId) => onNavigateMenu?.(menuId)}
        />
      ) : activeUnifiedTab?.kind === 'custom' ? (
        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-2">
          <h3 className="text-sm font-bold text-slate-900">{activeUnifiedTab.label}</h3>
          <p className="text-xs text-slate-600 whitespace-pre-line">
            {activeUnifiedTab.customTab.content || 'Onglet personnalisé.'}
          </p>
        </div>
      ) : (
        <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Commandes centralisées (OMS) ({data.orders.length})</h2>
          <p className="text-xs text-slate-500">
            Suivi multi-marketplaces, répartition stock interne / virtuel fournisseur et accès direct aux PDF.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowColumnsModal(true)}
            className="px-3 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-md flex items-center gap-1.5 cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Colonnes &amp; Liens</span>
          </button>
          <button
            type="button"
            disabled={!canWrite}
            onClick={() => setShowCreateModal(true)}
            className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-md flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            <span>Créer une commande</span>
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Référence, client, ID marketplace, numéro de suivi..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>
          <select
            value={channelFilter}
            onChange={(e) => setChannelFilter(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
          >
            <option value="all">Toutes les sources</option>
            {Object.entries(MARKETPLACE_LABELS).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
          >
            <option value="all">Tous les statuts</option>
            {data.orderStatuses.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                {activeOrderCols.map((col) => (
                  <SortableTh
                    key={col.id}
                    label={col.customLabel || col.def.label}
                    sortKey={(col.id in { reference: 1, customer: 1, channel: 1, stock_source: 1, status: 1, total_ttc: 1, margin: 1, date: 1, documents: 1, carrier: 1 } ? col.id : 'reference') as any}
                    sort={orderSort}
                    onSort={toggleOrderSort}
                    align={col.id === 'total_ttc' || col.id === 'margin' ? 'right' : 'left'}
                    className="py-2.5 px-4"
                  />
                ))}
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-300 text-sm">
              {sortedFilteredOrders.length === 0 ? (
                <tr>
                  <td colSpan={activeOrderCols.length + 1} className="py-10 text-center text-sm text-slate-500">
                    Aucune commande trouvée.
                  </td>
                </tr>
              ) : (
                paginatedOrders.map((order) => {
                  const supplierNames = Array.from(
                    new Set(
                      order.items
                        .map((i) => (i.supplierId ? supplierMap.get(i.supplierId)?.name : undefined))
                        .filter(Boolean)
                    )
                  );
                  const hasVirtual = order.items.some((i) => i.stockSource === 'supplier_virtual');
                  const hasInternal = order.items.some((i) => i.stockSource === 'internal');
                  const hasMarketplaceStock = order.items.some((i) => i.stockSource === 'marketplace_stock');
                  const matchByFamily = data.company?.marketplaceStockConfig?.matchByFamily !== false;
                  const mpStockBadges = (() => {
                    const badges: { code: string; name: string; shortTag: string; bgColor: string; textColor: string; borderColor: string; remainingQty: number }[] = [];
                    const seen = new Set<string>();
                    const isMpChannel = order.marketplaceSource && order.marketplaceSource !== 'boutique_directe' && order.marketplaceSource !== 'sur_place';
                    for (const it of order.items) {
                      const prod = it.productId ? productMap.get(it.productId) : undefined;
                      const variant = it.variantId ? prod?.variants?.find((v) => v.id === it.variantId) : undefined;
                      const targetCode = it.marketplaceStockCode || (isMpChannel ? order.marketplaceSource : '');
                      if (!targetCode) continue;
                      const entry =
                        findMarketplaceStockEntry(variant?.marketplaceStocks, targetCode, matchByFamily) ||
                        findMarketplaceStockEntry(prod?.marketplaceStocks, targetCode, matchByFamily);
                      if (it.stockSource === 'marketplace_stock' || entry) {
                        const meta = getMarketplaceVisualMeta(entry?.marketplaceCode || targetCode);
                        const dedupKey = `${meta.code}_${it.productId}_${it.variantId || 0}`;
                        if (!seen.has(dedupKey)) {
                          seen.add(dedupKey);
                          badges.push({
                            code: meta.code,
                            name: meta.name,
                            shortTag: meta.shortTag,
                            bgColor: meta.bgColor,
                            textColor: meta.textColor,
                            borderColor: meta.borderColor,
                            remainingQty: entry ? Number(entry.quantity || 0) : 0,
                          });
                        }
                      }
                    }
                    return badges;
                  })();
                  const linkedDocs = order.documents || [];
                  const copyText = (val: string, label: string) => {
                    if (!val) return;
                    navigator.clipboard?.writeText(val);
                    onToast(`${label} copié : ${val}`);
                  };

                  return (
                    <tr
                      key={order.id}
                      onClick={() => setSelectedOrderId(order.id)}
                      className="border-b border-slate-300 odd:bg-white even:bg-slate-50/40 hover:bg-blue-50/40 cursor-pointer transition-colors"
                    >
                      {activeOrderCols.map((col) => {
                        const det = col.detailLevel === 'detailed';
                        const act = col.clickAction;
                        switch (col.id) {
                          case 'reference':
                            return (
                              <td
                                key={col.id}
                                className="py-3 px-4 font-mono text-xs font-semibold text-blue-700 whitespace-nowrap"
                                onClick={
                                  act === 'copy_value'
                                    ? (e) => {
                                        e.stopPropagation();
                                        copyText(order.reference, 'Référence');
                                      }
                                    : act === 'none'
                                      ? (e) => e.stopPropagation()
                                      : undefined
                                }
                              >
                                <span className={act !== 'none' ? 'hover:underline' : ''}>
                                  <HighlightText text={order.reference} query={deferredSearch} />
                                </span>
                                {deferredSearch.trim() && (() => {
                                  const hitBadges: Array<{ label: string; value: string }> = [];
                                  const seen = new Set<string>();
                                  for (const it of order.items || []) {
                                    const prod = (it.productId ? productMap.get(it.productId) : undefined) || data.products.find((p) => it.sku && p.sku === it.sku);
                                    if (!prod) continue;
                                    for (const m of getMatchedSupplierIdentifiers(prod, deferredSearch)) {
                                      const k = `${m.label}:${m.value}`;
                                      if (!seen.has(k)) {
                                        seen.add(k);
                                        hitBadges.push(m);
                                      }
                                    }
                                  }
                                  if (hitBadges.length === 0) return null;
                                  return (
                                    <div className="flex flex-wrap gap-1 mt-0.5">
                                      {hitBadges.slice(0, 2).map((b, bi) => (
                                        <span key={bi} className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded bg-yellow-100 border border-yellow-300 text-[9px] font-medium text-slate-800">
                                          {b.label} : <HighlightText text={b.value} query={deferredSearch} />
                                        </span>
                                      ))}
                                    </div>
                                  );
                                })()}
                                {det && (
                                  <div className="text-[11px] font-normal text-slate-400">
                                    {new Date(order.createdAt).toLocaleString('fr-FR', {
                                      day: '2-digit',
                                      month: '2-digit',
                                      year: 'numeric',
                                      hour: '2-digit',
                                      minute: '2-digit',
                                    })}
                                    {order.isGuest ? ' · Invité' : ''}
                                  </div>
                                )}
                              </td>
                            );

                          case 'channel':
                            return (
                              <td
                                key={col.id}
                                className="py-3 px-4 text-xs"
                                onClick={act === 'none' ? (e) => e.stopPropagation() : undefined}
                              >
                                <div className="font-medium text-slate-800">
                                  {MARKETPLACE_LABELS[order.marketplaceSource] || order.marketplaceSource}
                                </div>
                                {det && order.marketplaceOrderId && (
                                  <div className="font-mono text-[11px] text-slate-400">{order.marketplaceOrderId}</div>
                                )}
                              </td>
                            );

                          case 'customer': {
                            const pickName = (a?: string | null, b?: string | null) => {
                              const x = String(a || '').trim();
                              if (x && !x.includes('@')) return x;
                              const y = String(b || '').trim();
                              return y && !y.includes('@') ? y : '';
                            };
                            const fn = pickName(order.customer?.firstName, order.shippingAddress?.firstName);
                            const ln = pickName(order.customer?.lastName, order.shippingAddress?.lastName);
                            const fullName = `${fn} ${ln}`.trim() || '—';
                            const handleCustClick = (e: React.MouseEvent) => {
                              if (act === 'open_customer_modal' && order.customer) {
                                e.stopPropagation();
                                setQuickEditCustomer(order.customer);
                              } else if (act === 'copy_value' && order.customer?.email) {
                                e.stopPropagation();
                                copyText(order.customer.email, 'Email contact');
                              } else if (act === 'none') {
                                e.stopPropagation();
                              }
                            };
                            return (
                              <td key={col.id} className="py-3 px-4 text-xs" onClick={handleCustClick}>
                                <div
                                  className={`font-medium ${
                                    act === 'open_customer_modal' && order.customer
                                      ? 'text-blue-700 hover:underline'
                                      : 'text-slate-900'
                                  }`}
                                  title={
                                    act === 'open_customer_modal'
                                      ? 'Cliquer pour ouvrir la fiche modale du contact sans quitter la liste'
                                      : undefined
                                  }
                                >
                                  {fullName}
                                </div>
                                {det && (
                                  <div className="text-[11px] text-slate-500">
                                    {order.customer?.email ? `${order.customer.email} · ` : ''}
                                    {order.shippingAddress?.city} ({order.shippingAddress?.countryIso})
                                  </div>
                                )}
                              </td>
                            );
                          }

                          case 'items_summary':
                            return (
                              <td key={col.id} className="py-3 px-4 text-xs space-y-1">
                                <div className="font-medium text-slate-800">
                                  {order.items.reduce((s, i) => s + i.quantity, 0)} art. ·{' '}
                                  {supplierNames.join(' · ') || (hasMarketplaceStock ? 'Entrepôt Marketplace' : 'Dépôt interne')}
                                </div>
                                {det && (
                                  <>
                                    <div className="text-[11px] text-slate-500">
                                      {hasMarketplaceStock && (hasInternal || hasVirtual)
                                        ? 'Mixte : Marketplace + Interne/Virtuel'
                                        : hasMarketplaceStock
                                          ? 'Stock chez Marketplaces'
                                          : hasInternal && hasVirtual
                                            ? 'Mixte : Interne + Virtuel'
                                            : hasVirtual
                                              ? 'Virtuel fournisseur'
                                              : 'Stock interne dépôt'}
                                    </div>
                                    {mpStockBadges.length > 0 && (
                                      <div className="flex flex-wrap gap-1 pt-0.5">
                                        {mpStockBadges.map((b, idx) => (
                                          <span
                                            key={`${b.code}-${idx}`}
                                            style={{
                                              backgroundColor: b.bgColor,
                                              color: b.textColor,
                                              borderColor: b.borderColor,
                                            }}
                                            className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-semibold rounded border"
                                          >
                                            <Store className="w-2.5 h-2.5 shrink-0" />
                                            <span>{b.name} ({b.remainingQty})</span>
                                          </span>
                                        ))}
                                      </div>
                                    )}
                                  </>
                                )}
                              </td>
                            );

                          case 'status':
                            return (
                              <td
                                key={col.id}
                                className="py-3 px-4 text-xs"
                                onClick={
                                  act === 'filter_by_value' && order.statusId
                                    ? (e) => {
                                        e.stopPropagation();
                                        setStatusFilter(String(order.statusId));
                                      }
                                    : act === 'none'
                                      ? (e) => e.stopPropagation()
                                      : undefined
                                }
                              >
                                <span
                                  className="inline-block px-2 py-0.5 rounded font-semibold"
                                  style={{
                                    backgroundColor: order.status?.color || '#E2E8F0',
                                    color: order.status?.textColor || '#1E293B',
                                  }}
                                >
                                  {order.status?.name || '—'}
                                </span>
                                {det && order.status && (
                                  <div className="text-[10px] text-slate-400 mt-0.5">
                                    {[
                                      order.status.isPaid ? 'Payée' : '',
                                      order.status.isShipped ? 'Expédiée' : '',
                                      order.status.isDelivered ? 'Livrée' : '',
                                    ]
                                      .filter(Boolean)
                                      .join(' · ')}
                                  </div>
                                )}
                              </td>
                            );

                          case 'payment': {
                            const payMeta = getPaymentStatusMeta(order.paymentStatus);
                            const score = order.paymentRiskScore ?? order.paymentDetails?.riskScore ?? null;
                            const riskMeta = getRiskMeta(score);
                            return (
                              <td key={col.id} className="py-3 px-4 text-xs">
                                <div className="space-y-1">
                                  <div className="font-medium text-slate-900 flex items-center gap-1">
                                    <CreditCard className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                    <span className="truncate max-w-[155px]" title={order.paymentMethodName || 'Non renseigné'}>
                                      {order.paymentMethodName || 'Non renseigné'}
                                    </span>
                                  </div>
                                  <div className="flex flex-wrap items-center gap-1">
                                    <span className={`px-1.5 py-0.5 text-[10px] font-semibold rounded border ${payMeta.cls}`}>
                                      {payMeta.label}
                                    </span>
                                    {det && score !== null && (
                                      <span className={`px-1.5 py-0.5 text-[10px] font-semibold rounded border ${riskMeta.cls}`}>
                                        Risque {riskMeta.label} ({score})
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </td>
                            );
                          }

                          case 'carrier_tracking': {
                            const internalCarrier =
                              order.carrier ||
                              (order.carrierId ? data.carriers.find((c) => c.id === order.carrierId) : null);
                            return (
                              <td
                                key={col.id}
                                className="py-3 px-4 text-xs"
                                onClick={(e) => {
                                  if (act === 'copy_value' && order.trackingNumber) {
                                    e.stopPropagation();
                                    copyText(order.trackingNumber, 'N° de suivi');
                                  } else if (act === 'none') {
                                    e.stopPropagation();
                                  }
                                }}
                              >
                                <div className="space-y-0.5">
                                  <div className="font-medium text-slate-900 flex items-center gap-1.5">
                                    <Truck className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                    <span className="truncate max-w-[155px]">
                                      {internalCarrier?.name || 'Non défini'}
                                    </span>
                                  </div>
                                  {order.trackingNumber ? (
                                    act === 'open_tracking_url' && isSafeHttpUrl(order.trackingUrl) ? (
                                      <a
                                        href={order.trackingUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        onClick={(e) => e.stopPropagation()}
                                        className="font-mono text-[10px] text-blue-700 hover:underline inline-flex items-center gap-1"
                                      >
                                        <span>{order.trackingNumber}</span>
                                        <ExternalLink className="w-2.5 h-2.5" />
                                      </a>
                                    ) : (
                                      <div className="font-mono text-[10px] text-blue-700 truncate max-w-[155px]">
                                        {order.trackingNumber}
                                      </div>
                                    )
                                  ) : (
                                    det && (
                                      <div className="text-[10px] text-slate-400">
                                        {order.shippingHt > 0 ? `Port ${formatEur(order.shippingHt)} HT` : 'Port offert'}
                                      </div>
                                    )
                                  )}
                                </div>
                              </td>
                            );
                          }

                          case 'total_ttc':
                            return (
                              <td key={col.id} className="py-3 px-4 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                                <div>{formatEur(order.totalTtc)}</div>
                                {det && (
                                  <div className="text-[10px] text-slate-500 font-normal">
                                    {formatDualEurUsd(order.totalTtc, data.currencies)}
                                  </div>
                                )}
                              </td>
                            );

                          case 'margin':
                            return (
                              <td key={col.id} className="py-3 px-4 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                                <div className="font-semibold text-emerald-700">+{formatEur(order.estimatedMarginHt)}</div>
                                {det && (
                                  <div className="text-[10px] text-slate-400">
                                    Coût {formatEur(order.costTotalHt)} HT
                                  </div>
                                )}
                              </td>
                            );

                          case 'date':
                            return (
                              <td key={col.id} className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap font-mono">
                                {det
                                  ? new Date(order.createdAt).toLocaleString('fr-FR')
                                  : new Date(order.createdAt).toLocaleDateString('fr-FR')}
                              </td>
                            );

                          case 'documents':
                            return (
                              <td key={col.id} className="py-3 px-4 text-xs" onClick={(e) => e.stopPropagation()}>
                                <div className="flex flex-wrap items-center gap-1">
                                  {linkedDocs.length > 0 ? (
                                    linkedDocs.map((d) => {
                                      const hasObs = Boolean(d.notes?.trim());
                                      return (
                                        <span key={d.id} className="inline-flex items-center gap-0.5">
                                          <button
                                            type="button"
                                            onClick={() => setPreviewDoc(d)}
                                            className={`px-2 py-0.5 rounded text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer border ${
                                              d.type === 'purchase_order'
                                                ? 'bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border-indigo-200'
                                                : d.type === 'credit_slip'
                                                  ? 'bg-red-50 hover:bg-red-100 text-red-700 border-red-200'
                                                  : 'bg-blue-50 hover:bg-blue-100 text-blue-700 border-blue-200'
                                            }`}
                                            title={`Ouvrir ${DOCUMENT_TYPE_LABELS[d.type] || d.type} ${d.number}${hasObs ? ` — Observations : ${d.notes}` : ''}`}
                                          >
                                            <FileText className="w-3 h-3" />
                                            {det ? d.number : d.type === 'purchase_order' ? 'Bon cmd' : d.type === 'invoice' ? 'Facture' : d.type === 'delivery_slip' ? 'BL' : 'Avoir'}
                                          </button>
                                          {hasObs && (
                                            <span
                                              className="px-1 py-0.5 rounded text-[9px] font-semibold bg-amber-50 border border-amber-300 text-amber-800"
                                              title={`Observations sur ${d.number} : ${d.notes}`}
                                            >
                                              observations
                                            </span>
                                          )}
                                        </span>
                                      );
                                    })
                                  ) : (
                                    <>
                                      {order.status?.allowInvoicePdf && (
                                        <button
                                          type="button"
                                          onClick={() => setPreviewDoc(buildSyntheticDoc(order, 'invoice'))}
                                          className="px-2 py-0.5 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                                        >
                                          <FileText className="w-3 h-3" /> Facture
                                        </button>
                                      )}
                                      {order.status?.allowPurchaseOrderPdf !== false && (
                                        <button
                                          type="button"
                                          onClick={() => setPreviewDoc(buildSyntheticDoc(order, 'purchase_order'))}
                                          className="px-2 py-0.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                                        >
                                          <FileText className="w-3 h-3" /> Bon cmd
                                        </button>
                                      )}
                                      {order.status?.allowDeliveryPdf !== false && (
                                        <button
                                          type="button"
                                          onClick={() => setPreviewDoc(buildSyntheticDoc(order, 'delivery_slip'))}
                                          className="px-2 py-0.5 bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-700 rounded text-[11px] inline-flex items-center gap-1 cursor-pointer"
                                        >
                                          <Printer className="w-3 h-3" /> BL
                                        </button>
                                      )}
                                      {order.status?.allowCreditSlipPdf && (
                                        <button
                                          type="button"
                                          onClick={() => setPreviewDoc(buildSyntheticDoc(order, 'credit_slip'))}
                                          className="px-2 py-0.5 bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 rounded text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                                        >
                                          <FileText className="w-3 h-3" /> Avoir
                                        </button>
                                      )}
                                    </>
                                  )}
                                </div>
                              </td>
                            );

                          default:
                            return <td key={col.id} className="py-3 px-4 text-xs">—</td>;
                        }
                      })}
                      <td className="py-3 px-4 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() =>
                            requestDelete({
                              title: 'Supprimer la commande',
                              itemName: order.reference,
                              canDelete,
                              roleName: data.currentEmployee?.roleName,
                              onConfirm: async () => {
                                await apiFetch(`/api/orders/${order.id}`, { method: 'DELETE' });
                                onToast(`Commande ${order.reference} supprimée.`);
                                await onRefresh();
                              },
                            })
                          }
                          className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded cursor-pointer"
                          title="Supprimer la commande"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <AdminPaginationBar
          totalItems={sortedFilteredOrders.length}
          page={orderPage}
          pageSize={orderPageSize}
          onPageChange={setOrderPage}
          onPageSizeChange={setOrderPageSize}
          itemLabel="commandes"
        />
      </div>

      <ListColumnsConfigModal
        isOpen={showColumnsModal}
        onClose={() => setShowColumnsModal(false)}
        initialListKey="orders"
        data={data}
        onRefresh={onRefresh}
        onToast={onToast}
      />

      {quickEditCustomer && (
        <CustomerEditModal
          customer={quickEditCustomer}
          initialTab="identity"
          data={data}
          onClose={() => setQuickEditCustomer(null)}
          onSaved={onRefresh}
          onToast={onToast}
        />
      )}

      {showCreateModal && (
        <CreateOrderModal
          data={data}
          onClose={() => setShowCreateModal(false)}
          onCreated={async () => {
            setShowCreateModal(false);
            await onRefresh();
          }}
          onToast={onToast}
        />
      )}

      <PrintableDocumentModal doc={previewDoc} data={data} onClose={() => setPreviewDoc(null)} />
        </>
      )}
    </div>
  );
};

// ============================================================================
// ORDER DETAIL & EDITION (Layout configurable + Note privée en haut + Étiquetage colis)
// ============================================================================
const OrderDetailView: React.FC<{
  order: Order;
  data: BootstrapData;
  onBack: () => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  requestDelete: (req: DeleteRequest) => void;
  canWrite: boolean;
  canDelete: boolean;
  searchQuery?: string;
  onOpenShippingHubForOrder?: (orderId: number) => void;
}> = ({
  order,
  data,
  onBack,
  onRefresh,
  onToast,
  requestDelete,
  canWrite,
  canDelete,
  searchQuery = '',
  onOpenShippingHubForOrder,
}) => {
  const [newStatusId, setNewStatusId] = useState<number>(order.statusId || data.orderStatuses[0]?.id || 1);
  const [statusComment, setStatusComment] = useState('');
  const [sendEmail, setSendEmail] = useState<boolean>(
    data.orderStatuses.find((s) => s.id === (order.statusId || 1))?.sendEmail ?? false
  );
  const [carrierId, setCarrierId] = useState<number | null>(order.carrierId);
  const [trackingNumber, setTrackingNumber] = useState(order.trackingNumber);
  const [internalNote, setInternalNote] = useState(() => normalizePrivateNoteSpacing(order.internalNote));
  const [quickNoteLine, setQuickNoteLine] = useState('');
  const [newLinkName, setNewLinkName] = useState('');
  const [newLinkUrl, setNewLinkUrl] = useState('');
  const [addingPrivateLink, setAddingPrivateLink] = useState(false);
  const [uploadingPrivateFile, setUploadingPrivateFile] = useState(false);

  // Volets déroulants (compacité verticale) & listes personnalisées
  const [statusDropdownOpen, setStatusDropdownOpen] = useState(false);
  const statusDropdownRef = useRef<HTMLDivElement | null>(null);
  const [statusHistoryOpen, setStatusHistoryOpen] = useState(false);
  const [privateDocsOpen, setPrivateDocsOpen] = useState(false);
  const [manualsBannerOpen, setManualsBannerOpen] = useState(false);
  const [pdfCreateMenuOpen, setPdfCreateMenuOpen] = useState(false);
  const pdfCreateMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onDocClick = (ev: MouseEvent) => {
      if (statusDropdownRef.current && !statusDropdownRef.current.contains(ev.target as Node)) {
        setStatusDropdownOpen(false);
      }
      if (pdfCreateMenuRef.current && !pdfCreateMenuRef.current.contains(ev.target as Node)) {
        setPdfCreateMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const [itemEdits, setItemEdits] = useState<Record<number, {
    stockSource: 'internal' | 'supplier_virtual' | 'marketplace_stock';
    marketplaceStockCode?: string;
    supplierOrderRef: string;
    supplierOrderStatus: string;
    supplierOrderUrl: string;
    supplierTrackingNumber: string;
  }>>(() => {
    const init: Record<number, any> = {};
    for (const item of order.items) {
      init[item.id] = {
        stockSource: item.stockSource,
        marketplaceStockCode: item.marketplaceStockCode || '',
        supplierOrderRef: item.supplierOrderRef,
        supplierOrderStatus: item.supplierOrderStatus,
        supplierOrderUrl: item.supplierOrderUrl,
        supplierTrackingNumber: item.supplierTrackingNumber,
      };
    }
    return init;
  });

  useEffect(() => {
    setInternalNote(normalizePrivateNoteSpacing(order.internalNote));
  }, [order.id, order.internalNote]);

  useEffect(() => {
    setTrackingNumber(order.trackingNumber || '');
  }, [order.id, order.trackingNumber]);

  useEffect(() => {
    if (order.statusId) setNewStatusId(order.statusId);
  }, [order.id, order.statusId]);

  useEffect(() => {
    setCarrierId(order.carrierId);
    const nextEdits: Record<number, any> = {};
    for (const item of order.items) {
      nextEdits[item.id] = {
        stockSource: item.stockSource,
        marketplaceStockCode: item.marketplaceStockCode || '',
        supplierOrderRef: item.supplierOrderRef,
        supplierOrderStatus: item.supplierOrderStatus,
        supplierOrderUrl: item.supplierOrderUrl,
        supplierTrackingNumber: item.supplierTrackingNumber,
      };
    }
    setItemEdits(nextEdits);
  }, [order.id, order.items]);

  const [previewDoc, setPreviewDoc] = useState<ErpDocument | null>(null);
  const [showPdfObsModal, setShowPdfObsModal] = useState(false);
  const [obsSelectedDocId, setObsSelectedDocId] = useState<number | null>(null);
  const [obsDraftText, setObsDraftText] = useState('');
  const [savingPdfObs, setSavingPdfObs] = useState(false);
  const [orderPreviewVideo, setOrderPreviewVideo] = useState<PreviewableVideo | null>(null);
  const [transferringManualKey, setTransferringManualKey] = useState<string | null>(null);
  const [showParcelLabelModal, setShowParcelLabelModal] = useState(false);
  const [selectedCarrierGuide, setSelectedCarrierGuide] = useState<string>(() => {
    const code = order.carrier?.code || '';
    if (code.includes('lettre')) return 'lettre_suivie';
    if (code.includes('chrono')) return 'chronopost';
    if (code.includes('mondial')) return 'mondial_relay';
    return 'colissimo';
  });
  const [busy, setBusy] = useState(false);

  // Modale d'édition fiche client directe + boutons de copie 1-clic
  const orderCustomerFull =
    data.customers.find((c) => c.id === order.customerId) || order.customer || null;
  const [customerModalOpen, setCustomerModalOpen] = useState(false);
  const [customerModalTab, setCustomerModalTab] = useState<CustomerModalTab>('identity');
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const handleCopyField = async (fieldKey: string, label: string, value?: string | null) => {
    const txt = (value || '').trim();
    if (!txt) {
      onToast(`Champ « ${label} » vide.`, 'error');
      return;
    }
    try {
      await navigator.clipboard.writeText(txt);
      setCopiedField(fieldKey);
      onToast(`${label} copié : ${txt}`);
      window.setTimeout(() => {
        setCopiedField((curr) => (curr === fieldKey ? null : curr));
      }, 1600);
    } catch {
      onToast('Impossible d’accéder au presse-papiers du navigateur.', 'error');
    }
  };

  // Remboursement piloté par le statut de commande sélectionné
  const [refundCustomerId, setRefundCustomerId] = useState<number>(
    order.customerId || data.customers[0]?.id || 0
  );
  const [refundRibId, setRefundRibId] = useState<string>(() => {
    const ribs = orderCustomerFull?.bankRibs || [];
    return (ribs.find((r) => r.isDefault) || ribs[0])?.id || '';
  });
  const [refundAmount, setRefundAmount] = useState<string>(order.totalTtc.toFixed(2));
  const [refundReference, setRefundReference] = useState<string>(`REMB-${order.reference}`);
  const [refundTransactionRef, setRefundTransactionRef] = useState<string>(order.paymentTransactionId || '');
  const [refundChequeBank, setRefundChequeBank] = useState<string>('');
  const [refundChequeNumber, setRefundChequeNumber] = useState<string>('');
  const [refundChequeDate, setRefundChequeDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [refundChequePayee, setRefundChequePayee] = useState<string>(() => {
    const fn =
      (orderCustomerFull?.firstName && !orderCustomerFull.firstName.includes('@')
        ? orderCustomerFull.firstName
        : order.shippingAddress?.firstName && !order.shippingAddress.firstName.includes('@')
          ? order.shippingAddress.firstName
          : '') || '';
    const ln =
      (orderCustomerFull?.lastName && !orderCustomerFull.lastName.includes('@')
        ? orderCustomerFull.lastName
        : order.shippingAddress?.lastName && !order.shippingAddress.lastName.includes('@')
          ? order.shippingAddress.lastName
          : '') || '';
    return `${fn} ${ln}`.trim();
  });
  const [refundNotes, setRefundNotes] = useState<string>('');
  const [refundCreateCreditSlip, setRefundCreateCreditSlip] = useState<boolean>(true);

  const selectedRefundCustomer =
    data.customers.find((c) => c.id === refundCustomerId) || null;
  const selectedRefundRibs = selectedRefundCustomer?.bankRibs || [];

  useEffect(() => {
    if (selectedRefundRibs.length > 0 && !selectedRefundRibs.some((r) => r.id === refundRibId)) {
      setRefundRibId((selectedRefundRibs.find((r) => r.isDefault) || selectedRefundRibs[0])?.id || '');
    }
  }, [selectedRefundRibs, refundRibId]);

  const handleRefundCustomerChange = (newCustId: number) => {
    setRefundCustomerId(newCustId);
    const cust = data.customers.find((c) => c.id === newCustId);
    const ribs = cust?.bankRibs || [];
    setRefundRibId((ribs.find((r) => r.isDefault) || ribs[0])?.id || '');
  };

  const selectedStatusObj = data.orderStatuses.find((s) => s.id === newStatusId);
  const selectedRefundMode: RefundMode = (selectedStatusObj?.refundMode || 'none') as RefundMode;
  const matchByFamily = data.company?.marketplaceStockConfig?.matchByFamily !== false;

  const rawLayoutBlocks: OrderLayoutBlock[] =
    data.company?.orderLayoutConfig && data.company.orderLayoutConfig.length > 0
      ? data.company.orderLayoutConfig
      : DEFAULT_BLOCKS;

  const layoutBlocks: OrderLayoutBlock[] = (() => {
    // Le bloc « Nos commandes chez Fournisseurs » est intégré à droite des sections produits.
    // Les documents PDF générés sont affichés directement dans la barre d'actions en haut à droite (plus de doublon en bas).
    const blocks = rawLayoutBlocks.filter(
      (b) => b.key !== 'supplier_orders' && b.key !== 'documents_list' && b.key !== 'order_documents'
    );
    if (!blocks.some((b) => b.key === 'payment_info')) {
      blocks.push({
        key: 'payment_info',
        label: 'Paiement, IP réelle, Géolocalisation & Score risque',
        zone: 'right',
        order: 0,
        visible: true,
      });
    }
    return blocks;
  })();

  const getBlocksForZone = (zone: 'top' | 'left' | 'right' | 'bottom') =>
    layoutBlocks
      .filter((b) => b.visible && b.zone === zone)
      .sort((a, b) => a.order - b.order);

  const internalStockItems = order.items.filter((i) => (itemEdits[i.id]?.stockSource || i.stockSource) === 'internal');
  const estimatedWeightKg = order.items.reduce((sum, i) => {
    const prod = data.products.find((p) => p.id === i.productId);
    return sum + (prod?.weightKg || 0.35) * i.quantity;
  }, 0);

  const handleStatusChange = async () => {
    if (selectedRefundMode === 'virement_rib' && (!refundCustomerId || !refundRibId)) {
      onToast('Veuillez sélectionner un contact et un RIB bancaire pour ce remboursement par virement.', 'error');
      return;
    }
    if (selectedRefundMode === 'cheque' && (!refundChequeBank.trim() || !refundChequeNumber.trim())) {
      onToast('Veuillez indiquer la banque émettrice et le numéro du chèque de remboursement.', 'error');
      return;
    }
    const parsedRefundAmt = Number(refundAmount);
    if (selectedRefundMode !== 'none' && (!Number.isFinite(parsedRefundAmt) || parsedRefundAmt <= 0)) {
      onToast('Veuillez saisir un montant de remboursement valide supérieur à 0 €.', 'error');
      return;
    }

    setBusy(true);
    try {
      const payload: Record<string, any> = {
        statusId: newStatusId,
        comment: statusComment,
        sendEmailOverride: sendEmail,
      };
      if (selectedRefundMode !== 'none') {
        payload.refundPayload = {
          refundMode: selectedRefundMode,
          customerId: refundCustomerId || order.customerId || null,
          ribId: selectedRefundMode === 'virement_rib' ? refundRibId : undefined,
          chequeBank: selectedRefundMode === 'cheque' ? refundChequeBank.trim() : undefined,
          chequeNumber: selectedRefundMode === 'cheque' ? refundChequeNumber.trim() : undefined,
          chequeDate: selectedRefundMode === 'cheque' ? refundChequeDate : undefined,
          chequePayee: selectedRefundMode === 'cheque' ? refundChequePayee.trim() : undefined,
          transactionRef: !['virement_rib', 'cheque'].includes(selectedRefundMode) ? refundTransactionRef.trim() : undefined,
          amount: parsedRefundAmt,
          reference: refundReference.trim(),
          notes: refundNotes.trim(),
          createCreditSlip: refundCreateCreditSlip,
        };
      }

      await apiFetch(`/api/orders/${order.id}/status`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setStatusComment('');
      setRefundNotes('');
      onToast(
        selectedRefundMode !== 'none'
          ? `Statut « ${selectedStatusObj?.name} » et remboursement (${REFUND_MODE_LABELS[selectedRefundMode]}) enregistrés.`
          : sendEmail
            ? `Statut mis à jour et email client journalisé (${selectedStatusObj?.name}).`
            : `Statut mis à jour vers « ${selectedStatusObj?.name} ».`
      );
      await onRefresh();
    } catch (e: any) {
      onToast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveShippingAndItems = async (overrideNote?: string) => {
    setBusy(true);
    try {
      await apiFetch(`/api/orders/${order.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          carrierId,
          trackingNumber,
          internalNote: normalizePrivateNoteSpacing(
            overrideNote !== undefined ? overrideNote : internalNote
          ),
          itemUpdates: Object.entries(itemEdits).map(([id, val]) => ({
            id: Number(id),
            ...val,
          })),
        }),
      });
      onToast('Commande, note privée et suivi fournisseur enregistrés.');
      await onRefresh();
    } catch (e: any) {
      onToast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const formatOrderNoteTs = (date = new Date()) => {
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} ${pad(date.getHours())}h${pad(date.getMinutes())}`;
  };

  const handleAppendDatedNoteLine = async () => {
    const clean = quickNoteLine.trim().replace(/[\r\n]+/g, ' ');
    if (!clean) return;
    const ts = formatOrderNoteTs();
    const actor = data.currentEmployee?.name || 'Admin';
    const line = `- ${ts} : ${actor} — ${clean}`;
    const nextNote = prependPrivateNoteEntry(internalNote, line);
    setInternalNote(nextNote);
    setQuickNoteLine('');
    await handleSaveShippingAndItems(nextNote);
  };

  const handleAddPrivateLink = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = newLinkName.trim();
    const url = newLinkUrl.trim();
    if (!name || !url) {
      onToast('Veuillez renseigner le libellé et l’URL du lien externe.', 'error');
      return;
    }
    if (!isSafeHttpUrl(url)) {
      onToast('URL invalide : utilisez un lien commençant par http:// ou https://', 'error');
      return;
    }
    setAddingPrivateLink(true);
    try {
      await apiFetch(`/api/orders/${order.id}/private-attachments`, {
        method: 'POST',
        body: JSON.stringify({ kind: 'link', name, url }),
      });
      setNewLinkName('');
      setNewLinkUrl('');
      onToast(`Lien externe privé « ${name} » ajouté.`);
      await onRefresh();
    } catch (err: any) {
      onToast(err.message, 'error');
    } finally {
      setAddingPrivateLink(false);
    }
  };

  const handleUploadPrivateFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      onToast('Fichier trop volumineux (maximum 5 Mo).', 'error');
      return;
    }
    setUploadingPrivateFile(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Impossible de lire le fichier.'));
        reader.readAsDataURL(file);
      });
      await apiFetch(`/api/orders/${order.id}/private-attachments`, {
        method: 'POST',
        body: JSON.stringify({
          kind: 'file',
          name: file.name,
          fileDataUrl: dataUrl,
          mimeType: file.type || 'application/octet-stream',
          sizeBytes: file.size,
        }),
      });
      onToast(`Document privé « ${file.name} » importé.`);
      await onRefresh();
    } catch (err: any) {
      onToast(err.message, 'error');
    } finally {
      setUploadingPrivateFile(false);
    }
  };

  const extractSafeNoteLinks = (text: string): string[] => {
    const matches = text.match(/https?:\/\/[^\s<>"')]+/gi) || [];
    return Array.from(new Set(matches.filter((u) => isSafeHttpUrl(u))));
  };

  const openSyntheticDoc = (type: 'purchase_order' | 'invoice' | 'delivery_slip' | 'credit_slip') => {
    const existing = order.documents?.find((d) => d.type === type);
    if (existing) {
      setPreviewDoc(existing);
    } else {
      setPreviewDoc({
        id: 0,
        type,
        number: `${
          type === 'purchase_order'
            ? 'CDE-2026-'
            : type === 'invoice'
              ? 'FA-2026-'
              : type === 'credit_slip'
                ? 'AV-2026-'
                : 'BL-2026-'
        }${String(order.id).padStart(4, '0')}`,
        orderId: order.id,
        customerId: order.customerId,
        status: order.status?.isPaid ? 'payee' : 'emise',
        totalHt: order.subtotalHt,
        taxTotal: order.taxTotal,
        totalTtc: order.totalTtc,
        issueDate: new Date(order.createdAt).toISOString().slice(0, 10),
        notes: '',
        isActive: true,
        createdAt: order.createdAt,
      });
    }
  };

  const renderBlock = (block: OrderLayoutBlock) => {
    switch (block.key) {
      case 'private_note': {
        const detectedLinks = extractSafeNoteLinks(internalNote);
        const privateAttachments = order.privateAttachments || [];
        return (
          <div key={block.key} className="bg-amber-50/70 border-2 border-amber-400 rounded-xl overflow-hidden shadow-xs">
            <div className="px-4 py-3 bg-amber-100/90 border-b border-amber-300 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-amber-950 flex items-center gap-1.5">
                  <Edit3 className="w-3.5 h-3.5 text-amber-800" />
                  <span>{block.label}</span>
                </h3>
                <p className="text-[11px] text-amber-900/80">
                  Journal antéchronologique automatique (les événements les plus récents s’affichent en haut) — 100 % modifiable.
                </p>
              </div>
              <button
                type="button"
                disabled={!canWrite || busy}
                onClick={() => handleSaveShippingAndItems()}
                className="px-3 py-1.5 bg-amber-700 hover:bg-amber-800 text-white text-[11px] font-bold rounded-md cursor-pointer disabled:opacity-50 shadow-xs"
              >
                Enregistrer la note
              </button>
            </div>

            <div className="p-4 space-y-3">
              <textarea
                rows={6}
                value={internalNote}
                onChange={(e) => setInternalNote(e.target.value)}
                placeholder="- JJ/MM/AAAA HHhMM : Les événements les plus récents de la commande apparaissent en haut..."
                className="w-full px-3 py-2 text-xs font-mono leading-relaxed bg-white border border-amber-300 rounded-md focus:outline-none focus:border-amber-500"
              />

              {canWrite && (
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={quickNoteLine}
                    onChange={(e) => setQuickNoteLine(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAppendDatedNoteLine();
                      }
                    }}
                    placeholder="Ajouter rapidement un événement horodaté en haut (ex : Client rappelé, lien suivi https://...)..."
                    className="flex-1 min-w-[220px] px-3 py-1.5 text-xs bg-white border border-amber-300 rounded-md focus:outline-none focus:border-amber-500"
                  />
                  <button
                    type="button"
                    disabled={busy || !quickNoteLine.trim()}
                    onClick={handleAppendDatedNoteLine}
                    className="px-3 py-1.5 bg-white hover:bg-amber-100 text-amber-950 border border-amber-400 text-xs font-bold rounded-md cursor-pointer disabled:opacity-50"
                  >
                    + Ajouter ligne datée
                  </button>
                </div>
              )}

              {detectedLinks.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-amber-900/70">
                    Liens détectés :
                  </span>
                  {detectedLinks.map((url) => (
                    <a
                      key={url}
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2 py-0.5 bg-white border border-amber-300 rounded text-[11px] text-blue-700 hover:bg-blue-50 max-w-[280px] truncate"
                      title={url}
                    >
                      <ExternalLink className="w-3 h-3 shrink-0" />
                      <span className="truncate">{url}</span>
                    </a>
                  ))}
                </div>
              )}

              {/* Documents divers privés & Liens externes — Volet déroulant compact */}
              <div className="border-t border-amber-300/80 pt-2.5">
                <button
                  type="button"
                  onClick={() => setPrivateDocsOpen((o) => !o)}
                  className="w-full flex items-center justify-between gap-2 px-3 py-2 bg-white hover:bg-amber-100/70 border border-amber-300 rounded-lg text-xs font-bold text-amber-950 cursor-pointer transition-colors"
                >
                  <span className="inline-flex items-center gap-2">
                    {privateDocsOpen ? (
                      <ChevronDown className="w-4 h-4 text-amber-700 shrink-0" />
                    ) : (
                      <ChevronRight className="w-4 h-4 text-amber-700 shrink-0" />
                    )}
                    <Paperclip className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                    <span>Documents divers privés &amp; Liens externes</span>
                    <span className="px-1.5 py-0.5 text-[10px] font-mono rounded bg-amber-100 text-amber-900 border border-amber-300">
                      {privateAttachments.length}
                    </span>
                  </span>
                  <span className="text-[11px] font-semibold text-amber-800">
                    {privateDocsOpen ? 'Replier' : 'Déplier'}
                  </span>
                </button>

                {privateDocsOpen && (
                  <div className="mt-2.5 p-3 bg-white/90 border border-amber-200 rounded-lg space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] text-amber-900/80">
                        Zone strictement privée back-office (fichiers ≤ 5 Mo et liens externes).
                      </span>
                      {canWrite && (
                        <label className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-amber-50 hover:bg-amber-100 text-amber-950 border border-amber-300 rounded text-[11px] font-semibold cursor-pointer">
                          <Upload className="w-3 h-3" />
                          <span>{uploadingPrivateFile ? 'Import en cours...' : 'Importer un fichier (≤ 5 Mo)'}</span>
                          <input
                            type="file"
                            className="hidden"
                            disabled={uploadingPrivateFile}
                            accept=".pdf,.png,.jpg,.jpeg,.webp,.gif,.txt,.csv,.doc,.docx,.xls,.xlsx"
                            onChange={handleUploadPrivateFile}
                          />
                        </label>
                      )}
                    </div>

                    {canWrite && (
                      <form onSubmit={handleAddPrivateLink} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                        <input
                          type="text"
                          value={newLinkName}
                          onChange={(e) => setNewLinkName(e.target.value)}
                          placeholder="Libellé du lien (ex : Preuve dépôt transporteur)"
                          className="sm:col-span-4 px-2.5 py-1.5 text-xs bg-white border border-amber-300 rounded-md"
                        />
                        <input
                          type="url"
                          value={newLinkUrl}
                          onChange={(e) => setNewLinkUrl(e.target.value)}
                          placeholder="https://..."
                          className="sm:col-span-6 px-2.5 py-1.5 text-xs font-mono bg-white border border-amber-300 rounded-md"
                        />
                        <button
                          type="submit"
                          disabled={addingPrivateLink}
                          className="sm:col-span-2 px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-md inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <Link2 className="w-3.5 h-3.5" />
                          <span>Ajouter lien</span>
                        </button>
                      </form>
                    )}

                    {privateAttachments.length > 0 ? (
                      <div className="divide-y divide-amber-200/70 bg-white border border-amber-200 rounded-md">
                        {privateAttachments.map((att) => {
                          const isLink = att.kind === 'link';
                          const safeHref = isLink ? (isSafeHttpUrl(att.url) ? att.url : undefined) : att.fileDataUrl;
                          return (
                            <div key={att.id} className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                              <div className="flex items-center gap-2 min-w-0">
                                {isLink ? (
                                  <Link2 className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                                ) : (
                                  <FileText className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                                )}
                                <div className="min-w-0">
                                  <div className="font-semibold text-slate-900 truncate">{att.name}</div>
                                  <div className="text-[10px] text-slate-500">
                                    {isLink ? att.url : `${att.mimeType || 'Fichier'}${att.sizeBytes ? ` · ${(att.sizeBytes / 1024).toFixed(0)} Ko` : ''}`}
                                    {' · '}Ajouté par {att.uploadedBy} le {new Date(att.createdAt).toLocaleString('fr-FR')}
                                  </div>
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {safeHref && isLink && (
                                  <a
                                    href={safeHref}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="px-2 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded text-[11px] font-medium inline-flex items-center gap-1"
                                  >
                                    <ExternalLink className="w-3 h-3" /> Ouvrir
                                  </a>
                                )}
                                {safeHref && !isLink && (
                                  <a
                                    href={safeHref}
                                    download={att.name}
                                    className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 rounded text-[11px] font-medium inline-flex items-center gap-1"
                                  >
                                    <Download className="w-3 h-3" /> Télécharger
                                  </a>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    requestDelete({
                                      title: 'Supprimer le document / lien privé',
                                      itemName: att.name,
                                      canDelete,
                                      roleName: data.currentEmployee?.roleName,
                                      onConfirm: async () => {
                                        await apiFetch(`/api/orders/${order.id}/private-attachments/${encodeURIComponent(att.id)}`, {
                                          method: 'DELETE',
                                        });
                                        onToast(`Pièce jointe privée « ${att.name} » supprimée.`);
                                        await onRefresh();
                                      },
                                    })
                                  }
                                  className="p-1 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded cursor-pointer"
                                  title="Supprimer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="text-[11px] text-amber-900/70">
                        Aucun document ou lien privé attaché pour le moment.
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      }

      case 'items':
      case 'order_items': {
        const getEffectiveStockSource = (it: Order['items'][number]) =>
          itemEdits[it.id]?.stockSource || it.stockSource;

        const internalItems = order.items.filter(
          (it) => getEffectiveStockSource(it) === 'internal'
        );
        const dropshipItems = order.items.filter((it) => {
          const src = getEffectiveStockSource(it);
          return src !== 'internal' && src !== 'marketplace_stock';
        });
        const marketplaceItems = order.items.filter(
          (it) => getEffectiveStockSource(it) === 'marketplace_stock'
        );

        const eligibleSupplierItemIds = [
          ...internalItems.map((i) => i.id),
          ...dropshipItems.map((i) => i.id),
        ];

        type StorageSectionDef = {
          key: 'internal' | 'dropshipping' | 'marketplace';
          title: string;
          subtitle: string;
          items: Order['items'];
          showSupplierOrders: boolean;
          supplierHint?: string;
          accentTheme?: 'emerald' | 'blue';
          borderCls: string;
          headerBgCls: string;
          badgeBgCls: string;
          dividerCls: string;
          rightColBorderCls: string;
          Icon: React.ComponentType<{ className?: string }>;
        };

        // Ordre strict obligatoire :
        // 1. Produits en stock dans notre entrepôt
        // 2. Produits disponibles chez Fournisseurs de dropshipping
        // 3. Produits stockés et disponibles chez Marketplaces
        const storageSections: StorageSectionDef[] = (
          [
            {
              key: 'internal',
              title: 'Produits en stock dans notre entrepôt',
              subtitle: 'Articles stockés physiquement dans notre propre dépôt',
              items: internalItems,
              showSupplierOrders: true,
              supplierHint: 'En cas de rupture imprévue en entrepôt, commandez directement chez un fournisseur.',
              accentTheme: 'emerald',
              borderCls: 'border-[3px] border-emerald-600',
              headerBgCls: 'bg-emerald-700 text-white',
              badgeBgCls: 'bg-white/20 text-white border-white/30',
              dividerCls: 'divide-emerald-100',
              rightColBorderCls: 'border-t-2 lg:border-t-0 lg:border-l-2 border-emerald-200',
              Icon: Building2,
            },
            {
              key: 'dropshipping',
              title: 'Produits disponibles chez Fournisseurs de dropshipping',
              subtitle: 'Articles stockés et expédiés par nos fournisseurs de dropshipping',
              items: dropshipItems,
              showSupplierOrders: true,
              supplierHint: 'Comparez vos fournisseurs et passez vos commandes API ou manuelles.',
              accentTheme: 'blue',
              borderCls: 'border-[3px] border-blue-600',
              headerBgCls: 'bg-blue-700 text-white',
              badgeBgCls: 'bg-white/20 text-white border-white/30',
              dividerCls: 'divide-blue-100',
              rightColBorderCls: 'border-t-2 lg:border-t-0 lg:border-l-2 border-blue-200',
              Icon: Truck,
            },
            {
              key: 'marketplace',
              title: 'Produits stockés et disponibles chez Marketplaces',
              subtitle: 'Articles stockés et expédiés directement depuis les entrepôts Marketplaces',
              items: marketplaceItems,
              showSupplierOrders: false,
              borderCls: 'border-[3px] border-purple-600',
              headerBgCls: 'bg-purple-700 text-white',
              badgeBgCls: 'bg-white/20 text-white border-white/30',
              dividerCls: 'divide-purple-100',
              rightColBorderCls: '',
              Icon: Store,
            },
          ] as StorageSectionDef[]
        ).filter((sec) => sec.items.length > 0);

        const firstEligibleSupplierSectionKey = storageSections.find(
          (sec) => sec.showSupplierOrders
        )?.key;

        const renderOrderItemRow = (item: Order['items'][number], hasRightPanel: boolean) => {
          const sup = data.suppliers.find((s) => s.id === item.supplierId);
          const prod =
            data.products.find((p) => item.productId && p.id === item.productId) ||
            data.products.find((p) => item.sku && p.sku === item.sku);
          const variant = item.variantId ? prod?.variants?.find((v) => v.id === item.variantId) : undefined;
          const coverImageUrl =
            prod?.images?.find((img) => img.isCover && img.url)?.url ||
            prod?.images?.find((img) => img.url)?.url ||
            '';
          const edit = itemEdits[item.id] || item;
          const updateItem = (patch: Partial<typeof edit>) =>
            setItemEdits((prev) => ({ ...prev, [item.id]: { ...edit, ...patch } }));

          const isMpOrder =
            order.marketplaceSource &&
            order.marketplaceSource !== 'boutique_directe' &&
            order.marketplaceSource !== 'sur_place';
          const targetMpCode = edit.marketplaceStockCode || item.marketplaceStockCode || (isMpOrder ? order.marketplaceSource : '');
          const mpStockEntry = targetMpCode
            ? findMarketplaceStockEntry(variant?.marketplaceStocks, targetMpCode, matchByFamily) ||
              findMarketplaceStockEntry(prod?.marketplaceStocks, targetMpCode, matchByFamily)
            : undefined;
          const mpMeta = targetMpCode ? getMarketplaceVisualMeta(mpStockEntry?.marketplaceCode || targetMpCode) : null;
          const showMpStockBadge = Boolean(mpMeta && (edit.stockSource === 'marketplace_stock' || mpStockEntry));
          const internalRemaining = variant ? variant.internalStock : prod?.internalStock;
          const virtualRemaining = variant ? variant.virtualStock : prod?.virtualStock;

          return (
            <div key={item.id} className="p-4 space-y-3 bg-white">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  {item.productId ? (
                    <a
                      href={`/?editProduct=${item.productId}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={`Ouvrir la fiche produit : ${item.productName}`}
                      className="w-14 h-14 rounded-lg border border-slate-200 bg-slate-50 overflow-hidden shrink-0 flex items-center justify-center hover:border-blue-400 transition-colors"
                    >
                      {coverImageUrl ? (
                        <img
                          src={coverImageUrl}
                          alt={item.productName}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Package className="w-6 h-6 text-slate-300" />
                      )}
                    </a>
                  ) : (
                    <div className="w-14 h-14 rounded-lg border border-slate-200 bg-slate-50 overflow-hidden shrink-0 flex items-center justify-center">
                      {coverImageUrl ? (
                        <img
                          src={coverImageUrl}
                          alt={item.productName}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Package className="w-6 h-6 text-slate-300" />
                      )}
                    </div>
                  )}
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="font-semibold text-sm text-slate-900 flex flex-wrap items-center gap-1.5">
                      {item.productId ? (
                        <a
                          href={`/?editProduct=${item.productId}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-blue-700 hover:text-blue-900 hover:underline inline-flex items-center gap-1"
                          title="Ouvrir la fiche d’édition du produit dans un nouvel onglet"
                        >
                          <span>
                            {item.productName}
                            {item.variantLabel ? ` — ${item.variantLabel}` : ''}
                          </span>
                          <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                        </a>
                      ) : (
                        <span>
                          {item.productName}
                          {item.variantLabel ? ` — ${item.variantLabel}` : ''}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500 font-mono">
                      SKU <span className="font-semibold text-slate-800"><HighlightText text={item.sku} query={searchQuery} /></span> · Qté {item.quantity} · PU TTC {formatEur(item.unitPriceTtc)} · Coût achat HT {formatEur(item.unitCostHt)}
                    </div>
                    {(() => {
                      const infoSupSku = (
                        variant?.supplierSku ||
                        prod?.supplierSku ||
                        prod?.supplierLinks?.find((l) => l.isPrimary && l.supplierSku)?.supplierSku ||
                        prod?.supplierLinks?.find((l) => l.supplierSku)?.supplierSku ||
                        ''
                      ).trim();
                      if (!infoSupSku) return null;
                      return (
                        <div className="text-[10px] text-slate-400 font-mono">
                          SKU Fourn. : <HighlightText text={infoSupSku} query={searchQuery} />
                        </div>
                      );
                    })()}
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    {showMpStockBadge && mpMeta && (
                      <span
                        style={{
                          backgroundColor: mpMeta.bgColor,
                          color: mpMeta.textColor,
                          borderColor: mpMeta.borderColor,
                        }}
                        className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded border text-[11px] font-semibold"
                      >
                        <Store className="w-3.5 h-3.5 shrink-0" />
                        <span className="font-mono text-[10px] px-1 py-0.2 bg-white/80 rounded border border-current/20">
                          {mpMeta.shortTag}
                        </span>
                        <span>
                          Stock chez marketplace {mpMeta.name} :{' '}
                          <strong>{mpStockEntry ? mpStockEntry.quantity : 0}</strong> restant(s)
                        </span>
                        {mpStockEntry?.warehouseLabel && (
                          <span className="opacity-80">({mpStockEntry.warehouseLabel})</span>
                        )}
                      </span>
                    )}
                    {internalRemaining !== undefined && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 text-[11px]">
                        Dépôt interne : <strong className="font-mono">{internalRemaining}</strong>
                      </span>
                    )}
                    {virtualRemaining !== undefined && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 text-[11px]">
                        Virtuel fournisseur : <strong className="font-mono">{virtualRemaining}</strong>
                      </span>
                    )}
                  </div>
                  {edit.stockSource === 'internal' && prod?.depotLocation && (
                    <div className="text-xs text-emerald-700 font-medium mt-0.5 flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5" />
                      Emplacement dépôt : {prod.depotLocation}
                    </div>
                  )}
                  {(() => {
                    if (!item.productId) return null;
                    const itemActiveManuals = (data.productManuals || []).filter(
                      (m) => m.productId === item.productId && m.isActive && m.status === 'finalise'
                    );
                    const itemFinalizedAiVids = (data.aiVideoProjects || []).filter(
                      (v) => v.productId === item.productId && v.status === 'finalized'
                    );
                    const itemVideos: PreviewableVideo[] = [];
                    for (const dv of prod?.videos || []) {
                      const linkedAi = dv.url.startsWith('ai_studio_project:')
                        ? itemFinalizedAiVids.find((a) => a.id === Number(dv.url.replace('ai_studio_project:', '')))
                        : itemFinalizedAiVids.find(
                            (a) => dv.sourceType === 'ai_studio' && (a.renderedVideoUrl === dv.url || a.title === dv.title)
                          );
                      itemVideos.push({
                        title: dv.title,
                        url: dv.url,
                        sourceType: dv.sourceType,
                        posterUrl: dv.posterUrl || linkedAi?.thumbnailUrl || linkedAi?.scenes?.[0]?.mediaUrl,
                        hookText: linkedAi?.hookText,
                        ctaText: linkedAi?.ctaText,
                        priceLabel: linkedAi?.priceLabel,
                        brandColor: linkedAi?.brandColor,
                        scenes: linkedAi?.scenes,
                      });
                    }
                    for (const av of itemFinalizedAiVids) {
                      const already = itemVideos.some(
                        (iv) =>
                          iv.url === `ai_studio_project:${av.id}` ||
                          (av.renderedVideoUrl && iv.url === av.renderedVideoUrl)
                      );
                      if (!already) {
                        itemVideos.push({
                          title: av.title,
                          url: av.renderedVideoUrl || `ai_studio_project:${av.id}`,
                          sourceType: 'ai_studio',
                          posterUrl: av.thumbnailUrl || av.scenes?.[0]?.mediaUrl,
                          hookText: av.hookText,
                          ctaText: av.ctaText,
                          priceLabel: av.priceLabel,
                          brandColor: av.brandColor,
                          scenes: av.scenes,
                        });
                      }
                    }
                    if (itemActiveManuals.length === 0 && itemVideos.length === 0) return null;
                    return (
                      <div className="mt-2 pt-2 border-t border-slate-100 space-y-1.5">
                        {itemActiveManuals.map((m) => {
                          const triggerNames = (data.orderStatuses || [])
                            .filter((st) => st.attachProductManuals || (m.attachOnOrderStatusIds || []).includes(st.id))
                            .map((st) => st.name);
                          const tKey = `${item.id}-${m.id}`;
                          const isTransferring = transferringManualKey === tKey;
                          return (
                            <div
                              key={m.id}
                              className="flex flex-wrap items-center gap-2 bg-indigo-50/70 border border-indigo-200 rounded px-2.5 py-1.5 text-[11px]"
                            >
                              <span className="inline-flex items-center gap-1 font-bold text-indigo-800">
                                <BookOpen className="w-3.5 h-3.5 shrink-0" />
                                Mode d’emploi disponible :
                              </span>
                              <span className="font-medium text-indigo-950 truncate max-w-[220px]">{m.title}</span>
                              {triggerNames.length > 0 && (
                                <span className="text-[10px] text-indigo-700 bg-white px-1.5 py-0.5 rounded border border-indigo-200">
                                  Transfert auto : {triggerNames.join(', ')}
                                </span>
                              )}
                              <div className="flex items-center gap-1.5 ml-auto">
                                <button
                                  type="button"
                                  onClick={() =>
                                    downloadProductManualPdf({
                                      manual: m,
                                      langIso: 'fr',
                                      companyName: data.company?.tradeName || data.company?.companyName,
                                    })
                                  }
                                  className="px-2 py-0.5 bg-white hover:bg-indigo-100 text-indigo-800 border border-indigo-300 rounded font-semibold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Download className="w-3 h-3" />
                                  <span>Télécharger PDF</span>
                                </button>
                                {canWrite && (
                                  <button
                                    type="button"
                                    disabled={isTransferring}
                                    onClick={async () => {
                                      setTransferringManualKey(tKey);
                                      try {
                                        const res = await apiFetch<{ transferred: boolean; alreadyExists?: boolean }>(
                                          `/api/orders/${order.id}/transfer-manual`,
                                          {
                                            method: 'POST',
                                            body: JSON.stringify({ manualId: m.id }),
                                          }
                                        );
                                        onToast(
                                          res.alreadyExists
                                            ? 'Ce mode d’emploi est déjà disponible dans l’espace Mon Compte du client.'
                                            : 'Mode d’emploi transféré dans l’espace Mon Compte du client !'
                                        );
                                        await onRefresh();
                                      } catch (err: any) {
                                        onToast(err.message || 'Erreur lors du transfert du mode d’emploi.', 'error');
                                      } finally {
                                        setTransferringManualKey(null);
                                      }
                                    }}
                                    className="px-2 py-0.5 bg-indigo-700 hover:bg-indigo-800 text-white rounded font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                    title="Débloquer / transférer le mode d’emploi dans l’espace Mon Compte du client"
                                  >
                                    <Send className="w-3 h-3" />
                                    <span>{isTransferring ? 'Transfert...' : 'Transférer au client'}</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                        {itemVideos.map((vid, vIdx) => (
                          <div
                            key={`${item.id}-vid-${vIdx}`}
                            className="flex flex-wrap items-center gap-2 bg-violet-50/70 border border-violet-200 rounded px-2.5 py-1.5 text-[11px]"
                          >
                            <span className="inline-flex items-center gap-1 font-bold text-violet-800">
                              <Film className="w-3.5 h-3.5 shrink-0" />
                              Vidéo disponible :
                            </span>
                            <span className="font-medium text-violet-950 truncate max-w-[260px]">{vid.title}</span>
                            <button
                              type="button"
                              onClick={() => setOrderPreviewVideo(vid)}
                              className="ml-auto px-2 py-0.5 bg-violet-700 hover:bg-violet-800 text-white rounded font-semibold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Play className="w-3 h-3" />
                              <span>Visualiser</span>
                            </button>
                          </div>
                        ))}
                      </div>
                    );
                  })()}
                  </div>
                </div>
                <div className="text-right font-mono text-sm font-bold text-slate-900 tabular-nums shrink-0">
                  {formatEur(item.unitPriceTtc * item.quantity)}
                </div>
              </div>

              <div
                className={`bg-slate-50 border border-slate-200 rounded-md p-3 grid grid-cols-1 ${
                  hasRightPanel ? 'sm:grid-cols-2' : 'md:grid-cols-4'
                } gap-2.5 text-xs`}
              >
                <div>
                  <label className="block text-slate-500 mb-1">Fournisseur & Origine</label>
                  <div className="font-semibold text-slate-800 mb-1">
                    {edit.stockSource === 'marketplace_stock' && mpMeta
                      ? `Marketplace ${mpMeta.name}`
                      : sup?.name || 'Dépôt Interne'}
                  </div>
                  <select
                    value={edit.stockSource}
                    onChange={(e) =>
                      updateItem({
                        stockSource: e.target.value as 'internal' | 'supplier_virtual' | 'marketplace_stock',
                        marketplaceStockCode:
                          e.target.value === 'marketplace_stock'
                            ? edit.marketplaceStockCode || order.marketplaceSource
                            : edit.marketplaceStockCode,
                      })
                    }
                    className="w-full px-2 py-1 border border-slate-300 rounded bg-white text-xs"
                  >
                    <option value="internal">Stock interne (Dépôt)</option>
                    <option value="supplier_virtual">Stock virtuel fournisseur</option>
                    <option value="marketplace_stock">Stock chez Marketplaces</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-500 mb-1">Statut commande fournisseur</label>
                  <select
                    value={edit.supplierOrderStatus}
                    onChange={(e) => updateItem({ supplierOrderStatus: e.target.value })}
                    className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white text-xs"
                  >
                    <option value="stock_interne_pret">Stock interne prêt</option>
                    <option value="a_transmettre">À transmettre au fournisseur</option>
                    <option value="transmise_fournisseur">Transmise / En attente paiement</option>
                    <option value="payee_fournisseur">Payée chez le fournisseur</option>
                    <option value="expediee">Expédiée par le fournisseur</option>
                    <option value="livree">Livrée</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-500 mb-1">N° Commande fournisseur</label>
                  <input
                    type="text"
                    value={edit.supplierOrderRef}
                    onChange={(e) => updateItem({ supplierOrderRef: e.target.value })}
                    placeholder="Ex : SUN-2026..."
                    className="w-full px-2 py-1.5 border border-slate-300 rounded font-mono bg-white"
                  />
                </div>

                <div>
                  <label className="block text-slate-500 mb-1">Lien & Suivi fournisseur</label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={edit.supplierTrackingNumber}
                      onChange={(e) => updateItem({ supplierTrackingNumber: e.target.value })}
                      placeholder="N° suivi colis"
                      className="w-full px-2 py-1.5 border border-slate-300 rounded font-mono bg-white"
                    />
                    {edit.supplierOrderUrl && isSafeHttpUrl(edit.supplierOrderUrl) && (
                      <a
                        href={edit.supplierOrderUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-1.5 border border-slate-300 rounded bg-white text-blue-700 hover:bg-blue-50 shrink-0"
                        title="Ouvrir chez le fournisseur"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                </div>
              </div>
            </div>
          );
        };

        return (
          <div key={block.key} className="bg-white border-2 border-slate-300 rounded-xl overflow-hidden shadow-xs">
            <div className="px-5 py-3 bg-slate-50 border-b-2 border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Package className="w-4 h-4 text-slate-700" />
                  <span>{block.label}</span>
                </h3>
                <p className="text-xs text-slate-500">
                  Les produits sont automatiquement regroupés et distingués par emplacement de stockage (Entrepôt interne, Fournisseurs dropshipping, puis Marketplaces).
                </p>
              </div>
              {storageSections.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                  {internalItems.length > 0 && (
                    <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-900 border border-emerald-300">
                      Entrepôt : {internalItems.length}
                    </span>
                  )}
                  {dropshipItems.length > 0 && (
                    <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-900 border border-blue-300">
                      Dropshipping : {dropshipItems.length}
                    </span>
                  )}
                  {marketplaceItems.length > 0 && (
                    <span className="px-2 py-0.5 rounded bg-purple-100 text-purple-900 border border-purple-300">
                      Marketplaces : {marketplaceItems.length}
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Sections distinctes par emplacement de stockage (ordre strict 1 -> 2 -> 3) */}
            <div className="p-4 bg-slate-100/70 space-y-5">
              {storageSections.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500 bg-white rounded-lg border border-dashed border-slate-300">
                  Aucun produit enregistré sur cette commande.
                </div>
              ) : (
                storageSections.map((sec) => {
                  const SectionIcon = sec.Icon;
                  const totalUnits = sec.items.reduce((sum, it) => sum + (it.quantity || 1), 0);
                  const sectionItemIds = sec.items.map((it) => it.id);

                  return (
                    <section
                      key={sec.key}
                      className={`${sec.borderCls} rounded-xl overflow-hidden bg-white shadow-xs`}
                    >
                      {/* Bandeau de titre distinctif par emplacement de stockage */}
                      <div className={`${sec.headerBgCls} px-4 py-3 flex flex-wrap items-center justify-between gap-2`}>
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="p-1.5 rounded-lg bg-white/15 shrink-0">
                            <SectionIcon className="w-4 h-4 text-white" />
                          </div>
                          <div className="min-w-0">
                            <h4 className="text-sm font-bold tracking-tight text-white leading-tight">
                              {sec.title}
                            </h4>
                            <p className="text-[11px] text-white/85 leading-snug">
                              {sec.subtitle}
                            </p>
                          </div>
                        </div>
                        <span
                          className={`px-2.5 py-1 rounded-md border text-xs font-bold shrink-0 ${sec.badgeBgCls}`}
                        >
                          {sec.items.length} réf. · {totalUnits} unité{totalUnits > 1 ? 's' : ''}
                        </span>
                      </div>

                      {/* Contenu : Produits empilés à gauche + « Nos commandes chez Fournisseurs » compact à droite (uniquement Entrepôt & Dropshipping) */}
                      {sec.showSupplierOrders ? (
                        <div className="grid grid-cols-1 lg:grid-cols-12">
                          <div className={`lg:col-span-7 xl:col-span-8 divide-y ${sec.dividerCls}`}>
                            {sec.items.map((it) => renderOrderItemRow(it, true))}
                          </div>
                          <div className={`lg:col-span-5 xl:col-span-4 ${sec.rightColBorderCls}`}>
                            <SupplierOrdersSection
                              order={order}
                              suppliers={data.suppliers}
                              currencies={data.currencies}
                              rioNumber={data.company?.rioIossConfig?.rioNumber || ''}
                              title="Nos commandes chez Fournisseurs"
                              canWrite={canWrite}
                              canDelete={canDelete}
                              roleName={data.currentEmployee?.roleName}
                              onRefresh={onRefresh}
                              onToast={onToast}
                              requestDelete={requestDelete}
                              compact
                              sectionItemIds={sectionItemIds}
                              eligibleSectionItemIds={eligibleSupplierItemIds}
                              includeUnmatchedPos={sec.key === firstEligibleSupplierSectionKey}
                              sectionHint={sec.supplierHint}
                              accentTheme={sec.accentTheme}
                            />
                          </div>
                        </div>
                      ) : (
                        <div className={`divide-y ${sec.dividerCls}`}>
                          {sec.items.map((it) => renderOrderItemRow(it, false))}
                        </div>
                      )}
                    </section>
                  );
                })
              )}
            </div>

            <div className="bg-slate-50 border-t border-slate-200 p-4 flex flex-wrap justify-end gap-8 text-xs">
              <div>
                <span className="text-slate-500">Sous-total HT : </span>
                <span className="font-mono font-semibold text-slate-800">{formatEur(order.subtotalHt)}</span>
              </div>
              <div>
                <span className="text-slate-500">Port HT : </span>
                <span className="font-mono font-semibold text-slate-800">{formatEur(order.shippingHt)}</span>
              </div>
              <div>
                <span className="text-slate-500">TVA : </span>
                <span className="font-mono font-semibold text-slate-800">{formatEur(order.taxTotal)}</span>
              </div>
              <div>
                <span className="text-slate-500">Total TTC : </span>
                <span className="font-mono font-bold text-slate-900 text-sm">{formatEur(order.totalTtc)}</span>
              </div>
              <div>
                <span className="text-emerald-700 font-medium">Marge nette HT : </span>
                <span className="font-mono font-bold text-emerald-700 text-sm">{formatEur(order.estimatedMarginHt)}</span>
              </div>
            </div>
          </div>
        );
      }

      case 'parcel_helper':
      case 'shipping_labels': {
        const guide = CARRIER_GUIDES[selectedCarrierGuide] || CARRIER_GUIDES.colissimo;
        return (
          <div key={block.key} className="bg-white border-2 border-teal-400 rounded-xl overflow-hidden shadow-xs">
            <div className="px-5 py-3 bg-teal-50/90 border-b border-teal-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Tag className="w-4 h-4 text-teal-700" />
                <div>
                  <h3 className="text-sm font-bold text-teal-950">{block.label}</h3>
                  <p className="text-xs text-teal-800/80">
                    {internalStockItems.length > 0
                      ? `${internalStockItems.length} article(s) à prélever en stock dépôt · Poids estimé ${estimatedWeightKg.toFixed(2)} kg`
                      : 'Tous les articles sont expédiés en dropshipping fournisseur (étiquetage disponible au besoin).'}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {onOpenShippingHubForOrder && (
                  <button
                    type="button"
                    onClick={() => onOpenShippingHubForOrder(order.id)}
                    className="px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold rounded-md inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    <Truck className="w-3.5 h-3.5" />
                    Affranchir &amp; Étiquette Pro
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowParcelLabelModal(true)}
                  className="px-3.5 py-2 bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold rounded-md inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Générer l’étiquette colis (10×15)
                </button>
              </div>
            </div>
            <div className="p-5 space-y-4">

            {internalStockItems.length > 0 && (
              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded space-y-1.5 text-xs">
                <p className="font-semibold text-emerald-900 flex items-center gap-1.5">
                  <Package className="w-3.5 h-3.5" />
                  Bon de prélèvement dépôt (Picking) :
                </p>
                {internalStockItems.map((it) => {
                  const prod = data.products.find((p) => p.id === it.productId);
                  return (
                    <div key={it.id} className="flex items-center justify-between text-emerald-900">
                      <span>
                        ×{it.quantity} — <strong>{it.productName}</strong> ({it.sku})
                      </span>
                      <span className="font-mono font-semibold bg-white px-2 py-0.5 rounded border border-emerald-200">
                        {prod?.depotLocation || 'Emplacement non défini'}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="space-y-2.5">
              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: 'colissimo', label: 'Colissimo' },
                  { id: 'lettre_suivie', label: 'Lettre Suivie La Poste' },
                  { id: 'chronopost', label: 'Chronopost' },
                  { id: 'mondial_relay', label: 'Mondial Relay' },
                ].map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedCarrierGuide(c.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded border cursor-pointer ${
                      selectedCarrierGuide === c.id
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>

              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded text-xs space-y-2">
                <div className="font-semibold text-slate-900">{guide.title}</div>
                <div className="text-slate-600">
                  <strong>Limites :</strong> {guide.maxWeight} · <strong>Format :</strong> {guide.format}
                </div>
                <ol className="list-decimal list-inside space-y-1 text-slate-700 pt-1">
                  {guide.steps.map((st, idx) => (
                    <li key={idx}>{st}</li>
                  ))}
                </ol>
              </div>
            </div>
            </div>
          </div>
        );
      }

      case 'status_history':
      case 'order_status_history': {
        const activeOrderStatuses = data.orderStatuses.filter((s) => s.isActive !== false);
        const currentSelectedSt = selectedStatusObj || activeOrderStatuses[0];
        return (
          <div key={block.key} className="bg-white border-2 border-blue-400 rounded-xl shadow-xs">
            <div className="px-5 py-3 bg-blue-50/90 border-b border-blue-200 rounded-t-[10px] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-blue-700" />
                <h3 className="text-sm font-bold text-blue-950">{block.label}</h3>
              </div>
            </div>

            <div className="p-5 space-y-4">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
                {/* Liste déroulante colorée façon PrestaShop — large pour afficher le libellé complet */}
                <div className="lg:col-span-7 relative" ref={statusDropdownRef}>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Nouveau statut</label>
                  <button
                    type="button"
                    onClick={() => setStatusDropdownOpen((o) => !o)}
                    className="w-full px-3 py-2 text-xs font-bold rounded-md border-2 border-slate-300 hover:border-blue-500 flex items-center justify-between gap-2 cursor-pointer transition-all shadow-xs"
                    style={{
                      backgroundColor: currentSelectedSt?.color || '#F8FAFC',
                      color: currentSelectedSt?.textColor || '#0F172A',
                    }}
                  >
                    <span className="text-left leading-snug whitespace-normal break-words">
                      {currentSelectedSt?.name || 'Choisir un statut'}
                      {currentSelectedSt?.refundMode && currentSelectedSt.refundMode !== 'none'
                        ? ` [${REFUND_MODE_LABELS[currentSelectedSt.refundMode]}]`
                        : ''}
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 shrink-0 transition-transform ${statusDropdownOpen ? 'rotate-180' : ''}`}
                    />
                  </button>

                  {statusDropdownOpen && (
                    <div className="absolute left-0 right-0 mt-1 z-40 bg-white border-2 border-slate-300 rounded-lg shadow-xl max-h-72 overflow-y-auto p-1.5 space-y-1">
                      {activeOrderStatuses.map((s) => {
                        const isSel = s.id === newStatusId;
                        return (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => {
                              setNewStatusId(s.id);
                              setSendEmail(s.sendEmail);
                              setStatusDropdownOpen(false);
                            }}
                            className={`w-full px-3 py-2 rounded-md text-xs font-bold flex items-center justify-between gap-2 text-left cursor-pointer transition-all ${
                              isSel ? 'ring-2 ring-slate-900 shadow-sm' : 'hover:opacity-90'
                            }`}
                            style={{
                              backgroundColor: s.color || '#F1F5F9',
                              color: s.textColor || '#0F172A',
                            }}
                          >
                            <span className="leading-snug">
                              {s.name}
                              {s.refundMode && s.refundMode !== 'none' ? ` [${REFUND_MODE_LABELS[s.refundMode]}]` : ''}
                            </span>
                            {isSel && <Check className="w-3.5 h-3.5 shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="lg:col-span-5">
                  <label className="block text-xs font-bold text-slate-700 mb-1">Commentaire interne / suivi</label>
                  <input
                    type="text"
                    value={statusComment}
                    onChange={(e) => setStatusComment(e.target.value)}
                    placeholder="Ex : Colis remis au transporteur Colissimo"
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                  />
                </div>
              </div>

            {/* Champs contextuels de remboursement liés au statut sélectionné */}
            {selectedRefundMode !== 'none' && (
              <div className="p-4 bg-indigo-50/70 border border-indigo-200 rounded-lg space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-bold text-indigo-950">
                    <RotateCcw className="w-4 h-4 text-indigo-700" />
                    <span>Détails du remboursement — {REFUND_MODE_LABELS[selectedRefundMode]}</span>
                  </div>
                  <span className="px-2 py-0.5 text-[10px] font-semibold bg-white border border-indigo-200 text-indigo-800 rounded">
                    Déclenché par ce statut
                  </span>
                </div>

                {selectedRefundMode === 'virement_rib' && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Contact bénéficiaire</label>
                      <select
                        value={refundCustomerId}
                        onChange={(e) => handleRefundCustomerChange(Number(e.target.value))}
                        className="w-full px-2.5 py-1.5 text-xs border border-indigo-200 rounded-md bg-white"
                      >
                        {data.customers.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.firstName} {c.lastName} ({c.email}) — {(c.bankRibs || []).length} RIB
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="font-semibold text-slate-700">RIB bancaire à créditer</label>
                        {orderCustomerFull && canWrite && (
                          <button
                            type="button"
                            onClick={() => {
                              setCustomerModalTab('ribs');
                              setCustomerModalOpen(true);
                            }}
                            className="text-[11px] font-semibold text-indigo-700 hover:underline cursor-pointer"
                          >
                            + Ajouter / gérer les RIB
                          </button>
                        )}
                      </div>
                      {selectedRefundRibs.length === 0 ? (
                        <div className="p-2 bg-amber-50 border border-amber-200 rounded text-[11px] text-amber-900">
                          Aucun RIB enregistré pour ce contact. Cliquez sur « + Ajouter / gérer les RIB » ci-dessus.
                        </div>
                      ) : (
                        <select
                          value={refundRibId}
                          onChange={(e) => setRefundRibId(e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs border border-indigo-200 rounded-md bg-white"
                        >
                          {selectedRefundRibs.map((rib) => (
                            <option key={rib.id} value={rib.id}>
                              {rib.label} — {rib.iban} {rib.isDefault ? '(Par défaut)' : ''}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                    {(() => {
                      const chosen = selectedRefundRibs.find((r) => r.id === refundRibId);
                      if (!chosen) return null;
                      return (
                        <div className="md:col-span-2 p-2.5 bg-white border border-indigo-200 rounded text-[11px] flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <span className="font-semibold text-slate-900">{chosen.label}</span> · Titulaire : {chosen.accountHolder}
                            {chosen.bankName ? ` (${chosen.bankName})` : ''}
                          </div>
                          <div className="font-mono text-indigo-900">
                            IBAN : {chosen.iban}{chosen.bic ? ` · BIC : ${chosen.bic}` : ''}
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                )}

                {selectedRefundMode === 'cheque' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Banque émettrice *</label>
                      <input
                        type="text"
                        value={refundChequeBank}
                        onChange={(e) => setRefundChequeBank(e.target.value)}
                        placeholder="Ex : Crédit Agricole"
                        className="w-full px-2.5 py-1.5 text-xs border border-indigo-200 rounded-md bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Numéro de chèque *</label>
                      <input
                        type="text"
                        value={refundChequeNumber}
                        onChange={(e) => setRefundChequeNumber(e.target.value)}
                        placeholder="Ex : 0004829"
                        className="w-full px-2.5 py-1.5 text-xs font-mono border border-indigo-200 rounded-md bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Date d’émission</label>
                      <input
                        type="date"
                        value={refundChequeDate}
                        onChange={(e) => setRefundChequeDate(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs border border-indigo-200 rounded-md bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Ordre / Bénéficiaire</label>
                      <input
                        type="text"
                        value={refundChequePayee}
                        onChange={(e) => setRefundChequePayee(e.target.value)}
                        placeholder="Nom du bénéficiaire"
                        className="w-full px-2.5 py-1.5 text-xs border border-indigo-200 rounded-md bg-white"
                      />
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Montant remboursé (€ TTC)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      value={refundAmount}
                      onChange={(e) => setRefundAmount(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs font-mono border border-indigo-200 rounded-md bg-white"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      {selectedRefundMode === 'virement_rib'
                        ? 'Référence virement'
                        : selectedRefundMode === 'cheque'
                          ? 'Référence interne'
                          : 'N° Transaction / Réf remboursement'}
                    </label>
                    {selectedRefundMode === 'virement_rib' || selectedRefundMode === 'cheque' ? (
                      <input
                        type="text"
                        value={refundReference}
                        onChange={(e) => setRefundReference(e.target.value)}
                        placeholder="Ex : REMB-2026-001"
                        className="w-full px-2.5 py-1.5 text-xs font-mono border border-indigo-200 rounded-md bg-white"
                      />
                    ) : (
                      <input
                        type="text"
                        value={refundTransactionRef}
                        onChange={(e) => setRefundTransactionRef(e.target.value)}
                        placeholder="Ex : TXN-REFUND-..."
                        className="w-full px-2.5 py-1.5 text-xs font-mono border border-indigo-200 rounded-md bg-white"
                      />
                    )}
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Motif / Note de remboursement</label>
                    <input
                      type="text"
                      value={refundNotes}
                      onChange={(e) => setRefundNotes(e.target.value)}
                      placeholder="Ex : Retour produit conforme..."
                      className="w-full px-2.5 py-1.5 text-xs border border-indigo-200 rounded-md bg-white"
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs text-indigo-950 cursor-pointer pt-0.5">
                  <input
                    type="checkbox"
                    checked={refundCreateCreditSlip}
                    onChange={(e) => setRefundCreateCreditSlip(e.target.checked)}
                  />
                  <span>Générer automatiquement un document Avoir (PDF) associé à cette commande</span>
                </label>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={sendEmail}
                  onChange={(e) => setSendEmail(e.target.checked)}
                />
                <span>
                  Envoyer l’email automatique au client
                  {selectedStatusObj?.pdfTemplateType && selectedStatusObj.pdfTemplateType !== 'none'
                    ? ` (avec pièce jointe PDF : ${selectedStatusObj.pdfTemplateType})`
                    : ''}
                </span>
              </label>
              <button
                type="button"
                onClick={handleStatusChange}
                disabled={busy || !canWrite}
                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-md flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>
                  {selectedRefundMode !== 'none' ? 'Appliquer le statut & Enregistrer le remboursement' : 'Mettre à jour le statut'}
                </span>
              </button>
            </div>

            {/* Historique des statuts — Volet déroulant compact */}
            <div className="border-t border-slate-200 pt-3">
              <button
                type="button"
                onClick={() => setStatusHistoryOpen((o) => !o)}
                className="w-full flex items-center justify-between gap-2 px-3 py-2 bg-slate-50 hover:bg-blue-50/60 border border-slate-300 rounded-lg text-xs font-bold text-slate-800 cursor-pointer transition-colors"
              >
                <span className="inline-flex items-center gap-2">
                  {statusHistoryOpen ? (
                    <ChevronDown className="w-4 h-4 text-blue-700 shrink-0" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-blue-700 shrink-0" />
                  )}
                  <History className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                  <span>Historique des statuts</span>
                  <span className="px-1.5 py-0.5 text-[10px] font-mono rounded bg-blue-100 text-blue-900 border border-blue-200">
                    {order.history.length}
                  </span>
                </span>
                <span className="text-[11px] font-semibold text-blue-700">
                  {statusHistoryOpen ? 'Masquer' : 'Afficher l’historique'}
                </span>
              </button>

              {statusHistoryOpen && (
                <div className="mt-2 divide-y divide-slate-100 text-xs bg-slate-50/50 border border-slate-200 rounded-lg px-3">
                  {order.history.map((h) => {
                    const matchedSt = data.orderStatuses.find((st) => st.name === h.statusName);
                    return (
                      <div key={h.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className="px-2 py-0.5 rounded font-bold text-[11px]"
                            style={{
                              backgroundColor: matchedSt?.color || '#E2E8F0',
                              color: matchedSt?.textColor || '#0F172A',
                            }}
                          >
                            {h.statusName}
                          </span>
                          {h.comment && <span className="text-slate-600">· {h.comment}</span>}
                        </div>
                        <div className="flex items-center gap-3 text-slate-500 font-mono text-[11px]">
                          {h.emailSent && (
                            <span className="inline-flex items-center gap-1 text-blue-700 font-sans font-semibold">
                              <Mail className="w-3 h-3" /> Email envoyé
                            </span>
                          )}
                          {h.pdfAttached !== 'none' && (
                            <span className="font-sans text-slate-600">PDF: {h.pdfAttached}</span>
                          )}
                          <span>{new Date(h.createdAt).toLocaleString('fr-FR')}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
            </div>
          </div>
        );
      }

      case 'payment_info': {
        const pd: OrderPaymentDetails = order.paymentDetails || {};
        const payMeta = getPaymentStatusMeta(order.paymentStatus);
        const score = order.paymentRiskScore ?? pd.riskScore ?? null;
        const riskMeta = getRiskMeta(score);
        const riskPct = score !== null ? Math.max(0, Math.min(100, score)) : 0;

        return (
          <div key={block.key} className="bg-white border-2 border-emerald-400 rounded-xl overflow-hidden shadow-xs">
            <div className="px-5 py-3 bg-emerald-50/80 border-b border-emerald-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-emerald-700" />
                <h3 className="text-sm font-bold text-emerald-950">{block.label}</h3>
              </div>
              <span className={`px-2 py-0.5 text-[11px] font-bold rounded border ${payMeta.cls}`}>
                {payMeta.label}
              </span>
            </div>
            <div className="p-5 space-y-4">

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs bg-slate-50 border border-slate-200 rounded-md p-3">
              <div>
                <div className="text-[11px] text-slate-500">Mode de paiement</div>
                <div className="font-semibold text-slate-900">
                  {order.paymentMethodName || pd.methodName || 'Non renseigné'}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Référence transaction</div>
                <div className="font-mono font-semibold text-slate-800 break-all">
                  {order.paymentTransactionId || pd.transactionId || '—'}
                </div>
              </div>
              {pd.installments && pd.installments > 1 && (
                <div>
                  <div className="text-[11px] text-slate-500">Échéancier</div>
                  <div className="font-semibold text-blue-800">
                    Paiement en {pd.installments}× ({formatEur(order.totalTtc / pd.installments)} / échéance)
                  </div>
                </div>
              )}
              {pd.paidAt && (
                <div>
                  <div className="text-[11px] text-slate-500">Confirmé le</div>
                  <div className="font-mono text-slate-700">
                    {new Date(pd.paidAt).toLocaleString('fr-FR')}
                  </div>
                </div>
              )}
            </div>

            {pd.customerInfoText && (
              <div className="p-2.5 bg-blue-50/70 border border-blue-200 rounded text-xs text-blue-950 flex items-start gap-2">
                <Info className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold text-[11px] uppercase tracking-wide text-blue-800">
                    Message affiché au client
                  </div>
                  <p className="mt-0.5 whitespace-pre-line">{pd.customerInfoText}</p>
                </div>
              </div>
            )}

            {/* Internal IP, Geolocation & Anti-Fraud Risk Section */}
            <div className="border-t border-slate-200 pt-3 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                  <Globe className="w-3.5 h-3.5 text-slate-500" />
                  Données réseau & géolocalisation (usage interne)
                </span>
                {pd.isProxyOrVpn ? (
                  <span className="px-2 py-0.5 text-[10px] font-bold rounded bg-red-100 text-red-700">
                    VPN / Proxy détecté
                  </span>
                ) : (
                  <span className="px-2 py-0.5 text-[10px] font-semibold rounded bg-emerald-50 text-emerald-700">
                    Connexion standard
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="p-2 bg-slate-50 rounded border border-slate-100">
                  <div className="text-[10px] text-slate-500">Adresse IP réelle</div>
                  <div className="font-mono font-semibold text-slate-900">{pd.ipAddress || 'Non capturée'}</div>
                </div>
                <div className="p-2 bg-slate-50 rounded border border-slate-100">
                  <div className="text-[10px] text-slate-500">Pays détecté</div>
                  <div className="font-semibold text-slate-900">
                    {pd.countryName ? `${pd.countryName}${pd.countryCode ? ` (${pd.countryCode})` : ''}` : '—'}
                  </div>
                </div>
                <div className="p-2 bg-slate-50 rounded border border-slate-100">
                  <div className="text-[10px] text-slate-500">Zone / Région</div>
                  <div className="font-medium text-slate-800">{pd.region || '—'}</div>
                </div>
                <div className="p-2 bg-slate-50 rounded border border-slate-100">
                  <div className="text-[10px] text-slate-500">Ville & Code postal</div>
                  <div className="font-medium text-slate-800">
                    {pd.city ? `${pd.city}${pd.postalCode ? ` (${pd.postalCode})` : ''}` : '—'}
                  </div>
                </div>
                {pd.isp && pd.isp !== '-' && (
                  <div className="col-span-2 p-2 bg-slate-50 rounded border border-slate-100">
                    <div className="text-[10px] text-slate-500">Opérateur / FAI</div>
                    <div className="font-medium text-slate-800">{pd.isp}</div>
                  </div>
                )}
              </div>

              {/* Risk Score Gauge */}
              <div className="p-3 rounded-md border border-slate-200 bg-slate-50/70 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-800 flex items-center gap-1.5">
                    {score !== null && score >= 60 ? (
                      <ShieldAlert className="w-4 h-4 text-red-600" />
                    ) : (
                      <ShieldCheck className="w-4 h-4 text-emerald-600" />
                    )}
                    Score de risque fraude
                  </span>
                  <span className={`px-2 py-0.5 text-[11px] font-bold rounded border ${riskMeta.cls}`}>
                    {riskMeta.label}
                  </span>
                </div>
                <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all ${riskMeta.barCls}`}
                    style={{ width: `${riskPct}%` }}
                  />
                </div>
                {Array.isArray(pd.riskFactors) && pd.riskFactors.length > 0 && (
                  <ul className="text-[11px] text-slate-600 space-y-1 pt-1 list-disc list-inside">
                    {pd.riskFactors.map((factor, idx) => (
                      <li key={idx}>{typeof factor === 'string' ? factor : factor.label}</li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            {/* Récapitulatif du remboursement enregistré (piloté via les statuts de commande) */}
            <div className="border-t border-slate-200 pt-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                  <Landmark className="w-3.5 h-3.5 text-indigo-600" />
                  Remboursement enregistré
                </span>
                {order.refundDetails?.refundMode && (
                  <span className="px-2 py-0.5 text-[10px] font-semibold bg-indigo-50 text-indigo-800 border border-indigo-200 rounded">
                    {REFUND_MODE_LABELS[order.refundDetails.refundMode] || order.refundDetails.refundMode}
                  </span>
                )}
              </div>

              {order.refundDetails ? (
                <div className="p-3 rounded-md border border-indigo-200 bg-indigo-50/70 text-xs space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-indigo-950">
                      Montant remboursé : {formatEur(order.refundDetails.amount)}
                    </span>
                    {(order.refundDetails.reference || order.refundDetails.transactionRef || order.refundDetails.chequeNumber) && (
                      <span className="font-mono text-[10px] px-2 py-0.5 bg-white border border-indigo-200 rounded text-indigo-800">
                        {order.refundDetails.chequeNumber
                          ? `Chèque n° ${order.refundDetails.chequeNumber}`
                          : order.refundDetails.transactionRef || order.refundDetails.reference}
                      </span>
                    )}
                  </div>
                  {(order.refundDetails.refundMode === 'virement_rib' || order.refundDetails.iban) && (
                    <>
                      <div className="text-indigo-900">
                        <span className="font-semibold">{order.refundDetails.ribLabel || 'Virement RIB'}</span>
                        {order.refundDetails.accountHolder ? ` — ${order.refundDetails.accountHolder}` : ''}
                        {order.refundDetails.bankName ? ` (${order.refundDetails.bankName})` : ''}
                      </div>
                      {order.refundDetails.iban && (
                        <div className="font-mono text-[11px] text-indigo-800 break-all">
                          IBAN : {order.refundDetails.iban}
                          {order.refundDetails.bic ? ` · BIC : ${order.refundDetails.bic}` : ''}
                        </div>
                      )}
                    </>
                  )}
                  {order.refundDetails.refundMode === 'cheque' && (
                    <div className="text-indigo-900 space-y-0.5">
                      <div>
                        Banque : <strong>{order.refundDetails.chequeBank || '—'}</strong> · N° chèque :{' '}
                        <strong className="font-mono">{order.refundDetails.chequeNumber || '—'}</strong>
                      </div>
                      {(order.refundDetails.chequePayee || order.refundDetails.chequeDate) && (
                        <div>
                          {order.refundDetails.chequePayee ? `Ordre : ${order.refundDetails.chequePayee}` : ''}
                          {order.refundDetails.chequeDate ? ` · Émis le ${formatDateFr(order.refundDetails.chequeDate)}` : ''}
                        </div>
                      )}
                    </div>
                  )}
                  <div className="text-[10px] text-indigo-700 flex flex-wrap gap-2 pt-0.5">
                    <span>Le {formatDateTimeFr(order.refundDetails.refundedAt)}</span>
                    {order.refundDetails.refundedBy && <span>· Par {order.refundDetails.refundedBy}</span>}
                    {order.refundDetails.notes && <span>· {order.refundDetails.notes}</span>}
                  </div>
                </div>
              ) : (
                <p className="text-[11px] text-slate-500">
                  Aucun remboursement enregistré. Pour effectuer un remboursement (RIB, chèque, CB, PayPal, avoir…), choisissez un statut de remboursement dans le bloc <strong>Statut de la commande</strong>.
                </p>
              )}
            </div>
            </div>
          </div>
        );
      }

      case 'customer_info': {
        const customerRecord = orderCustomerFull;
        const customerSource = customerRecord?.marketplaceSource || order.marketplaceSource;
        const pickClean = (primary?: string | null, fallback?: string | null) => {
          const p = String(primary || '').trim();
          if (p && !p.includes('@')) return p;
          const f = String(fallback || '').trim();
          return f && !f.includes('@') ? f : '';
        };
        const headerFirst = pickClean(customerRecord?.firstName, order.shippingAddress?.firstName);
        const headerLast = pickClean(customerRecord?.lastName, order.shippingAddress?.lastName);
        const headerPhone = pickClean(customerRecord?.phone, order.shippingAddress?.phone);
        const shipFirst = pickClean(order.shippingAddress?.firstName, customerRecord?.firstName);
        const shipLast = pickClean(order.shippingAddress?.lastName, customerRecord?.lastName);
        const shipPhone = pickClean(order.shippingAddress?.phone, customerRecord?.phone);
        const shipCompany = order.shippingAddress?.company || customerRecord?.company || '';

        const rawOrderBilling = order.billingAddress;
        const rawCustBilling = customerRecord?.hasSeparateBillingAddress ? customerRecord.billingAddress : null;
        const billingStreet = rawOrderBilling?.address1 || rawCustBilling?.address || '';
        const billingAddr = rawOrderBilling?.address1
          ? {
              firstName: pickClean(rawOrderBilling.firstName, shipFirst),
              lastName: pickClean(rawOrderBilling.lastName, shipLast),
              company: rawOrderBilling.company,
              phone: pickClean(rawOrderBilling.phone, shipPhone),
              street: rawOrderBilling.address1,
              postalCode: rawOrderBilling.postalCode,
              city: rawOrderBilling.city,
              countryIso: rawOrderBilling.countryIso,
            }
          : rawCustBilling
            ? {
                firstName: pickClean(rawCustBilling.firstName, shipFirst),
                lastName: pickClean(rawCustBilling.lastName, shipLast),
                company: rawCustBilling.company,
                phone: pickClean(rawCustBilling.phone, shipPhone),
                street: rawCustBilling.address,
                postalCode: rawCustBilling.postalCode,
                city: rawCustBilling.city,
                countryIso: rawCustBilling.countryIso,
              }
            : null;
        const isDistinctBilling = Boolean(
          billingAddr &&
            billingStreet &&
            (billingAddr.street !== order.shippingAddress?.address1 ||
              billingAddr.city !== order.shippingAddress?.city ||
              billingAddr.postalCode !== order.shippingAddress?.postalCode ||
              billingAddr.lastName !== shipLast ||
              (billingAddr.company || '') !== (shipCompany || ''))
        );
        const ribCount = customerRecord?.bankRibs?.length || 0;

        const shippingEmail = order.customer?.email || customerRecord?.email || '';
        const renderCopyBtn = (key: string, label: string, val?: string | null) =>
          val ? (
            <button
              type="button"
              onClick={() => handleCopyField(key, label, val)}
              className="p-1 text-slate-400 hover:text-blue-700 hover:bg-blue-50 rounded transition cursor-pointer shrink-0"
              title={`Copier ${label.toLowerCase()}`}
              aria-label={`Copier ${label.toLowerCase()}`}
            >
              {copiedField === key ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
            </button>
          ) : null;

        return (
          <div key={block.key} className="bg-white border-2 border-violet-400 rounded-xl overflow-hidden shadow-xs">
            <div className="px-5 py-3 bg-violet-50/90 border-b border-violet-200 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-violet-950 flex items-center gap-2">
                <MapPin className="w-4 h-4 text-violet-700" />
                <span>{block.label}</span>
              </h3>
              <div className="flex items-center gap-1.5">
                {customerRecord && canWrite && (
                  <button
                    type="button"
                    onClick={() => {
                      setCustomerModalTab('identity');
                      setCustomerModalOpen(true);
                    }}
                    className="px-2.5 py-1 text-[11px] font-bold rounded bg-violet-700 hover:bg-violet-800 text-white inline-flex items-center gap-1 cursor-pointer shadow-xs"
                  >
                    <Edit3 className="w-3 h-3" />
                    <span>Éditer la fiche client</span>
                  </button>
                )}
              </div>
            </div>
            <div className="p-5 space-y-3.5">

            <div className="text-xs space-y-1 text-slate-600">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-semibold text-slate-900 text-sm">
                  {`${headerFirst} ${headerLast}`.trim() || '—'}
                </div>
                <span className="px-2 py-0.5 text-[10px] font-semibold rounded bg-blue-50 text-blue-800 border border-blue-200">
                  Source client : {MARKETPLACE_LABELS[customerSource] || customerSource}
                </span>
              </div>
              {customerRecord?.company && (
                <div className="text-slate-700 font-medium flex items-center gap-1">
                  <Building2 className="w-3.5 h-3.5 text-slate-400" />
                  <span>{customerRecord.company}</span>
                </div>
              )}
              {headerPhone && <div>Tél : {headerPhone}</div>}
              <div className="flex flex-wrap gap-1.5 pt-1">
                <span className="px-2 py-0.5 text-[10px] rounded bg-slate-100 text-slate-700 border border-slate-200">
                  Canal commande : {MARKETPLACE_LABELS[order.marketplaceSource] || order.marketplaceSource}
                </span>
                <span className="px-2 py-0.5 text-[10px] rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                  {ribCount} RIB enregistré{ribCount > 1 ? 's' : ''}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2.5 pt-2 border-t border-slate-100 text-xs">
              <div className="p-3 bg-slate-50 rounded border border-slate-200/80 space-y-1.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1 pb-0.5 border-b border-slate-200/70">
                  <MapPin className="w-3 h-3 text-blue-600" />
                  Adresse de livraison (copie rapide en 1 clic)
                </div>

                {shippingEmail && (
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 truncate">
                      <span className="text-slate-400">Email : </span>
                      <span className="font-mono text-slate-800">{shippingEmail}</span>
                    </div>
                    {renderCopyBtn('ship_email', 'Email', shippingEmail)}
                  </div>
                )}

                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 truncate">
                    <span className="text-slate-400">Prénom : </span>
                    <span className="font-semibold text-slate-900">{shipFirst || '—'}</span>
                  </div>
                  {renderCopyBtn('ship_firstname', 'Prénom', shipFirst)}
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 truncate">
                    <span className="text-slate-400">Nom : </span>
                    <span className="font-semibold text-slate-900">{shipLast || '—'}</span>
                  </div>
                  {renderCopyBtn('ship_lastname', 'Nom', shipLast)}
                </div>

                {shipCompany && (
                  <div className="text-slate-700">
                    <span className="text-slate-400">Société : </span>
                    <span>{shipCompany}</span>
                  </div>
                )}

                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="text-slate-400">Adresse : </span>
                    <span className="text-slate-800">{order.shippingAddress?.address1 || '—'}</span>
                  </div>
                  {renderCopyBtn('ship_address', 'Adresse', order.shippingAddress?.address1)}
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 truncate">
                    <span className="text-slate-400">Code postal : </span>
                    <span className="font-mono font-semibold text-slate-800">{order.shippingAddress?.postalCode || '—'}</span>
                  </div>
                  {renderCopyBtn('ship_zip', 'Code postal', order.shippingAddress?.postalCode)}
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 truncate">
                    <span className="text-slate-400">Ville : </span>
                    <span className="font-semibold text-slate-800">
                      {order.shippingAddress?.city || '—'}
                      {order.shippingAddress?.countryIso ? ` (${order.shippingAddress.countryIso})` : ''}
                    </span>
                  </div>
                  {renderCopyBtn('ship_city', 'Ville', order.shippingAddress?.city)}
                </div>

                {shipPhone && (
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <div className="min-w-0 truncate inline-flex items-center gap-1">
                      <Phone className="w-3 h-3 text-slate-400 shrink-0" />
                      <span className="text-slate-400">Tél : </span>
                      <span className="font-mono font-semibold text-slate-800">{shipPhone}</span>
                    </div>
                    {renderCopyBtn('ship_phone', 'Téléphone', shipPhone)}
                  </div>
                )}
              </div>

              <div className="p-2.5 bg-slate-50 rounded border border-slate-200/80 space-y-0.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
                    <FileText className="w-3 h-3 text-indigo-600" />
                    Adresse de facturation
                  </span>
                  {!isDistinctBilling && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-200/70 text-slate-600">
                      Identique à la livraison
                    </span>
                  )}
                </div>
                {isDistinctBilling && billingAddr ? (
                  <>
                    <div className="font-semibold text-slate-900">
                      {billingAddr.firstName} {billingAddr.lastName}
                      {billingAddr.company ? ` · ${billingAddr.company}` : ''}
                    </div>
                    <div className="text-slate-700">{billingAddr.street}</div>
                    <div className="text-slate-700">
                      {billingAddr.postalCode} {billingAddr.city} ({billingAddr.countryIso})
                    </div>
                    {billingAddr.phone && <div className="text-slate-500">Tél : {billingAddr.phone}</div>}
                  </>
                ) : (
                  <div className="text-slate-600 text-[11px]">
                    {order.shippingAddress?.address1}, {order.shippingAddress?.postalCode} {order.shippingAddress?.city} ({order.shippingAddress?.countryIso})
                  </div>
                )}
              </div>
            </div>
            </div>
          </div>
        );
      }

      case 'shipping_tracking':
        return (
          <div key={block.key} className="bg-white border-2 border-sky-400 rounded-xl overflow-hidden shadow-xs">
            <div className="px-5 py-3 bg-sky-50/90 border-b border-sky-200 flex items-center gap-2">
              <Truck className="w-4 h-4 text-sky-700" />
              <h3 className="text-sm font-bold text-sky-950">{block.label}</h3>
            </div>
            <div className="p-5 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Transporteur assigné</label>
                <select
                  value={carrierId ?? ''}
                  onChange={(e) => setCarrierId(e.target.value ? Number(e.target.value) : null)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                >
                  <option value="">Sélectionner un transporteur</option>
                  {data.carriers.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Numéro de suivi client</label>
                <input
                  type="text"
                  value={trackingNumber}
                  onChange={(e) => setTrackingNumber(e.target.value)}
                  placeholder="Ex : 6A48921044512"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono"
                />
              </div>
              {order.trackingUrl && (
                <a
                  href={order.trackingUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-700 hover:underline"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Suivre le colis chez le transporteur</span>
                </a>
              )}
            </div>
          </div>
        );

      case 'documents_list':
      case 'order_documents':
        // Les documents PDF générés sont affichés directement dans la barre d'actions en haut à droite
        return null;

      case 'supplier_orders':
        // Désormais intégré directement en version compacte à droite des sections
        // « Produits en stock dans notre entrepôt » et « Produits disponibles chez Fournisseurs de dropshipping »
        return null;

      default:
        return null;
    }
  };

  const topBlocks = getBlocksForZone('top');
  const leftBlocks = getBlocksForZone('left');
  const rightBlocks = getBlocksForZone('right');
  const bottomBlocks = getBlocksForZone('bottom');

  const generatedDocs = order.documents || [];
  const generatedDocTypes = new Set(generatedDocs.map((d) => d.type));
  const ungeneratedAllowedTypes: Array<{
    type: 'purchase_order' | 'invoice' | 'delivery_slip' | 'credit_slip';
    label: string;
  }> = [];
  if (order.status?.allowPurchaseOrderPdf && !generatedDocTypes.has('purchase_order')) {
    ungeneratedAllowedTypes.push({ type: 'purchase_order', label: 'Aperçu Bon de commande' });
  }
  if (order.status?.allowInvoicePdf !== false && !generatedDocTypes.has('invoice')) {
    ungeneratedAllowedTypes.push({ type: 'invoice', label: 'Aperçu Facture PDF' });
  }
  if (order.status?.allowDeliveryPdf !== false && !generatedDocTypes.has('delivery_slip')) {
    ungeneratedAllowedTypes.push({ type: 'delivery_slip', label: 'Aperçu Bon de livraison' });
  }
  if (order.status?.allowCreditSlipPdf && !generatedDocTypes.has('credit_slip')) {
    ungeneratedAllowedTypes.push({ type: 'credit_slip', label: 'Aperçu Avoir PDF' });
  }

  return (
    <div className="space-y-4">
      {/* En-tête commande — bordure franche + documents PDF générés directement dans la barre haute */}
      <div className="bg-white border-2 border-slate-300 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 shadow-xs">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="p-2 border-2 border-slate-300 rounded-lg text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-lg font-extrabold text-slate-950 font-mono">{order.reference}</h2>
              <span
                className="px-2.5 py-0.5 rounded-md text-xs font-bold border border-black/10"
                style={{
                  backgroundColor: order.status?.color || '#E2E8F0',
                  color: order.status?.textColor || '#1E293B',
                }}
              >
                {order.status?.name}
              </span>
            </div>
            <p className="text-xs text-slate-500">
              Canal : {MARKETPLACE_LABELS[order.marketplaceSource] || order.marketplaceSource}
              {order.marketplaceOrderId ? ` · Réf externe ${order.marketplaceOrderId}` : ''} · Créée le{' '}
              {new Date(order.createdAt).toLocaleString('fr-FR')}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!canWrite}
            onClick={() => {
              const firstDoc = generatedDocs[0] || null;
              setObsSelectedDocId(firstDoc ? firstDoc.id : null);
              setObsDraftText(firstDoc ? firstDoc.notes || '' : '');
              setShowPdfObsModal(true);
            }}
            className="px-3 py-1.5 border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            title="Ajouter ou modifier une observation en bas d'un document PDF déjà généré"
          >
            <MessageSquareText className="w-3.5 h-3.5" />
            <span>Observations PDF</span>
            {generatedDocs.some((d) => Boolean(d.notes?.trim())) && (
              <span className="px-1.5 py-0.5 text-[9px] font-bold rounded bg-amber-200 text-amber-950">
                observations
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Notices / Modes d'emploi PDF en pièce jointe email — Volet déroulant compact (1 ligne) */}
      {(() => {
        const orderedProductIds = new Set(order.items.map((it) => it.productId).filter(Boolean));
        const activeManuals = (data.productManuals || []).filter(
          (m) => m.isActive && m.status !== 'en_preparation'
        );
        const linkedManuals = activeManuals.filter(
          (m) => m.productId !== null && orderedProductIds.has(m.productId)
        );
        if (activeManuals.length === 0) return null;
        const isMarketplace = order.marketplaceSource && order.marketplaceSource !== 'boutique_directe';
        const displayManuals = linkedManuals.length > 0 ? linkedManuals : activeManuals.slice(0, 3);
        return (
          <div className="bg-indigo-50/80 border-2 border-indigo-300 rounded-xl overflow-hidden shadow-xs">
            <button
              type="button"
              onClick={() => setManualsBannerOpen((o) => !o)}
              className="w-full px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs hover:bg-indigo-100/70 cursor-pointer transition-colors"
            >
              <div className="flex items-center gap-2 min-w-0">
                {manualsBannerOpen ? (
                  <ChevronDown className="w-4 h-4 text-indigo-700 shrink-0" />
                ) : (
                  <ChevronRight className="w-4 h-4 text-indigo-700 shrink-0" />
                )}
                <BookOpen className="w-3.5 h-3.5 text-indigo-700 shrink-0" />
                <span className="font-bold text-indigo-950 truncate">
                  Mode d’emploi PDF (Pièce jointe email — {isMarketplace ? `Client Marketplace ${MARKETPLACE_LABELS[order.marketplaceSource] || order.marketplaceSource}` : 'Client Boutique'})
                </span>
                <span className="px-2 py-0.5 text-[10px] font-bold rounded bg-white text-indigo-800 border border-indigo-200 shrink-0">
                  {linkedManuals.length > 0
                    ? `${linkedManuals.length} liée(s)`
                    : `${activeManuals.length} disponible(s)`}
                </span>
              </div>
              <span className="text-[11px] font-bold text-indigo-700 shrink-0">
                {manualsBannerOpen ? 'Replier' : 'Ouvrir & envoyer'}
              </span>
            </button>

            {manualsBannerOpen && (
              <div className="px-4 py-3 bg-white/90 border-t border-indigo-200 flex flex-wrap items-center justify-between gap-3">
                <div className="text-[11px] text-indigo-900">
                  {linkedManuals.length > 0
                    ? `${linkedManuals.length} notice(s) liée(s) aux produits commandés : ${linkedManuals.map((m) => m.title).join(', ')}`
                    : `${activeManuals.length} notice(s) active(s) disponible(s) dans le catalogue — prête(s) à envoyer en pièce jointe PDF.`}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {displayManuals.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      disabled={!canWrite}
                      onClick={() => {
                        const ts = formatOrderNoteTs();
                        const channelLabel = isMarketplace
                          ? `email relais ${MARKETPLACE_LABELS[order.marketplaceSource] || order.marketplaceSource}`
                          : `email ${order.customer?.email || 'client boutique'}`;
                        const line = `- ${ts} : Notice PDF « ${m.title} » envoyée en pièce jointe (${channelLabel}).`;
                        setInternalNote((prev) => prependPrivateNoteEntry(prev, line));
                        onToast(`Mode d’emploi PDF « ${m.title} » envoyé en pièce jointe par ${channelLabel}.`);
                      }}
                      className="px-3 py-1.5 bg-indigo-700 hover:bg-indigo-800 text-white text-[11px] font-bold rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shadow-xs"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>Envoyer PDF « {m.title.slice(0, 26)} »</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {/* Rendu dynamique fidèle à la Grille Glisser-Déposer (Paramétrage → Mise en page Commandes) */}
      {(() => {
        const gridCfg = data.company?.adminUiConfig?.orderGridConfig;
        const hasGridCoords = layoutBlocks.some(
          (b) => typeof b.row === 'number' && typeof b.col === 'number'
        );
        if (gridCfg?.useGridLayout || hasGridCoords) {
          const cols = Math.max(1, Math.min(6, gridCfg?.cols || 3));
          const targetRows = Math.max(
            gridCfg?.rows || 5,
            ...layoutBlocks.map((b) => b.row || 1)
          );
          const normalized = normalizeGridBlocks(layoutBlocks, cols, targetRows);
          const visibleGridBlocks = normalized.filter((b) => b.visible);
          const maxRow = Math.max(
            targetRows,
            ...visibleGridBlocks.map((b) => b.row || 1)
          );
          const rows = Array.from({ length: maxRow }, (_, i) => i + 1);

          return (
            <div className="space-y-5">
              {rows.map((r) => {
                const rowBlocks = visibleGridBlocks
                  .filter((b) => (b.row || 1) === r)
                  .sort((a, b) => (a.col || 1) - (b.col || 1));
                if (rowBlocks.length === 0) return null;

                // Grouper par colonne de départ afin d'empiler proprement si plusieurs blocs partagent la même case
                const byCol = new Map<number, OrderLayoutBlock[]>();
                for (const b of rowBlocks) {
                  const colStart = Math.max(1, Math.min(cols, b.col || 1));
                  const arr = byCol.get(colStart) || [];
                  arr.push(b);
                  byCol.set(colStart, arr);
                }

                return (
                  <div
                    key={`order-grid-row-${r}`}
                    className="grid gap-5"
                    style={{
                      gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
                    }}
                  >
                    {Array.from(byCol.entries())
                      .sort((a, b) => a[0] - b[0])
                      .map(([colStart, colBlocks]) => {
                        const maxSpan = Math.max(
                          ...colBlocks.map((b) =>
                            Math.min(b.colSpan || 1, Math.max(1, cols - colStart + 1))
                          )
                        );
                        return (
                          <div
                            key={`order-grid-cell-${r}-${colStart}`}
                            className="space-y-5 min-w-0"
                            style={{
                              gridColumn: `${colStart} / span ${maxSpan}`,
                            }}
                          >
                            {colBlocks.map((b) => renderBlock(b))}
                          </div>
                        );
                      })}
                  </div>
                );
              })}
            </div>
          );
        }

        return (
          <>
            {/* Zone HAUT (par défaut : Note privée en premier) */}
            {topBlocks.length > 0 && (
              <div className="space-y-4">{topBlocks.map((b) => renderBlock(b))}</div>
            )}

            {/* Zones GAUCHE & DROITE */}
            <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
              <div className="xl:col-span-2 space-y-6">{leftBlocks.map((b) => renderBlock(b))}</div>
              <div className="space-y-6">{rightBlocks.map((b) => renderBlock(b))}</div>
            </div>

            {/* Zone BAS */}
            {bottomBlocks.length > 0 && (
              <div className="space-y-4">{bottomBlocks.map((b) => renderBlock(b))}</div>
            )}
          </>
        );
      })()}

      {/* Modale PDF imprimable */}
      <PrintableDocumentModal doc={previewDoc} data={data} onClose={() => setPreviewDoc(null)} />

      {/* Modale Observations PDF (sélection d'un document déjà généré) */}
      {showPdfObsModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!obsSelectedDocId) return;
              setSavingPdfObs(true);
              try {
                const updated = await apiFetch<ErpDocument>(`/api/documents/${obsSelectedDocId}/notes`, {
                  method: 'PATCH',
                  body: JSON.stringify({ notes: obsDraftText }),
                });
                onToast(`Observations enregistrées sur ${updated.number}.`);
                if (previewDoc?.id === updated.id) {
                  setPreviewDoc(updated);
                }
                setShowPdfObsModal(false);
                await onRefresh();
              } catch (err: any) {
                onToast(err?.message || 'Erreur lors de la sauvegarde des observations.', 'error');
              } finally {
                setSavingPdfObs(false);
              }
            }}
            className="bg-white rounded-lg border border-slate-200 max-w-lg w-full overflow-hidden shadow-xl"
          >
            <div className="px-5 py-3.5 bg-amber-50/70 border-b border-amber-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <MessageSquareText className="w-4 h-4 text-amber-700" />
                  Ajouter / modifier une observation PDF
                </h3>
                <p className="text-[11px] text-slate-600">
                  Commande {order.reference} — Affichée en bas du document PDF sélectionné
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPdfObsModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              {generatedDocs.length === 0 ? (
                <div className="p-4 rounded-md border border-dashed border-slate-300 bg-slate-50 text-slate-600 text-center space-y-1">
                  <p className="font-semibold text-slate-800">Aucun document PDF généré pour cette commande.</p>
                  <p className="text-[11px]">
                    Générez d’abord un Bon de commande, une Facture, un Bon de livraison ou un Avoir pour y joindre une observation.
                  </p>
                </div>
              ) : (
                <>
                  <div className="space-y-2">
                    <label className="block font-semibold text-slate-800">
                      Souhaitez-vous ajouter une observation ? Choisissez le document concerné :
                    </label>
                    <div className="space-y-1.5">
                      {generatedDocs.map((d) => {
                        const selected = obsSelectedDocId === d.id;
                        return (
                          <button
                            key={d.id}
                            type="button"
                            onClick={() => {
                              setObsSelectedDocId(d.id);
                              setObsDraftText(d.notes || '');
                            }}
                            className={`w-full text-left px-3 py-2 rounded-md border flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                              selected
                                ? 'border-amber-500 bg-amber-50 text-amber-950 font-semibold'
                                : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                            }`}
                          >
                            <span className="inline-flex items-center gap-2 min-w-0">
                              <FileText className="w-3.5 h-3.5 shrink-0 text-slate-500" />
                              <span className="truncate">
                                {DOCUMENT_TYPE_LABELS[d.type] || d.type} —{' '}
                                <span className="font-mono">{d.number}</span>
                              </span>
                            </span>
                            {Boolean(d.notes?.trim()) && (
                              <span className="px-1.5 py-0.5 text-[9px] font-bold rounded bg-amber-100 border border-amber-300 text-amber-900 shrink-0">
                                observations
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div className="space-y-1">
                    <label className="block font-semibold text-slate-800">
                      Texte de l’observation (imprimée en bas du PDF)
                    </label>
                    <textarea
                      rows={4}
                      value={obsDraftText}
                      onChange={(e) => setObsDraftText(e.target.value)}
                      placeholder="Ex: Garantie étendue, colis préparé avec soin, mention spéciale demandée par le client..."
                      className="w-full px-3 py-2 border border-slate-300 rounded-md focus:outline-none focus:border-amber-600"
                    />
                    <p className="text-[11px] text-slate-400">
                      Laissez vide pour supprimer la mention « observations » sur ce document.
                    </p>
                  </div>
                </>
              )}
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowPdfObsModal(false)}
                className="px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md cursor-pointer"
              >
                Fermer
              </button>
              {generatedDocs.length > 0 && (
                <button
                  type="submit"
                  disabled={savingPdfObs || !obsSelectedDocId}
                  className="px-4 py-1.5 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-md disabled:opacity-50 cursor-pointer"
                >
                  {savingPdfObs ? 'Enregistrement...' : 'Enregistrer l’observation'}
                </button>
              )}
            </div>
          </form>
        </div>
      )}

      {/* Modale Étiquette Colis 10x15 imprimable */}
      {showParcelLabelModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-md border border-slate-200 max-w-md w-full overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between print:hidden">
              <span className="text-xs font-bold text-slate-900">Étiquette d’expédition 10 × 15 cm</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-3 py-1 bg-blue-700 text-white text-xs font-medium rounded inline-flex items-center gap-1"
                >
                  <Printer className="w-3.5 h-3.5" /> Imprimer
                </button>
                <button type="button" onClick={() => setShowParcelLabelModal(false)} className="text-slate-400 hover:text-slate-700">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-5 bg-white">
              <div className="border-2 border-slate-900 p-4 space-y-4 text-xs">
                <div className="flex items-center justify-between border-b-2 border-slate-900 pb-3">
                  <div>
                    <div className="text-base font-black uppercase tracking-wider">
                      {selectedCarrierGuide.replace('_', ' ')}
                    </div>
                    <div className="text-[11px] font-mono">POIDS : {estimatedWeightKg.toFixed(2)} KG</div>
                  </div>
                  <div className="text-right font-mono">
                    <div className="font-bold">{order.reference}</div>
                    <div className="text-[11px]">{new Date().toLocaleDateString('fr-FR')}</div>
                  </div>
                </div>

                <div className="text-[11px] text-slate-600 border-b border-slate-300 pb-2">
                  <span className="font-bold uppercase text-slate-800">Expéditeur : </span>
                  {data.company.companyName}, {data.company.address}, {data.company.postalCode} {data.company.city} ({data.company.countryIso})
                </div>

                <div className="py-2 space-y-0.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Destinataire</div>
                  <div className="text-base font-bold text-slate-900">
                    {(order.shippingAddress.firstName && !order.shippingAddress.firstName.includes('@')
                      ? order.shippingAddress.firstName
                      : orderCustomerFull?.firstName || '')}{' '}
                    {(order.shippingAddress.lastName && !order.shippingAddress.lastName.includes('@')
                      ? order.shippingAddress.lastName
                      : orderCustomerFull?.lastName || '')}
                  </div>
                  {order.shippingAddress.company && <div className="font-medium">{order.shippingAddress.company}</div>}
                  <div className="text-sm">{order.shippingAddress.address1}</div>
                  <div className="text-sm font-bold">
                    {order.shippingAddress.postalCode} {order.shippingAddress.city} — {order.shippingAddress.countryIso}
                  </div>
                  {(() => {
                    const labelPhone =
                      order.shippingAddress.phone && !order.shippingAddress.phone.includes('@')
                        ? order.shippingAddress.phone
                        : orderCustomerFull?.phone && !orderCustomerFull.phone.includes('@')
                          ? orderCustomerFull.phone
                          : '';
                    return labelPhone ? <div className="text-xs font-mono">Tél : {labelPhone}</div> : null;
                  })()}
                </div>

                <div className="border-t-2 border-slate-900 pt-3 text-center space-y-1">
                  <div className="h-12 bg-repeating-linear-gradient flex items-center justify-center border border-slate-300 font-mono text-sm tracking-[0.25em] font-bold bg-slate-50">
                    {trackingNumber || order.reference}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    {order.items.map((i) => `${i.quantity}x ${i.sku}`).join(' · ')}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modale d'édition directe de la fiche client (mise à jour automatique de la commande) */}
      {customerModalOpen && orderCustomerFull && (
        <CustomerEditModal
          customer={orderCustomerFull}
          initialTab={customerModalTab}
          data={data}
          onClose={() => setCustomerModalOpen(false)}
          onSaved={async () => {
            setCustomerModalOpen(false);
            await onRefresh();
          }}
          onToast={onToast}
        />
      )}
      <VideoPreviewModal video={orderPreviewVideo} onClose={() => setOrderPreviewVideo(null)} />

      {/* Bandeau fixe d'actions commande en bas de page (PDF, Manuels, Enregistrer, Supprimer) */}
      {(() => {
        const orderedProductIds = new Set(order.items.map((it) => it.productId).filter(Boolean));
        const linkedManuals = (data.productManuals || []).filter(
          (m) => m.isActive && m.status !== 'en_preparation' && m.productId !== null && orderedProductIds.has(m.productId)
        );
        const poDoc = generatedDocs.find((d) => d.type === 'purchase_order');
        const invDoc = generatedDocs.find((d) => d.type === 'invoice');
        const blDoc = generatedDocs.find((d) => d.type === 'delivery_slip');
        const creditDoc = generatedDocs.find((d) => d.type === 'credit_slip');
        return (
          <AdminStickyActionBar
            title={order.reference}
            subtitle={`Canal : ${MARKETPLACE_LABELS[order.marketplaceSource] || order.marketplaceSource} · Créée le ${new Date(order.createdAt).toLocaleString('fr-FR')}`}
            badge={
              order.status ? (
                <span
                  className="px-2 py-0.5 rounded text-[10px] font-bold border border-black/10"
                  style={{
                    backgroundColor: order.status.color || '#E2E8F0',
                    color: order.status.textColor || '#1E293B',
                  }}
                >
                  {order.status.name}
                </span>
              ) : null
            }
            groups={[
              {
                key: 'pdfs',
                label: 'Documents PDF de la commande',
                content: (
                  <>
                    <button
                      type="button"
                      onClick={() => (poDoc ? setPreviewDoc(poDoc) : openSyntheticDoc('purchase_order'))}
                      className="px-2.5 py-1.5 border border-indigo-300 bg-indigo-50 hover:bg-indigo-100 text-indigo-900 text-xs font-semibold rounded-md inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                      title={poDoc ? `Télécharger / Imprimer Bon de commande (${poDoc.number})` : 'Ouvrir le Bon de commande PDF'}
                    >
                      <Download className="w-3.5 h-3.5 shrink-0" />
                      <span>Bon de commande</span>
                      {poDoc?.notes?.trim() && (
                        <span className="px-1 py-0.5 text-[9px] font-bold rounded bg-amber-100 border border-amber-300 text-amber-900">
                          observations
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => (invDoc ? setPreviewDoc(invDoc) : openSyntheticDoc('invoice'))}
                      className="px-2.5 py-1.5 border border-blue-300 bg-blue-50 hover:bg-blue-100 text-blue-900 text-xs font-semibold rounded-md inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                      title={invDoc ? `Télécharger / Imprimer Facture (${invDoc.number})` : 'Ouvrir la Facture PDF'}
                    >
                      <Download className="w-3.5 h-3.5 shrink-0" />
                      <span>Facture</span>
                      {invDoc?.notes?.trim() && (
                        <span className="px-1 py-0.5 text-[9px] font-bold rounded bg-amber-100 border border-amber-300 text-amber-900">
                          observations
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => (blDoc ? setPreviewDoc(blDoc) : openSyntheticDoc('delivery_slip'))}
                      className="px-2.5 py-1.5 border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-xs font-semibold rounded-md inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                      title={blDoc ? `Télécharger / Imprimer Bon de livraison (${blDoc.number})` : 'Ouvrir le Bon de livraison PDF'}
                    >
                      <Download className="w-3.5 h-3.5 shrink-0" />
                      <span>Bon de livraison</span>
                      {blDoc?.notes?.trim() && (
                        <span className="px-1 py-0.5 text-[9px] font-bold rounded bg-amber-100 border border-amber-300 text-amber-900">
                          observations
                        </span>
                      )}
                    </button>
                    {creditDoc && (
                      <button
                        type="button"
                        onClick={() => setPreviewDoc(creditDoc)}
                        className="px-2.5 py-1.5 border border-red-300 bg-red-50 hover:bg-red-100 text-red-900 text-xs font-semibold rounded-md inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                      >
                        <Download className="w-3.5 h-3.5 shrink-0" />
                        <span>Avoir</span>
                        {creditDoc?.notes?.trim() && (
                          <span className="px-1 py-0.5 text-[9px] font-bold rounded bg-amber-100 border border-amber-300 text-amber-900">
                            observations
                          </span>
                        )}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={!canWrite}
                      onClick={() => {
                        const firstDoc = generatedDocs[0] || null;
                        setObsSelectedDocId(firstDoc ? firstDoc.id : null);
                        setObsDraftText(firstDoc ? firstDoc.notes || '' : '');
                        setShowPdfObsModal(true);
                      }}
                      className="px-2.5 py-1.5 border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-semibold rounded-md inline-flex items-center gap-1 cursor-pointer whitespace-nowrap disabled:opacity-50"
                      title="Ajouter ou modifier une observation sur un document PDF déjà généré"
                    >
                      <MessageSquareText className="w-3.5 h-3.5 shrink-0" />
                      <span>Observations</span>
                    </button>
                  </>
                ),
              },
              ...(linkedManuals.length > 0
                ? [
                    {
                      key: 'manuals',
                      label: "Modes d'emploi liés aux produits",
                      content: (
                        <>
                          {linkedManuals.map((m) => (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => {
                                setManualsBannerOpen(true);
                                onToast(`Notice « ${m.title} » ouverte en haut de la commande pour envoi ou consultation.`);
                                window.scrollTo({ top: 0, behavior: 'smooth' });
                              }}
                              className="px-2.5 py-1.5 border border-violet-300 bg-violet-50 hover:bg-violet-100 text-violet-900 text-xs font-semibold rounded-md inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                              title={`Mode d'emploi : ${m.title}`}
                            >
                              <BookOpen className="w-3.5 h-3.5 shrink-0" />
                              <span className="max-w-[140px] truncate">Notice : {m.title}</span>
                            </button>
                          ))}
                        </>
                      ),
                    },
                  ]
                : []),
              {
                key: 'actions',
                label: 'Enregistrer / Supprimer',
                mobileFirst: true,
                content: (
                  <>
                    <button
                      type="button"
                      onClick={() => handleSaveShippingAndItems()}
                      disabled={busy || !canWrite}
                      className="px-3.5 py-1.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shadow-xs"
                    >
                      <Save className="w-3.5 h-3.5 shrink-0" />
                      <span>Enregistrer</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        requestDelete({
                          title: 'Supprimer la commande',
                          itemName: order.reference,
                          canDelete,
                          roleName: data.currentEmployee?.roleName,
                          onConfirm: async () => {
                            await apiFetch(`/api/orders/${order.id}`, { method: 'DELETE' });
                            onToast(`Commande ${order.reference} supprimée.`);
                            onBack();
                            await onRefresh();
                          },
                        })
                      }
                      className="px-2.5 py-1.5 border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-xs font-semibold rounded-md inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                      title="Supprimer cette commande"
                    >
                      <Trash2 className="w-3.5 h-3.5 shrink-0" />
                      <span>Supprimer</span>
                    </button>
                  </>
                ),
              },
            ]}
          />
        );
      })()}
    </div>
  );
};

// ============================================================================
// CREATE ORDER MODAL
// ============================================================================
const CreateOrderModal: React.FC<{
  data: BootstrapData;
  onClose: () => void;
  onCreated: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}> = ({ data, onClose, onCreated, onToast }) => {
  const [customerId, setCustomerId] = useState<number>(data.customers[0]?.id || 0);
  const [marketplaceSource, setMarketplaceSource] = useState('boutique_directe');
  const [marketplaceOrderId, setMarketplaceOrderId] = useState('');
  const [carrierId, setCarrierId] = useState<number>(data.carriers[0]?.id || 0);
  const [productId, setProductId] = useState<number>(data.products[0]?.id || 0);
  const [quantity, setQuantity] = useState(1);
  const [stockSource, setStockSource] = useState<'internal' | 'supplier_virtual' | 'marketplace_stock'>('supplier_virtual');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerId || !productId) return;
    setSubmitting(true);
    try {
      await apiFetch('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          customerId,
          marketplaceSource,
          marketplaceOrderId,
          carrierId: carrierId || null,
          items: [{ productId, quantity, stockSource }],
        }),
      });
      onToast('Commande créée et enregistrée dans PostgreSQL.');
      await onCreated();
    } catch (err: any) {
      onToast(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
      <form onSubmit={handleSubmit} className="bg-white rounded-lg border border-slate-200 max-w-lg w-full p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3">
          <h3 className="text-base font-bold text-slate-900">Nouvelle commande OMS</h3>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Client</label>
            <select value={customerId} onChange={(e) => setCustomerId(Number(e.target.value))} className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-md bg-white">
              {data.customers.map((c) => (
                <option key={c.id} value={c.id}>{c.firstName} {c.lastName}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Source Marketplace</label>
            <select value={marketplaceSource} onChange={(e) => setMarketplaceSource(e.target.value)} className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-md bg-white">
              {Object.entries(MARKETPLACE_LABELS).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">N° commande marketplace (optionnel)</label>
            <input type="text" value={marketplaceOrderId} onChange={(e) => setMarketplaceOrderId(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Transporteur</label>
            <select value={carrierId} onChange={(e) => setCarrierId(Number(e.target.value))} className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-md bg-white">
              {data.carriers.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Produit</label>
          <select value={productId} onChange={(e) => setProductId(Number(e.target.value))} className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-md bg-white">
            {data.products.map((p) => (
              <option key={p.id} value={p.id}>{p.sku} — {p.name} ({formatEur(p.salePriceTtc)})</option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Quantité</label>
            <input type="number" min={1} value={quantity} onChange={(e) => setQuantity(Number(e.target.value))} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Source du stock</label>
            <select value={stockSource} onChange={(e) => setStockSource(e.target.value as any)} className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-md bg-white">
              <option value="internal">Stock interne (Dépôt)</option>
              <option value="supplier_virtual">Stock virtuel fournisseur</option>
              <option value="marketplace_stock">Stock chez Marketplaces</option>
            </select>
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="px-4 py-2 border border-slate-300 text-xs font-medium rounded-md cursor-pointer">
            Annuler
          </button>
          <button type="submit" disabled={submitting} className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-md cursor-pointer disabled:opacity-50">
            {submitting ? 'Création...' : 'Créer la commande'}
          </button>
        </div>
      </form>
    </div>
  );
};
