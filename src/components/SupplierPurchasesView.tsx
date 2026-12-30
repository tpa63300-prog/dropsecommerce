import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  PackagePlus,
  Search,
  Plus,
  Trash2,
  FileDown,
  ScanBarcode,
  CheckCircle2,
  AlertTriangle,
  Truck,
  Calendar,
  ArrowRight,
  RefreshCw,
  Edit3,
  Eye,
  X,
  ClipboardList,
  Boxes,
  Save,
  PackageCheck,
  FileText,
  Upload,
  Sparkles,
  BookOpen,
  Lock,
} from 'lucide-react';
import {
  canEditSupplierIdentifier,
  getSupplierIdentifiersPolicyFromAdminUi,
} from '../lib/supplierIdentifiersPolicy.ts';
import { apiFetch } from '../lib/api';
import type { BootstrapData, SupplierRestockDocumentMeta } from '../types/erp';
import { downloadSupplierRestockPdf, type RestockPdfOrder } from '../lib/supplierRestockPdf';
import { convertFileToPdfDataUrl } from '../lib/pdfGenerator';
import type { DeleteRequest } from './ConfirmDeleteModal';
import { HighlightText } from './HighlightText.tsx';

interface RestockOrderItem {
  id?: number;
  productId: number | null;
  variantId: number | null;
  productName: string;
  variantLabel: string;
  imageUrl: string;
  ourSku: string;
  supplierSku: string;
  manufacturerCode: string;
  ean13: string;
  quantityOrdered: number;
  quantityReceived: number;
  quantityAppliedToStock: number;
  vatRate: number;
  unitPriceHt: number;
  unitPriceTtc: number;
  lineTotalHt: number;
  lineTotalTtc: number;
  inputUnitPrice?: number;
  hasIssue?: boolean;
  issueType?: string;
  issueQuantity?: number;
  issueNote?: string;
  currentInternalStock?: number | null;
}

interface RestockOrder extends RestockPdfOrder {
  supplierId: number | null;
  supplierCode: string;
  itemsCount?: number;
  documentsCount?: number;
  documents?: SupplierRestockDocumentMeta[];
  totalQtyOrdered?: number;
  totalQtyReceived?: number;
  totalQtyApplied?: number;
  issueCount?: number;
  trackingUrl?: string;
  statusHistory?: Array<{ status: string; date: string; note: string; by: string }>;
  items: RestockOrderItem[];
}

interface StagedRestockDoc {
  localId: string;
  docType: string;
  title: string;
  fileName: string;
  originalFileName: string;
  fileDataUrl: string;
  fileSizeBytes: number;
  convertedFromOriginal: boolean;
  documentRef: string;
  documentDate: string;
  amountHt: number;
  vatRate: number;
  amountVat: number;
  amountTtc: number;
  notes: string;
  sendToAccounting: boolean;
}

const RESTOCK_DOC_TYPE_OPTIONS = [
  { value: 'bon_commande_fournisseur', label: 'Bon de commande fournisseur' },
  { value: 'facture_fournisseur', label: 'Facture du fournisseur' },
  { value: 'bon_livraison', label: 'Bon de livraison / BL' },
  { value: 'avoir_fournisseur', label: 'Avoir fournisseur' },
  { value: 'bordereau_transport', label: 'Bordereau / Facture transporteur' },
  { value: 'certificat_douane', label: 'Document douanier / Import / RIO' },
  { value: 'autre', label: 'Autre document fournisseur' },
] as const;

const RESTOCK_DOC_TYPE_LABELS: Record<string, string> = Object.fromEntries(
  RESTOCK_DOC_TYPE_OPTIONS.map((o) => [o.value, o.label])
);

interface LookupProductResult {
  key: string;
  productId: number;
  variantId: number | null;
  productName: string;
  variantLabel: string;
  imageUrl: string;
  ourSku: string;
  supplierSku: string;
  manufacturerCode: string;
  ean13: string;
  purchasePriceHt: number;
  vatRate: number;
  internalStock: number;
}

interface RestockKpis {
  totalOrders: number;
  inProgressCount: number;
  unitsIncoming: number;
  awaitingStockApplyCount: number;
  issuesOpenCount: number;
  totalPendingAmountTtc: number;
}

interface Props {
  data: BootstrapData;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  requestDelete: (req: DeleteRequest) => void;
  canWrite: boolean;
  canDelete: boolean;
}

const STATUS_META: Record<string, { label: string; cls: string }> = {
  brouillon: { label: 'Brouillon', cls: 'bg-slate-100 text-slate-700 border-slate-300' },
  commandee: { label: 'Commandé fournisseur', cls: 'bg-blue-50 text-blue-800 border-blue-200' },
  en_preparation: { label: 'En préparation / emballage', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  expediee: { label: 'Expédiée', cls: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
  recue_partielle: { label: 'Reçue partiellement', cls: 'bg-orange-50 text-orange-800 border-orange-200' },
  recue: { label: 'Reçue', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  annulee: { label: 'Annulée', cls: 'bg-red-50 text-red-700 border-red-200' },
};

const ISSUE_TYPES = [
  { value: 'manquant', label: 'Produit manquant' },
  { value: 'excedent', label: 'Excédent reçu' },
  { value: 'endommage', label: 'Produit endommagé / cassé' },
  { value: 'erreur_reference', label: 'Erreur de référence / déclinaison' },
  { value: 'non_conforme', label: 'Non conforme / contrefaçon' },
  { value: 'date_courte', label: 'DLC / lot trop court' },
  { value: 'autre', label: 'Autre anomalie' },
];

const fmtDate = (iso?: string | null) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
};

const toDateInput = (iso?: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
};

const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

function playBeep(ok: boolean) {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = ok ? 'sine' : 'sawtooth';
    osc.frequency.value = ok ? 880 : 220;
    gain.gain.value = 0.08;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + (ok ? 0.1 : 0.25));
  } catch {
    // ignore audio block
  }
}

export const SupplierPurchasesView: React.FC<Props> = ({
  data,
  onRefresh,
  onToast,
  requestDelete,
  canWrite,
  canDelete,
}) => {
  const supIdPolicy = useMemo(
    () => getSupplierIdentifiersPolicyFromAdminUi(data.company?.adminUiConfig as Record<string, any> | undefined),
    [data.company?.adminUiConfig]
  );
  const canEditSupSku = canEditSupplierIdentifier(supIdPolicy, 'supplierSku', data.currentEmployee);

  const [subTab, setSubTab] = useState<'list' | 'create' | 'reception'>('list');
  const [loading, setLoading] = useState(false);
  const [orders, setOrders] = useState<RestockOrder[]>([]);
  const [kpis, setKpis] = useState<RestockKpis>({
    totalOrders: 0,
    inProgressCount: 0,
    unitsIncoming: 0,
    awaitingStockApplyCount: 0,
    issuesOpenCount: 0,
    totalPendingAmountTtc: 0,
  });

  // Filtres liste
  const [filterSupplierId, setFilterSupplierId] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [filterStockApplied, setFilterStockApplied] = useState<string>('all');
  const [filterSearch, setFilterSearch] = useState<string>('');

  // Formulaire création / édition
  const [editingOrderId, setEditingOrderId] = useState<number | null>(null);
  const [supplierSearch, setSupplierSearch] = useState('');
  const [selectedSupplierId, setSelectedSupplierId] = useState<number | null>(null);
  const [customSupplierName, setCustomSupplierName] = useState('');
  const [supplierOrderRef, setSupplierOrderRef] = useState('');
  const [formStatus, setFormStatus] = useState('commandee');
  const [priceMode, setPriceMode] = useState<'ht' | 'ttc'>('ht');
  const [defaultVatRate, setDefaultVatRate] = useState<number>(20);
  const [shippingCostInput, setShippingCostInput] = useState<number>(0);
  const [shippingVatRate, setShippingVatRate] = useState<number>(20);
  const [otherFeesInput, setOtherFeesInput] = useState<number>(0);
  const [otherFeesLabel, setOtherFeesLabel] = useState('Frais divers (emballage, douane, assurance)');
  const [orderedAt, setOrderedAt] = useState(() => new Date().toISOString().slice(0, 10));
  const [expectedDeliveryAt, setExpectedDeliveryAt] = useState('');
  const [carrierName, setCarrierName] = useState('');
  const [trackingNumber, setTrackingNumber] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [formItems, setFormItems] = useState<RestockOrderItem[]>([]);
  const [savingOrder, setSavingOrder] = useState(false);

  // Recherche produit catalogue
  const [productQuery, setProductQuery] = useState('');
  const [productResults, setProductResults] = useState<LookupProductResult[]>([]);
  const [searchingProducts, setSearchingProducts] = useState(false);
  const productSearchInputRef = useRef<HTMLInputElement | null>(null);

  // Modales statut / détail
  const [statusModalOrder, setStatusModalOrder] = useState<RestockOrder | null>(null);
  const [statusDraft, setStatusDraft] = useState({
    status: 'commandee',
    statusDate: new Date().toISOString().slice(0, 10),
    expectedDeliveryAt: '',
    carrierName: '',
    trackingNumber: '',
    note: '',
  });
  const [detailOrder, setDetailOrder] = useState<RestockOrder | null>(null);
  const [exportingPdfId, setExportingPdfId] = useState<number | null>(null);
  const [stagedDocs, setStagedDocs] = useState<StagedRestockDoc[]>([]);
  const [editingOrderDocs, setEditingOrderDocs] = useState<SupplierRestockDocumentMeta[]>([]);
  const [pdfPreviewModal, setPdfPreviewModal] = useState<{
    title: string;
    fileName: string;
    dataUrl: string;
  } | null>(null);

  // Réception & Scanner
  const [receptionOrderId, setReceptionOrderId] = useState<number | null>(null);
  const [receptionOrder, setReceptionOrder] = useState<RestockOrder | null>(null);
  const [receptionItems, setReceptionItems] = useState<RestockOrderItem[]>([]);
  const [receptionNotes, setReceptionNotes] = useState('');
  const [receptionDate, setReceptionDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [scanInput, setScanInput] = useState('');
  const [scanQty, setScanQty] = useState(1);
  const [lastScanFeedback, setLastScanFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const [receptionBusy, setReceptionBusy] = useState(false);
  const scanInputRef = useRef<HTMLInputElement | null>(null);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (filterSupplierId !== 'all') qs.set('supplierId', filterSupplierId);
      if (filterStatus !== 'all') qs.set('status', filterStatus);
      if (filterStockApplied !== 'all') qs.set('stockApplied', filterStockApplied);
      if (filterSearch.trim()) qs.set('search', filterSearch.trim());
      const res = await apiFetch<{ orders: RestockOrder[]; kpis: RestockKpis }>(
        `/api/supplier-restock/orders?${qs.toString()}`
      );
      setOrders(res.orders || []);
      if (res.kpis) setKpis(res.kpis);
    } catch (err: any) {
      onToast(err?.message || 'Impossible de charger les achats fournisseurs.', 'error');
    } finally {
      setLoading(false);
    }
  }, [filterSupplierId, filterStatus, filterStockApplied, filterSearch, onToast]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  // Recherche produit pour ajout ligne
  useEffect(() => {
    if (subTab !== 'create') return;
    if (!productQuery.trim()) {
      setProductResults([]);
      setSearchingProducts(false);
      return;
    }
    const t = window.setTimeout(async () => {
      setSearchingProducts(true);
      try {
        const qs = new URLSearchParams();
        qs.set('q', productQuery.trim());
        if (selectedSupplierId) qs.set('supplierId', String(selectedSupplierId));
        const res = await apiFetch<{ items: LookupProductResult[] }>(
          `/api/supplier-restock/lookup-product?${qs.toString()}`
        );
        setProductResults(res.items || []);
      } catch {
        setProductResults([]);
      } finally {
        setSearchingProducts(false);
      }
    }, 220);
    return () => window.clearTimeout(t);
  }, [productQuery, selectedSupplierId, subTab]);

  // Fournisseurs filtrés
  const filteredSuppliers = useMemo(() => {
    const q = supplierSearch.trim().toLowerCase();
    const list = data.suppliers || [];
    if (!q) return list;
    return list.filter(
      (s) => s.name.toLowerCase().includes(q) || s.code.toLowerCase().includes(q)
    );
  }, [data.suppliers, supplierSearch]);

  // Calculs temps réel du formulaire
  const formTotals = useMemo(() => {
    let itemsHt = 0;
    let itemsTtc = 0;
    for (const it of formItems) {
      const vat = Math.max(0, Number(it.vatRate ?? defaultVatRate) || 0);
      const qty = Math.max(1, Number(it.quantityOrdered) || 1);
      const unitInput = Math.max(0, Number(it.inputUnitPrice ?? (priceMode === 'ttc' ? it.unitPriceTtc : it.unitPriceHt)) || 0);
      const unitHt = priceMode === 'ttc' ? round2(unitInput / (1 + vat / 100)) : round2(unitInput);
      const unitTtc = priceMode === 'ttc' ? round2(unitInput) : round2(unitInput * (1 + vat / 100));
      itemsHt += round2(unitHt * qty);
      itemsTtc += round2(unitTtc * qty);
    }
    const shipVal = Math.max(0, Number(shippingCostInput) || 0);
    const shipHt = priceMode === 'ttc' ? round2(shipVal / (1 + shippingVatRate / 100)) : round2(shipVal);
    const shipTtc = priceMode === 'ttc' ? round2(shipVal) : round2(shipVal * (1 + shippingVatRate / 100));
    const otherVal = Math.max(0, Number(otherFeesInput) || 0);
    const otherHt = priceMode === 'ttc' ? round2(otherVal / (1 + defaultVatRate / 100)) : round2(otherVal);
    const otherTtc = priceMode === 'ttc' ? round2(otherVal) : round2(otherVal * (1 + defaultVatRate / 100));
    const totalHt = round2(itemsHt + shipHt + otherHt);
    const totalTtc = round2(itemsTtc + shipTtc + otherTtc);
    return {
      itemsHt: round2(itemsHt),
      itemsTtc: round2(itemsTtc),
      shipHt,
      shipTtc,
      otherHt,
      otherTtc,
      taxTotal: round2(totalTtc - totalHt),
      totalHt,
      totalTtc,
    };
  }, [formItems, priceMode, defaultVatRate, shippingCostInput, shippingVatRate, otherFeesInput]);

  const resetCreateForm = () => {
    setEditingOrderId(null);
    setSupplierSearch('');
    setSelectedSupplierId(null);
    setCustomSupplierName('');
    setSupplierOrderRef('');
    setFormStatus('commandee');
    setPriceMode('ht');
    setDefaultVatRate(20);
    setShippingCostInput(0);
    setShippingVatRate(20);
    setOtherFeesInput(0);
    setOtherFeesLabel('Frais divers (emballage, douane, assurance)');
    setOrderedAt(new Date().toISOString().slice(0, 10));
    setExpectedDeliveryAt('');
    setCarrierName('');
    setTrackingNumber('');
    setFormNotes('');
    setFormItems([]);
    setProductQuery('');
    setStagedDocs([]);
    setEditingOrderDocs([]);
  };

  const openEditOrder = async (orderId: number) => {
    try {
      const res = await apiFetch<{ order: RestockOrder }>(`/api/supplier-restock/orders/${orderId}`);
      const o = res.order;
      setEditingOrderId(o.id);
      setSelectedSupplierId(o.supplierId ?? null);
      setCustomSupplierName(o.supplierId ? '' : o.supplierName);
      setSupplierOrderRef(o.supplierOrderRef || '');
      setFormStatus(o.status || 'commandee');
      setPriceMode(o.priceMode === 'ttc' ? 'ttc' : 'ht');
      setDefaultVatRate(o.vatRate ?? 20);
      setShippingCostInput(o.priceMode === 'ttc' ? o.shippingCostTtc : o.shippingCostHt);
      setShippingVatRate(o.shippingVatRate ?? 20);
      setOtherFeesInput(o.priceMode === 'ttc' ? o.otherFeesTtc : o.otherFeesHt);
      setOtherFeesLabel(o.otherFeesLabel || 'Frais divers');
      setOrderedAt(toDateInput(o.orderedAt || o.createdAt));
      setExpectedDeliveryAt(toDateInput(o.expectedDeliveryAt));
      setCarrierName(o.carrierName || '');
      setTrackingNumber(o.trackingNumber || '');
      setFormNotes(o.notes || '');
      setFormItems(
        (o.items || []).map((it) => ({
          ...it,
          inputUnitPrice: o.priceMode === 'ttc' ? it.unitPriceTtc : it.unitPriceHt,
        }))
      );
      setEditingOrderDocs(o.documents || []);
      setStagedDocs([]);
      setSubTab('create');
    } catch (err: any) {
      onToast(err?.message || 'Impossible d’ouvrir cette commande.', 'error');
    }
  };

  const addCatalogProductLine = (p: LookupProductResult) => {
    const existingIdx = formItems.findIndex(
      (it) => it.productId === p.productId && (it.variantId ?? null) === (p.variantId ?? null)
    );
    if (existingIdx >= 0) {
      setFormItems((prev) =>
        prev.map((it, idx) =>
          idx === existingIdx ? { ...it, quantityOrdered: it.quantityOrdered + 1 } : it
        )
      );
      setProductQuery('');
      setProductResults([]);
      productSearchInputRef.current?.focus();
      onToast(`Quantité incrémentée pour « ${p.productName} ».`);
      return;
    }
    const unitHt = round2(p.purchasePriceHt || 0);
    const vat = p.vatRate ?? defaultVatRate;
    const unitTtc = round2(unitHt * (1 + vat / 100));
    setFormItems((prev) => [
      ...prev,
      {
        productId: p.productId,
        variantId: p.variantId,
        productName: p.productName,
        variantLabel: p.variantLabel,
        imageUrl: p.imageUrl,
        ourSku: p.ourSku,
        supplierSku: p.supplierSku,
        manufacturerCode: p.manufacturerCode,
        ean13: p.ean13,
        quantityOrdered: 1,
        quantityReceived: 0,
        quantityAppliedToStock: 0,
        vatRate: vat,
        unitPriceHt: unitHt,
        unitPriceTtc: unitTtc,
        lineTotalHt: unitHt,
        lineTotalTtc: unitTtc,
        inputUnitPrice: priceMode === 'ttc' ? unitTtc : unitHt,
        currentInternalStock: p.internalStock,
      },
    ]);
    setProductQuery('');
    setProductResults([]);
    productSearchInputRef.current?.focus();
    onToast(`Produit ajouté : ${p.productName}${p.variantLabel ? ` (${p.variantLabel})` : ''}`);
  };

  const addManualLine = () => {
    setProductQuery('');
    setProductResults([]);
    setFormItems((prev) => [
      ...prev,
      {
        productId: null,
        variantId: null,
        productName: '',
        variantLabel: '',
        imageUrl: '',
        ourSku: '',
        supplierSku: '',
        manufacturerCode: '',
        ean13: '',
        quantityOrdered: 1,
        quantityReceived: 0,
        quantityAppliedToStock: 0,
        vatRate: defaultVatRate,
        unitPriceHt: 0,
        unitPriceTtc: 0,
        lineTotalHt: 0,
        lineTotalTtc: 0,
        inputUnitPrice: 0,
      },
    ]);
  };

  const handleSaveOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWrite) return onToast('Droits insuffisants.', 'error');
    const supObj = selectedSupplierId
      ? (data.suppliers || []).find((s) => s.id === selectedSupplierId)
      : null;
    const supplierName = (supObj?.name || customSupplierName).trim();
    if (!supplierName) {
      onToast('Veuillez sélectionner ou saisir un fournisseur.', 'error');
      return;
    }
    if (formItems.length === 0 || formItems.some((it) => !it.productName.trim())) {
      onToast('Ajoutez au moins un produit avec un nom renseigné.', 'error');
      return;
    }

    setSavingOrder(true);
    try {
      const payload = {
        supplierId: selectedSupplierId,
        supplierName,
        supplierCode: supObj?.code || '',
        supplierOrderRef: supplierOrderRef.trim(),
        status: formStatus,
        priceMode,
        vatRate: Number(defaultVatRate) || 20,
        shippingCostInput: Number(shippingCostInput) || 0,
        shippingVatRate: Number(shippingVatRate) || 20,
        otherFeesInput: Number(otherFeesInput) || 0,
        otherFeesLabel: otherFeesLabel.trim() || 'Frais divers',
        orderedAt: orderedAt || null,
        expectedDeliveryAt: expectedDeliveryAt || null,
        carrierName: carrierName.trim(),
        trackingNumber: trackingNumber.trim(),
        notes: formNotes.trim(),
        items: formItems.map((it) => ({
          id: it.id,
          productId: it.productId,
          variantId: it.variantId,
          productName: it.productName.trim(),
          variantLabel: it.variantLabel || '',
          imageUrl: it.imageUrl || '',
          ourSku: it.ourSku || '',
          supplierSku: it.supplierSku || '',
          manufacturerCode: it.manufacturerCode || '',
          ean13: it.ean13 || '',
          quantityOrdered: Math.max(1, Number(it.quantityOrdered) || 1),
          vatRate: Number(it.vatRate ?? defaultVatRate) || 20,
          inputUnitPrice: Math.max(
            0,
            Number(it.inputUnitPrice ?? (priceMode === 'ttc' ? it.unitPriceTtc : it.unitPriceHt)) || 0
          ),
        })),
      };

      if (editingOrderId) {
        await apiFetch(`/api/supplier-restock/orders/${editingOrderId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        onToast('Commande fournisseur mise à jour.');
      } else {
        await apiFetch('/api/supplier-restock/orders', {
          method: 'POST',
          body: JSON.stringify({
            ...payload,
            documents: stagedDocs.map(({ localId: _omit, ...docPayload }) => docPayload),
          }),
        });
        onToast(
          stagedDocs.length > 0
            ? `Commande fournisseur enregistrée avec ${stagedDocs.length} document(s) PDF (synchronisés vers Comptabilité EB).`
            : 'Commande fournisseur enregistrée. Les arrivages sont visibles dans le Catalogue et TikTok Live.'
        );
      }
      resetCreateForm();
      setSubTab('list');
      await loadOrders();
      await onRefresh();
    } catch (err: any) {
      onToast(err?.message || 'Erreur lors de la sauvegarde.', 'error');
    } finally {
      setSavingOrder(false);
    }
  };

  const openStatusModal = (order: RestockOrder) => {
    setStatusModalOrder(order);
    setStatusDraft({
      status: order.status,
      statusDate: new Date().toISOString().slice(0, 10),
      expectedDeliveryAt: toDateInput(order.expectedDeliveryAt),
      carrierName: order.carrierName || '',
      trackingNumber: order.trackingNumber || '',
      note: '',
    });
  };

  const handleSaveStatus = async () => {
    if (!statusModalOrder) return;
    try {
      await apiFetch(`/api/supplier-restock/orders/${statusModalOrder.id}/status`, {
        method: 'POST',
        body: JSON.stringify(statusDraft),
      });
      onToast(`Statut de ${statusModalOrder.orderNumber} mis à jour.`);
      setStatusModalOrder(null);
      await loadOrders();
    } catch (err: any) {
      onToast(err?.message || 'Erreur changement de statut.', 'error');
    }
  };

  const openDetailModal = async (orderId: number) => {
    try {
      const res = await apiFetch<{ order: RestockOrder }>(`/api/supplier-restock/orders/${orderId}`);
      setDetailOrder(res.order);
    } catch (err: any) {
      onToast(err?.message || 'Erreur chargement du détail.', 'error');
    }
  };

  const handleExportPdf = async (orderId: number) => {
    setExportingPdfId(orderId);
    try {
      const res = await apiFetch<{ order: RestockOrder }>(`/api/supplier-restock/orders/${orderId}`);
      await downloadSupplierRestockPdf(res.order);
      onToast(`PDF ${res.order.orderNumber} téléchargé.`);
    } catch (err: any) {
      onToast(err?.message || 'Erreur lors de la génération PDF.', 'error');
    } finally {
      setExportingPdfId(null);
    }
  };

  const openReception = async (orderId: number) => {
    setReceptionOrderId(orderId);
    setSubTab('reception');
    setLastScanFeedback(null);
    try {
      const res = await apiFetch<{ order: RestockOrder }>(`/api/supplier-restock/orders/${orderId}`);
      setReceptionOrder(res.order);
      setReceptionItems(res.order.items || []);
      setReceptionNotes(res.order.receptionNotes || '');
      setReceptionDate(toDateInput(res.order.receivedAt) || new Date().toISOString().slice(0, 10));
      window.setTimeout(() => scanInputRef.current?.focus(), 120);
    } catch (err: any) {
      onToast(err?.message || 'Impossible de charger cette réception.', 'error');
    }
  };

  const handleScanSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!receptionOrderId || !scanInput.trim()) return;
    const code = scanInput.trim();
    setScanInput('');
    try {
      const res = await apiFetch<{
        ok: boolean;
        matchedProductName: string;
        variantLabel: string;
        newQuantityReceived: number;
        quantityOrdered: number;
        isOver: boolean;
        order: RestockOrder;
      }>(`/api/supplier-restock/orders/${receptionOrderId}/reception-scan`, {
        method: 'POST',
        body: JSON.stringify({ code, qty: scanQty }),
      });
      setReceptionOrder(res.order);
      setReceptionItems(res.order.items || []);
      playBeep(!res.isOver);
      setLastScanFeedback({
        ok: !res.isOver,
        msg: res.isOver
          ? `EXCÉDENT : ${res.matchedProductName} (${res.newQuantityReceived}/${res.quantityOrdered})`
          : `OK : ${res.matchedProductName}${res.variantLabel ? ` (${res.variantLabel})` : ''} → ${res.newQuantityReceived}/${res.quantityOrdered}`,
      });
      await loadOrders();
    } catch (err: any) {
      playBeep(false);
      setLastScanFeedback({
        ok: false,
        msg: err?.message || `Code inconnu : ${code}`,
      });
    } finally {
      scanInputRef.current?.focus();
    }
  };

  const handleSaveReception = async (validateMode: 'save_only' | 'validate_100' | 'mark_issues') => {
    if (!receptionOrderId) return;
    setReceptionBusy(true);
    try {
      const res = await apiFetch<{ order: RestockOrder }>(
        `/api/supplier-restock/orders/${receptionOrderId}/reception`,
        {
          method: 'PUT',
          body: JSON.stringify({
            receptionNotes,
            validateMode,
            receivedAt: receptionDate || null,
            items: receptionItems.map((it) => ({
              id: it.id!,
              quantityReceived: Math.max(0, Number(it.quantityReceived) || 0),
              hasIssue: Boolean(it.hasIssue),
              issueType: it.issueType || '',
              issueQuantity: Math.max(0, Number(it.issueQuantity) || 0),
              issueNote: it.issueNote || '',
            })),
          }),
        }
      );
      setReceptionOrder(res.order);
      setReceptionItems(res.order.items || []);
      onToast(
        validateMode === 'validate_100'
          ? 'Réception validée à 100 % sans aucun problème ! Vous pouvez affecter les quantités au stock.'
          : validateMode === 'mark_issues'
          ? 'Anomalies enregistrées sur cette réception.'
          : 'Comptage de réception sauvegardé.'
      );
      await loadOrders();
    } catch (err: any) {
      onToast(err?.message || 'Erreur lors de la validation.', 'error');
    } finally {
      setReceptionBusy(false);
    }
  };

  const handleApplyToStock = async (orderId: number) => {
    setReceptionBusy(true);
    try {
      const res = await apiFetch<{ totalUnitsAdded: number; order: RestockOrder }>(
        `/api/supplier-restock/orders/${orderId}/apply-stock`,
        { method: 'POST' }
      );
      if (receptionOrderId === orderId) {
        setReceptionOrder(res.order);
        setReceptionItems(res.order.items || []);
      }
      onToast(`+${res.totalUnitsAdded} unité(s) affectée(s) au stock réel entrepôt (produits & déclinaisons).`);
      await loadOrders();
      await onRefresh();
    } catch (err: any) {
      onToast(err?.message || 'Erreur mise à jour du stock.', 'error');
    } finally {
      setReceptionBusy(false);
    }
  };

  const allReceptionMatched =
    receptionItems.length > 0 &&
    receptionItems.every((it) => it.quantityReceived === it.quantityOrdered && !it.hasIssue);
  const pendingStockDelta = receptionItems.reduce(
    (s, it) => s + Math.max(0, Number(it.quantityReceived || 0) - Number(it.quantityAppliedToStock || 0)),
    0
  );

  const syncUpdatedOrderState = (updatedOrder: RestockOrder) => {
    setOrders((prev) =>
      prev.map((o) =>
        o.id === updatedOrder.id
          ? {
              ...o,
              documentsCount: updatedOrder.documents?.length ?? updatedOrder.documentsCount ?? 0,
              documents: updatedOrder.documents,
            }
          : o
      )
    );
    if (editingOrderId === updatedOrder.id) {
      setEditingOrderDocs(updatedOrder.documents || []);
    }
    if (detailOrder?.id === updatedOrder.id) {
      setDetailOrder(updatedOrder);
    }
    if (receptionOrder?.id === updatedOrder.id) {
      setReceptionOrder(updatedOrder);
    }
  };

  const openDocumentPreview = async (
    orderId: number | null,
    doc: Pick<SupplierRestockDocumentMeta, 'id' | 'title' | 'fileName' | 'fileDataUrl'>
  ) => {
    try {
      let dataUrl = doc.fileDataUrl || '';
      if (!dataUrl && orderId && doc.id) {
        const res = await apiFetch<{ document: SupplierRestockDocumentMeta }>(
          `/api/supplier-restock/orders/${orderId}/documents/${doc.id}`
        );
        dataUrl = res.document?.fileDataUrl || '';
      }
      if (!dataUrl) {
        onToast('Aperçu PDF indisponible pour ce document.', 'error');
        return;
      }
      setPdfPreviewModal({
        title: doc.title,
        fileName: doc.fileName,
        dataUrl,
      });
    } catch (err: any) {
      onToast(err?.message || 'Impossible de charger l’aperçu PDF.', 'error');
    }
  };

  const triggerDocumentDownload = async (
    orderId: number | null,
    doc: Pick<SupplierRestockDocumentMeta, 'id' | 'fileName' | 'fileDataUrl'>
  ) => {
    try {
      let dataUrl = doc.fileDataUrl || '';
      if (!dataUrl && orderId && doc.id) {
        const res = await apiFetch<{ document: SupplierRestockDocumentMeta }>(
          `/api/supplier-restock/orders/${orderId}/documents/${doc.id}`
        );
        dataUrl = res.document?.fileDataUrl || '';
      }
      if (!dataUrl) {
        onToast('Contenu PDF introuvable.', 'error');
        return;
      }
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = doc.fileName || 'document-fournisseur.pdf';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch (err: any) {
      onToast(err?.message || 'Erreur téléchargement document.', 'error');
    }
  };

  return (
    <div className="space-y-5">
      {/* En-tête & onglets */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <PackagePlus className="w-5 h-5 text-blue-700" />
            <span>Achat chez Fournisseurs — Réassort Entrepôt & Réception Scanner</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Passez vos commandes d’arrivage manuelles (hors dropshipping), suivez vos expéditions, pointez vos cartons par douchette et mettez à jour votre stock réel automatiquement.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSubTab('list')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer border ${
              subTab === 'list'
                ? 'bg-blue-700 text-white border-blue-700'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            <ClipboardList className="w-3.5 h-3.5" />
            <span>Commandes ({kpis.totalOrders})</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (!editingOrderId) resetCreateForm();
              setSubTab('create');
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer border ${
              subTab === 'create'
                ? 'bg-emerald-700 text-white border-emerald-700'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{editingOrderId ? 'Modifier commande' : 'Nouvelle commande'}</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('reception')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer border ${
              subTab === 'reception'
                ? 'bg-indigo-700 text-white border-indigo-700'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            <ScanBarcode className="w-3.5 h-3.5" />
            <span>Réception & Scanner</span>
          </button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <div className="text-[11px] font-medium text-slate-500">Commandes en cours</div>
          <div className="text-xl font-black text-blue-800 mt-0.5 tabular-nums">{kpis.inProgressCount}</div>
        </div>
        <div className="bg-white border border-indigo-200 rounded-xl p-3.5">
          <div className="text-[11px] font-medium text-indigo-700">Unités en cours d’arrivage</div>
          <div className="text-xl font-black text-indigo-900 mt-0.5 tabular-nums">{kpis.unitsIncoming} u.</div>
        </div>
        <div className="bg-white border border-amber-200 rounded-xl p-3.5">
          <div className="text-[11px] font-medium text-amber-700">À affecter au stock</div>
          <div className="text-xl font-black text-amber-900 mt-0.5 tabular-nums">{kpis.awaitingStockApplyCount}</div>
        </div>
        <div className="bg-white border border-red-200 rounded-xl p-3.5">
          <div className="text-[11px] font-medium text-red-700">Anomalies ouvertes</div>
          <div className="text-xl font-black text-red-800 mt-0.5 tabular-nums">{kpis.issuesOpenCount}</div>
        </div>
        <div className="bg-white border border-emerald-200 rounded-xl p-3.5 col-span-2 lg:col-span-1">
          <div className="text-[11px] font-medium text-emerald-700">Montant TTC en transit</div>
          <div className="text-xl font-black text-emerald-900 mt-0.5 font-mono tabular-nums">
            {kpis.totalPendingAmountTtc.toFixed(2)} €
          </div>
        </div>
      </div>

      {/* ========================= ONGLET 1 : LISTE & FILTRES ========================= */}
      {subTab === 'list' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {/* Barre de filtres */}
          <div className="p-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={filterSearch}
                onChange={(e) => setFilterSearch(e.target.value)}
                placeholder="Rechercher n° ACH, fournisseur, SKU, EAN, produit..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
              />
            </div>
            <select
              value={filterSupplierId}
              onChange={(e) => setFilterSupplierId(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
            >
              <option value="all">Tous les fournisseurs</option>
              {(data.suppliers || []).map((s) => (
                <option key={s.id} value={String(s.id)}>
                  {s.name}
                </option>
              ))}
            </select>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
            >
              <option value="all">Tous les statuts</option>
              {Object.entries(STATUS_META).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </select>
            <select
              value={filterStockApplied}
              onChange={(e) => setFilterStockApplied(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
            >
              <option value="all">Stock affecté : Tous</option>
              <option value="yes">Stock affecté : OUI</option>
              <option value="no">Stock affecté : NON</option>
            </select>
            <button
              type="button"
              onClick={loadOrders}
              className="px-2.5 py-1.5 text-xs font-medium border border-slate-300 bg-white hover:bg-slate-100 rounded-md inline-flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Actualiser
            </button>
          </div>

          {/* Tableau */}
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-100 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                  <th className="py-2.5 px-3">N° / Réf. fourn.</th>
                  <th className="py-2.5 px-3">Fournisseur</th>
                  <th className="py-2.5 px-3">Statut & Dates</th>
                  <th className="py-2.5 px-3 text-center">Lignes / Qté reçue</th>
                  <th className="py-2.5 px-3 text-right">Total HT / TTC</th>
                  <th className="py-2.5 px-3 text-center">Réception</th>
                  <th className="py-2.5 px-3 text-center">Stock affecté</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {orders.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-slate-400">
                      <Boxes className="w-8 h-8 mx-auto mb-2 text-slate-300" />
                      <div className="font-semibold text-slate-600">Aucune commande fournisseur trouvée.</div>
                      <p className="text-xs mt-1">
                        Cliquez sur « Nouvelle commande » pour enregistrer un approvisionnement entrepôt.
                      </p>
                    </td>
                  </tr>
                ) : (
                  orders.map((o) => {
                    const st = STATUS_META[o.status] || STATUS_META.commandee;
                    return (
                      <tr key={o.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-3">
                          <div className="font-mono font-bold text-slate-900">{o.orderNumber}</div>
                          {o.supplierOrderRef && (
                            <div className="text-[10px] text-slate-500 font-mono">Fourn: {o.supplierOrderRef}</div>
                          )}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-900">{o.supplierName}</div>
                          {o.trackingNumber && (
                            <div className="text-[10px] text-indigo-700 inline-flex items-center gap-1">
                              <Truck className="w-3 h-3" /> {o.carrierName ? `${o.carrierName} · ` : ''}{o.trackingNumber}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3">
                          <button
                            type="button"
                            onClick={() => canWrite && openStatusModal(o)}
                            className={`px-2 py-0.5 text-[10.5px] font-semibold rounded border inline-flex items-center gap-1 cursor-pointer ${st.cls}`}
                            title="Cliquer pour changer le statut et sa date"
                          >
                            <span>{st.label}</span>
                            {canWrite && <Calendar className="w-3 h-3 opacity-70" />}
                          </button>
                          <div className="text-[10px] text-slate-500 mt-1 space-y-0.5">
                            <div>Cmd: {fmtDate(o.orderedAt || o.createdAt)}</div>
                            {o.expectedDeliveryAt && (
                              <div className="text-blue-700">Est: {fmtDate(o.expectedDeliveryAt)}</div>
                            )}
                            {o.receivedAt && (
                              <div className="text-emerald-700">Reçu: {fmtDate(o.receivedAt)}</div>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <div className="font-semibold text-slate-900 tabular-nums">
                            {o.totalQtyReceived || 0} / {o.totalQtyOrdered || 0} u.
                          </div>
                          <div className="text-[10px] text-slate-500">{o.itemsCount || 0} réf.</div>
                          <button
                            type="button"
                            onClick={() => openDetailModal(o.id)}
                            className={`mt-1 px-1.5 py-0.5 rounded text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer border ${
                              (o.documentsCount || 0) > 0
                                ? 'bg-blue-50 text-blue-800 border-blue-200 hover:bg-blue-100'
                                : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100'
                            }`}
                            title="Voir ou joindre les documents PDF fournisseur (Facture, Bon de commande, BL...)"
                          >
                            <FileText className="w-3 h-3" />
                            <span>{o.documentsCount || 0} doc{(o.documentsCount || 0) > 1 ? 's' : ''}</span>
                          </button>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono">
                          <div className="font-bold text-slate-900">{o.totalTtc.toFixed(2)} € TTC</div>
                          <div className="text-[10px] text-slate-500">{o.totalHt.toFixed(2)} € HT</div>
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          {o.receptionStatus === 'validee_ok' ? (
                            <span className="px-2 py-0.5 text-[10px] font-bold bg-emerald-100 text-emerald-900 border border-emerald-300 rounded inline-flex items-center gap-1">
                              <CheckCircle2 className="w-3 h-3" /> Validée 100 %
                            </span>
                          ) : o.receptionStatus === 'problemes_detectes' || (o.issueCount || 0) > 0 ? (
                            <span className="px-2 py-0.5 text-[10px] font-bold bg-red-100 text-red-800 border border-red-300 rounded inline-flex items-center gap-1">
                              <AlertTriangle className="w-3 h-3" /> {o.issueCount || 1} anomalie(s)
                            </span>
                          ) : o.receptionStatus === 'en_cours' ? (
                            <span className="px-2 py-0.5 text-[10px] font-semibold bg-amber-100 text-amber-900 border border-amber-300 rounded">
                              En cours
                            </span>
                          ) : (
                            <span className="text-[10px] text-slate-400">En attente</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          {o.stockApplied ? (
                            <span
                              className="px-2.5 py-0.5 text-[10.5px] font-extrabold bg-emerald-600 text-white rounded-full inline-block"
                              title={`Affecté le ${fmtDate(o.stockAppliedAt)} par ${o.stockAppliedBy || 'Admin'}`}
                            >
                              OUI
                            </span>
                          ) : (
                            <span className="px-2.5 py-0.5 text-[10.5px] font-extrabold bg-slate-200 text-slate-700 rounded-full inline-block">
                              NON
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openDetailModal(o.id)}
                              className="p-1.5 text-slate-600 hover:bg-slate-200 rounded cursor-pointer"
                              title="Voir le détail et l’historique"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openReception(o.id)}
                              className="p-1.5 text-indigo-700 hover:bg-indigo-100 rounded cursor-pointer"
                              title="Réceptionner avec scanner code-barres"
                            >
                              <ScanBarcode className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleExportPdf(o.id)}
                              disabled={exportingPdfId === o.id}
                              className="p-1.5 text-blue-700 hover:bg-blue-100 rounded cursor-pointer disabled:opacity-50"
                              title="Télécharger le PDF complet"
                            >
                              <FileDown className="w-3.5 h-3.5" />
                            </button>
                            {canWrite && (
                              <button
                                type="button"
                                onClick={() => openEditOrder(o.id)}
                                className="p-1.5 text-amber-700 hover:bg-amber-100 rounded cursor-pointer"
                                title="Modifier la commande"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() =>
                                  requestDelete({
                                    title: 'Supprimer la commande fournisseur',
                                    itemName: `${o.orderNumber} (${o.supplierName})`,
                                    description: o.stockApplied
                                      ? 'Attention : le stock a déjà été affecté à l’entrepôt. La suppression ne retirera pas automatiquement les quantités déjà ajoutées.'
                                      : 'Cette commande d’achat et ses lignes seront définitivement supprimées.',
                                    canDelete,
                                    onConfirm: async () => {
                                      await apiFetch(`/api/supplier-restock/orders/${o.id}`, {
                                        method: 'DELETE',
                                      });
                                      onToast(`Commande ${o.orderNumber} supprimée.`);
                                      await loadOrders();
                                    },
                                  })
                                }
                                className="p-1.5 text-red-600 hover:bg-red-100 rounded cursor-pointer"
                                title="Supprimer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ========================= ONGLET 2 : CRÉATION / ÉDITION ========================= */}
      {subTab === 'create' && (
        <form onSubmit={handleSaveOrder} className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <h3 className="text-sm font-bold text-slate-900">
                {editingOrderId ? 'Modifier la commande fournisseur' : 'Créer une commande chez fournisseur'}
              </h3>
              <div className="inline-flex rounded-lg border border-slate-300 overflow-hidden text-xs">
                <button
                  type="button"
                  onClick={() => {
                    if (priceMode === 'ht') return;
                    setPriceMode('ht');
                    setFormItems((prev) =>
                      prev.map((it) => {
                        const vat = it.vatRate ?? defaultVatRate;
                        const cur = Number(it.inputUnitPrice ?? it.unitPriceTtc) || 0;
                        return { ...it, inputUnitPrice: round2(cur / (1 + vat / 100)) };
                      })
                    );
                  }}
                  className={`px-3 py-1 font-bold cursor-pointer ${
                    priceMode === 'ht' ? 'bg-blue-700 text-white' : 'bg-white text-slate-600'
                  }`}
                >
                  Saisie en HT
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (priceMode === 'ttc') return;
                    setPriceMode('ttc');
                    setFormItems((prev) =>
                      prev.map((it) => {
                        const vat = it.vatRate ?? defaultVatRate;
                        const cur = Number(it.inputUnitPrice ?? it.unitPriceHt) || 0;
                        return { ...it, inputUnitPrice: round2(cur * (1 + vat / 100)) };
                      })
                    );
                  }}
                  className={`px-3 py-1 font-bold cursor-pointer ${
                    priceMode === 'ttc' ? 'bg-blue-700 text-white' : 'bg-white text-slate-600'
                  }`}
                >
                  Saisie en TTC
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
              <div className="md:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">
                  Fournisseur existant (rechercher) *
                </label>
                <input
                  type="text"
                  value={supplierSearch}
                  onChange={(e) => setSupplierSearch(e.target.value)}
                  placeholder="Filtrer les fournisseurs par nom ou code..."
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md mb-1"
                />
                <select
                  value={selectedSupplierId ?? ''}
                  onChange={(e) => {
                    const val = e.target.value ? Number(e.target.value) : null;
                    setSelectedSupplierId(val);
                    if (val) setCustomSupplierName('');
                  }}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
                >
                  <option value="">— Saisie libre ci-dessous ou sélectionner —</option>
                  {filteredSuppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.code})
                    </option>
                  ))}
                </select>
                {!selectedSupplierId && (
                  <input
                    type="text"
                    value={customSupplierName}
                    onChange={(e) => setCustomSupplierName(e.target.value)}
                    placeholder="Ou saisir le nom d’un fournisseur hors liste..."
                    className="w-full px-2.5 py-1.5 border border-amber-300 bg-amber-50/40 rounded-md mt-1.5"
                  />
                )}
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Réf. bon fournisseur</label>
                <input
                  type="text"
                  value={supplierOrderRef}
                  onChange={(e) => setSupplierOrderRef(e.target.value)}
                  placeholder="Ex: PO-2026-8412"
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md font-mono"
                />
                <label className="block font-semibold text-slate-700 mb-1 mt-2">Statut initial</label>
                <select
                  value={formStatus}
                  onChange={(e) => setFormStatus(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
                >
                  {Object.entries(STATUS_META).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Date de commande</label>
                <input
                  type="date"
                  value={orderedAt}
                  onChange={(e) => setOrderedAt(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
                />
                <label className="block font-semibold text-slate-700 mb-1 mt-2">Livraison estimée</label>
                <input
                  type="date"
                  value={expectedDeliveryAt}
                  onChange={(e) => setExpectedDeliveryAt(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">TVA par défaut (%)</label>
                <input
                  type="number"
                  step="0.1"
                  value={defaultVatRate}
                  onChange={(e) => setDefaultVatRate(Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Transporteur</label>
                <input
                  type="text"
                  value={carrierName}
                  onChange={(e) => setCarrierName(e.target.value)}
                  placeholder="DHL, GLS, DPD, palette..."
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">N° de suivi</label>
                <input
                  type="text"
                  value={trackingNumber}
                  onChange={(e) => setTrackingNumber(e.target.value)}
                  placeholder="Optionnel"
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Notes internes</label>
                <input
                  type="text"
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="Conditions, paiement, remises..."
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
                />
              </div>
            </div>
          </div>

          {/* Recherche produit catalogue */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex-1 min-w-[260px] relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  ref={productSearchInputRef}
                  type="text"
                  value={productQuery}
                  onChange={(e) => setProductQuery(e.target.value)}
                  placeholder="Rechercher un produit du logiciel par SKU, SKU fournisseur, EAN-13, MPN ou nom..."
                  className="w-full pl-9 pr-8 py-2 text-xs border border-blue-300 bg-blue-50/30 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                {productQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setProductQuery('');
                      setProductResults([]);
                      productSearchInputRef.current?.focus();
                    }}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    title="Vider la recherche"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={addManualLine}
                className="px-3 py-2 text-xs font-semibold border border-slate-300 bg-white hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Ajouter une référence manuelle
              </button>
            </div>

            {productQuery.trim().length > 0 && (
              <div className="border border-slate-200 rounded-lg max-h-60 overflow-y-auto divide-y divide-slate-100">
                {searchingProducts ? (
                  <div className="p-3 text-xs text-slate-500">Recherche en cours...</div>
                ) : productResults.length === 0 ? (
                  <div className="p-3 text-xs text-slate-500">
                    Aucun produit trouvé pour « {productQuery} ». Vous pouvez l’ajouter en ligne manuelle.
                  </div>
                ) : (
                  productResults.map((p) => (
                    <button
                      key={p.key}
                      type="button"
                      onClick={() => addCatalogProductLine(p)}
                      className="w-full p-2.5 text-left hover:bg-blue-50 flex items-center gap-3 cursor-pointer"
                    >
                      {p.imageUrl ? (
                        <img
                          src={p.imageUrl}
                          alt={p.productName}
                          className="w-10 h-10 object-cover rounded border border-slate-200 shrink-0"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded bg-slate-100 border border-slate-200 shrink-0" />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold text-slate-900 truncate">
                          <HighlightText text={p.productName} query={productQuery} />
                          {p.variantLabel && (
                            <span className="ml-1.5 px-1.5 py-0.5 text-[10px] bg-indigo-100 text-indigo-800 rounded">
                              <HighlightText text={p.variantLabel} query={productQuery} />
                            </span>
                          )}
                        </div>
                        <div className="text-[10.5px] font-mono text-slate-500 flex flex-wrap gap-2 mt-0.5">
                          <span>SKU: <HighlightText text={p.ourSku} query={productQuery} /></span>
                          {p.supplierSku && <span>Fourn: <HighlightText text={p.supplierSku} query={productQuery} /></span>}
                          {p.ean13 && <span>EAN: <HighlightText text={p.ean13} query={productQuery} /></span>}
                          {p.manufacturerCode && <span>MPN: <HighlightText text={p.manufacturerCode} query={productQuery} /></span>}
                        </div>
                      </div>
                      <div className="text-right shrink-0 text-xs">
                        <div className="font-mono font-bold text-slate-900">{p.purchasePriceHt.toFixed(2)} € HT</div>
                        <div className="text-[10px] text-slate-500">Stock actuel : {p.internalStock}</div>
                      </div>
                      <Plus className="w-4 h-4 text-blue-700 shrink-0" />
                    </button>
                  ))
                )}
              </div>
            )}

            {/* Lignes de produits */}
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-100 border-b border-slate-200 text-[10.5px] font-semibold text-slate-600">
                    <th className="py-2 px-2">Photo</th>
                    <th className="py-2 px-2 min-w-[200px]">Nom produit / Déclinaison</th>
                    <th className="py-2 px-2 min-w-[115px]">Notre SKU</th>
                    <th className="py-2 px-2 min-w-[115px]">SKU Fourn.</th>
                    <th className="py-2 px-2 min-w-[125px]">EAN / Code fabr.</th>
                    <th className="py-2 px-2 w-[72px] text-center">Qté</th>
                    <th className="py-2 px-2 w-[92px] text-right">PU {priceMode.toUpperCase()} (€)</th>
                    <th className="py-2 px-2 w-[62px] text-right">TVA %</th>
                    <th className="py-2 px-2 w-[96px] text-right">Total HT / TTC</th>
                    <th className="py-2 px-2 w-[36px]" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {formItems.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="py-8 text-center text-slate-400">
                        Recherchez un produit ci-dessus ou ajoutez une ligne manuelle pour démarrer la commande.
                      </td>
                    </tr>
                  ) : (
                    formItems.map((it, idx) => {
                      const vat = Math.max(0, Number(it.vatRate ?? defaultVatRate) || 0);
                      const qty = Math.max(1, Number(it.quantityOrdered) || 1);
                      const inputP = Math.max(0, Number(it.inputUnitPrice ?? (priceMode === 'ttc' ? it.unitPriceTtc : it.unitPriceHt)) || 0);
                      const uHt = priceMode === 'ttc' ? round2(inputP / (1 + vat / 100)) : round2(inputP);
                      const uTtc = priceMode === 'ttc' ? round2(inputP) : round2(inputP * (1 + vat / 100));
                      return (
                        <tr key={idx}>
                          <td className="py-2 px-2">
                            {it.imageUrl ? (
                              <img
                                src={it.imageUrl}
                                alt={it.productName}
                                className="w-10 h-10 object-cover rounded border border-slate-200"
                              />
                            ) : (
                              <div className="w-10 h-10 rounded bg-slate-100 border border-slate-200" />
                            )}
                          </td>
                          <td className="py-2 px-2">
                            <input
                              type="text"
                              value={it.productName}
                              onChange={(e) =>
                                setFormItems((prev) =>
                                  prev.map((x, i) => (i === idx ? { ...x, productName: e.target.value } : x))
                                )
                              }
                              placeholder="Nom du produit"
                              className="w-full px-2 py-1 border border-slate-300 rounded text-xs font-medium"
                            />
                            {it.variantLabel && (
                              <span className="inline-block mt-1 px-1.5 py-0.5 text-[10px] bg-indigo-50 text-indigo-800 rounded">
                                {it.variantLabel}
                              </span>
                            )}
                            {it.productId && (
                              <span className="ml-1 text-[10px] text-emerald-700">
                                Stock actuel : {it.currentInternalStock ?? '—'}
                              </span>
                            )}
                          </td>
                          <td className="py-2 px-2">
                            <input
                              type="text"
                              value={it.ourSku}
                              onChange={(e) =>
                                setFormItems((prev) =>
                                  prev.map((x, i) => (i === idx ? { ...x, ourSku: e.target.value } : x))
                                )
                              }
                              className="w-full px-1.5 py-1 border border-slate-300 rounded font-mono text-[11px]"
                            />
                          </td>
                          <td className="py-2 px-2">
                            {it.productId != null && !canEditSupSku ? (
                              <div
                                title="SKU fournisseur verrouillé en lecture seule selon Paramétrage > Produits & Stocks > Références SKU"
                                className="w-full px-1.5 py-1 border border-slate-300 bg-slate-200/90 text-slate-700 rounded font-mono text-[11px] flex items-center justify-between gap-1 cursor-not-allowed"
                              >
                                <span className="truncate">{it.supplierSku || '—'}</span>
                                <Lock className="w-3 h-3 text-slate-400 shrink-0" />
                              </div>
                            ) : (
                              <input
                                type="text"
                                value={it.supplierSku}
                                onChange={(e) =>
                                  setFormItems((prev) =>
                                    prev.map((x, i) => (i === idx ? { ...x, supplierSku: e.target.value } : x))
                                  )
                                }
                                className="w-full px-1.5 py-1 border border-slate-300 rounded font-mono text-[11px]"
                              />
                            )}
                          </td>
                          <td className="py-2 px-2 space-y-1">
                            <input
                              type="text"
                              value={it.ean13}
                              placeholder="EAN-13"
                              onChange={(e) =>
                                setFormItems((prev) =>
                                  prev.map((x, i) => (i === idx ? { ...x, ean13: e.target.value } : x))
                                )
                              }
                              className="w-full px-1.5 py-0.5 border border-slate-300 rounded font-mono text-[10.5px]"
                            />
                            <input
                              type="text"
                              value={it.manufacturerCode}
                              placeholder="Code fabr."
                              onChange={(e) =>
                                setFormItems((prev) =>
                                  prev.map((x, i) => (i === idx ? { ...x, manufacturerCode: e.target.value } : x))
                                )
                              }
                              className="w-full px-1.5 py-0.5 border border-slate-200 rounded font-mono text-[10px]"
                            />
                          </td>
                          <td className="py-2 px-2">
                            <input
                              type="number"
                              min={1}
                              value={it.quantityOrdered}
                              onChange={(e) =>
                                setFormItems((prev) =>
                                  prev.map((x, i) =>
                                    i === idx ? { ...x, quantityOrdered: Math.max(1, Number(e.target.value) || 1) } : x
                                  )
                                )
                              }
                              className="w-full px-1.5 py-1 border border-slate-300 rounded font-mono text-center font-bold"
                            />
                          </td>
                          <td className="py-2 px-2">
                            <input
                              type="number"
                              step="0.01"
                              min={0}
                              value={it.inputUnitPrice ?? 0}
                              onChange={(e) =>
                                setFormItems((prev) =>
                                  prev.map((x, i) =>
                                    i === idx ? { ...x, inputUnitPrice: Number(e.target.value) || 0 } : x
                                  )
                                )
                              }
                              className="w-full px-1.5 py-1 border border-slate-300 rounded font-mono text-right"
                            />
                          </td>
                          <td className="py-2 px-2">
                            <input
                              type="number"
                              step="0.1"
                              min={0}
                              value={it.vatRate}
                              onChange={(e) =>
                                setFormItems((prev) =>
                                  prev.map((x, i) =>
                                    i === idx ? { ...x, vatRate: Number(e.target.value) || 0 } : x
                                  )
                                )
                              }
                              className="w-full px-1 py-1 border border-slate-300 rounded font-mono text-right"
                            />
                          </td>
                          <td className="py-2 px-2 text-right font-mono">
                            <div className="font-bold text-slate-900">{(uHt * qty).toFixed(2)} € HT</div>
                            <div className="text-[10px] text-slate-500">{(uTtc * qty).toFixed(2)} € TTC</div>
                          </td>
                          <td className="py-2 px-2 text-center">
                            <button
                              type="button"
                              onClick={() => setFormItems((prev) => prev.filter((_, i) => i !== idx))}
                              className="p-1 text-red-500 hover:bg-red-50 rounded cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Frais annexes & récapitulatif */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Frais de transport ({priceMode.toUpperCase()} €)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={shippingCostInput}
                  onChange={(e) => setShippingCostInput(Number(e.target.value) || 0)}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">TVA transport (%)</label>
                <input
                  type="number"
                  step="0.1"
                  min={0}
                  value={shippingVatRate}
                  onChange={(e) => setShippingVatRate(Number(e.target.value) || 0)}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Libellé frais divers</label>
                <input
                  type="text"
                  value={otherFeesLabel}
                  onChange={(e) => setOtherFeesLabel(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Montant frais divers ({priceMode.toUpperCase()} €)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={otherFeesInput}
                  onChange={(e) => setOtherFeesInput(Number(e.target.value) || 0)}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md font-mono"
                />
              </div>
            </div>

            <div className="bg-slate-900 text-white rounded-xl p-4 space-y-2 text-xs">
              <div className="flex justify-between text-slate-300">
                <span>Produits HT</span>
                <span className="font-mono">{formTotals.itemsHt.toFixed(2)} €</span>
              </div>
              <div className="flex justify-between text-slate-300">
                <span>Transport HT</span>
                <span className="font-mono">{formTotals.shipHt.toFixed(2)} €</span>
              </div>
              <div className="flex justify-between text-slate-300">
                <span>Frais divers HT</span>
                <span className="font-mono">{formTotals.otherHt.toFixed(2)} €</span>
              </div>
              <div className="flex justify-between text-slate-300">
                <span>TVA totale</span>
                <span className="font-mono">{formTotals.taxTotal.toFixed(2)} €</span>
              </div>
              <div className="border-t border-slate-700 pt-2 flex justify-between font-bold text-sm">
                <span>Total HT</span>
                <span className="font-mono">{formTotals.totalHt.toFixed(2)} €</span>
              </div>
              <div className="flex justify-between font-black text-base text-emerald-400">
                <span>Total TTC</span>
                <span className="font-mono">{formTotals.totalTtc.toFixed(2)} €</span>
              </div>
              <button
                type="submit"
                disabled={savingOrder}
                className="w-full mt-2 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-lg inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                <span>
                  {savingOrder
                    ? 'Enregistrement...'
                    : editingOrderId
                    ? 'Enregistrer les modifications'
                    : 'Valider la commande fournisseur'}
                </span>
              </button>
            </div>
          </div>

          {/* Pièces jointes fournisseur (Bon de commande, Facture, BL...) avec conversion PDF auto & Sync EB */}
          <RestockDocumentsSection
            orderId={editingOrderId}
            orderNumber={editingOrderId ? `Commande #${editingOrderId}` : 'Nouvelle commande'}
            defaultRef={supplierOrderRef}
            defaultDate={orderedAt}
            defaultVatRate={defaultVatRate}
            stagedDocs={stagedDocs}
            setStagedDocs={setStagedDocs}
            liveDocs={editingOrderDocs}
            canWrite={canWrite}
            canDelete={canDelete}
            requestDelete={requestDelete}
            onToast={onToast}
            onOrderUpdated={syncUpdatedOrderState}
            onPreviewDoc={openDocumentPreview}
            onDownloadDoc={triggerDocumentDownload}
          />
        </form>
      )}

      {/* ========================= ONGLET 3 : RÉCEPTION & SCANNER ========================= */}
      {subTab === 'reception' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center gap-3">
            <div className="flex-1 min-w-[260px]">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Choisir la commande fournisseur à réceptionner
              </label>
              <select
                value={receptionOrderId ?? ''}
                onChange={(e) => {
                  const id = Number(e.target.value);
                  if (id > 0) openReception(id);
                }}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="">— Sélectionner une commande —</option>
                {orders
                  .filter((o) => o.status !== 'annulee')
                  .map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.orderNumber} — {o.supplierName} ({STATUS_META[o.status]?.label || o.status}) · Stock affecté : {o.stockApplied ? 'OUI' : 'NON'}
                    </option>
                  ))}
              </select>
            </div>
            {receptionOrder && (
              <button
                type="button"
                onClick={() => handleExportPdf(receptionOrder.id)}
                className="px-3 py-2 text-xs font-semibold border border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100 rounded-lg inline-flex items-center gap-1.5 cursor-pointer self-end"
              >
                <FileDown className="w-4 h-4" /> PDF
              </button>
            )}
          </div>

          {!receptionOrder ? (
            <div className="bg-white border border-dashed border-slate-300 rounded-xl p-10 text-center text-slate-500 text-xs">
              Sélectionnez une commande ci-dessus (ou cliquez sur l’icône scanner d’une ligne dans la liste) pour pointer les cartons reçus.
            </div>
          ) : (
            <div className="space-y-4">
              {/* Barre de scan douchette */}
              <form
                onSubmit={handleScanSubmit}
                className="bg-indigo-950 text-white rounded-xl p-4 flex flex-wrap items-end gap-3"
              >
                <div className="flex-1 min-w-[240px]">
                  <label className="text-[11px] font-semibold text-indigo-200 mb-1 flex items-center gap-1.5">
                    <ScanBarcode className="w-4 h-4" />
                    <span>Scanner code-barres (EAN-13, SKU interne, SKU fournisseur ou MPN)</span>
                  </label>
                  <input
                    ref={scanInputRef}
                    type="text"
                    value={scanInput}
                    onChange={(e) => setScanInput(e.target.value)}
                    placeholder="Bippez avec votre douchette puis Entrée..."
                    className="w-full px-3 py-2.5 text-sm font-mono bg-white text-slate-900 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-400"
                  />
                </div>
                <div className="w-24">
                  <label className="block text-[11px] font-semibold text-indigo-200 mb-1">Qté / bip</label>
                  <input
                    type="number"
                    min={1}
                    max={1000}
                    value={scanQty}
                    onChange={(e) => setScanQty(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full px-2.5 py-2.5 text-sm font-mono bg-white text-slate-900 rounded-lg text-center font-bold"
                  />
                </div>
                <button
                  type="submit"
                  className="px-4 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs rounded-lg cursor-pointer"
                >
                  Valider bip
                </button>
                {lastScanFeedback && (
                  <div
                    className={`w-full text-xs font-bold px-3 py-2 rounded-lg ${
                      lastScanFeedback.ok
                        ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/40'
                        : 'bg-red-500/25 text-red-100 border border-red-400/50'
                    }`}
                  >
                    {lastScanFeedback.msg}
                  </div>
                )}
              </form>

              {/* Tableau de contrôle & anomalies */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-100 border-b border-slate-200 text-[10.5px] font-semibold text-slate-600">
                        <th className="py-2 px-3">Produit / Références</th>
                        <th className="py-2 px-2 text-center">Commandé</th>
                        <th className="py-2 px-2 text-center w-[90px]">Reçu (scan)</th>
                        <th className="py-2 px-2 text-center">Déjà ajouté au stock</th>
                        <th className="py-2 px-2 text-center">Problème ?</th>
                        <th className="py-2 px-3 min-w-[260px]">Type / Qté / Détail anomalie</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {receptionItems.map((it, idx) => {
                        const isOk = it.quantityReceived === it.quantityOrdered && !it.hasIssue;
                        const isOver = it.quantityReceived > it.quantityOrdered;
                        return (
                          <tr
                            key={it.id || idx}
                            className={
                              it.hasIssue
                                ? 'bg-red-50/50'
                                : isOk
                                ? 'bg-emerald-50/40'
                                : isOver
                                ? 'bg-amber-50/50'
                                : ''
                            }
                          >
                            <td className="py-2.5 px-3">
                              <div className="flex items-center gap-2.5">
                                {it.imageUrl ? (
                                  <img
                                    src={it.imageUrl}
                                    alt={it.productName}
                                    className="w-10 h-10 object-cover rounded border border-slate-200 shrink-0"
                                  />
                                ) : (
                                  <div className="w-10 h-10 rounded bg-slate-100 border border-slate-200 shrink-0" />
                                )}
                                <div>
                                  <div className="font-bold text-slate-900">
                                    {it.productName}
                                    {it.variantLabel && (
                                      <span className="ml-1.5 px-1.5 py-0.5 text-[10px] bg-indigo-100 text-indigo-800 rounded">
                                        {it.variantLabel}
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[10px] font-mono text-slate-500">
                                    SKU: {it.ourSku || '—'} · Fourn: {it.supplierSku || '—'} · EAN: {it.ean13 || '—'}
                                  </div>
                                  {it.productId && (
                                    <div className="text-[10px] text-slate-500">
                                      Stock réel actuel : <strong>{it.currentInternalStock ?? '—'}</strong>
                                    </div>
                                  )}
                                </div>
                              </div>
                            </td>
                            <td className="py-2.5 px-2 text-center font-mono font-bold text-slate-900">
                              {it.quantityOrdered}
                            </td>
                            <td className="py-2.5 px-2">
                              <input
                                type="number"
                                min={0}
                                value={it.quantityReceived}
                                onChange={(e) =>
                                  setReceptionItems((prev) =>
                                    prev.map((x, i) =>
                                      i === idx ? { ...x, quantityReceived: Math.max(0, Number(e.target.value) || 0) } : x
                                    )
                                  )
                                }
                                className="w-20 mx-auto block px-2 py-1 border border-slate-300 rounded font-mono text-center font-black"
                              />
                            </td>
                            <td className="py-2.5 px-2 text-center font-mono text-emerald-700 font-bold">
                              {it.quantityAppliedToStock || 0}
                            </td>
                            <td className="py-2.5 px-2 text-center">
                              <input
                                type="checkbox"
                                checked={Boolean(it.hasIssue)}
                                onChange={(e) =>
                                  setReceptionItems((prev) =>
                                    prev.map((x, i) =>
                                      i === idx
                                        ? {
                                            ...x,
                                            hasIssue: e.target.checked,
                                            issueType: e.target.checked ? x.issueType || 'manquant' : '',
                                            issueQuantity: e.target.checked
                                              ? Math.max(1, Math.abs(x.quantityOrdered - x.quantityReceived))
                                              : 0,
                                          }
                                        : x
                                    )
                                  )
                                }
                                className="w-4 h-4 accent-red-600 cursor-pointer"
                              />
                            </td>
                            <td className="py-2.5 px-3">
                              {it.hasIssue ? (
                                <div className="space-y-1">
                                  <div className="flex gap-1.5">
                                    <select
                                      value={it.issueType || 'manquant'}
                                      onChange={(e) =>
                                        setReceptionItems((prev) =>
                                          prev.map((x, i) => (i === idx ? { ...x, issueType: e.target.value } : x))
                                        )
                                      }
                                      className="flex-1 px-1.5 py-1 border border-red-300 rounded text-[11px] bg-white"
                                    >
                                      {ISSUE_TYPES.map((t) => (
                                        <option key={t.value} value={t.value}>
                                          {t.label}
                                        </option>
                                      ))}
                                    </select>
                                    <input
                                      type="number"
                                      min={0}
                                      value={it.issueQuantity || 0}
                                      onChange={(e) =>
                                        setReceptionItems((prev) =>
                                          prev.map((x, i) =>
                                            i === idx ? { ...x, issueQuantity: Math.max(0, Number(e.target.value) || 0) } : x
                                          )
                                        )
                                      }
                                      className="w-16 px-1.5 py-1 border border-red-300 rounded font-mono text-[11px] text-center"
                                      title="Quantité concernée"
                                    />
                                  </div>
                                  <input
                                    type="text"
                                    value={it.issueNote || ''}
                                    placeholder="Précision anomalie (flacon cassé, lot manquant...)"
                                    onChange={(e) =>
                                      setReceptionItems((prev) =>
                                        prev.map((x, i) => (i === idx ? { ...x, issueNote: e.target.value } : x))
                                      )
                                    }
                                    className="w-full px-2 py-1 border border-red-200 rounded text-[11px] bg-white"
                                  />
                                </div>
                              ) : isOk ? (
                                <span className="text-emerald-700 font-semibold inline-flex items-center gap-1">
                                  <CheckCircle2 className="w-3.5 h-3.5" /> Conforme
                                </span>
                              ) : (
                                <span className="text-slate-400">RAS</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Pied validation + affectation stock */}
                <div className="p-4 border-t border-slate-200 bg-slate-50 space-y-3">
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Date de réception</label>
                      <input
                        type="date"
                        value={receptionDate}
                        onChange={(e) => setReceptionDate(e.target.value)}
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
                      />
                    </div>
                    <div className="md:col-span-3">
                      <label className="block font-semibold text-slate-700 mb-1">Commentaire de réception</label>
                      <input
                        type="text"
                        value={receptionNotes}
                        onChange={(e) => setReceptionNotes(e.target.value)}
                        placeholder="Cartons intacts, palette scellée, réserves transporteur..."
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={receptionBusy || !canWrite}
                        onClick={() => handleSaveReception('save_only')}
                        className="px-3 py-2 text-xs font-semibold border border-slate-300 bg-white hover:bg-slate-100 rounded-lg cursor-pointer disabled:opacity-50"
                      >
                        Sauvegarder le pointage
                      </button>
                      <button
                        type="button"
                        disabled={receptionBusy || !canWrite}
                        onClick={() => handleSaveReception('mark_issues')}
                        className="px-3 py-2 text-xs font-semibold border border-red-300 bg-red-50 text-red-800 hover:bg-red-100 rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <AlertTriangle className="w-3.5 h-3.5" />
                        Déclarer les anomalies
                      </button>
                      <button
                        type="button"
                        disabled={receptionBusy || !canWrite || !allReceptionMatched}
                        onClick={() => handleSaveReception('validate_100')}
                        className="px-3.5 py-2 text-xs font-bold bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                        title={
                          allReceptionMatched
                            ? 'Valider la réception conforme à 100 %'
                            : 'Toutes les quantités reçues doivent correspondre aux quantités commandées sans anomalie'
                        }
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        Valider réception à 100 % (sans problème)
                      </button>
                    </div>

                    <button
                      type="button"
                      disabled={receptionBusy || !canWrite || pendingStockDelta <= 0}
                      onClick={() => handleApplyToStock(receptionOrder.id)}
                      className="px-4 py-2 text-xs font-black bg-blue-700 hover:bg-blue-800 text-white rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                    >
                      <PackageCheck className="w-4 h-4" />
                      <span>
                        Affecter +{pendingStockDelta} u. au stock réel entrepôt
                      </span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Documents fournisseur de cette réception */}
              <RestockDocumentsSection
                orderId={receptionOrder.id}
                orderNumber={receptionOrder.orderNumber}
                defaultRef={receptionOrder.supplierOrderRef || receptionOrder.orderNumber}
                defaultDate={orderedAt}
                defaultVatRate={receptionOrder.vatRate ?? 20}
                liveDocs={receptionOrder.documents || []}
                canWrite={canWrite}
                canDelete={canDelete}
                requestDelete={requestDelete}
                onToast={onToast}
                onOrderUpdated={syncUpdatedOrderState}
                onPreviewDoc={openDocumentPreview}
                onDownloadDoc={triggerDocumentDownload}
              />
            </div>
          )}
        </div>
      )}

      {/* ========================= MODALE STATUT & DATE ========================= */}
      {statusModalOrder && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                Statut & Dates — {statusModalOrder.orderNumber}
              </h3>
              <button
                type="button"
                onClick={() => setStatusModalOrder(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Nouveau statut</label>
                <select
                  value={statusDraft.status}
                  onChange={(e) => setStatusDraft({ ...statusDraft, status: e.target.value })}
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-md bg-white"
                >
                  {Object.entries(STATUS_META).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Date de ce statut</label>
                  <input
                    type="date"
                    value={statusDraft.statusDate}
                    onChange={(e) => setStatusDraft({ ...statusDraft, statusDate: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Livraison estimée</label>
                  <input
                    type="date"
                    value={statusDraft.expectedDeliveryAt}
                    onChange={(e) => setStatusDraft({ ...statusDraft, expectedDeliveryAt: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Transporteur</label>
                  <input
                    type="text"
                    value={statusDraft.carrierName}
                    onChange={(e) => setStatusDraft({ ...statusDraft, carrierName: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">N° de suivi</label>
                  <input
                    type="text"
                    value={statusDraft.trackingNumber}
                    onChange={(e) => setStatusDraft({ ...statusDraft, trackingNumber: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Note d’étape</label>
                <input
                  type="text"
                  value={statusDraft.note}
                  onChange={(e) => setStatusDraft({ ...statusDraft, note: e.target.value })}
                  placeholder="Ex: En cours d’emballage chez le grossiste"
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setStatusModalOrder(null)}
                className="px-3 py-1.5 text-xs border border-slate-300 rounded-md cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={handleSaveStatus}
                className="px-4 py-1.5 text-xs font-bold bg-blue-700 text-white rounded-md cursor-pointer"
              >
                Enregistrer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================= MODALE DÉTAIL & HISTORIQUE ========================= */}
      {detailOrder && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-4xl w-full max-h-[90vh] overflow-y-auto p-5 space-y-4 shadow-xl">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <span>{detailOrder.orderNumber}</span>
                  <span className={`px-2 py-0.5 text-[11px] rounded border ${(STATUS_META[detailOrder.status] || STATUS_META.commandee).cls}`}>
                    {detailOrder.statusLabel || detailOrder.status}
                  </span>
                  <span
                    className={`px-2 py-0.5 text-[11px] font-bold rounded-full ${
                      detailOrder.stockApplied ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    Stock affecté : {detailOrder.stockApplied ? 'OUI' : 'NON'}
                  </span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Fournisseur : <strong>{detailOrder.supplierName}</strong>
                  {detailOrder.supplierOrderRef ? ` · Réf. externe : ${detailOrder.supplierOrderRef}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleExportPdf(detailOrder.id)}
                  className="px-3 py-1.5 text-xs font-semibold bg-blue-700 text-white rounded-md inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <FileDown className="w-3.5 h-3.5" /> Télécharger PDF
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const id = detailOrder.id;
                    setDetailOrder(null);
                    openReception(id);
                  }}
                  className="px-3 py-1.5 text-xs font-semibold bg-indigo-700 text-white rounded-md inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ScanBarcode className="w-3.5 h-3.5" /> Ouvrir réception
                </button>
                <button
                  type="button"
                  onClick={() => setDetailOrder(null)}
                  className="p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-100 text-[10.5px] font-semibold text-slate-600 border-b border-slate-200">
                    <th className="py-2 px-3">Produit</th>
                    <th className="py-2 px-2">SKUs / EAN</th>
                    <th className="py-2 px-2 text-center">Cmd / Reçu / Stock</th>
                    <th className="py-2 px-2 text-right">PU HT</th>
                    <th className="py-2 px-3 text-right">Total HT / TTC</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {detailOrder.items.map((it, idx) => (
                    <tr key={idx}>
                      <td className="py-2 px-3">
                        <div className="flex items-center gap-2">
                          {it.imageUrl && (
                            <img src={it.imageUrl} alt={it.productName} className="w-9 h-9 object-cover rounded border" />
                          )}
                          <div>
                            <div className="font-semibold text-slate-900">{it.productName}</div>
                            {it.variantLabel && (
                              <div className="text-[10px] text-indigo-700">{it.variantLabel}</div>
                            )}
                            {it.hasIssue && (
                              <div className="text-[10px] font-semibold text-red-700">
                                ⚠ {it.issueType} (qté {it.issueQuantity}) : {it.issueNote}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-2 px-2 font-mono text-[10px] text-slate-600">
                        <div>SKU: {it.ourSku || '—'}</div>
                        <div>Fourn: {it.supplierSku || '—'}</div>
                        <div>EAN: {it.ean13 || '—'}</div>
                      </td>
                      <td className="py-2 px-2 text-center font-mono">
                        <strong>{it.quantityOrdered}</strong> / {it.quantityReceived} /{' '}
                        <span className="text-emerald-700 font-bold">{it.quantityAppliedToStock}</span>
                      </td>
                      <td className="py-2 px-2 text-right font-mono">{it.unitPriceHt.toFixed(2)} €</td>
                      <td className="py-2 px-3 text-right font-mono">
                        <div className="font-bold">{it.lineTotalHt.toFixed(2)} € HT</div>
                        <div className="text-[10px] text-slate-500">{it.lineTotalTtc.toFixed(2)} € TTC</div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1.5">
                <div className="font-bold text-slate-800 mb-1">Historique des statuts</div>
                {(detailOrder.statusHistory || []).map((ev, i) => (
                  <div key={i} className="flex items-start gap-2 text-[11px]">
                    <ArrowRight className="w-3 h-3 text-blue-600 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-semibold">{fmtDate(ev.date)}</span> —{' '}
                      <span className="font-bold text-slate-800">{STATUS_META[ev.status]?.label || ev.status}</span>{' '}
                      <span className="text-slate-600">({ev.by}) : {ev.note}</span>
                    </div>
                  </div>
                ))}
              </div>
              <div className="bg-slate-900 text-white rounded-lg p-3 space-y-1.5 font-mono">
                <div className="flex justify-between text-slate-300">
                  <span>Produits HT</span>
                  <span>{detailOrder.itemsTotalHt.toFixed(2)} €</span>
                </div>
                <div className="flex justify-between text-slate-300">
                  <span>Frais transport HT</span>
                  <span>{detailOrder.shippingCostHt.toFixed(2)} €</span>
                </div>
                <div className="flex justify-between text-slate-300">
                  <span>{detailOrder.otherFeesLabel || 'Frais divers'} HT</span>
                  <span>{detailOrder.otherFeesHt.toFixed(2)} €</span>
                </div>
                <div className="flex justify-between font-bold border-t border-slate-700 pt-1.5">
                  <span>TOTAL HT</span>
                  <span>{detailOrder.totalHt.toFixed(2)} €</span>
                </div>
                <div className="flex justify-between font-black text-emerald-400 text-sm">
                  <span>TOTAL TTC</span>
                  <span>{detailOrder.totalTtc.toFixed(2)} €</span>
                </div>
              </div>
            </div>

            {/* Documents joints & synchronisation Comptabilité EBP (EB) */}
            <RestockDocumentsSection
              orderId={detailOrder.id}
              orderNumber={detailOrder.orderNumber}
              defaultRef={detailOrder.supplierOrderRef || detailOrder.orderNumber}
              defaultDate={toDateInput(detailOrder.orderedAt || detailOrder.createdAt)}
              defaultVatRate={detailOrder.vatRate ?? 20}
              liveDocs={detailOrder.documents || []}
              canWrite={canWrite}
              canDelete={canDelete}
              requestDelete={requestDelete}
              onToast={onToast}
              onOrderUpdated={syncUpdatedOrderState}
              onPreviewDoc={openDocumentPreview}
              onDownloadDoc={triggerDocumentDownload}
            />
          </div>
        </div>
      )}

      {/* ========================= MODALE APERÇU PDF ========================= */}
      {pdfPreviewModal && (
        <div className="fixed inset-0 z-[60] bg-slate-900/75 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-4xl h-[86vh] flex flex-col overflow-hidden">
            <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between gap-3">
              <div className="text-sm font-bold truncate flex items-center gap-2">
                <FileText className="w-4 h-4 text-blue-400 shrink-0" />
                <span className="truncate">{pdfPreviewModal.title}</span>
                <span className="text-xs font-mono text-slate-300">({pdfPreviewModal.fileName})</span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={pdfPreviewModal.dataUrl}
                  download={pdfPreviewModal.fileName}
                  className="px-3 py-1 bg-blue-600 hover:bg-blue-700 rounded text-xs font-semibold inline-flex items-center gap-1"
                >
                  <FileDown className="w-3.5 h-3.5" /> Télécharger PDF
                </a>
                <button
                  type="button"
                  onClick={() => setPdfPreviewModal(null)}
                  className="p-1 hover:bg-white/10 rounded cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <iframe src={pdfPreviewModal.dataUrl} title={pdfPreviewModal.title} className="flex-1 w-full bg-slate-100" />
          </div>
        </div>
      )}
    </div>
  );
};

interface RestockDocumentsSectionProps {
  orderId: number | null;
  orderNumber: string;
  defaultRef?: string;
  defaultDate?: string;
  defaultVatRate?: number;
  stagedDocs?: StagedRestockDoc[];
  setStagedDocs?: React.Dispatch<React.SetStateAction<StagedRestockDoc[]>>;
  liveDocs: SupplierRestockDocumentMeta[];
  canWrite: boolean;
  canDelete: boolean;
  requestDelete: (req: DeleteRequest) => void;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  onOrderUpdated: (order: RestockOrder) => void;
  onPreviewDoc: (
    orderId: number | null,
    doc: Pick<SupplierRestockDocumentMeta, 'id' | 'title' | 'fileName' | 'fileDataUrl'>
  ) => void;
  onDownloadDoc: (
    orderId: number | null,
    doc: Pick<SupplierRestockDocumentMeta, 'id' | 'fileName' | 'fileDataUrl'>
  ) => void;
}

const RestockDocumentsSection: React.FC<RestockDocumentsSectionProps> = ({
  orderId,
  orderNumber,
  defaultRef = '',
  defaultDate = '',
  defaultVatRate = 20,
  stagedDocs = [],
  setStagedDocs,
  liveDocs,
  canWrite,
  canDelete,
  requestDelete,
  onToast,
  onOrderUpdated,
  onPreviewDoc,
  onDownloadDoc,
}) => {
  const [docType, setDocType] = useState<string>('facture_fournisseur');
  const [title, setTitle] = useState('');
  const [documentRef, setDocumentRef] = useState('');
  const [documentDate, setDocumentDate] = useState(defaultDate || new Date().toISOString().slice(0, 10));
  const [amountHt, setAmountHt] = useState<string>('');
  const [vatRate, setVatRate] = useState<number>(defaultVatRate || 20);
  const [amountTtc, setAmountTtc] = useState<string>('');
  const [notes, setNotes] = useState('');
  const [sendToAccounting, setSendToAccounting] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [syncingId, setSyncingId] = useState<number | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    if (!canWrite) {
      onToast('Droits insuffisants pour joindre un document.', 'error');
      return;
    }

    setUploading(true);
    let addedCount = 0;
    let convertedCount = 0;

    try {
      const files = Array.from(fileList);
      for (const file of files) {
        const effectiveTitle =
          title.trim() ||
          `${RESTOCK_DOC_TYPE_LABELS[docType] || 'Document'} — ${file.name.replace(/\.[^.]+$/, '')}`;
        const converted = await convertFileToPdfDataUrl(file, effectiveTitle);
        if (converted.convertedFromOriginal) convertedCount += 1;

        const htNum = Number(amountHt) || 0;
        const ttcNum = Number(amountTtc) || 0;
        const vatPct = Math.max(0, Number(vatRate) || 0);
        const calcHt = htNum > 0 ? round2(htNum) : ttcNum > 0 ? round2(ttcNum / (1 + vatPct / 100)) : 0;
        const calcTtc = ttcNum > 0 ? round2(ttcNum) : htNum > 0 ? round2(htNum * (1 + vatPct / 100)) : 0;
        const calcVat = round2(calcTtc - calcHt);

        const docPayload = {
          docType,
          title: files.length > 1 && title.trim() ? `${title.trim()} (${file.name})` : effectiveTitle,
          fileName: converted.pdfFileName,
          originalFileName: converted.originalFileName,
          fileDataUrl: converted.dataUrl,
          fileSizeBytes: converted.sizeBytes,
          convertedFromOriginal: converted.convertedFromOriginal,
          documentRef: (documentRef || defaultRef || '').trim(),
          documentDate: documentDate || new Date().toISOString().slice(0, 10),
          amountHt: calcHt,
          vatRate: vatPct,
          amountVat: calcVat,
          amountTtc: calcTtc,
          notes: notes.trim(),
          sendToAccounting,
        };

        if (orderId) {
          const res = await apiFetch<{ order: RestockOrder }>(`/api/supplier-restock/orders/${orderId}/documents`, {
            method: 'POST',
            body: JSON.stringify(docPayload),
          });
          if (res.order) onOrderUpdated(res.order);
        } else if (setStagedDocs) {
          setStagedDocs((prev) => [
            ...prev,
            {
              localId: `staged-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              ...docPayload,
            },
          ]);
        }
        addedCount += 1;
      }

      if (addedCount > 0) {
        onToast(
          convertedCount > 0
            ? `${addedCount} document(s) joint(s) (${convertedCount} converti(s) automatiquement en PDF)${sendToAccounting ? ' et prêt(s) pour Comptabilité EB.' : '.'}`
            : `${addedCount} document(s) PDF joint(s)${sendToAccounting ? ' et synchronisé(s) avec Comptabilité EB.' : '.'}`
        );
        setTitle('');
        setDocumentRef('');
        setAmountHt('');
        setAmountTtc('');
        setNotes('');
      }
    } catch (err: any) {
      onToast(err?.message || 'Erreur lors de la conversion ou de l’envoi du document.', 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleSyncToAccounting = async (docId: number) => {
    if (!orderId) return;
    setSyncingId(docId);
    try {
      const res = await apiFetch<{ order: RestockOrder; alreadySynced?: boolean; accountingDocumentId?: number }>(
        `/api/supplier-restock/orders/${orderId}/documents/${docId}/sync-accounting`,
        { method: 'POST' }
      );
      if (res.order) onOrderUpdated(res.order);
      onToast(
        res.alreadySynced
          ? 'Ce document est déjà présent dans Comptabilité EBP (EB).'
          : `Document envoyé vers Comptabilité EBP (EB #${res.accountingDocumentId}).`
      );
    } catch (err: any) {
      onToast(err?.message || 'Erreur synchronisation comptabilité.', 'error');
    } finally {
      setSyncingId(null);
    }
  };

  const docsCount = orderId ? liveDocs.length : stagedDocs.length;

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
        <div>
          <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
            <FileText className="w-4 h-4 text-blue-700" />
            <span>Documents Fournisseur & Pièces Comptables ({docsCount})</span>
          </h4>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Joignez vos bons de commande, factures fournisseurs, BL ou avoirs. Tout fichier non-PDF (photo, CSV, TXT, HTML…) est automatiquement converti en PDF et transmis au menu Comptabilité EBP (EB).
          </p>
        </div>
        <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200 text-[10px] font-semibold inline-flex items-center gap-1">
          <Sparkles className="w-3 h-3" /> Conversion PDF auto + Sync EB
        </span>
      </div>

      {canWrite && (
        <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2.5 text-xs">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-2.5">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Type de document *</label>
              <select
                value={docType}
                onChange={(e) => setDocType(e.target.value)}
                className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white text-xs"
              >
                {RESTOCK_DOC_TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Libellé (optionnel)</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex: Facture fournisseur #2026"
                className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white text-xs"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Référence pièce</label>
              <input
                type="text"
                value={documentRef}
                onChange={(e) => setDocumentRef(e.target.value)}
                placeholder={defaultRef || 'Ex: FA-8412'}
                className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white font-mono text-xs"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Date document</label>
              <input
                type="date"
                value={documentDate}
                onChange={(e) => setDocumentDate(e.target.value)}
                className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-5 gap-2.5 items-end">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Montant HT (€, opt.)</label>
              <input
                type="number"
                step="0.01"
                min={0}
                value={amountHt}
                onChange={(e) => {
                  const val = e.target.value;
                  setAmountHt(val);
                  const n = Number(val);
                  if (val !== '' && Number.isFinite(n)) {
                    setAmountTtc(String(round2(n * (1 + vatRate / 100))));
                  }
                }}
                placeholder="Auto si facture"
                className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white font-mono text-xs"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">TVA %</label>
              <input
                type="number"
                step="0.1"
                min={0}
                value={vatRate}
                onChange={(e) => setVatRate(Number(e.target.value) || 0)}
                className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white font-mono text-xs"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Montant TTC (€, opt.)</label>
              <input
                type="number"
                step="0.01"
                min={0}
                value={amountTtc}
                onChange={(e) => setAmountTtc(e.target.value)}
                placeholder="Auto si facture"
                className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white font-mono text-xs"
              />
            </div>
            <div className="col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">Notes comptables / suivi</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Commentaire optionnel..."
                className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white text-xs"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={sendToAccounting}
                onChange={(e) => setSendToAccounting(e.target.checked)}
                className="w-3.5 h-3.5 accent-blue-700"
              />
              <span>Envoyer automatiquement vers la Comptabilité EBP (menu EB)</span>
            </label>

            <label
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                void handleFilesSelected(e.dataTransfer.files);
              }}
              className={`px-3.5 py-2 rounded-lg border border-dashed text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors ${
                dragActive
                  ? 'border-blue-600 bg-blue-100 text-blue-900'
                  : 'border-blue-400 bg-white text-blue-800 hover:bg-blue-50'
              }`}
            >
              <Upload className={`w-4 h-4 ${uploading ? 'animate-bounce' : ''}`} />
              <span>
                {uploading
                  ? 'Conversion en PDF & envoi...'
                  : 'Télécharger un ou plusieurs fichiers (PDF, photo, CSV, TXT... → PDF auto)'}
              </span>
              <input
                type="file"
                multiple
                disabled={uploading}
                accept=".pdf,image/*,.csv,.txt,.json,.xml,.html,.htm,.doc,.docx,.xls,.xlsx,.rtf"
                className="hidden"
                onChange={(e) => {
                  void handleFilesSelected(e.target.files);
                  e.target.value = '';
                }}
              />
            </label>
          </div>
        </div>
      )}

      {/* Liste des documents joints */}
      {docsCount === 0 ? (
        <div className="border border-dashed border-slate-200 rounded-lg p-4 text-center text-xs text-slate-400">
          Aucun document joint pour le moment sur {orderNumber}.
        </div>
      ) : orderId ? (
        <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
          {liveDocs.map((doc) => (
            <div key={doc.id} className="p-2.5 bg-white hover:bg-slate-50 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 text-[10.5px] font-bold">
                    {RESTOCK_DOC_TYPE_LABELS[doc.docType] || doc.docType}
                  </span>
                  <span className="font-bold text-slate-900 truncate">{doc.title}</span>
                  {doc.convertedFromOriginal && (
                    <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-semibold">
                      Converti en PDF
                    </span>
                  )}
                  {doc.accountingDocumentId ? (
                    <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-semibold inline-flex items-center gap-1">
                      <BookOpen className="w-3 h-3" /> Comptabilité EB #{doc.accountingDocumentId}
                    </span>
                  ) : (
                    <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px]">
                      Non envoyé en compta
                    </span>
                  )}
                </div>
                <div className="text-[10.5px] text-slate-500 font-mono flex flex-wrap gap-2">
                  <span>{doc.fileName}</span>
                  {doc.originalFileName && doc.convertedFromOriginal && (
                    <span>(source : {doc.originalFileName})</span>
                  )}
                  {doc.documentRef && <span>Réf: {doc.documentRef}</span>}
                  {doc.documentDate && <span>Date: {doc.documentDate}</span>}
                  {(doc.amountTtc > 0 || doc.amountHt > 0) && (
                    <span className="text-slate-700 font-semibold">
                      {doc.amountHt.toFixed(2)} € HT / {doc.amountTtc.toFixed(2)} € TTC
                    </span>
                  )}
                  <span>{Math.max(1, Math.round((doc.fileSizeBytes || 0) / 1024))} Ko</span>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => onPreviewDoc(orderId, doc)}
                  className="px-2 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Eye className="w-3 h-3" /> Aperçu PDF
                </button>
                <button
                  type="button"
                  onClick={() => onDownloadDoc(orderId, doc)}
                  className="px-2 py-1 rounded border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-800 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <FileDown className="w-3 h-3" /> PDF
                </button>
                {canWrite && !doc.accountingDocumentId && (
                  <button
                    type="button"
                    disabled={syncingId === doc.id}
                    onClick={() => handleSyncToAccounting(doc.id)}
                    className="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    <BookOpen className="w-3 h-3" />
                    {syncingId === doc.id ? 'Envoi...' : 'Envoyer vers EB'}
                  </button>
                )}
                {canDelete && (
                  <button
                    type="button"
                    onClick={() =>
                      requestDelete({
                        title: 'Supprimer ce document fournisseur',
                        itemName: doc.title,
                        description: doc.accountingDocumentId
                          ? 'Le PDF sera retiré de la commande fournisseur (et de la comptabilité EB s’il n’est pas encore comptabilisé).'
                          : 'Ce document PDF sera supprimé de la commande fournisseur.',
                        canDelete,
                        onConfirm: async () => {
                          const res = await apiFetch<{ order: RestockOrder }>(
                            `/api/supplier-restock/orders/${orderId}/documents/${doc.id}?deleteAccounting=true`,
                            { method: 'DELETE' }
                          );
                          if (res.order) onOrderUpdated(res.order);
                          onToast('Document supprimé.');
                        },
                      })
                    }
                    className="p-1.5 text-red-600 hover:bg-red-50 rounded cursor-pointer"
                    title="Supprimer ce document"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
          {stagedDocs.map((doc) => (
            <div key={doc.localId} className="p-2.5 bg-white flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 text-[10.5px] font-bold">
                    {RESTOCK_DOC_TYPE_LABELS[doc.docType] || doc.docType}
                  </span>
                  <span className="font-bold text-slate-900 truncate">{doc.title}</span>
                  {doc.convertedFromOriginal && (
                    <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-semibold">
                      Converti en PDF
                    </span>
                  )}
                  <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-800 text-[10px] font-semibold">
                    {doc.sendToAccounting ? 'Sera envoyé vers Comptabilité EB' : 'Rattaché à la commande uniquement'}
                  </span>
                </div>
                <div className="text-[10.5px] text-slate-500 font-mono flex flex-wrap gap-2">
                  <span>{doc.fileName}</span>
                  {doc.originalFileName && doc.convertedFromOriginal && <span>(source : {doc.originalFileName})</span>}
                  <span>{Math.max(1, Math.round((doc.fileSizeBytes || 0) / 1024))} Ko</span>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    onPreviewDoc(null, {
                      id: 0,
                      title: doc.title,
                      fileName: doc.fileName,
                      fileDataUrl: doc.fileDataUrl,
                    })
                  }
                  className="px-2 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Eye className="w-3 h-3" /> Aperçu PDF
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setStagedDocs &&
                    setStagedDocs((prev) => prev.filter((item) => item.localId !== doc.localId))
                  }
                  className="p-1.5 text-red-600 hover:bg-red-50 rounded cursor-pointer"
                  title="Retirer ce document"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
