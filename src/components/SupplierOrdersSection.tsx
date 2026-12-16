import React, { useState } from 'react';
import {
  Truck,
  RefreshCw,
  Copy,
  Check,
  ExternalLink,
  Plus,
  Trash2,
  Package,
  SearchCheck,
  ShieldCheck,
  Clock,
  FilePlus2,
  X,
  Save,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import {
  formatEur,
  type Currency,
  type Order,
  type Supplier,
  type SupplierPurchaseOrder,
  type SupplierPoStatus,
  type SupplierTrackingEntry,
} from '../types/erp';
import { isNonEuOrChinaSupplier, sanitizeAddressForSupplierApi } from '../lib/asciiSanitizer';
import { findCurrency, formatMoney } from '../lib/currency';
import type { DeleteRequest } from './ConfirmDeleteModal';
import { SupplierOrderCheckModal } from './SupplierOrderCheckModal';

interface SupplierOrdersSectionProps {
  order: Order;
  suppliers?: Supplier[];
  currencies?: Currency[];
  rioNumber?: string;
  title: string;
  canWrite: boolean;
  canDelete: boolean;
  roleName?: string;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  requestDelete: (req: DeleteRequest) => void;
  compact?: boolean;
  sectionItemIds?: number[];
  eligibleSectionItemIds?: number[];
  includeUnmatchedPos?: boolean;
  sectionHint?: string;
  accentTheme?: 'emerald' | 'blue';
}

const PO_STATUS_META: Record<SupplierPoStatus, { label: string; cls: string }> = {
  brouillon: { label: 'Brouillon', cls: 'bg-slate-100 text-slate-700 border-slate-300' },
  envoyee_api: { label: 'Envoyée via API', cls: 'bg-blue-50 text-blue-800 border-blue-200' },
  confirmee: { label: 'Confirmée fournisseur', cls: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
  en_preparation: { label: 'En préparation entrepôt', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  expediee: { label: 'Expédiée', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  livree: { label: 'Livrée', cls: 'bg-green-100 text-green-900 border-green-300' },
  annulee: { label: 'Annulée', cls: 'bg-slate-200 text-slate-600 border-slate-300' },
  erreur_api: { label: 'Erreur API', cls: 'bg-red-50 text-red-800 border-red-200' },
};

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

export const SupplierOrdersSection: React.FC<SupplierOrdersSectionProps> = ({
  order,
  suppliers = [],
  currencies = [],
  rioNumber = '',
  title,
  canWrite,
  canDelete,
  roleName,
  onRefresh,
  onToast,
  requestDelete,
  compact = false,
  sectionItemIds,
  eligibleSectionItemIds,
  includeUnmatchedPos = false,
  sectionHint,
  accentTheme = 'blue',
}) => {
  const [checkModalOpen, setCheckModalOpen] = useState(false);
  const [manualModalOpen, setManualModalOpen] = useState(false);
  const [savingManual, setSavingManual] = useState(false);
  const [expandedPoIds, setExpandedPoIds] = useState<Record<number, boolean>>({});
  const [manualForm, setManualForm] = useState<{
    supplierId: number | null;
    supplierName: string;
    supplierOrderRef: string;
    orderedAt: string;
    supplierOrderUrl: string;
    warehouseCountry: string;
    carrierName: string;
    shippingCostHt: number;
    status: SupplierPoStatus;
    trackingNumber: string;
    rioNumberUsed: string;
    notes: string;
    items: { orderItemId: number; selected: boolean; productName: string; variantLabel: string; quantity: number; unitPurchaseHt: number }[];
  } | null>(null);
  const [syncingId, setSyncingId] = useState<number | 'all' | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [addingTrackingPoId, setAddingTrackingPoId] = useState<number | null>(null);
  const [newTracking, setNewTracking] = useState({
    trackingNumber: '',
    carrierName: '',
    parcelLabel: '',
    trackingUrl: '',
    status: 'expediee' as SupplierPoStatus,
  });
  const [savingTracking, setSavingTracking] = useState(false);

  const openManualOrderModal = (prefill?: { supplierName?: string; supplierOrderUrl?: string; warehouseCountry?: string; notes?: string }) => {
    const nowLocal = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    const defaultSup = suppliers[0] || null;
    const wh = prefill?.warehouseCountry || 'FR';
    const sectionSet = sectionItemIds && sectionItemIds.length > 0 ? new Set(sectionItemIds) : null;
    setManualForm({
      supplierId: prefill?.supplierName ? null : defaultSup?.id ?? null,
      supplierName: prefill?.supplierName || defaultSup?.name || '',
      supplierOrderRef: '',
      orderedAt: nowLocal,
      supplierOrderUrl: prefill?.supplierOrderUrl || '',
      warehouseCountry: wh,
      carrierName: wh === 'CN' ? 'YunExpress France' : 'Colissimo',
      shippingCostHt: 0,
      status: 'confirmee',
      trackingNumber: '',
      rioNumberUsed: wh === 'CN' ? rioNumber : '',
      notes: prefill?.notes || '',
      items: (order.items || []).map((it) => ({
        orderItemId: it.id,
        selected: sectionSet ? sectionSet.has(it.id) : true,
        productName: it.productName,
        variantLabel: it.variantLabel || '',
        quantity: it.quantity,
        unitPurchaseHt: Number(it.unitCostHt || 0),
      })),
    });
    setManualModalOpen(true);
  };

  const handleSaveManualOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualForm) return;
    const selectedItems = manualForm.items.filter((i) => i.selected && i.quantity > 0);
    if (!manualForm.supplierName.trim() || !manualForm.supplierOrderRef.trim()) {
      onToast('Indiquez le nom du fournisseur et le numéro de commande fournisseur.', 'error');
      return;
    }
    if (selectedItems.length === 0) {
      onToast('Sélectionnez au moins un article de la commande.', 'error');
      return;
    }
    setSavingManual(true);
    try {
      await apiFetch(`/api/orders/${order.id}/supplier-orders/manual`, {
        method: 'POST',
        body: JSON.stringify({
          supplierId: manualForm.supplierId,
          supplierName: manualForm.supplierName.trim(),
          supplierOrderRef: manualForm.supplierOrderRef.trim(),
          orderedAt: manualForm.orderedAt ? new Date(manualForm.orderedAt).toISOString() : new Date().toISOString(),
          supplierOrderUrl: manualForm.supplierOrderUrl.trim(),
          warehouseCountry: manualForm.warehouseCountry,
          carrierName: manualForm.carrierName.trim() || 'Standard',
          shippingCostHt: Number(manualForm.shippingCostHt || 0),
          status: manualForm.status,
          trackingNumber: manualForm.trackingNumber.trim(),
          rioNumberUsed: manualForm.rioNumberUsed.trim(),
          notes: manualForm.notes.trim(),
          items: selectedItems.map((i) => ({
            orderItemId: i.orderItemId,
            quantity: i.quantity,
            unitPurchaseHt: i.unitPurchaseHt,
          })),
        }),
      });
      setManualModalOpen(false);
      onToast('Commande fournisseur manuelle enregistrée et journalisée dans la note privée.');
      await onRefresh();
    } catch (err: any) {
      onToast(err.message || 'Erreur lors de l’enregistrement.', 'error');
    } finally {
      setSavingManual(false);
    }
  };

  const allPurchaseOrders = order.supplierPurchaseOrders || [];
  const purchaseOrders = (() => {
    if (!sectionItemIds || sectionItemIds.length === 0) return allPurchaseOrders;
    const sectionSet = new Set(sectionItemIds);
    const eligibleSet =
      eligibleSectionItemIds && eligibleSectionItemIds.length > 0
        ? new Set(eligibleSectionItemIds)
        : sectionSet;
    return allPurchaseOrders.filter((po) => {
      const poItems = Array.isArray(po.items) ? po.items : [];
      if (poItems.some((it) => sectionSet.has(it.orderItemId))) return true;
      if (includeUnmatchedPos && !poItems.some((it) => eligibleSet.has(it.orderItemId))) {
        return true;
      }
      return false;
    });
  })();
  const activePos = purchaseOrders.filter((p) => p.status !== 'annulee');
  const togglePoExpanded = (poId: number) =>
    setExpandedPoIds((prev) => ({ ...prev, [poId]: !prev[poId] }));

  const copyValue = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 1500);
    } catch {
      onToast('Impossible de copier dans le presse-papiers.', 'error');
    }
  };

  const handleSyncPo = async (po: SupplierPurchaseOrder, addExtraParcel = false) => {
    if (!canWrite) return onToast('Droits insuffisants.', 'error');
    setSyncingId(po.id);
    try {
      const res = await apiFetch<{
        purchaseOrder: SupplierPurchaseOrder;
        shipmentResult?: { orderShippedAutomatically: boolean; newStatusName: string | null };
      }>(`/api/orders/${order.id}/supplier-orders/${po.id}/sync`, {
        method: 'POST',
        body: JSON.stringify({ addExtraParcel }),
      });
      const stLabel = PO_STATUS_META[res.purchaseOrder.status]?.label || res.purchaseOrder.status;
      if (res.shipmentResult?.orderShippedAutomatically) {
        onToast(
          `Synchro ${po.supplierName} : ${stLabel}. Commande client passée automatiquement en « ${res.shipmentResult.newStatusName} » !`
        );
      } else {
        onToast(`Synchro API ${po.supplierName} (${po.supplierOrderRef}) : ${stLabel}.`);
      }
      await onRefresh();
    } catch (err: any) {
      onToast(err.message || 'Erreur lors de la synchronisation fournisseur.', 'error');
    } finally {
      setSyncingId(null);
    }
  };

  const handleSyncAll = async () => {
    if (!canWrite) return onToast('Droits insuffisants.', 'error');
    setSyncingId('all');
    try {
      const res = await apiFetch<{ syncedCount: number }>(
        `/api/orders/${order.id}/supplier-orders/sync-all`,
        { method: 'POST' }
      );
      onToast(`${res.syncedCount} commande(s) fournisseur synchronisée(s) via API.`);
      await onRefresh();
    } catch (err: any) {
      onToast(err.message || 'Erreur de synchronisation globale.', 'error');
    } finally {
      setSyncingId(null);
    }
  };

  const openAddTracking = (po: SupplierPurchaseOrder) => {
    setAddingTrackingPoId(po.id);
    setNewTracking({
      trackingNumber: '',
      carrierName: po.carrierName || 'Colissimo',
      parcelLabel: `Colis #${(po.trackingNumbers?.length || 0) + 1}`,
      trackingUrl: '',
      status: po.status === 'livree' ? 'livree' : 'expediee',
    });
  };

  const handleSaveAddedTracking = async (po: SupplierPurchaseOrder) => {
    if (!newTracking.trackingNumber.trim()) {
      onToast('Veuillez saisir un numéro de suivi.', 'error');
      return;
    }
    setSavingTracking(true);
    try {
      const nextList: SupplierTrackingEntry[] = [
        ...(po.trackingNumbers || []),
        {
          id: `trk_${Date.now()}`,
          trackingNumber: newTracking.trackingNumber.trim(),
          carrierName: newTracking.carrierName.trim() || po.carrierName || 'Transporteur',
          trackingUrl: newTracking.trackingUrl.trim(),
          parcelLabel: newTracking.parcelLabel.trim() || `Colis #${(po.trackingNumbers?.length || 0) + 1}`,
          addedAt: new Date().toISOString(),
          source: 'manual',
        },
      ];
      const res = await apiFetch<{
        shipmentResult?: { orderShippedAutomatically: boolean; newStatusName: string | null };
      }>(`/api/orders/${order.id}/supplier-orders/${po.id}/tracking`, {
        method: 'PUT',
        body: JSON.stringify({
          status: newTracking.status,
          trackingNumbers: nextList,
        }),
      });
      setAddingTrackingPoId(null);
      if (res.shipmentResult?.orderShippedAutomatically) {
        onToast(
          `Numéro de suivi ajouté et commande client passée automatiquement à « ${res.shipmentResult.newStatusName} » !`
        );
      } else {
        onToast('Numéro de suivi enregistré et journalisé dans la note privée.');
      }
      await onRefresh();
    } catch (err: any) {
      onToast(err.message || 'Erreur lors de l’ajout du suivi.', 'error');
    } finally {
      setSavingTracking(false);
    }
  };

  const handleRemoveTracking = async (po: SupplierPurchaseOrder, trackingId: string) => {
    if (!canWrite) return onToast('Droits insuffisants.', 'error');
    try {
      const nextList = (po.trackingNumbers || []).filter((t) => t.id !== trackingId);
      await apiFetch(`/api/orders/${order.id}/supplier-orders/${po.id}/tracking`, {
        method: 'PUT',
        body: JSON.stringify({
          status: po.status,
          trackingNumbers: nextList,
        }),
      });
      onToast('Numéro de suivi retiré.');
      await onRefresh();
    } catch (err: any) {
      onToast(err.message || 'Impossible de retirer ce numéro de suivi.', 'error');
    }
  };

  const handleDeletePo = (po: SupplierPurchaseOrder) => {
    requestDelete({
      title: 'Supprimer cette commande fournisseur',
      itemName: `${po.supplierName} — ${po.supplierOrderRef}`,
      description:
        'Cette commande fournisseur sera supprimée de la fiche et l’annulation sera enregistrée dans la note privée de la commande.',
      canDelete,
      roleName,
      onConfirm: async () => {
        await apiFetch(`/api/orders/${order.id}/supplier-orders/${po.id}`, {
          method: 'DELETE',
        });
        onToast(`Commande fournisseur ${po.supplierOrderRef} supprimée.`);
        await onRefresh();
      },
    });
  };

  const accentClasses =
    accentTheme === 'emerald'
      ? {
          icon: 'text-emerald-700',
          badge: 'bg-emerald-100 text-emerald-900 border-emerald-300',
          primaryBtn: 'bg-emerald-700 hover:bg-emerald-800 text-white',
          secondaryIcon: 'text-emerald-700',
          panelBg: 'bg-emerald-50/40',
          cardBorder: 'border-emerald-200/90',
        }
      : {
          icon: 'text-blue-700',
          badge: 'bg-blue-100 text-blue-900 border-blue-300',
          primaryBtn: 'bg-blue-700 hover:bg-blue-800 text-white',
          secondaryIcon: 'text-blue-700',
          panelBg: 'bg-blue-50/40',
          cardBorder: 'border-blue-200/90',
        };

  return (
    <div
      className={
        compact
          ? `${accentClasses.panelBg} p-3.5 space-y-3 h-full flex flex-col`
          : 'bg-white border border-slate-200 rounded-lg p-5 space-y-4'
      }
    >
      {/* En-tête de la section */}
      <div className={compact ? 'space-y-2.5' : 'flex flex-wrap items-center justify-between gap-3'}>
        <div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Truck className={`w-4 h-4 shrink-0 ${accentClasses.icon}`} />
            <h4 className={compact ? 'text-xs font-bold text-slate-900' : 'text-sm font-bold text-slate-900'}>
              {title}
            </h4>
            {purchaseOrders.length > 0 && (
              <span className={`px-1.5 py-0.5 text-[10px] font-semibold border rounded ${accentClasses.badge}`}>
                {purchaseOrders.length}
              </span>
            )}
          </div>
          <p className={compact ? 'text-[11px] text-slate-600 mt-0.5 leading-snug' : 'text-xs text-slate-500 mt-0.5'}>
            {sectionHint ||
              'Analysez les stocks, comparez les fournisseurs principaux & alternatifs, passez vos commandes via API et récupérez automatiquement les suivis.'}
          </p>
        </div>

        <div className={compact ? 'flex flex-col gap-1.5' : 'flex flex-wrap items-center gap-2'}>
          <button
            type="button"
            onClick={() => setCheckModalOpen(true)}
            className={
              compact
                ? `w-full px-2.5 py-1.5 ${accentClasses.primaryBtn} text-[11px] font-semibold rounded-md inline-flex items-center justify-center gap-1.5 cursor-pointer shadow-xs`
                : 'px-3.5 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer shadow-xs'
            }
          >
            <SearchCheck className={compact ? 'w-3.5 h-3.5 shrink-0' : 'w-4 h-4'} />
            <span className={compact ? 'truncate' : ''}>
              {compact ? 'Check & commander fournisseur (API)' : 'Check des produits pour commander chez fournisseurs'}
            </span>
          </button>

          <div className={compact ? 'grid grid-cols-1 sm:grid-cols-2 gap-1.5' : 'flex flex-wrap items-center gap-2'}>
            {canWrite && (
              <button
                type="button"
                onClick={() => openManualOrderModal()}
                className={
                  compact
                    ? 'px-2.5 py-1.5 text-[11px] font-semibold border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 rounded-md inline-flex items-center justify-center gap-1 cursor-pointer'
                    : 'px-3 py-2 text-xs font-semibold border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 rounded-md inline-flex items-center gap-1.5 cursor-pointer'
                }
              >
                <FilePlus2 className={`w-3.5 h-3.5 shrink-0 ${accentClasses.secondaryIcon}`} />
                <span className="truncate">{compact ? 'Cmd. manuelle' : 'Commande fournisseur manuelle'}</span>
              </button>
            )}
            {activePos.length > 0 && (
              <button
                type="button"
                onClick={handleSyncAll}
                disabled={syncingId !== null || !canWrite}
                className={
                  compact
                    ? 'px-2.5 py-1.5 text-[11px] font-semibold border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 rounded-md inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50'
                    : 'px-3 py-2 text-xs font-semibold border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50'
                }
              >
                <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${syncingId === 'all' ? 'animate-spin' : ''}`} />
                <span className="truncate">{compact ? 'Synchro API' : 'Synchroniser tout via API'}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Liste des commandes fournisseurs */}
      {purchaseOrders.length === 0 ? (
        <div
          className={
            compact
              ? 'p-3 rounded-lg border border-dashed border-slate-300 bg-white/80 text-[11px] text-slate-600 flex items-start gap-2'
              : 'p-4 rounded-lg border border-dashed border-slate-300 bg-slate-50/70 text-xs text-slate-600 flex flex-wrap items-center justify-between gap-3'
          }
        >
          <Package className={compact ? 'w-4 h-4 text-slate-400 shrink-0 mt-0.5' : 'w-5 h-5 text-slate-400 shrink-0'} />
          <div>
            <div className="font-semibold text-slate-800">
              {compact
                ? 'Aucune commande fournisseur enregistrée pour cette section.'
                : 'Aucune commande fournisseur passée pour cette commande client.'}
            </div>
            <div className="text-slate-500 mt-0.5">
              {compact
                ? 'Utilisez « Check & commander fournisseur (API) » ou « Cmd. manuelle » ci-dessus.'
                : 'Cliquez sur « Check des produits pour commander chez fournisseurs » pour analyser vos stocks, frais de port API et meilleures marges.'}
            </div>
          </div>
        </div>
      ) : (
        <div className={compact ? 'space-y-2.5' : 'space-y-3.5'}>
          {purchaseOrders.map((po) => {
            const stMeta = PO_STATUS_META[po.status] || PO_STATUS_META.envoyee_api;
            const orderPortalHref = safeHref(po.supplierOrderUrl);
            const trackings = Array.isArray(po.trackingNumbers) ? po.trackingNumbers : [];
            const isExpanded = !compact || Boolean(expandedPoIds[po.id]);

            return (
              <div
                key={po.id}
                className={`border rounded-lg overflow-hidden ${
                  compact ? `${accentClasses.cardBorder} bg-white shadow-2xs` : 'border-slate-200 bg-slate-50/40'
                }`}
              >
                {/* Bandeau supérieur encart fournisseur */}
                <div
                  className={
                    compact
                      ? 'bg-white px-3 py-2.5 space-y-2'
                      : 'bg-white border-b border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-2'
                  }
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                      <span className={compact ? 'text-xs font-bold text-slate-900 truncate' : 'text-sm font-bold text-slate-900'}>
                        {po.supplierName}
                      </span>
                      <span className={`px-1.5 py-0.5 text-[10px] font-semibold border rounded ${stMeta.cls}`}>
                        {stMeta.label}
                      </span>
                      <span className="px-1.5 py-0.5 text-[10px] font-mono bg-slate-100 text-slate-800 border border-slate-200 rounded inline-flex items-center gap-1">
                        <span>Réf. {po.supplierOrderRef}</span>
                        <button
                          type="button"
                          onClick={() => copyValue(`ref_${po.id}`, po.supplierOrderRef)}
                          className="text-slate-500 hover:text-blue-700 cursor-pointer"
                          title="Copier la référence fournisseur"
                        >
                          {copiedKey === `ref_${po.id}` ? (
                            <Check className="w-3 h-3 text-emerald-600" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                        </button>
                      </span>
                      {!compact && (
                        <>
                          <span className="px-1.5 py-0.5 text-[10px] font-medium bg-slate-100 text-slate-600 rounded">
                            {po.dispatchMode === 'api' ? 'API' : po.dispatchMode === 'email' ? 'Email' : 'Manuelle'} · Entrepôt {po.warehouseCountry}
                          </span>
                          {po.rioNumberUsed && (
                            <span className="px-1.5 py-0.5 text-[10px] font-mono font-semibold bg-amber-50 text-amber-900 border border-amber-200 rounded">
                              RIO/IOSS : {po.rioNumberUsed}
                            </span>
                          )}
                          {po.blindDropshipping && (
                            <span
                              className="px-1.5 py-0.5 text-[10px] font-medium bg-emerald-50 text-emerald-800 border border-emerald-200 rounded inline-flex items-center gap-1"
                              title="Expédition neutre sans facture fournisseur"
                            >
                              <ShieldCheck className="w-3 h-3" /> Neutre
                            </span>
                          )}
                        </>
                      )}
                    </div>

                    {compact && (
                      <div className="flex items-center gap-1 shrink-0">
                        <span className="font-mono text-[11px] font-bold text-slate-900">
                          {formatEur(po.totalHt)} HT
                        </span>
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => handleDeletePo(po)}
                            className="p-1 text-slate-400 hover:text-red-600 rounded cursor-pointer"
                            title="Supprimer cette commande fournisseur"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Mini-résumé compact (suivis + actions rapides) */}
                  {compact && (
                    <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10px] text-slate-600">
                      <span className="truncate">
                        {po.carrierName || 'Transporteur N/A'} · {(po.items || []).length} art. · {trackings.length} suivi(s)
                      </span>
                      <div className="flex flex-wrap items-center gap-1">
                        {orderPortalHref && (
                          <a
                            href={orderPortalHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-1.5 py-0.5 text-[10px] font-semibold text-blue-800 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded inline-flex items-center gap-0.5"
                            title="Ouvrir la commande fournisseur"
                          >
                            <span>Portail</span>
                            <ExternalLink className="w-2.5 h-2.5" />
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => handleSyncPo(po, false)}
                          disabled={syncingId !== null || !canWrite || po.status === 'annulee'}
                          className="px-1.5 py-0.5 text-[10px] font-semibold bg-slate-900 hover:bg-slate-800 text-white rounded inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          title="Synchroniser statut & suivi via API"
                        >
                          <RefreshCw className={`w-2.5 h-2.5 ${syncingId === po.id ? 'animate-spin' : ''}`} />
                          <span>Synchro</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => togglePoExpanded(po.id)}
                          className="px-1.5 py-0.5 text-[10px] font-semibold border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700 rounded inline-flex items-center gap-0.5 cursor-pointer"
                        >
                          <span>{isExpanded ? 'Réduire' : 'Détails'}</span>
                          {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Suivi rapide visible même replié en mode compact */}
                  {compact && !isExpanded && trackings.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1 pt-0.5">
                      {trackings.map((t) => (
                        <span
                          key={t.id}
                          className="px-1.5 py-0.5 text-[10px] font-mono font-semibold bg-emerald-50 text-emerald-900 border border-emerald-200 rounded inline-flex items-center gap-1"
                        >
                          <Truck className="w-2.5 h-2.5 text-emerald-700" />
                          <span>{t.trackingNumber}</span>
                          <button
                            type="button"
                            onClick={() => copyValue(`trk_${t.id}`, t.trackingNumber)}
                            className="text-slate-500 hover:text-blue-700 cursor-pointer"
                            title="Copier le n° de suivi"
                          >
                            {copiedKey === `trk_${t.id}` ? (
                              <Check className="w-2.5 h-2.5 text-emerald-700" />
                            ) : (
                              <Copy className="w-2.5 h-2.5" />
                            )}
                          </button>
                        </span>
                      ))}
                    </div>
                  )}

                  {!compact && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {orderPortalHref && (
                        <a
                          href={orderPortalHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-2.5 py-1 text-[11px] font-semibold text-blue-800 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded inline-flex items-center gap-1"
                        >
                          <span>Ouvrir la commande fournisseur</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => handleSyncPo(po, false)}
                        disabled={syncingId !== null || !canWrite || po.status === 'annulee'}
                        className="px-2.5 py-1 text-[11px] font-semibold bg-slate-900 hover:bg-slate-800 text-white rounded inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <RefreshCw className={`w-3 h-3 ${syncingId === po.id ? 'animate-spin' : ''}`} />
                        <span>Synchroniser statut & suivi</span>
                      </button>
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => handleDeletePo(po)}
                          className="p-1.5 text-slate-400 hover:text-red-600 rounded cursor-pointer"
                          title="Supprimer cette commande fournisseur"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Corps encart : articles + coûts + suivis */}
                {isExpanded && (
                  <div className={`${compact ? 'p-3 border-t border-slate-200 bg-slate-50/50 space-y-2.5 text-[11px]' : 'p-4 space-y-3 text-xs'}`}>
                    {/* Badges métadonnées en mode compact */}
                    {compact && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="px-1.5 py-0.5 text-[10px] font-medium bg-white border border-slate-200 text-slate-600 rounded">
                          {po.dispatchMode === 'api' ? 'API' : po.dispatchMode === 'email' ? 'Email' : 'Manuelle'} · Entrepôt {po.warehouseCountry}
                        </span>
                        {po.rioNumberUsed && (
                          <span className="px-1.5 py-0.5 text-[10px] font-mono font-semibold bg-amber-50 text-amber-900 border border-amber-200 rounded">
                            RIO/IOSS : {po.rioNumberUsed}
                          </span>
                        )}
                        {po.blindDropshipping && (
                          <span className="px-1.5 py-0.5 text-[10px] font-medium bg-emerald-50 text-emerald-800 border border-emerald-200 rounded inline-flex items-center gap-1">
                            <ShieldCheck className="w-3 h-3" /> Neutre
                          </span>
                        )}
                      </div>
                    )}

                    {/* Produits commandés chez ce fournisseur */}
                    <div className="bg-white border border-slate-200 rounded-md overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-200 text-[10px] text-slate-500">
                            <th className={compact ? 'py-1 px-2' : 'py-1.5 px-3'}>Produit</th>
                            {!compact && <th className="py-1.5 px-3">SKU Fournisseur</th>}
                            <th className={compact ? 'py-1 px-1.5 text-center' : 'py-1.5 px-3 text-center'}>Qté</th>
                            {!compact && <th className="py-1.5 px-3 text-right">Achat HT</th>}
                            <th className={compact ? 'py-1 px-2 text-right' : 'py-1.5 px-3 text-right'}>Total HT</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {(po.items || []).map((it, idx) => (
                            <tr key={`${po.id}_${it.orderItemId}_${idx}`}>
                              <td className={compact ? 'py-1 px-2 text-[11px]' : 'py-1.5 px-3'}>
                                <span className="font-semibold text-slate-900">{it.productName}</span>
                                {it.variantLabel && (
                                  <span className="ml-1 px-1 py-0.5 text-[10px] bg-indigo-50 text-indigo-800 rounded">
                                    {it.variantLabel}
                                  </span>
                                )}
                              </td>
                              {!compact && (
                                <td className="py-1.5 px-3 font-mono text-[11px] text-slate-600">
                                  {it.supplierSku || it.sku}
                                </td>
                              )}
                              <td className={compact ? 'py-1 px-1.5 text-center font-semibold text-[11px]' : 'py-1.5 px-3 text-center font-semibold'}>
                                {it.quantity}
                              </td>
                              {!compact && (
                                <td className="py-1.5 px-3 text-right font-mono">
                                  {formatEur(it.unitPurchaseHt)}
                                </td>
                              )}
                              <td className={compact ? 'py-1 px-2 text-right font-mono font-semibold text-slate-900 text-[11px]' : 'py-1.5 px-3 text-right font-mono font-semibold text-slate-900'}>
                                {formatEur(it.subtotalPurchaseHt)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* Résumé Transporteur & Finances */}
                    <div
                      className={`grid gap-2 bg-white border border-slate-200 rounded-md ${
                        compact ? 'grid-cols-2 p-2.5 text-[11px]' : 'grid-cols-2 sm:grid-cols-4 p-3'
                      }`}
                    >
                      <div>
                        <span className="text-[10px] text-slate-500 block">Transporteur</span>
                        <span className="font-semibold text-slate-900">{po.carrierName || '—'}</span>
                        <span className="text-[10px] text-slate-500 block">
                          {po.estimatedDaysMin}–{po.estimatedDaysMax} j. ouvrés
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-500 block">Produits + Port HT</span>
                        <span className="font-mono font-semibold text-slate-900">
                          {formatEur(po.itemsTotalHt)} + {formatEur(po.shippingCostHt)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-500 block">Total Fournisseur</span>
                        <span className="font-mono font-bold text-blue-900">
                          {formatEur(po.totalHt)} HT
                        </span>
                        <span className="text-[10px] text-slate-500 block font-mono">
                          ({formatEur(po.totalTtc)} TTC)
                        </span>
                        {(po.warehouseCountry === 'CN' || isNonEuOrChinaSupplier({ name: po.supplierName })) && (
                          <span className="text-[10px] text-indigo-700 block font-mono">
                            ≈ {formatMoney(po.totalHt, findCurrency(currencies, 'USD'), { convertFromEur: true })} USD
                          </span>
                        )}
                      </div>
                      <div className={compact ? '' : 'text-right'}>
                        <span className="text-[10px] text-slate-500 block">Marge nette est.</span>
                        <span
                          className={`font-mono font-bold ${
                            po.estimatedMarginHt >= 0 ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {formatEur(po.estimatedMarginHt)}
                        </span>
                      </div>
                    </div>

                    {/* Translittération ASCII automatique (Fournisseurs Chine / Hors UE) */}
                    {(po.warehouseCountry === 'CN' || isNonEuOrChinaSupplier({ name: po.supplierName })) && (() => {
                      const recordedChanges: { field: string; label?: string; before: string; after: string }[] =
                        Array.isArray((po.apiPayload as any)?.transliterationChanges)
                          ? (po.apiPayload as any).transliterationChanges
                          : sanitizeAddressForSupplierApi(order.shippingAddress, true).changes;
                      return (
                        <div className="bg-amber-50/70 border border-amber-200 rounded-md p-2 text-[10px] space-y-1">
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <span className="font-bold text-amber-900">
                              Translittération ASCII (Chine / hors UE)
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-white border border-amber-200 text-[10px] font-semibold text-amber-800">
                              {recordedChanges.length > 0
                                ? `${recordedChanges.length} converti(s)`
                                : '100 % ASCII'}
                            </span>
                          </div>
                          {recordedChanges.length > 0 && (
                            <div className="grid grid-cols-1 gap-1 pt-0.5">
                              {recordedChanges.map((ch, i) => (
                                <div key={`${ch.field}_${i}`} className="bg-white/90 border border-amber-200/80 rounded px-2 py-0.5 font-mono text-[10px]">
                                  <span className="text-slate-500 font-sans">{ch.label || ch.field} : </span>
                                  <span className="line-through text-red-600">{ch.before}</span>
                                  <span className="mx-1 text-slate-400">→</span>
                                  <span className="font-semibold text-emerald-700">{ch.after}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {/* Bloc Numéros de suivi (1 ou plusieurs colis) */}
                    <div className="bg-white border border-slate-200 rounded-md p-2.5 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span className="text-[11px] font-bold text-slate-700 flex items-center gap-1">
                          <Truck className="w-3.5 h-3.5 text-emerald-700" />
                          <span>Suivi colis ({trackings.length})</span>
                        </span>
                        <div className="flex items-center gap-2">
                          {po.status === 'expediee' && canWrite && (
                            <button
                              type="button"
                              onClick={() => handleSyncPo(po, true)}
                              disabled={syncingId !== null}
                              className="text-[10px] font-medium text-indigo-700 hover:underline cursor-pointer disabled:opacity-50"
                            >
                              + Colis API
                            </button>
                          )}
                          {canWrite && (
                            <button
                              type="button"
                              onClick={() =>
                                addingTrackingPoId === po.id
                                  ? setAddingTrackingPoId(null)
                                  : openAddTracking(po)
                              }
                              className="text-[10px] font-semibold text-blue-700 hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                            >
                              <Plus className="w-3 h-3" />
                              <span>Ajouter suivi</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {trackings.length === 0 ? (
                        <div className="text-[10px] text-slate-500 italic">
                          En attente du n° de suivi fournisseur. Synchronisez via API ou ajoutez-le manuellement.
                        </div>
                      ) : (
                        <div className="space-y-1">
                          {trackings.map((t) => {
                            const trkHref = safeHref(t.trackingUrl);
                            return (
                              <div
                                key={t.id}
                                className="flex flex-wrap items-center justify-between gap-1.5 px-2 py-1 bg-emerald-50/70 border border-emerald-200 rounded text-[11px]"
                              >
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="px-1 py-0.5 text-[10px] font-semibold bg-white border border-emerald-200 text-emerald-900 rounded">
                                    {t.parcelLabel || 'Colis'}
                                  </span>
                                  <span className="font-semibold text-slate-800">{t.carrierName}</span>
                                  <span className="font-mono font-bold text-emerald-950">
                                    {t.trackingNumber}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => copyValue(`trk_${t.id}`, t.trackingNumber)}
                                    className="text-slate-500 hover:text-blue-700 cursor-pointer"
                                    title="Copier le numéro de suivi"
                                  >
                                    {copiedKey === `trk_${t.id}` ? (
                                      <Check className="w-3 h-3 text-emerald-700" />
                                    ) : (
                                      <Copy className="w-3 h-3" />
                                    )}
                                  </button>
                                </div>
                                <div className="flex items-center gap-1.5">
                                  {trkHref && (
                                    <a
                                      href={trkHref}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="text-[10px] font-semibold text-blue-700 hover:underline inline-flex items-center gap-0.5"
                                    >
                                      <span>Suivre</span>
                                      <ExternalLink className="w-2.5 h-2.5" />
                                    </a>
                                  )}
                                  {canWrite && (
                                    <button
                                      type="button"
                                      onClick={() => handleRemoveTracking(po, t.id)}
                                      className="text-slate-400 hover:text-red-600 cursor-pointer"
                                      title="Retirer ce numéro de suivi"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* Formulaire inline ajout numéro de suivi */}
                      {addingTrackingPoId === po.id && (
                        <div className="mt-2 p-2.5 bg-slate-50 border border-slate-200 rounded-md space-y-2">
                          <div className={`grid grid-cols-1 ${compact ? 'gap-1.5' : 'sm:grid-cols-4 gap-2'}`}>
                            <input
                              type="text"
                              value={newTracking.trackingNumber}
                              onChange={(e) =>
                                setNewTracking({ ...newTracking, trackingNumber: e.target.value })
                              }
                              placeholder="N° de suivi *"
                              className="px-2 py-1 text-xs font-mono border border-slate-300 rounded bg-white"
                            />
                            <input
                              type="text"
                              value={newTracking.carrierName}
                              onChange={(e) =>
                                setNewTracking({ ...newTracking, carrierName: e.target.value })
                              }
                              placeholder="Transporteur (ex: Colissimo)"
                              className="px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                            />
                            <input
                              type="text"
                              value={newTracking.parcelLabel}
                              onChange={(e) =>
                                setNewTracking({ ...newTracking, parcelLabel: e.target.value })
                              }
                              placeholder="Libellé (ex: Colis #2)"
                              className="px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                            />
                            <select
                              value={newTracking.status}
                              onChange={(e) =>
                                setNewTracking({
                                  ...newTracking,
                                  status: e.target.value as SupplierPoStatus,
                                })
                              }
                              className="px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                            >
                              <option value="expediee">Passer en Expédiée</option>
                              <option value="livree">Passer en Livrée</option>
                              <option value="en_preparation">Garder En préparation</option>
                            </select>
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <input
                              type="url"
                              value={newTracking.trackingUrl}
                              onChange={(e) =>
                                setNewTracking({ ...newTracking, trackingUrl: e.target.value })
                              }
                              placeholder="URL de suivi personnalisée (optionnel)"
                              className="flex-1 min-w-[160px] px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                            />
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setAddingTrackingPoId(null)}
                                className="px-2 py-1 text-xs text-slate-600 hover:bg-slate-200 rounded cursor-pointer"
                              >
                                Annuler
                              </button>
                              <button
                                type="button"
                                disabled={savingTracking}
                                onClick={() => handleSaveAddedTracking(po)}
                                className="px-2.5 py-1 text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white rounded cursor-pointer disabled:opacity-50"
                              >
                                {savingTracking ? 'Enregistrement…' : 'Enregistrer'}
                              </button>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Pied métadonnées */}
                    <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10px] text-slate-500 pt-0.5">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {new Date(po.orderedAt || po.createdAt).toLocaleString('fr-FR')} · {po.createdBy}
                      </span>
                      {po.lastSyncedAt && (
                        <span>
                          Synchro : {new Date(po.lastSyncedAt).toLocaleString('fr-FR')}
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Modale Commande Fournisseur Manuelle (trace employés + lien direct) */}
      {manualModalOpen && manualForm && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveManualOrder}
            className="bg-white border border-slate-200 rounded-xl shadow-2xl max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden"
          >
            <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <FilePlus2 className="w-4 h-4 text-blue-700" />
                  <span>Enregistrer une commande fournisseur manuelle ({order.reference})</span>
                </h3>
                <p className="text-[11px] text-slate-500">
                  Conservez une trace complète pour vos employés (fournisseur, n° de commande, date/heure, lien direct cliquable).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setManualModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Fournisseur enregistré (optionnel)</label>
                  <select
                    value={manualForm.supplierId ?? ''}
                    onChange={(e) => {
                      const sid = e.target.value ? Number(e.target.value) : null;
                      const found = suppliers.find((s) => s.id === sid);
                      setManualForm({
                        ...manualForm,
                        supplierId: sid,
                        supplierName: found ? found.name : manualForm.supplierName,
                      });
                    }}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
                  >
                    <option value="">-- Autre fournisseur / Saisie libre --</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.type})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Nom du fournisseur *</label>
                  <input
                    type="text"
                    required
                    value={manualForm.supplierName}
                    onChange={(e) => setManualForm({ ...manualForm, supplierName: e.target.value })}
                    placeholder="ex: AliExpress, Sunsky, Amazon Business..."
                    className="w-full px-3 py-2 border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">N° de commande fournisseur *</label>
                  <input
                    type="text"
                    required
                    value={manualForm.supplierOrderRef}
                    onChange={(e) => setManualForm({ ...manualForm, supplierOrderRef: e.target.value })}
                    placeholder="ex: AE-81928374651"
                    className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Date et heure de passage de commande *</label>
                  <input
                    type="datetime-local"
                    required
                    value={manualForm.orderedAt}
                    onChange={(e) => setManualForm({ ...manualForm, orderedAt: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">Lien direct vers la commande chez le fournisseur (cliquable pour les employés)</label>
                  <input
                    type="url"
                    value={manualForm.supplierOrderUrl}
                    onChange={(e) => setManualForm({ ...manualForm, supplierOrderUrl: e.target.value })}
                    placeholder="https://www.fournisseur.com/orders/123456"
                    className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Pays d’expédition</label>
                  <select
                    value={manualForm.warehouseCountry}
                    onChange={(e) => {
                      const wh = e.target.value;
                      setManualForm({
                        ...manualForm,
                        warehouseCountry: wh,
                        rioNumberUsed: wh === 'CN' && !manualForm.rioNumberUsed ? rioNumber : manualForm.rioNumberUsed,
                      });
                    }}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-md bg-white"
                  >
                    <option value="FR">France (FR)</option>
                    <option value="EU">Europe (UE)</option>
                    <option value="CN">Chine (CN — RIO/IOSS)</option>
                    <option value="US">International</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Transporteur</label>
                  <input
                    type="text"
                    value={manualForm.carrierName}
                    onChange={(e) => setManualForm({ ...manualForm, carrierName: e.target.value })}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Frais de port HT (€)</label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    value={manualForm.shippingCostHt}
                    onChange={(e) => setManualForm({ ...manualForm, shippingCostHt: Number(e.target.value) || 0 })}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-md font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Statut initial</label>
                  <select
                    value={manualForm.status}
                    onChange={(e) => setManualForm({ ...manualForm, status: e.target.value as SupplierPoStatus })}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-md bg-white"
                  >
                    <option value="confirmee">Confirmée fournisseur</option>
                    <option value="en_preparation">En préparation</option>
                    <option value="expediee">Expédiée</option>
                    <option value="livree">Livrée</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">N° de suivi colis (optionnel)</label>
                  <input
                    type="text"
                    value={manualForm.trackingNumber}
                    onChange={(e) => setManualForm({ ...manualForm, trackingNumber: e.target.value })}
                    placeholder="Si déjà connu..."
                    className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">N° RIO / IOSS utilisé (Import Chine)</label>
                  <input
                    type="text"
                    value={manualForm.rioNumberUsed}
                    onChange={(e) => setManualForm({ ...manualForm, rioNumberUsed: e.target.value })}
                    placeholder={rioNumber || 'ex: IM2500123456'}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono uppercase"
                  />
                </div>
              </div>

              {/* Sélection des produits inclus */}
              <div className="border border-slate-200 rounded-md overflow-hidden">
                <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 font-bold text-slate-700">
                  Articles commandés chez ce fournisseur
                </div>
                <div className="divide-y divide-slate-100">
                  {manualForm.items.map((it, idx) => (
                    <div key={it.orderItemId} className="px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                      <label className="flex items-center gap-2 cursor-pointer flex-1 min-w-[200px]">
                        <input
                          type="checkbox"
                          checked={it.selected}
                          onChange={(e) =>
                            setManualForm({
                              ...manualForm,
                              items: manualForm.items.map((x, i) => (i === idx ? { ...x, selected: e.target.checked } : x)),
                            })
                          }
                        />
                        <span className="font-medium text-slate-900">
                          {it.productName} {it.variantLabel ? `(${it.variantLabel})` : ''}
                        </span>
                      </label>
                      <div className="flex items-center gap-2">
                        <span className="text-slate-500">Qté</span>
                        <input
                          type="number"
                          min={1}
                          value={it.quantity}
                          onChange={(e) =>
                            setManualForm({
                              ...manualForm,
                              items: manualForm.items.map((x, i) => (i === idx ? { ...x, quantity: Math.max(1, Number(e.target.value) || 1) } : x)),
                            })
                          }
                          className="w-16 px-2 py-1 border border-slate-300 rounded font-mono text-center"
                        />
                        <span className="text-slate-500">Achat HT</span>
                        <input
                          type="number"
                          step="0.01"
                          min={0}
                          value={it.unitPurchaseHt}
                          onChange={(e) =>
                            setManualForm({
                              ...manualForm,
                              items: manualForm.items.map((x, i) => (i === idx ? { ...x, unitPurchaseHt: Number(e.target.value) || 0 } : x)),
                            })
                          }
                          className="w-24 px-2 py-1 border border-slate-300 rounded font-mono text-right"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Note interne / Consigne pour l’équipe</label>
                <textarea
                  rows={2}
                  value={manualForm.notes}
                  onChange={(e) => setManualForm({ ...manualForm, notes: e.target.value })}
                  placeholder="ex: Commandé en express sur le compte Pro, facture disponible dans le portail..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                />
              </div>
            </div>

            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setManualModalOpen(false)}
                className="px-3.5 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-700 rounded-md cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={savingManual}
                className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{savingManual ? 'Enregistrement...' : 'Enregistrer la commande manuelle'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modale Check & Commande Multi-Fournisseurs */}
      {checkModalOpen && (
        <SupplierOrderCheckModal
          order={order}
          canWrite={canWrite}
          onClose={() => setCheckModalOpen(false)}
          onOrdersCreated={onRefresh}
          onToast={onToast}
          onOpenManualOrder={(prefill) => {
            setCheckModalOpen(false);
            openManualOrderModal(prefill);
          }}
        />
      )}
    </div>
  );
};
