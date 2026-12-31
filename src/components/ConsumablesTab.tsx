import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Boxes,
  CheckCircle2,
  ExternalLink,
  Image as ImageIcon,
  Landmark,
  PackageCheck,
  Plus,
  RefreshCw,
  Search,
  ShoppingBag,
  Store,
  Trash2,
  Edit3,
  Truck,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { formatDateFr, formatDateTimeFr } from '../lib/dateFormat.ts';
import {
  formatEur,
  type BootstrapData,
  type ConsumableAlertLocation,
  type ConsumableAlertsSettings,
  type ConsumableCategory,
  type ConsumableItem,
  type ConsumableOrder,
  type ConsumableOrderStatus,
  type ConsumableSupplier,
} from '../types/erp.ts';
import type { DeleteRequest } from './ConfirmDeleteModal.tsx';

interface OverviewResponse {
  suppliers: ConsumableSupplier[];
  items: ConsumableItem[];
  orders: ConsumableOrder[];
  employees: Array<{ id: number; name: string; email: string; roleName: string; isActive: boolean }>;
  alertsSettings: ConsumableAlertsSettings;
  lowStockItems: ConsumableItem[];
  kpis: {
    totalItems: number;
    totalStockValueHt: number;
    lowStockCount: number;
    activeOrdersCount: number;
    totalIncomingUnits: number;
    ebpSyncedTotalHt: number;
  };
}

interface Props {
  data: BootstrapData;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  requestDelete: (req: DeleteRequest) => void;
  canWrite: boolean;
  canDelete: boolean;
}

type ConsoSubTab = 'catalog' | 'orders' | 'suppliers' | 'alerts_settings';

const CATEGORY_LABELS: Record<ConsumableCategory, string> = {
  envelope: 'Enveloppe à bulles / pochette',
  extra_flat: 'Boîte extra-plate (≤ 3 cm)',
  box: 'Carton / Caisse',
  tube: 'Tube d’expédition',
  tape: 'Scotch / Ruban adhésif',
  label_roll: 'Étiquettes d’impression',
  toner: 'Toner / Encre imprimante',
  protection: 'Calage / Film bulle',
  other: 'Autre consommable',
};

const PACKAGING_CATEGORIES = new Set<ConsumableCategory>(['envelope', 'extra_flat', 'box', 'tube']);

const ORDER_STATUS_META: Record<ConsumableOrderStatus, { label: string; badgeClass: string }> = {
  a_commander: { label: 'À commander', badgeClass: 'bg-amber-100 text-amber-900 border-amber-300' },
  en_cours: { label: 'En cours', badgeClass: 'bg-blue-100 text-blue-900 border-blue-300' },
  expediee: { label: 'Expédiée / En transit', badgeClass: 'bg-indigo-100 text-indigo-900 border-indigo-300' },
  recue_partiel: { label: 'Reçue partiellement', badgeClass: 'bg-purple-100 text-purple-900 border-purple-300' },
  recue: { label: 'Reçue en stock', badgeClass: 'bg-emerald-100 text-emerald-900 border-emerald-300' },
  annulee: { label: 'Annulée', badgeClass: 'bg-slate-200 text-slate-600 border-slate-300' },
};

const ALERT_LOCATION_OPTIONS: Array<{ id: ConsumableAlertLocation; label: string; desc: string }> = [
  { id: 'header_banner', label: 'Bandeau haut Back-Office', desc: 'Alerte visible en permanence sous l’en-tête avec accès direct.' },
  { id: 'sales_tools_badge', label: 'Badge onglet Consommables', desc: 'Compteur rouge affiché directement sur l’onglet Outils de ventes › Consommables.' },
  { id: 'dashboard_widget', label: 'Tableau de bord', desc: 'Bloc de vigilance affiché sur la page d’accueil pilotage.' },
  { id: 'login_toast', label: 'Notification à l’ouverture', desc: 'Affiche un message toast à la connexion de l’employé.' },
];

function safeExternalUrl(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const u = new URL(trimmed);
    if (u.protocol === 'http:' || u.protocol === 'https:') return u.toString();
    return null;
  } catch {
    return null;
  }
}

function safeImageSrc(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed;
  }
  return safeExternalUrl(trimmed);
}

function broadcastConsumablesUpdated() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('erp-consumables-updated'));
  }
}

export const ConsumablesTab: React.FC<Props> = ({
  data,
  onRefresh,
  onToast,
  requestDelete,
  canWrite,
  canDelete,
}) => {
  const [subTab, setSubTab] = useState<ConsoSubTab>('catalog');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [overview, setOverview] = useState<OverviewResponse | null>(null);

  // Filtres catalogue
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<string>('all');
  const [supFilter, setSupFilter] = useState<string>('all');
  const [onlyLowStock, setOnlyLowStock] = useState(false);

  // Filtres commandes
  const [orderStatusFilter, setOrderStatusFilter] = useState<string>('all');

  // Modales
  const [editingItem, setEditingItem] = useState<Partial<ConsumableItem> | null>(null);
  const [editingSupplier, setEditingSupplier] = useState<Partial<ConsumableSupplier> | null>(null);
  const [newOrderModalOpen, setNewOrderModalOpen] = useState(false);
  const [receivingOrder, setReceivingOrder] = useState<ConsumableOrder | null>(null);
  const [receiveQtyMap, setReceiveQtyMap] = useState<Record<number, number>>({});
  const [receiveSyncEbp, setReceiveSyncEbp] = useState(true);

  // Formulaire nouvelle commande
  const [orderForm, setOrderForm] = useState<{
    supplierId: number | '';
    supplierName: string;
    status: 'a_commander' | 'en_cours' | 'expediee';
    supplierOrderRef: string;
    carrierName: string;
    trackingNumber: string;
    trackingUrl: string;
    shippingCostHt: number;
    vatRate: number;
    expectedDate: string;
    notes: string;
    items: Array<{
      consumableId: number | null;
      sku: string;
      name: string;
      supplierProductRef: string;
      supplierProductUrl: string;
      qtyOrdered: number;
      unitPriceHt: number;
      vatRate: number;
    }>;
  }>({
    supplierId: '',
    supplierName: '',
    status: 'a_commander',
    supplierOrderRef: '',
    carrierName: '',
    trackingNumber: '',
    trackingUrl: '',
    shippingCostHt: 0,
    vatRate: 20,
    expectedDate: '',
    notes: '',
    items: [],
  });

  // Formulaire réglages notifications
  const [alertsForm, setAlertsForm] = useState<ConsumableAlertsSettings | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<OverviewResponse>('/api/consumables/overview');
      setOverview(res);
      setAlertsForm(res.alertsSettings);
    } catch (err: any) {
      onToast(err?.message || 'Erreur chargement Consommables.', 'error');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const filteredItems = useMemo(() => {
    if (!overview) return [];
    const q = search.trim().toLowerCase();
    return overview.items.filter((it) => {
      if (catFilter !== 'all' && it.category !== catFilter) return false;
      if (supFilter !== 'all' && String(it.supplierId || '') !== supFilter) return false;
      if (onlyLowStock && it.stockCurrent > it.alertThreshold) return false;
      if (!q) return true;
      return (
        it.name.toLowerCase().includes(q) ||
        it.sku.toLowerCase().includes(q) ||
        (it.supplierProductRef || '').toLowerCase().includes(q) ||
        (it.supplierName || '').toLowerCase().includes(q)
      );
    });
  }, [overview, search, catFilter, supFilter, onlyLowStock]);

  const filteredOrders = useMemo(() => {
    if (!overview) return [];
    return overview.orders.filter((o) => orderStatusFilter === 'all' || o.status === orderStatusFilter);
  }, [overview, orderStatusFilter]);

  const openNewConsumableModal = () => {
    const defaultSup = overview?.suppliers.find((s) => s.isDefault) || overview?.suppliers[0] || null;
    setEditingItem({
      sku: '',
      name: '',
      category: 'envelope',
      supplierId: defaultSup?.id || null,
      supplierProductRef: '',
      supplierProductUrl: defaultSup?.websiteUrl || '',
      photoUrl: '',
      purchasePriceHt: 0.25,
      vatRate: 20,
      purchasePriceTtc: 0.3,
      unitLabel: 'pièce',
      packQuantity: 100,
      stockCurrent: 0,
      alertThreshold: 10,
      maxLengthCm: 25,
      maxWidthCm: 18,
      maxHeightCm: 3,
      tareWeightGrams: 25,
      maxWeightKg: 2,
      isLettreSuivieCompatible: true,
      useInShippingHub: true,
      accountingAccount: '602600',
      notes: '',
      isActive: true,
    });
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem || !canWrite) return;
    setBusy(true);
    try {
      const payload = {
        sku: String(editingItem.sku || '').trim(),
        name: String(editingItem.name || '').trim(),
        category: editingItem.category || 'envelope',
        supplierId: editingItem.supplierId || null,
        supplierProductRef: editingItem.supplierProductRef || '',
        supplierProductUrl: editingItem.supplierProductUrl || '',
        photoUrl: editingItem.photoUrl || '',
        purchasePriceHt: Number(editingItem.purchasePriceHt || 0),
        vatRate: Number(editingItem.vatRate ?? 20),
        purchasePriceTtc: Number(editingItem.purchasePriceTtc ?? 0),
        unitLabel: editingItem.unitLabel || 'pièce',
        packQuantity: Math.max(1, Number(editingItem.packQuantity || 1)),
        stockCurrent: Math.max(0, Number(editingItem.stockCurrent || 0)),
        alertThreshold: Math.max(0, Number(editingItem.alertThreshold ?? 10)),
        maxLengthCm: Number(editingItem.maxLengthCm || 25),
        maxWidthCm: Number(editingItem.maxWidthCm || 18),
        maxHeightCm: Number(editingItem.maxHeightCm || 10),
        tareWeightGrams: Math.max(0, Math.round(Number(editingItem.tareWeightGrams || 0))),
        maxWeightKg: Number(editingItem.maxWeightKg || 5),
        isLettreSuivieCompatible: Boolean(editingItem.isLettreSuivieCompatible),
        useInShippingHub: Boolean(editingItem.useInShippingHub),
        accountingAccount: editingItem.accountingAccount || '602600',
        notes: editingItem.notes || '',
        isActive: editingItem.isActive !== false,
      };
      if (editingItem.id) {
        await apiFetch(`/api/consumables/items/${editingItem.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        onToast('Consommable mis à jour et synchronisé.');
      } else {
        await apiFetch('/api/consumables/items', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onToast('Consommable créé (et ajouté à Expéditions si emballage activé).');
      }
      setEditingItem(null);
      broadcastConsumablesUpdated();
      await loadOverview();
    } catch (err: any) {
      onToast(err?.message || 'Erreur sauvegarde consommable.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleAdjustStock = async (item: ConsumableItem, delta: number) => {
    if (!canWrite) return;
    try {
      await apiFetch(`/api/consumables/items/${item.id}/adjust-stock`, {
        method: 'POST',
        body: JSON.stringify({ delta }),
      });
      broadcastConsumablesUpdated();
      await loadOverview();
    } catch (err: any) {
      onToast(err?.message || 'Erreur mise à jour stock.', 'error');
    }
  };

  const openOrderForItem = (item?: ConsumableItem) => {
    const sup = item?.supplierId
      ? overview?.suppliers.find((s) => s.id === item.supplierId) || null
      : overview?.suppliers.find((s) => s.isDefault) || overview?.suppliers[0] || null;
    setOrderForm({
      supplierId: sup?.id || '',
      supplierName: sup?.name || '',
      status: 'a_commander',
      supplierOrderRef: '',
      carrierName: '',
      trackingNumber: '',
      trackingUrl: '',
      shippingCostHt: 0,
      vatRate: 20,
      expectedDate: '',
      notes: '',
      items: item
        ? [
            {
              consumableId: item.id,
              sku: item.sku,
              name: item.name,
              supplierProductRef: item.supplierProductRef || '',
              supplierProductUrl: item.supplierProductUrl || '',
              qtyOrdered: Math.max(1, item.packQuantity > 1 ? 1 : 20),
              unitPriceHt: item.packQuantity > 1 ? Number((item.purchasePriceHt * item.packQuantity).toFixed(2)) : item.purchasePriceHt,
              vatRate: item.vatRate || 20,
            },
          ]
        : [],
    });
    setNewOrderModalOpen(true);
  };

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWrite) return;
    if (orderForm.items.length === 0) {
      onToast('Ajoutez au moins un consommable à commander.', 'error');
      return;
    }
    setBusy(true);
    try {
      await apiFetch('/api/consumables/orders', {
        method: 'POST',
        body: JSON.stringify({
          supplierId: orderForm.supplierId ? Number(orderForm.supplierId) : null,
          supplierName: orderForm.supplierName || undefined,
          status: orderForm.status,
          supplierOrderRef: orderForm.supplierOrderRef,
          carrierName: orderForm.carrierName,
          trackingNumber: orderForm.trackingNumber,
          trackingUrl: orderForm.trackingUrl,
          shippingCostHt: Number(orderForm.shippingCostHt || 0),
          vatRate: Number(orderForm.vatRate ?? 20),
          expectedDate: orderForm.expectedDate,
          notes: orderForm.notes,
          items: orderForm.items,
        }),
      });
      onToast('Commande consommables enregistrée.');
      setNewOrderModalOpen(false);
      setSubTab('orders');
      broadcastConsumablesUpdated();
      await loadOverview();
      await onRefresh();
    } catch (err: any) {
      onToast(err?.message || 'Erreur création commande consommables.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateOrderStatus = async (orderId: number, status: ConsumableOrderStatus) => {
    if (!canWrite) return;
    try {
      await apiFetch(`/api/consumables/orders/${orderId}`, {
        method: 'PUT',
        body: JSON.stringify({ status }),
      });
      onToast('Statut de commande mis à jour.');
      broadcastConsumablesUpdated();
      await loadOverview();
    } catch (err: any) {
      onToast(err?.message || 'Erreur mise à jour statut.', 'error');
    }
  };

  const handleReceiveOrder = async (receiveAll: boolean) => {
    if (!receivingOrder || !canWrite) return;
    setBusy(true);
    try {
      const lines = receivingOrder.items.map((it) => ({
        orderItemId: it.id,
        qtyAddReceived: receiveQtyMap[it.id] || 0,
      }));
      const res = await apiFetch<{ status: string; totalUnitsAdded: number }>(`/api/consumables/orders/${receivingOrder.id}/receive`, {
        method: 'POST',
        body: JSON.stringify({
          receiveAllRemaining: receiveAll,
          lines: receiveAll ? undefined : lines,
          syncToEbp: receiveSyncEbp,
        }),
      });
      onToast(`Réception validée (+${res.totalUnitsAdded} lot(s)/unité(s) entrés en stock).`);
      setReceivingOrder(null);
      broadcastConsumablesUpdated();
      await loadOverview();
      await onRefresh();
    } catch (err: any) {
      onToast(err?.message || 'Erreur validation réception.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSyncOrderEbp = async (orderId: number) => {
    if (!canWrite) return;
    setBusy(true);
    try {
      const res = await apiFetch<{ pieceRef: string; alreadySynced: boolean }>(`/api/consumables/orders/${orderId}/sync-ebp`, {
        method: 'POST',
      });
      onToast(
        res.alreadySynced
          ? `Déjà comptabilisée sous ${res.pieceRef}.`
          : `Commande comptabilisée dans EBP (${res.pieceRef} — Journaux AC 602600/606400 + TVA 445660).`
      );
      await loadOverview();
      await onRefresh();
    } catch (err: any) {
      onToast(err?.message || 'Erreur synchronisation EBP.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSupplier || !canWrite) return;
    setBusy(true);
    try {
      if (editingSupplier.id) {
        await apiFetch(`/api/consumables/suppliers/${editingSupplier.id}`, {
          method: 'PUT',
          body: JSON.stringify(editingSupplier),
        });
        onToast('Fournisseur mis à jour.');
      } else {
        await apiFetch('/api/consumables/suppliers', {
          method: 'POST',
          body: JSON.stringify(editingSupplier),
        });
        onToast('Fournisseur consommables ajouté.');
      }
      setEditingSupplier(null);
      await loadOverview();
    } catch (err: any) {
      onToast(err?.message || 'Erreur sauvegarde fournisseur.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveAlertsSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!alertsForm || !canWrite) return;
    setBusy(true);
    try {
      await apiFetch('/api/consumables/alerts/settings', {
        method: 'PUT',
        body: JSON.stringify(alertsForm),
      });
      onToast('Paramètres d’alertes & automatisation enregistrés.');
      broadcastConsumablesUpdated();
      await loadOverview();
    } catch (err: any) {
      onToast(err?.message || 'Erreur sauvegarde alertes.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handlePhotoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!/^image\/(png|jpeg|jpg|webp|gif)$/i.test(file.type)) {
      onToast('Format image non supporté (PNG, JPG, WEBP ou GIF uniquement).', 'error');
      return;
    }
    if (file.size > 1_800_000) {
      onToast('Image trop lourde (max 1,8 Mo).', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      setEditingItem((prev) => (prev ? { ...prev, photoUrl: result } : prev));
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="space-y-4">
      {/* En-tête + 6 cartes KPI */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Boxes className="w-5 h-5 text-blue-700" />
              <span>Centrale Consommables, Fournisseurs d’Emballage &amp; Réapprovisionnements</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Enveloppes bulles, cartons, scotch, étiquettes 10×15, toners : stock en direct, arrivages, alertes configurables, synchro Compta EBP (602600/606400) et liaison directe avec Expéditions &amp; Étiquettes.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {canWrite && (
              <>
                <button
                  type="button"
                  onClick={() => openOrderForItem()}
                  className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold rounded-md flex items-center gap-1.5 cursor-pointer"
                >
                  <ShoppingBag className="w-3.5 h-3.5" />
                  <span>Commander chez un fournisseur</span>
                </button>
                <button
                  type="button"
                  onClick={openNewConsumableModal}
                  className="px-3 py-1.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold rounded-md flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Nouveau consommable</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => void loadOverview()}
              className="px-3 py-1.5 border border-slate-300 rounded-md bg-white hover:bg-slate-50 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Actualiser</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
            <div className="text-[11px] text-slate-600 font-semibold">Références suivies</div>
            <div className="text-xl font-black text-slate-900 font-mono mt-0.5">{overview?.kpis.totalItems ?? 0}</div>
            <div className="text-[10px] text-slate-500">Emballages &amp; fournitures</div>
          </div>
          <div className="p-3 rounded-lg bg-blue-50 border border-blue-200">
            <div className="text-[11px] text-blue-700 font-semibold">Valeur stock HT</div>
            <div className="text-xl font-black text-blue-950 font-mono mt-0.5">
              {formatEur(overview?.kpis.totalStockValueHt ?? 0)}
            </div>
            <div className="text-[10px] text-blue-700">Stock entrepôt valorisé</div>
          </div>
          <button
            type="button"
            onClick={() => {
              setSubTab('catalog');
              setOnlyLowStock((prev) => !prev);
            }}
            className={`p-3 rounded-lg border text-left cursor-pointer transition-colors ${
              (overview?.kpis.lowStockCount ?? 0) > 0
                ? 'bg-rose-50 border-rose-300 hover:bg-rose-100'
                : 'bg-emerald-50 border-emerald-200'
            }`}
          >
            <div className="text-[11px] font-bold flex items-center gap-1 text-rose-800">
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>Alertes stock bas</span>
            </div>
            <div className="text-xl font-black font-mono mt-0.5 text-rose-900">
              {overview?.kpis.lowStockCount ?? 0}
            </div>
            <div className="text-[10px] text-rose-700">Cliquer pour filtrer</div>
          </button>
          <div className="p-3 rounded-lg bg-amber-50 border border-amber-200">
            <div className="text-[11px] text-amber-800 font-semibold">Commandes en cours</div>
            <div className="text-xl font-black text-amber-950 font-mono mt-0.5">
              {overview?.kpis.activeOrdersCount ?? 0}
            </div>
            <div className="text-[10px] text-amber-800">À passer / En transit</div>
          </div>
          <div className="p-3 rounded-lg bg-indigo-50 border border-indigo-200">
            <div className="text-[11px] text-indigo-800 font-semibold">En cours d’arrivage</div>
            <div className="text-xl font-black text-indigo-950 font-mono mt-0.5">
              +{overview?.kpis.totalIncomingUnits ?? 0}
            </div>
            <div className="text-[10px] text-indigo-700">Lots/unités attendus</div>
          </div>
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200">
            <div className="text-[11px] text-emerald-800 font-semibold flex items-center gap-1">
              <Landmark className="w-3.5 h-3.5" />
              <span>Comptabilisé EBP HT</span>
            </div>
            <div className="text-xl font-black text-emerald-900 font-mono mt-0.5">
              {formatEur(overview?.kpis.ebpSyncedTotalHt ?? 0)}
            </div>
            <div className="text-[10px] text-emerald-700">Journal AC 602600/606400</div>
          </div>
        </div>

        {/* Navigation 4 sous-onglets */}
        <div className="flex flex-wrap gap-1.5 bg-slate-100 p-1.5 rounded-lg border border-slate-200 text-xs font-bold">
          {[
            { id: 'catalog' as const, label: `Stock & Catalogue (${overview?.items.length ?? 0})`, icon: <Boxes className="w-3.5 h-3.5" /> },
            { id: 'orders' as const, label: `Commandes & Arrivages (${overview?.orders.length ?? 0})`, icon: <Truck className="w-3.5 h-3.5" /> },
            { id: 'suppliers' as const, label: `Fournisseurs (${overview?.suppliers.length ?? 0})`, icon: <Store className="w-3.5 h-3.5" /> },
            { id: 'alerts_settings' as const, label: 'Alertes, Employés & Synchro EBP', icon: <Bell className="w-3.5 h-3.5" /> },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`px-3 py-1.5 rounded-md flex items-center gap-1.5 cursor-pointer transition-all ${
                subTab === t.id
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-700 bg-white/80 hover:bg-white border border-slate-200/80'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* ===================================================================== */}
      {/* SOUS-ONGLET 1 : CATALOGUE & STOCKS CONSOMMABLES                       */}
      {/* ===================================================================== */}
      {subTab === 'catalog' && (
        <div className="space-y-3 text-xs">
          <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Rechercher consommable, SKU, réf fournisseur..."
                className="w-full pl-8 pr-3 py-1.5 border border-slate-300 rounded-md"
              />
            </div>
            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              className="px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
            >
              <option value="all">Toutes catégories</option>
              {Object.entries(CATEGORY_LABELS).map(([k, lbl]) => (
                <option key={k} value={k}>
                  {lbl}
                </option>
              ))}
            </select>
            <select
              value={supFilter}
              onChange={(e) => setSupFilter(e.target.value)}
              className="px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
            >
              <option value="all">Tous fournisseurs</option>
              {(overview?.suppliers || []).map((s) => (
                <option key={s.id} value={String(s.id)}>
                  {s.name}
                </option>
              ))}
            </select>
            <label className="flex items-center gap-1.5 px-2.5 py-1.5 border border-slate-300 rounded-md bg-white cursor-pointer font-semibold">
              <input
                type="checkbox"
                checked={onlyLowStock}
                onChange={(e) => setOnlyLowStock(e.target.checked)}
              />
              <span className="text-rose-700">Stock bas uniquement</span>
            </label>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto shadow-xs">
            <table className="w-full text-left border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[11px]">
                <tr>
                  <th className="py-2.5 px-3">Consommable &amp; Photo</th>
                  <th className="py-2.5 px-3">Fournisseur &amp; Lien produit</th>
                  <th className="py-2.5 px-3">Prix HT / TTC</th>
                  <th className="py-2.5 px-3">Stock &amp; Seuil alerte</th>
                  <th className="py-2.5 px-3">En arrivage</th>
                  <th className="py-2.5 px-3">Expéditions / Compta</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredItems.map((item) => {
                  const isLow = item.stockCurrent <= item.alertThreshold;
                  const imgSrc = safeImageSrc(item.photoUrl);
                  const supProdUrl = safeExternalUrl(item.supplierProductUrl);
                  const supSiteUrl = safeExternalUrl(item.supplierWebsiteUrl);
                  const isPkg = PACKAGING_CATEGORIES.has(item.category);

                  return (
                    <tr key={item.id} className={isLow ? 'bg-rose-50/40' : 'hover:bg-slate-50'}>
                      <td className="py-2.5 px-3 align-top">
                        <div className="flex items-start gap-2.5">
                          <div className="w-11 h-11 rounded-lg border border-slate-200 bg-slate-100 flex items-center justify-center shrink-0 overflow-hidden">
                            {imgSrc ? (
                              <img src={imgSrc} alt={item.name} className="w-full h-full object-cover" />
                            ) : (
                              <ImageIcon className="w-4 h-4 text-slate-400" />
                            )}
                          </div>
                          <div>
                            <div className="font-bold text-slate-900">{item.name}</div>
                            <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                              <span className="font-mono text-[10px] px-1.5 py-0.5 bg-slate-100 border border-slate-200 rounded">
                                {item.sku}
                              </span>
                              <span className="text-[10px] text-slate-500">{CATEGORY_LABELS[item.category]}</span>
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-2.5 px-3 align-top space-y-0.5">
                        <div className="font-semibold text-slate-800">{item.supplierName || 'Non assigné'}</div>
                        {item.supplierProductRef && (
                          <div className="font-mono text-[10px] text-slate-500">Réf : {item.supplierProductRef}</div>
                        )}
                        <div className="flex flex-wrap gap-2">
                          {supProdUrl && (
                            <a
                              href={supProdUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[11px] text-blue-700 hover:underline inline-flex items-center gap-0.5 font-semibold"
                            >
                              <ExternalLink className="w-3 h-3" />
                              <span>Page produit</span>
                            </a>
                          )}
                          {supSiteUrl && !supProdUrl && (
                            <a
                              href={supSiteUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[11px] text-blue-700 hover:underline inline-flex items-center gap-0.5"
                            >
                              <ExternalLink className="w-3 h-3" />
                              <span>Site fournisseur</span>
                            </a>
                          )}
                        </div>
                      </td>

                      <td className="py-2.5 px-3 align-top font-mono">
                        <div className="font-bold text-slate-900">{formatEur(item.purchasePriceHt)} HT</div>
                        <div className="text-[10px] text-slate-500">
                          {formatEur(item.purchasePriceTtc)} TTC (TVA {item.vatRate} %)
                        </div>
                        <div className="text-[10px] text-slate-500">
                          Par {item.unitLabel} · lot de {item.packQuantity}
                        </div>
                      </td>

                      <td className="py-2.5 px-3 align-top">
                        <div className="flex items-center gap-1.5">
                          {canWrite && (
                            <button
                              type="button"
                              onClick={() => void handleAdjustStock(item, -1)}
                              className="w-6 h-6 rounded border border-slate-300 bg-white hover:bg-slate-100 font-bold cursor-pointer"
                            >
                              -
                            </button>
                          )}
                          <span
                            className={`px-2 py-0.5 rounded font-mono font-bold border ${
                              isLow
                                ? 'bg-rose-100 text-rose-900 border-rose-300'
                                : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            }`}
                          >
                            {item.stockCurrent} {item.unitLabel}
                          </span>
                          {canWrite && (
                            <button
                              type="button"
                              onClick={() => void handleAdjustStock(item, 1)}
                              className="w-6 h-6 rounded border border-slate-300 bg-white hover:bg-slate-100 font-bold cursor-pointer"
                            >
                              +
                            </button>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-500 mt-1">
                          Seuil alerte : ≤ {item.alertThreshold}
                          {isLow && (
                            <span className="ml-1 font-bold text-rose-700">
                              — Il ne reste que {item.stockCurrent} !
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="py-2.5 px-3 align-top">
                        {item.stockIncoming > 0 ? (
                          <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-900 border border-indigo-200 font-mono font-bold">
                            +{item.stockIncoming} lot(s)
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>

                      <td className="py-2.5 px-3 align-top space-y-1">
                        {isPkg && item.useInShippingHub ? (
                          <div>
                            <span className="px-1.5 py-0.5 rounded bg-blue-100 text-blue-900 font-bold text-[10px]">
                              Expéditions &amp; Étiquettes
                            </span>
                            <div className="text-[10px] font-mono text-slate-600 mt-0.5">
                              {item.maxLengthCm}×{item.maxWidthCm}×{item.maxHeightCm} cm · {item.tareWeightGrams}g · ≤{item.maxWeightKg}kg
                            </div>
                          </div>
                        ) : (
                          <span className="text-[10px] text-slate-500">Usage interne / bureau</span>
                        )}
                        <div className="text-[10px] font-mono text-slate-500">EBP : {item.accountingAccount}</div>
                      </td>

                      <td className="py-2.5 px-3 align-top text-right">
                        <div className="flex justify-end items-center gap-1">
                          {canWrite && (
                            <button
                              type="button"
                              onClick={() => openOrderForItem(item)}
                              className="px-2 py-1 rounded bg-emerald-700 hover:bg-emerald-800 text-white font-semibold cursor-pointer inline-flex items-center gap-1"
                              title="Créer une commande fournisseur pour réapprovisionner ce consommable"
                            >
                              <ShoppingBag className="w-3 h-3" />
                              <span>Commander</span>
                            </button>
                          )}
                          {canWrite && (
                            <button
                              type="button"
                              onClick={() => setEditingItem({ ...item })}
                              className="p-1.5 text-blue-700 hover:bg-blue-50 rounded cursor-pointer"
                              title="Modifier"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() =>
                                requestDelete({
                                  title: 'Supprimer ce consommable',
                                  itemName: item.name,
                                  canDelete,
                                  roleName: data.currentEmployee?.roleName,
                                  onConfirm: async () => {
                                    await apiFetch(`/api/consumables/items/${item.id}`, { method: 'DELETE' });
                                    onToast('Consommable supprimé.');
                                    broadcastConsumablesUpdated();
                                    await loadOverview();
                                  },
                                })
                              }
                              className="p-1.5 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                              title="Supprimer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filteredItems.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-400">
                      Aucun consommable trouvé.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* SOUS-ONGLET 2 : COMMANDES FOURNISSEURS, ARRIVAGES & SYNCHRO EBP       */}
      {/* ===================================================================== */}
      {subTab === 'orders' && (
        <div className="space-y-3 text-xs">
          <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {(['all', 'a_commander', 'en_cours', 'expediee', 'recue_partiel', 'recue', 'annulee'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setOrderStatusFilter(st)}
                  className={`px-2.5 py-1 rounded border font-semibold cursor-pointer ${
                    orderStatusFilter === st
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {st === 'all' ? 'Toutes' : ORDER_STATUS_META[st].label}
                </button>
              ))}
            </div>
            {canWrite && (
              <button
                type="button"
                onClick={() => openOrderForItem()}
                className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white font-bold rounded-md flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Nouvelle commande fournisseur</span>
              </button>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto shadow-xs">
            <table className="w-full text-left border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[11px]">
                <tr>
                  <th className="py-2.5 px-3">Commande / Date</th>
                  <th className="py-2.5 px-3">Fournisseur &amp; Réf</th>
                  <th className="py-2.5 px-3">Articles commandés / reçus</th>
                  <th className="py-2.5 px-3">Total HT / TTC</th>
                  <th className="py-2.5 px-3">Statut &amp; Arrivage</th>
                  <th className="py-2.5 px-3">Compta EBP</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredOrders.map((ord) => {
                  const meta = ORDER_STATUS_META[ord.status] || ORDER_STATUS_META.a_commander;
                  const trkUrl = safeExternalUrl(ord.trackingUrl);
                  const supUrl = safeExternalUrl(ord.supplierWebsiteUrl);

                  return (
                    <tr key={ord.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3 align-top">
                        <div className="font-mono font-bold text-slate-900">{ord.orderNumber}</div>
                        <div className="text-[10px] text-slate-500">{formatDateTimeFr(ord.createdAt)}</div>
                        {ord.expectedDate && (
                          <div className="text-[10px] text-indigo-700 font-semibold mt-0.5">
                            Prévu : {formatDateFr(ord.expectedDate)}
                          </div>
                        )}
                      </td>

                      <td className="py-2.5 px-3 align-top space-y-0.5">
                        <div className="font-bold text-slate-900">{ord.supplierName}</div>
                        {ord.supplierOrderRef && (
                          <div className="font-mono text-[10px] text-slate-600">Réf fourn. : {ord.supplierOrderRef}</div>
                        )}
                        {supUrl && (
                          <a
                            href={supUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[11px] text-blue-700 hover:underline inline-flex items-center gap-0.5"
                          >
                            <ExternalLink className="w-3 h-3" />
                            <span>Portail fournisseur</span>
                          </a>
                        )}
                        {ord.trackingNumber && (
                          <div className="text-[10px] font-mono text-indigo-800">
                            Suivi :{' '}
                            {trkUrl ? (
                              <a href={trkUrl} target="_blank" rel="noopener noreferrer" className="underline">
                                {ord.trackingNumber}
                              </a>
                            ) : (
                              ord.trackingNumber
                            )}
                          </div>
                        )}
                      </td>

                      <td className="py-2.5 px-3 align-top space-y-1">
                        {ord.items.map((it) => {
                          const pUrl = safeExternalUrl(it.supplierProductUrl);
                          return (
                            <div key={it.id} className="text-[11px]">
                              <span className="font-mono font-bold">
                                {it.qtyReceived}/{it.qtyOrdered}
                              </span>{' '}
                              <span>{it.name}</span>
                              {pUrl && (
                                <a
                                  href={pUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="ml-1 text-blue-700 hover:underline inline-flex items-center"
                                  title="Ouvrir fiche produit fournisseur"
                                >
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              )}
                            </div>
                          );
                        })}
                      </td>

                      <td className="py-2.5 px-3 align-top font-mono">
                        <div className="font-bold text-slate-900">{formatEur(ord.totalTtc)} TTC</div>
                        <div className="text-[10px] text-slate-500">
                          {formatEur(ord.totalHt)} HT (TVA {formatEur(ord.taxTotal)})
                        </div>
                      </td>

                      <td className="py-2.5 px-3 align-top space-y-1">
                        {canWrite && ord.status !== 'recue' && ord.status !== 'annulee' ? (
                          <select
                            value={ord.status}
                            onChange={(e) => void handleUpdateOrderStatus(ord.id, e.target.value as ConsumableOrderStatus)}
                            className={`px-2 py-1 rounded border font-bold text-[11px] cursor-pointer ${meta.badgeClass}`}
                          >
                            <option value="a_commander">À commander</option>
                            <option value="en_cours">En cours</option>
                            <option value="expediee">Expédiée / En transit</option>
                            <option value="annulee">Annulée</option>
                          </select>
                        ) : (
                          <span className={`inline-block px-2 py-0.5 rounded border font-bold text-[11px] ${meta.badgeClass}`}>
                            {meta.label}
                          </span>
                        )}
                        {ord.receivedAt && (
                          <div className="text-[10px] text-emerald-700">Reçue le {formatDateFr(ord.receivedAt)}</div>
                        )}
                      </td>

                      <td className="py-2.5 px-3 align-top">
                        {ord.ebpSynced ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-mono text-[10px] font-bold">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>EBP {ord.ebpPieceRef}</span>
                          </span>
                        ) : ord.status !== 'annulee' && canWrite ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleSyncOrderEbp(ord.id)}
                            className="px-2 py-1 rounded border border-indigo-300 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 font-bold text-[11px] cursor-pointer"
                          >
                            Sync EBP
                          </button>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>

                      <td className="py-2.5 px-3 align-top text-right">
                        <div className="flex justify-end items-center gap-1">
                          {canWrite && !['recue', 'annulee'].includes(ord.status) && (
                            <button
                              type="button"
                              onClick={() => {
                                const initMap: Record<number, number> = {};
                                for (const it of ord.items) {
                                  initMap[it.id] = Math.max(0, it.qtyOrdered - it.qtyReceived);
                                }
                                setReceiveQtyMap(initMap);
                                setReceiveSyncEbp(!ord.ebpSynced);
                                setReceivingOrder(ord);
                              }}
                              className="px-2.5 py-1 rounded bg-blue-700 hover:bg-blue-800 text-white font-bold cursor-pointer inline-flex items-center gap-1"
                            >
                              <PackageCheck className="w-3.5 h-3.5" />
                              <span>Réceptionner</span>
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() =>
                                requestDelete({
                                  title: 'Supprimer cette commande consommables',
                                  itemName: ord.orderNumber,
                                  canDelete,
                                  roleName: data.currentEmployee?.roleName,
                                  onConfirm: async () => {
                                    await apiFetch(`/api/consumables/orders/${ord.id}`, { method: 'DELETE' });
                                    onToast('Commande supprimée.');
                                    broadcastConsumablesUpdated();
                                    await loadOverview();
                                  },
                                })
                              }
                              className="p-1.5 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filteredOrders.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-400">
                      Aucune commande consommables pour le moment.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* SOUS-ONGLET 3 : FOURNISSEURS EMBALLAGES & CONSOMMABLES                */}
      {/* ===================================================================== */}
      {subTab === 'suppliers' && (
        <div className="space-y-3 text-xs">
          <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Fournisseurs d’emballages &amp; consommables pas chers pré-enregistrés</h3>
              <p className="text-[11px] text-slate-500">
                Tous nos fournisseurs recommandés (EnveloppeBulle, Verpacking, Toutembal, Harry Plast, Embaleo, BBA Emballages, RAJA) sont prêts avec leur compte EBP auxiliaire 401.
              </p>
            </div>
            {canWrite && (
              <button
                type="button"
                onClick={() =>
                  setEditingSupplier({
                    code: '',
                    name: '',
                    websiteUrl: 'https://',
                    contactEmail: '',
                    contactPhone: '',
                    accountNumberEbp: '401000',
                    auxiliaryAccount: '',
                    notes: '',
                    isDefault: false,
                    isActive: true,
                  })
                }
                className="px-3 py-1.5 bg-blue-700 hover:bg-blue-800 text-white font-bold rounded-md flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Ajouter un fournisseur</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {(overview?.suppliers || []).map((sup) => {
              const siteUrl = safeExternalUrl(sup.websiteUrl);
              return (
                <div key={sup.id} className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-3 shadow-xs">
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-bold text-sm text-slate-900 flex items-center gap-1.5">
                          <span>{sup.name}</span>
                          {sup.isDefault && (
                            <span className="px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 text-[10px] font-bold">Défaut</span>
                          )}
                        </div>
                        <div className="font-mono text-[10px] text-slate-500">
                          {sup.code} · Compte EBP {sup.accountNumberEbp} ({sup.auxiliaryAccount || '—'})
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        {canWrite && (
                          <button
                            type="button"
                            onClick={() => setEditingSupplier({ ...sup })}
                            className="p-1 text-blue-700 hover:bg-blue-50 rounded cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() =>
                              requestDelete({
                                title: 'Supprimer ce fournisseur consommables',
                                itemName: sup.name,
                                canDelete,
                                roleName: data.currentEmployee?.roleName,
                                onConfirm: async () => {
                                  await apiFetch(`/api/consumables/suppliers/${sup.id}`, { method: 'DELETE' });
                                  onToast('Fournisseur supprimé.');
                                  await loadOverview();
                                },
                              })
                            }
                            className="p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                    {sup.notes && <p className="text-[11px] text-slate-600 leading-relaxed">{sup.notes}</p>}
                    {(sup.contactEmail || sup.contactPhone) && (
                      <div className="text-[11px] text-slate-500">
                        {sup.contactEmail} {sup.contactPhone ? `· ${sup.contactPhone}` : ''}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                    {siteUrl ? (
                      <a
                        href={siteUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-blue-700 hover:underline font-bold inline-flex items-center gap-1"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Ouvrir le site</span>
                      </a>
                    ) : (
                      <span className="text-slate-400">Pas de site web</span>
                    )}
                    {canWrite && (
                      <button
                        type="button"
                        onClick={() => {
                          setOrderForm({
                            supplierId: sup.id,
                            supplierName: sup.name,
                            status: 'a_commander',
                            supplierOrderRef: '',
                            carrierName: '',
                            trackingNumber: '',
                            trackingUrl: '',
                            shippingCostHt: 0,
                            vatRate: 20,
                            expectedDate: '',
                            notes: '',
                            items: (overview?.items || [])
                              .filter((it) => it.supplierId === sup.id && it.stockCurrent <= it.alertThreshold)
                              .map((it) => ({
                                consumableId: it.id,
                                sku: it.sku,
                                name: it.name,
                                supplierProductRef: it.supplierProductRef || '',
                                supplierProductUrl: it.supplierProductUrl || '',
                                qtyOrdered: 1,
                                unitPriceHt: it.packQuantity > 1 ? Number((it.purchasePriceHt * it.packQuantity).toFixed(2)) : it.purchasePriceHt,
                                vatRate: it.vatRate || 20,
                              })),
                          });
                          setNewOrderModalOpen(true);
                        }}
                        className="px-2.5 py-1 rounded bg-emerald-50 border border-emerald-300 text-emerald-900 font-bold hover:bg-emerald-100 cursor-pointer"
                      >
                        Commander chez {sup.name.split(' ')[0]}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* SOUS-ONGLET 4 : ALERTES, EMPLACEMENTS, EMPLOYES & REGLES EBP          */}
      {/* ===================================================================== */}
      {subTab === 'alerts_settings' && alertsForm && (
        <form onSubmit={handleSaveAlertsSettings} className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
            <h3 className="text-sm font-bold text-slate-900 border-b border-slate-100 pb-2">
              Déclenchement des alertes stock bas &amp; automatisations
            </h3>

            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={alertsForm.enabled}
                onChange={(e) => setAlertsForm((s) => (s ? { ...s, enabled: e.target.checked } : s))}
              />
              <div>
                <div className="font-bold text-slate-900">Activer les alertes de seuil critique Consommables</div>
                <div className="text-slate-500">Alerte dès qu’un modèle (ex: il ne reste que 10 enveloppes à bulles) passe sous son seuil.</div>
              </div>
            </label>

            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={alertsForm.lowStockEmailEnabled}
                onChange={(e) => setAlertsForm((s) => (s ? { ...s, lowStockEmailEnabled: e.target.checked } : s))}
              />
              <div>
                <div className="font-bold text-slate-900">Envoyer un e-mail automatique aux employés sélectionnés</div>
                <div className="text-slate-500">Déclenché lorsqu’un stock descend sous son seuil d’alerte (via SMTP).</div>
              </div>
            </label>

            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={alertsForm.autoDecrementOnLabel}
                onChange={(e) => setAlertsForm((s) => (s ? { ...s, autoDecrementOnLabel: e.target.checked } : s))}
              />
              <div>
                <div className="font-bold text-slate-900">Décrémenter automatiquement le stock lors de l’édition d’étiquettes</div>
                <div className="text-slate-500">Chaque colis affranchi dans Expéditions &amp; Étiquettes retire 1 emballage du stock réel.</div>
              </div>
            </label>

            <div>
              <label className="block font-bold text-slate-800 mb-1">Synchronisation Comptabilité EBP (Journal AC)</label>
              <select
                value={alertsForm.autoBookEbpOnOrderOrReceipt}
                onChange={(e) =>
                  setAlertsForm((s) => (s ? { ...s, autoBookEbpOnOrderOrReceipt: e.target.value as any } : s))
                }
                className="w-full px-3 py-1.5 border border-slate-300 rounded bg-white font-semibold"
              >
                <option value="on_receipt">Automatique à la réception de la commande (Recommandé)</option>
                <option value="on_order">Automatique dès le passage en cours / expédiée</option>
                <option value="manual">Manuelle (via le bouton Sync EBP uniquement)</option>
              </select>
            </div>

            <div className="pt-2 border-t border-slate-100 space-y-2">
              <div className="font-bold text-slate-900">Emplacements d’affichage des alertes visuelles :</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {ALERT_LOCATION_OPTIONS.map((loc) => {
                  const checked = alertsForm.displayLocations.includes(loc.id);
                  return (
                    <label
                      key={loc.id}
                      className={`p-2.5 rounded-lg border cursor-pointer flex items-start gap-2 ${
                        checked ? 'bg-blue-50 border-blue-300' : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      <input
                        type="checkbox"
                        className="mt-0.5"
                        checked={checked}
                        onChange={(e) => {
                          setAlertsForm((s) => {
                            if (!s) return s;
                            const next = e.target.checked
                              ? Array.from(new Set([...s.displayLocations, loc.id]))
                              : s.displayLocations.filter((x) => x !== loc.id);
                            return { ...s, displayLocations: next };
                          });
                        }}
                      />
                      <div>
                        <div className="font-bold text-slate-900">{loc.label}</div>
                        <div className="text-[10px] text-slate-500">{loc.desc}</div>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <h3 className="text-sm font-bold text-slate-900 border-b border-slate-100 pb-2">
                Employés destinataires des notifications Consommables
              </h3>
              <label className="flex items-center gap-2 cursor-pointer font-bold text-slate-900 bg-slate-50 p-2.5 rounded border border-slate-200">
                <input
                  type="checkbox"
                  checked={alertsForm.notifyAllEmployees}
                  onChange={(e) => setAlertsForm((s) => (s ? { ...s, notifyAllEmployees: e.target.checked } : s))}
                />
                <span>Notifier tous les employés actifs (Magasiniers &amp; Admin)</span>
              </label>

              {!alertsForm.notifyAllEmployees && (
                <div className="space-y-1.5 max-h-64 overflow-y-auto border border-slate-200 rounded-lg p-2.5">
                  <div className="text-[11px] font-semibold text-slate-600 mb-1">
                    Sélectionnez les employés qui verront et recevront les alertes :
                  </div>
                  {(overview?.employees || []).map((emp) => {
                    const checked = alertsForm.notifyEmployeeIds.includes(emp.id);
                    return (
                      <label key={emp.id} className="flex items-center justify-between p-1.5 rounded hover:bg-slate-50 cursor-pointer">
                        <div className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              setAlertsForm((s) => {
                                if (!s) return s;
                                const next = e.target.checked
                                  ? Array.from(new Set([...s.notifyEmployeeIds, emp.id]))
                                  : s.notifyEmployeeIds.filter((id) => id !== emp.id);
                                return { ...s, notifyEmployeeIds: next };
                              });
                            }}
                          />
                          <span className="font-semibold text-slate-900">{emp.name}</span>
                          <span className="text-slate-500">({emp.email})</span>
                        </div>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">{emp.roleName}</span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="flex justify-end pt-2 border-t border-slate-100">
              <button
                type="submit"
                disabled={busy || !canWrite}
                className="px-5 py-2 bg-blue-700 hover:bg-blue-800 text-white font-bold rounded-md cursor-pointer disabled:opacity-45"
              >
                Enregistrer les règles d’alertes &amp; EBP
              </button>
            </div>
          </div>
        </form>
      )}

      {/* ===================================================================== */}
      {/* MODALE CRÉATION / ÉDITION CONSOMMABLE                                */}
      {/* ===================================================================== */}
      {editingItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveItem}
            className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden text-xs"
          >
            <div className="px-5 py-3 bg-slate-900 text-white flex items-center justify-between">
              <div className="font-bold text-sm">
                {editingItem.id ? `Modifier : ${editingItem.name}` : 'Créer un nouveau consommable'}
              </div>
              <button type="button" onClick={() => setEditingItem(null)} className="text-slate-300 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-0.5">Code / SKU *</label>
                  <input
                    type="text"
                    required
                    disabled={Boolean(editingItem.id)}
                    value={editingItem.sku || ''}
                    onChange={(e) => setEditingItem((p) => ({ ...p, sku: e.target.value.toUpperCase() }))}
                    placeholder="ENV_BULLE_D4"
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono disabled:bg-slate-100"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-0.5">Désignation *</label>
                  <input
                    type="text"
                    required
                    value={editingItem.name || ''}
                    onChange={(e) => setEditingItem((p) => ({ ...p, name: e.target.value }))}
                    placeholder="Enveloppe bulle taille D4 (20×27×3 cm)"
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-0.5">Catégorie *</label>
                  <select
                    value={editingItem.category || 'envelope'}
                    onChange={(e) => {
                      const cat = e.target.value as ConsumableCategory;
                      const isPkg = PACKAGING_CATEGORIES.has(cat);
                      setEditingItem((p) => ({
                        ...p,
                        category: cat,
                        useInShippingHub: isPkg ? true : false,
                        accountingAccount: isPkg || cat === 'tape' || cat === 'protection' ? '602600' : '606400',
                      }));
                    }}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                  >
                    {Object.entries(CATEGORY_LABELS).map(([k, lbl]) => (
                      <option key={k} value={k}>
                        {lbl}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-0.5">Fournisseur habituel</label>
                  <select
                    value={editingItem.supplierId ?? ''}
                    onChange={(e) => {
                      const sid = e.target.value ? Number(e.target.value) : null;
                      const sup = overview?.suppliers.find((s) => s.id === sid);
                      setEditingItem((p) => ({
                        ...p,
                        supplierId: sid,
                        supplierProductUrl: p?.supplierProductUrl || sup?.websiteUrl || '',
                      }));
                    }}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                  >
                    <option value="">Non assigné</option>
                    {(overview?.suppliers || []).map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-0.5">Réf. fournisseur</label>
                  <input
                    type="text"
                    value={editingItem.supplierProductRef || ''}
                    onChange={(e) => setEditingItem((p) => ({ ...p, supplierProductRef: e.target.value }))}
                    placeholder="EB-D4-100"
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-0.5">Lien page produit fournisseur (https://...)</label>
                  <input
                    type="url"
                    value={editingItem.supplierProductUrl || ''}
                    onChange={(e) => setEditingItem((p) => ({ ...p, supplierProductUrl: e.target.value }))}
                    placeholder="https://www.enveloppebulle.com/..."
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-0.5">Compte comptable EBP</label>
                  <input
                    type="text"
                    value={editingItem.accountingAccount || '602600'}
                    onChange={(e) => setEditingItem((p) => ({ ...p, accountingAccount: e.target.value }))}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono"
                  />
                </div>

                <div className="md:col-span-3 grid grid-cols-1 md:grid-cols-12 gap-2 items-center bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                  <div className="md:col-span-2 flex justify-center">
                    <div className="w-16 h-16 rounded-lg border border-slate-300 bg-white overflow-hidden flex items-center justify-center">
                      {safeImageSrc(editingItem.photoUrl) ? (
                        <img src={safeImageSrc(editingItem.photoUrl)!} alt="Aperçu" className="w-full h-full object-cover" />
                      ) : (
                        <ImageIcon className="w-6 h-6 text-slate-300" />
                      )}
                    </div>
                  </div>
                  <div className="md:col-span-6">
                    <label className="block font-semibold text-slate-700 mb-0.5">Photo URL du consommable</label>
                    <input
                      type="text"
                      value={editingItem.photoUrl || ''}
                      onChange={(e) => setEditingItem((p) => ({ ...p, photoUrl: e.target.value }))}
                      placeholder="https://... ou importez un fichier ci-contre"
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                    />
                  </div>
                  <div className="md:col-span-4">
                    <label className="block font-semibold text-slate-700 mb-0.5">Importer image locale</label>
                    <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={handlePhotoFileChange} className="w-full text-[11px]" />
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-0.5">Prix unitaire HT (€)</label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    required
                    value={editingItem.purchasePriceHt ?? 0}
                    onChange={(e) => {
                      const ht = Number(e.target.value) || 0;
                      const vat = Number(editingItem.vatRate ?? 20);
                      setEditingItem((p) => ({
                        ...p,
                        purchasePriceHt: ht,
                        purchasePriceTtc: Number((ht * (1 + vat / 100)).toFixed(2)),
                      }));
                    }}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-0.5">TVA (%)</label>
                  <input
                    type="number"
                    step="0.1"
                    min={0}
                    value={editingItem.vatRate ?? 20}
                    onChange={(e) => {
                      const vat = Number(e.target.value) || 0;
                      const ht = Number(editingItem.purchasePriceHt ?? 0);
                      setEditingItem((p) => ({
                        ...p,
                        vatRate: vat,
                        purchasePriceTtc: Number((ht * (1 + vat / 100)).toFixed(2)),
                      }));
                    }}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-0.5">Prix unitaire TTC (€)</label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    value={editingItem.purchasePriceTtc ?? 0}
                    onChange={(e) => {
                      const ttc = Number(e.target.value) || 0;
                      const vat = Number(editingItem.vatRate ?? 20);
                      setEditingItem((p) => ({
                        ...p,
                        purchasePriceTtc: ttc,
                        purchasePriceHt: Number((ttc / (1 + vat / 100)).toFixed(2)),
                      }));
                    }}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono font-bold"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-0.5">Stock actuel</label>
                  <input
                    type="number"
                    min={0}
                    value={editingItem.stockCurrent ?? 0}
                    onChange={(e) => setEditingItem((p) => ({ ...p, stockCurrent: Number(e.target.value) || 0 }))}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-0.5">Seuil d’alerte (ex: 10)</label>
                  <input
                    type="number"
                    min={0}
                    value={editingItem.alertThreshold ?? 10}
                    onChange={(e) => setEditingItem((p) => ({ ...p, alertThreshold: Number(e.target.value) || 0 }))}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono text-rose-700 font-bold"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-0.5">Conditionnement / Unité</label>
                  <div className="flex gap-1.5">
                    <input
                      type="number"
                      min={1}
                      value={editingItem.packQuantity ?? 1}
                      onChange={(e) => setEditingItem((p) => ({ ...p, packQuantity: Math.max(1, Number(e.target.value) || 1) }))}
                      className="w-20 px-2 py-1.5 border border-slate-300 rounded font-mono"
                      title="Nombre d'unités reçues par lot commandé"
                    />
                    <input
                      type="text"
                      value={editingItem.unitLabel || 'pièce'}
                      onChange={(e) => setEditingItem((p) => ({ ...p, unitLabel: e.target.value }))}
                      className="flex-1 px-2 py-1.5 border border-slate-300 rounded"
                    />
                  </div>
                </div>
              </div>

              {/* Dimensions & liaison Centre Expéditions */}
              <div className="p-3 rounded-lg bg-blue-50/70 border border-blue-200 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="flex items-center gap-2 font-bold text-blue-950 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(editingItem.useInShippingHub)}
                      onChange={(e) => setEditingItem((p) => ({ ...p, useInShippingHub: e.target.checked }))}
                    />
                    <span>Synchroniser dans « Expéditions &amp; Étiquettes » (suggestion auto selon dimensions/poids produit)</span>
                  </label>
                  <label className="flex items-center gap-1.5 font-semibold text-amber-900 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(editingItem.isLettreSuivieCompatible)}
                      onChange={(e) => setEditingItem((p) => ({ ...p, isLettreSuivieCompatible: e.target.checked }))}
                    />
                    <span>Compatible Lettre Suivie (≤ 3 cm)</span>
                  </label>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  <div>
                    <label className="block text-slate-600 mb-0.5">Longueur max (cm)</label>
                    <input
                      type="number"
                      step="0.5"
                      value={editingItem.maxLengthCm ?? 25}
                      onChange={(e) => setEditingItem((p) => ({ ...p, maxLengthCm: Number(e.target.value) || 1 }))}
                      className="w-full px-2 py-1 border border-slate-300 rounded bg-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-0.5">Largeur max (cm)</label>
                    <input
                      type="number"
                      step="0.5"
                      value={editingItem.maxWidthCm ?? 18}
                      onChange={(e) => setEditingItem((p) => ({ ...p, maxWidthCm: Number(e.target.value) || 1 }))}
                      className="w-full px-2 py-1 border border-slate-300 rounded bg-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-0.5">Épais. / Haut. (cm)</label>
                    <input
                      type="number"
                      step="0.2"
                      value={editingItem.maxHeightCm ?? 3}
                      onChange={(e) => setEditingItem((p) => ({ ...p, maxHeightCm: Number(e.target.value) || 0.5 }))}
                      className="w-full px-2 py-1 border border-slate-300 rounded bg-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-0.5">Tare à vide (g)</label>
                    <input
                      type="number"
                      value={editingItem.tareWeightGrams ?? 25}
                      onChange={(e) => setEditingItem((p) => ({ ...p, tareWeightGrams: Number(e.target.value) || 0 }))}
                      className="w-full px-2 py-1 border border-slate-300 rounded bg-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-0.5">Poids max (kg)</label>
                    <input
                      type="number"
                      step="0.1"
                      value={editingItem.maxWeightKg ?? 2}
                      onChange={(e) => setEditingItem((p) => ({ ...p, maxWeightKg: Number(e.target.value) || 0.5 }))}
                      className="w-full px-2 py-1 border border-slate-300 rounded bg-white font-mono"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-0.5">Notes internes</label>
                <textarea
                  rows={2}
                  value={editingItem.notes || ''}
                  onChange={(e) => setEditingItem((p) => ({ ...p, notes: e.target.value }))}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                />
              </div>
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button type="button" onClick={() => setEditingItem(null)} className="px-4 py-1.5 border border-slate-300 rounded cursor-pointer">
                Annuler
              </button>
              <button type="submit" disabled={busy} className="px-5 py-1.5 bg-blue-700 hover:bg-blue-800 text-white font-bold rounded cursor-pointer">
                Enregistrer le consommable
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODALE NOUVELLE COMMANDE CONSOMMABLES                                 */}
      {/* ===================================================================== */}
      {newOrderModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateOrder}
            className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden text-xs"
          >
            <div className="px-5 py-3 bg-slate-900 text-white flex items-center justify-between">
              <div className="font-bold text-sm">Nouvelle commande d’achat Consommables chez Fournisseur</div>
              <button type="button" onClick={() => setNewOrderModalOpen(false)} className="text-slate-300 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                <div>
                  <label className="block font-semibold text-slate-700 mb-0.5">Fournisseur</label>
                  <select
                    value={orderForm.supplierId}
                    onChange={(e) => {
                      const sid = e.target.value ? Number(e.target.value) : '';
                      const sup = overview?.suppliers.find((s) => s.id === sid);
                      setOrderForm((f) => ({
                        ...f,
                        supplierId: sid,
                        supplierName: sup?.name || f.supplierName,
                      }));
                    }}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white font-semibold"
                  >
                    <option value="">Fournisseur libre...</option>
                    {(overview?.suppliers || []).map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-0.5">État de la commande</label>
                  <select
                    value={orderForm.status}
                    onChange={(e) => setOrderForm((f) => ({ ...f, status: e.target.value as any }))}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                  >
                    <option value="a_commander">À commander (brouillon)</option>
                    <option value="en_cours">Commandée / En cours</option>
                    <option value="expediee">Expédiée / En transit</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-0.5">N° commande fournisseur</label>
                  <input
                    type="text"
                    value={orderForm.supplierOrderRef}
                    onChange={(e) => setOrderForm((f) => ({ ...f, supplierOrderRef: e.target.value }))}
                    placeholder="FA-2026-..."
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-0.5">Frais de port HT (€)</label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    value={orderForm.shippingCostHt}
                    onChange={(e) => setOrderForm((f) => ({ ...f, shippingCostHt: Number(e.target.value) || 0 }))}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-0.5">Date livraison prévue</label>
                  <input
                    type="date"
                    value={orderForm.expectedDate}
                    onChange={(e) => setOrderForm((f) => ({ ...f, expectedDate: e.target.value }))}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-0.5">N° de suivi colis fournisseur</label>
                  <input
                    type="text"
                    value={orderForm.trackingNumber}
                    onChange={(e) => setOrderForm((f) => ({ ...f, trackingNumber: e.target.value }))}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono"
                  />
                </div>
              </div>

              {/* Ajout rapide depuis catalogue consommables */}
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-slate-800">Lignes de commande consommables :</span>
                  <select
                    value=""
                    onChange={(e) => {
                      const cid = Number(e.target.value);
                      const c = overview?.items.find((x) => x.id === cid);
                      if (!c) return;
                      setOrderForm((f) => ({
                        ...f,
                        items: [
                          ...f.items,
                          {
                            consumableId: c.id,
                            sku: c.sku,
                            name: c.name,
                            supplierProductRef: c.supplierProductRef || '',
                            supplierProductUrl: c.supplierProductUrl || '',
                            qtyOrdered: 1,
                            unitPriceHt: c.packQuantity > 1 ? Number((c.purchasePriceHt * c.packQuantity).toFixed(2)) : c.purchasePriceHt,
                            vatRate: c.vatRate || 20,
                          },
                        ],
                      }));
                    }}
                    className="px-2.5 py-1 border border-blue-300 bg-white text-blue-800 font-semibold rounded"
                  >
                    <option value="">+ Ajouter un consommable du catalogue...</option>
                    {(overview?.items || []).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} (Stock: {c.stockCurrent} · Lot ×{c.packQuantity})
                      </option>
                    ))}
                  </select>
                </div>

                {orderForm.items.map((ln, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center bg-white p-2 rounded border border-slate-200">
                    <input
                      type="text"
                      value={ln.name}
                      onChange={(e) =>
                        setOrderForm((f) => {
                          const arr = [...f.items];
                          arr[idx] = { ...arr[idx], name: e.target.value };
                          return { ...f, items: arr };
                        })
                      }
                      className="col-span-5 px-2 py-1 border border-slate-300 rounded"
                    />
                    <div className="col-span-2">
                      <input
                        type="number"
                        min={1}
                        value={ln.qtyOrdered}
                        onChange={(e) =>
                          setOrderForm((f) => {
                            const arr = [...f.items];
                            arr[idx] = { ...arr[idx], qtyOrdered: Math.max(1, Number(e.target.value) || 1) };
                            return { ...f, items: arr };
                          })
                        }
                        className="w-full px-2 py-1 border border-slate-300 rounded font-mono"
                        title="Quantité (nb de lots ou unités)"
                      />
                    </div>
                    <div className="col-span-2">
                      <input
                        type="number"
                        step="0.01"
                        min={0}
                        value={ln.unitPriceHt}
                        onChange={(e) =>
                          setOrderForm((f) => {
                            const arr = [...f.items];
                            arr[idx] = { ...arr[idx], unitPriceHt: Number(e.target.value) || 0 };
                            return { ...f, items: arr };
                          })
                        }
                        className="w-full px-2 py-1 border border-slate-300 rounded font-mono"
                        title="Prix unitaire HT (€)"
                      />
                    </div>
                    <div className="col-span-2 font-mono font-bold text-right">
                      {formatEur(ln.qtyOrdered * ln.unitPriceHt)} HT
                    </div>
                    <div className="col-span-1 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          setOrderForm((f) => ({ ...f, items: f.items.filter((_, i) => i !== idx) }))
                        }
                        className="text-rose-600 p-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
              <div className="font-mono font-bold text-slate-900">
                Total HT :{' '}
                {formatEur(
                  orderForm.items.reduce((s, it) => s + it.qtyOrdered * it.unitPriceHt, 0) +
                    Number(orderForm.shippingCostHt || 0)
                )}
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={() => setNewOrderModalOpen(false)} className="px-4 py-1.5 border border-slate-300 rounded cursor-pointer">
                  Annuler
                </button>
                <button type="submit" disabled={busy} className="px-5 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white font-bold rounded cursor-pointer">
                  Créer la commande
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODALE RÉCEPTION DE COMMANDE CONSOMMABLES (+ STOCK + EBP)             */}
      {/* ===================================================================== */}
      {receivingOrder && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-2xl overflow-hidden text-xs">
            <div className="px-5 py-3 bg-slate-900 text-white flex items-center justify-between">
              <div className="font-bold text-sm">Réception commande — {receivingOrder.orderNumber}</div>
              <button type="button" onClick={() => setReceivingOrder(null)} className="text-slate-300 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <div className="space-y-2">
                {receivingOrder.items.map((it) => {
                  const rem = Math.max(0, it.qtyOrdered - it.qtyReceived);
                  return (
                    <div key={it.id} className="flex items-center justify-between gap-3 p-2.5 rounded border border-slate-200 bg-slate-50">
                      <div>
                        <div className="font-bold text-slate-900">{it.name}</div>
                        <div className="text-[11px] text-slate-500">
                          Commandé : {it.qtyOrdered} · Déjà reçu : {it.qtyReceived} · Reste : {rem}
                        </div>
                      </div>
                      <input
                        type="number"
                        min={0}
                        max={rem}
                        value={receiveQtyMap[it.id] ?? 0}
                        onChange={(e) =>
                          setReceiveQtyMap((m) => ({
                            ...m,
                            [it.id]: Math.min(rem, Math.max(0, Number(e.target.value) || 0)),
                          }))
                        }
                        className="w-24 px-2.5 py-1.5 border border-slate-300 rounded bg-white font-mono font-bold text-right"
                      />
                    </div>
                  );
                })}
              </div>
              <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-800 pt-1">
                <input
                  type="checkbox"
                  checked={receiveSyncEbp}
                  onChange={(e) => setReceiveSyncEbp(e.target.checked)}
                />
                <span>Comptabiliser automatiquement cette facture d’achat dans Compta EBP (Journal AC)</span>
              </label>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button type="button" onClick={() => setReceivingOrder(null)} className="px-4 py-1.5 border border-slate-300 rounded cursor-pointer">
                Annuler
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleReceiveOrder(false)}
                className="px-4 py-1.5 bg-blue-700 hover:bg-blue-800 text-white font-bold rounded cursor-pointer"
              >
                Valider les quantités saisies
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleReceiveOrder(true)}
                className="px-4 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white font-bold rounded cursor-pointer"
              >
                Tout réceptionner
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODALE AJOUT / ÉDITION FOURNISSEUR CONSOMMABLES                       */}
      {/* ===================================================================== */}
      {editingSupplier && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <form onSubmit={handleSaveSupplier} className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-lg p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <div className="font-bold text-sm">{editingSupplier.id ? 'Modifier fournisseur' : 'Nouveau fournisseur consommables'}</div>
              <button type="button" onClick={() => setEditingSupplier(null)} className="text-slate-400 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block font-semibold mb-0.5">Code interne *</label>
                <input
                  type="text"
                  required
                  disabled={Boolean(editingSupplier.id)}
                  value={editingSupplier.code || ''}
                  onChange={(e) => setEditingSupplier((s) => ({ ...s, code: e.target.value.toUpperCase() }))}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block font-semibold mb-0.5">Nom *</label>
                <input
                  type="text"
                  required
                  value={editingSupplier.name || ''}
                  onChange={(e) => setEditingSupplier((s) => ({ ...s, name: e.target.value }))}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                />
              </div>
              <div className="col-span-2">
                <label className="block font-semibold mb-0.5">Site web (https://...)</label>
                <input
                  type="url"
                  value={editingSupplier.websiteUrl || ''}
                  onChange={(e) => setEditingSupplier((s) => ({ ...s, websiteUrl: e.target.value }))}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block font-semibold mb-0.5">Compte EBP (401000)</label>
                <input
                  type="text"
                  value={editingSupplier.accountNumberEbp || '401000'}
                  onChange={(e) => setEditingSupplier((s) => ({ ...s, accountNumberEbp: e.target.value }))}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold mb-0.5">Compte auxiliaire</label>
                <input
                  type="text"
                  value={editingSupplier.auxiliaryAccount || ''}
                  onChange={(e) => setEditingSupplier((s) => ({ ...s, auxiliaryAccount: e.target.value }))}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold mb-0.5">E-mail contact</label>
                <input
                  type="email"
                  value={editingSupplier.contactEmail || ''}
                  onChange={(e) => setEditingSupplier((s) => ({ ...s, contactEmail: e.target.value }))}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block font-semibold mb-0.5">Téléphone</label>
                <input
                  type="text"
                  value={editingSupplier.contactPhone || ''}
                  onChange={(e) => setEditingSupplier((s) => ({ ...s, contactPhone: e.target.value }))}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                />
              </div>
              <div className="col-span-2">
                <label className="block font-semibold mb-0.5">Notes</label>
                <textarea
                  rows={2}
                  value={editingSupplier.notes || ''}
                  onChange={(e) => setEditingSupplier((s) => ({ ...s, notes: e.target.value }))}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditingSupplier(null)} className="px-3 py-1.5 border border-slate-300 rounded cursor-pointer">
                Annuler
              </button>
              <button type="submit" disabled={busy} className="px-4 py-1.5 bg-blue-700 text-white font-bold rounded cursor-pointer">
                Enregistrer
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
