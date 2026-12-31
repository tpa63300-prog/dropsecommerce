import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiFetch } from '../lib/api.ts';
import type { BootstrapData, OrderStatus, PickingWave, WavePickLine } from '../types/erp.ts';
import type { DeleteRequest } from './ConfirmDeleteModal.tsx';
import {
  PackageCheck,
  ScanBarcode,
  ShoppingBasket,
  Plus,
  Minus,
  AlertTriangle,
  CheckCircle2,
  Printer,
  Trash2,
  RefreshCw,
  MapPin,
  Search,
  Truck,
  History,
  Volume2,
  VolumeX,
  ArrowRight,
  X,
  Download,
} from 'lucide-react';

interface EligibleOrderLine {
  productId: number | null;
  variantId: number | null;
  sku: string;
  supplierSku: string;
  ean13: string;
  mpn: string;
  productName: string;
  variantLabel: string;
  depotLocation: string;
  stockInternal: number;
  imageUrl: string;
  quantity: number;
}

interface EligibleOrder {
  id: number;
  reference: string;
  createdAt: string;
  statusId: number | null;
  statusName: string;
  statusColor: string;
  customerName: string;
  shippingCity: string;
  shippingPostalCode: string;
  shippingCountryIso: string;
  carrierId: number | null;
  carrierName: string;
  totalTtc: number;
  unitsCount: number;
  activeWaveNumber: string | null;
  lines: EligibleOrderLine[];
}

interface WaveStats {
  wavesCompletedToday: number;
  unitsPickedToday: number;
  ordersPreparedToday: number;
  activeWavesCount: number;
}

interface Props {
  data: BootstrapData;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  requestDelete: (req: DeleteRequest) => void;
  canWrite: boolean;
  canDelete: boolean;
  onOpenShippingLabels?: (waveId: number) => void;
}

type WaveSubView = 'active' | 'create' | 'history';

function escHtml(v: unknown): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function playFeedbackBeep(kind: 'ok' | 'done' | 'error') {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (kind === 'error') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(220, ctx.currentTime);
      gain.gain.setValueAtTime(0.12, ctx.currentTime);
      osc.start();
      osc.stop(ctx.currentTime + 0.22);
    } else if (kind === 'done') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      osc.frequency.setValueAtTime(1174, ctx.currentTime + 0.08);
      gain.gain.setValueAtTime(0.12, ctx.currentTime);
      osc.start();
      osc.stop(ctx.currentTime + 0.2);
    } else {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(987, ctx.currentTime);
      gain.gain.setValueAtTime(0.1, ctx.currentTime);
      osc.start();
      osc.stop(ctx.currentTime + 0.1);
    }
    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 350);
  } catch {
    // AudioContext blocked or unavailable
  }
}

export const WavePickingTab: React.FC<Props> = ({
  data,
  onRefresh,
  onToast,
  requestDelete,
  canWrite,
  canDelete,
  onOpenShippingLabels,
}) => {
  const [subView, setSubView] = useState<WaveSubView>('active');
  const [waves, setWaves] = useState<PickingWave[]>([]);
  const [stats, setStats] = useState<WaveStats>({
    wavesCompletedToday: 0,
    unitsPickedToday: 0,
    ordersPreparedToday: 0,
    activeWavesCount: 0,
  });
  const [eligibleOrders, setEligibleOrders] = useState<EligibleOrder[]>([]);
  const [statuses, setStatuses] = useState<OrderStatus[]>(data.orderStatuses || []);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  // Active wave selection & cockpit state
  const [selectedWaveId, setSelectedWaveId] = useState<number | null>(null);
  const [scanInput, setScanInput] = useState('');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [hideCompletedLines, setHideCompletedLines] = useState(false);
  const [lastDropBanner, setLastDropBanner] = useState<{
    productName: string;
    sku: string;
    depotLocation: string;
    allocations: Array<{ slotIndex: number; orderRef: string; qtyDelta: number }>;
  } | null>(null);
  const scanRef = useRef<HTMLInputElement>(null);

  // Create wave builder state
  const [includeAllOrders, setIncludeAllOrders] = useState(false);
  const [orderSearch, setOrderSearch] = useState('');
  const [carrierFilter, setCarrierFilter] = useState('all');
  const [selectedOrderIds, setSelectedOrderIds] = useState<number[]>([]);
  const [cartName, setCartName] = useState('Chariot #1');
  const [assignedPicker, setAssignedPicker] = useState(
    () => data.currentEmployee?.name || 'Magasinier'
  );
  const [waveNotes, setWaveNotes] = useState('');

  // Shortage modal
  const [shortageLine, setShortageLine] = useState<WavePickLine | null>(null);
  const [shortageQty, setShortageQty] = useState(1);
  const [shortageReason, setShortageReason] = useState('Rupture constatée en rayon');

  // Complete wave modal / selector
  const [targetOrderStatusId, setTargetOrderStatusId] = useState<number | ''>(() => {
    const candidate = (data.orderStatuses || []).find((st) =>
      /prêt|pret|prépar|prepar|expédi|expedi/i.test(st.name)
    );
    return candidate?.id || '';
  });

  // In-app printable preview modal (zero window.open)
  const [printHtml, setPrintHtml] = useState<{ title: string; html: string } | null>(null);
  const printIframeRef = useRef<HTMLIFrameElement>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [wavesRes, ordersRes] = await Promise.all([
        apiFetch<{ waves: PickingWave[]; stats: WaveStats }>('/api/wave-picking/waves'),
        apiFetch<{ orders: EligibleOrder[]; statuses: OrderStatus[] }>(
          `/api/wave-picking/eligible-orders?includeAll=${includeAllOrders ? '1' : '0'}`
        ),
      ]);
      const loadedWaves = Array.isArray(wavesRes?.waves) ? wavesRes.waves : [];
      setWaves(loadedWaves);
      if (wavesRes?.stats) setStats(wavesRes.stats);
      setEligibleOrders(Array.isArray(ordersRes?.orders) ? ordersRes.orders : []);
      if (Array.isArray(ordersRes?.statuses) && ordersRes.statuses.length > 0) {
        setStatuses(ordersRes.statuses);
      }
      setSelectedWaveId((prev) => {
        if (prev && loadedWaves.some((w) => w.id === prev)) return prev;
        const firstActive = loadedWaves.find((w) => w.status === 'en_cours') || loadedWaves[0];
        return firstActive?.id ?? null;
      });
    } catch (err: any) {
      onToast(err?.message || 'Erreur chargement préparation chariot.', 'error');
    } finally {
      setLoading(false);
    }
  }, [includeAllOrders, onToast]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const activeWave = useMemo(
    () => waves.find((w) => w.id === selectedWaveId) || waves.find((w) => w.status === 'en_cours') || null,
    [waves, selectedWaveId]
  );

  const carriersList = useMemo(() => {
    const names = new Set<string>();
    for (const o of eligibleOrders) names.add(o.carrierName || 'Standard');
    return Array.from(names).sort((a, b) => a.localeCompare(b, 'fr'));
  }, [eligibleOrders]);

  const filteredEligible = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return eligibleOrders.filter((o) => {
      if (carrierFilter !== 'all' && (o.carrierName || 'Standard') !== carrierFilter) return false;
      if (!q) return true;
      return (
        o.reference.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.carrierName.toLowerCase().includes(q) ||
        o.shippingCity.toLowerCase().includes(q) ||
        o.lines.some((l) => l.sku.toLowerCase().includes(q) || l.ean13.toLowerCase().includes(q))
      );
    });
  }, [eligibleOrders, carrierFilter, orderSearch]);

  const toggleOrderSelect = (orderId: number) => {
    setSelectedOrderIds((prev) => {
      if (prev.includes(orderId)) return prev.filter((id) => id !== orderId);
      if (prev.length >= 50) {
        onToast('Maximum 50 commandes par vague chariot.', 'error');
        return prev;
      }
      return [...prev, orderId];
    });
  };

  const selectBatchOrders = (count: number) => {
    const avail = filteredEligible
      .filter((o) => !o.activeWaveNumber)
      .slice(0, count)
      .map((o) => o.id);
    if (avail.length === 0) {
      const fallback = filteredEligible.slice(0, count).map((o) => o.id);
      setSelectedOrderIds(fallback);
      return;
    }
    setSelectedOrderIds(avail);
  };

  const handleCreateWave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWrite) return;
    if (selectedOrderIds.length === 0) {
      onToast('Sélectionnez au moins 1 commande pour créer une vague.', 'error');
      return;
    }
    setBusy(true);
    try {
      const created = await apiFetch<PickingWave>('/api/wave-picking/waves', {
        method: 'POST',
        body: JSON.stringify({
          orderIds: selectedOrderIds,
          cartName: cartName.trim() || 'Chariot #1',
          assignedPicker: assignedPicker.trim() || 'Magasinier',
          notes: waveNotes.trim(),
        }),
      });
      onToast(`Vague ${created.waveNumber} lancée (${created.totalOrders} commandes, ${created.totalUnits} unités).`);
      setSelectedOrderIds([]);
      setWaveNotes('');
      setLastDropBanner(null);
      await loadAll();
      setSelectedWaveId(created.id);
      setSubView('active');
      setTimeout(() => scanRef.current?.focus(), 150);
    } catch (err: any) {
      onToast(err?.message || 'Erreur lancement vague.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const performScanOrStep = async (opts: { barcode?: string; lineKey?: string; qtyDelta: number }) => {
    if (!activeWave || !canWrite) return;
    setBusy(true);
    try {
      const res = await apiFetch<{
        wave: PickingWave;
        matchedLine: WavePickLine;
        allocatedSlots: Array<{ slotIndex: number; orderRef: string; qtyDelta: number }>;
      }>(`/api/wave-picking/waves/${activeWave.id}/scan`, {
        method: 'POST',
        body: JSON.stringify(opts),
      });
      setWaves((prev) => prev.map((w) => (w.id === res.wave.id ? res.wave : w)));
      if (opts.qtyDelta > 0 && res.allocatedSlots.length > 0) {
        setLastDropBanner({
          productName: res.matchedLine.productName,
          sku: res.matchedLine.sku,
          depotLocation: res.matchedLine.depotLocation || 'Emplacement non défini',
          allocations: res.allocatedSlots,
        });
        if (soundEnabled) {
          const finished = res.wave.pickedUnits >= res.wave.totalUnits;
          playFeedbackBeep(finished ? 'done' : 'ok');
        }
      }
      setScanInput('');
      scanRef.current?.focus();
    } catch (err: any) {
      if (soundEnabled) playFeedbackBeep('error');
      onToast(err?.message || 'Code non reconnu dans cette vague.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleScanSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const code = scanInput.trim();
    if (!code) return;
    void performScanOrStep({ barcode: code, qtyDelta: 1 });
  };

  const handleSubmitShortage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWave || !shortageLine) return;
    setBusy(true);
    try {
      const updated = await apiFetch<PickingWave>(`/api/wave-picking/waves/${activeWave.id}/shortage`, {
        method: 'POST',
        body: JSON.stringify({
          lineKey: shortageLine.lineKey,
          shortageQty,
          shortageReason: shortageReason.trim() || 'Rupture constatée en rayon',
        }),
      });
      setWaves((prev) => prev.map((w) => (w.id === updated.id ? updated : w)));
      onToast(`Anomalie enregistrée pour ${shortageLine.sku}.`);
      setShortageLine(null);
    } catch (err: any) {
      onToast(err?.message || 'Erreur signalement rupture.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCompleteWave = async () => {
    if (!activeWave || !canWrite) return;
    setBusy(true);
    try {
      const res = await apiFetch<{ wave: PickingWave; transitionedOrdersCount: number }>(
        `/api/wave-picking/waves/${activeWave.id}/complete`,
        {
          method: 'POST',
          body: JSON.stringify({
            targetOrderStatusId: targetOrderStatusId ? Number(targetOrderStatusId) : null,
            waveStatus: 'tri_termine',
          }),
        }
      );
      onToast(
        `Vague ${res.wave.waveNumber} clôturée !${
          res.transitionedOrdersCount > 0 ? ` ${res.transitionedOrdersCount} commande(s) mise(s) à jour.` : ''
        }`
      );
      await loadAll();
      await onRefresh();
    } catch (err: any) {
      onToast(err?.message || 'Erreur clôture vague.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const openPrintableWaveSheet = (wave: PickingWave) => {
    const lineRows = (wave.pickLines || [])
      .map(
        (ln) => `
      <tr>
        <td style="font-weight:700;font-family:monospace;">${escHtml(ln.depotLocation || '—')}</td>
        <td><strong>${escHtml(ln.productName)}</strong>${ln.variantLabel ? `<br><small>${escHtml(ln.variantLabel)}</small>` : ''}</td>
        <td style="font-family:monospace;">${escHtml(ln.sku)}${ln.ean13 ? `<br><small>EAN: ${escHtml(ln.ean13)}</small>` : ''}</td>
        <td style="text-align:center;font-weight:700;font-size:15px;">${ln.pickedQty} / ${ln.totalQty}</td>
        <td>${ln.slots.map((s) => `<span style="display:inline-block;padding:2px 6px;margin:2px;border:1px solid #334155;border-radius:4px;font-weight:700;">Bac #${s.slotIndex} (${s.qtyNeeded}×)</span>`).join('')}</td>
      </tr>`
      )
      .join('');

    const slotRows = (wave.cartSlots || [])
      .map(
        (sl) => `
      <tr>
        <td style="font-weight:800;font-size:15px;text-align:center;">#${sl.slotIndex}</td>
        <td style="font-family:monospace;font-weight:700;">${escHtml(sl.orderRef)}</td>
        <td>${escHtml(sl.customerName)}</td>
        <td>${escHtml(sl.carrierName)}</td>
        <td style="text-align:center;">${sl.pickedCount} / ${sl.itemsCount}</td>
      </tr>`
      )
      .join('');

    const html = `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8" />
<title>Feuille de Ramasse ${escHtml(wave.waveNumber)}</title>
<style>
  body { font-family: Arial, sans-serif; color: #0f172a; margin: 18px; font-size: 12px; }
  h1 { margin: 0 0 4px 0; font-size: 18px; }
  .meta { color: #475569; margin-bottom: 14px; font-size: 12px; }
  h2 { font-size: 14px; margin: 18px 0 8px 0; border-bottom: 2px solid #0f172a; padding-bottom: 4px; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 12px; }
  th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; vertical-align: top; }
  th { background: #f1f5f9; font-size: 11px; text-transform: uppercase; }
  @media print { body { margin: 8mm; } }
</style>
</head>
<body>
  <h1>Feuille de Ramasse Chariot — ${escHtml(wave.waveNumber)}</h1>
  <div class="meta">Chariot : <strong>${escHtml(wave.cartName)}</strong> · Préparateur : <strong>${escHtml(wave.assignedPicker)}</strong> · ${wave.totalOrders} commandes · ${wave.totalUnits} articles à prélever · Imprimé le ${new Date().toLocaleString('fr-FR')}</div>
  <h2>1. Parcours optimisé par allée / emplacement dépôt</h2>
  <table>
    <thead><tr><th>Allée / Emplacement</th><th>Article</th><th>SKU / EAN-13</th><th>Qté</th><th>Répartition Bacs Chariot</th></tr></thead>
    <tbody>${lineRows}</tbody>
  </table>
  <h2>2. Correspondance des Bacs Chariot (#1 → #${wave.cartSlots?.length || 0})</h2>
  <table>
    <thead><tr><th>Bac</th><th>Réf. Commande</th><th>Client</th><th>Transporteur</th><th>Unités</th></tr></thead>
    <tbody>${slotRows}</tbody>
  </table>
</body>
</html>`;

    setPrintHtml({ title: `Feuille de ramasse ${wave.waveNumber}`, html });
  };

  const visiblePickLines = useMemo(() => {
    if (!activeWave) return [];
    const lines = activeWave.pickLines || [];
    if (!hideCompletedLines) return lines;
    return lines.filter((l) => l.pickedQty < l.totalQty);
  }, [activeWave, hideCompletedLines]);

  const progressPct = useMemo(() => {
    if (!activeWave || !activeWave.totalUnits) return 0;
    return Math.min(100, Math.round((activeWave.pickedUnits / activeWave.totalUnits) * 100));
  }, [activeWave]);

  return (
    <div className="space-y-4">
      {/* Bandeau KPI & Navigation interne Magasinier */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <PackageCheck className="w-5 h-5 text-blue-700" />
            <span>Préparation groupée par chariot (Wave Picking / Pick-to-Cart)</span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Regroupez jusqu’à 50 commandes en une seule tournée d’allée triée par emplacement dépôt avec guidage vers chaque bac.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="px-2.5 py-1.5 rounded-md bg-slate-50 border border-slate-200">
            <span className="text-slate-500">Vagues du jour : </span>
            <strong className="text-slate-900 font-mono">{stats.wavesCompletedToday}</strong>
          </div>
          <div className="px-2.5 py-1.5 rounded-md bg-emerald-50 border border-emerald-200">
            <span className="text-emerald-700">Articles bippés : </span>
            <strong className="text-emerald-900 font-mono">{stats.unitsPickedToday}</strong>
          </div>
          <div className="px-2.5 py-1.5 rounded-md bg-blue-50 border border-blue-200">
            <span className="text-blue-700">Commandes prêtes : </span>
            <strong className="text-blue-900 font-mono">{stats.ordersPreparedToday}</strong>
          </div>
          <button
            type="button"
            onClick={() => void loadAll()}
            className="p-2 border border-slate-300 rounded-md bg-white hover:bg-slate-50 cursor-pointer"
            title="Actualiser"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Switch sous-vues : Tournée active / Créer une vague / Historique */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5 bg-slate-100 p-1 rounded-lg border border-slate-200 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setSubView('active')}
            className={`px-3 py-1.5 rounded-md flex items-center gap-1.5 cursor-pointer ${
              subView === 'active' ? 'bg-slate-900 text-white shadow-xs' : 'text-slate-700 hover:bg-white'
            }`}
          >
            <ScanBarcode className="w-3.5 h-3.5" />
            <span>Tournée active ({stats.activeWavesCount})</span>
          </button>
          <button
            type="button"
            onClick={() => setSubView('create')}
            className={`px-3 py-1.5 rounded-md flex items-center gap-1.5 cursor-pointer ${
              subView === 'create' ? 'bg-blue-700 text-white shadow-xs' : 'text-slate-700 hover:bg-white'
            }`}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Créer une vague (1–50 commandes)</span>
          </button>
          <button
            type="button"
            onClick={() => setSubView('history')}
            className={`px-3 py-1.5 rounded-md flex items-center gap-1.5 cursor-pointer ${
              subView === 'history' ? 'bg-slate-900 text-white shadow-xs' : 'text-slate-700 hover:bg-white'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>Historique des vagues ({waves.length})</span>
          </button>
        </div>

        {waves.length > 0 && subView === 'active' && (
          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-500 font-semibold">Chariot :</span>
            <select
              value={activeWave?.id || ''}
              onChange={(e) => setSelectedWaveId(Number(e.target.value))}
              className="px-2.5 py-1.5 border border-slate-300 rounded-md bg-white font-mono text-slate-900"
            >
              {waves.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.waveNumber} — {w.cartName} ({w.pickedUnits}/{w.totalUnits} u · {w.status === 'en_cours' ? 'En cours' : 'Clôturée'})
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* =================================================================== */}
      {/* VUE 1 : COCKPIT TOURNÉE ACTIVE (TABLETTE / PDA / DOUCHETTE)        */}
      {/* =================================================================== */}
      {subView === 'active' && (
        <>
          {!activeWave ? (
            <div className="bg-white border border-slate-200 rounded-lg p-10 text-center space-y-3">
              <ShoppingBasket className="w-10 h-10 text-slate-300 mx-auto" />
              <div className="text-sm font-bold text-slate-800">Aucune tournée chariot active</div>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Regroupez de 1 à 50 commandes en attente de préparation pour optimiser le parcours de votre magasinier dans l’entrepôt.
              </p>
              {canWrite && (
                <button
                  type="button"
                  onClick={() => setSubView('create')}
                  className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Préparer un nouveau chariot</span>
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {/* Barre Scanner PDA Haute Visibilité + Progression Chariot */}
              <div className="bg-slate-900 text-white rounded-xl p-4 space-y-3 shadow-md">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-blue-600 text-white font-mono text-xs font-bold">
                        {activeWave.waveNumber}
                      </span>
                      <span className="font-bold text-sm">{activeWave.cartName}</span>
                      <span className="text-xs text-slate-300">· Préparateur : {activeWave.assignedPicker}</span>
                    </div>
                    <div className="text-xs text-slate-300 mt-1">
                      {activeWave.totalOrders} commandes ·{' '}
                      <strong className="text-white font-mono">
                        {activeWave.pickedUnits} / {activeWave.totalUnits}
                      </strong>{' '}
                      unités prélevées ({progressPct}%)
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSoundEnabled((v) => !v)}
                      className="px-2.5 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-xs flex items-center gap-1 cursor-pointer border border-slate-700"
                      title="Activer / couper le bip audio du scanner"
                    >
                      {soundEnabled ? <Volume2 className="w-3.5 h-3.5 text-emerald-400" /> : <VolumeX className="w-3.5 h-3.5 text-slate-400" />}
                      <span>Bip</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openPrintableWaveSheet(activeWave)}
                      className="px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer border border-slate-700"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>Feuille de ramasse PDF</span>
                    </button>
                    {onOpenShippingLabels && (
                      <button
                        type="button"
                        onClick={() => onOpenShippingLabels(activeWave.id)}
                        className="px-3 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
                      >
                        <Truck className="w-3.5 h-3.5" />
                        <span>Affranchir &amp; Étiquettes</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Progress bar */}
                <div className="w-full bg-slate-800 h-2.5 rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all duration-300 ${progressPct === 100 ? 'bg-emerald-500' : 'bg-blue-500'}`}
                    style={{ width: `${progressPct}%` }}
                  />
                </div>

                {/* Douchette / Champ Scan EAN / SKU / MPN */}
                {activeWave.status === 'en_cours' && canWrite && (
                  <form onSubmit={handleScanSubmit} className="flex flex-col sm:flex-row gap-2">
                    <div className="relative flex-1">
                      <ScanBarcode className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        ref={scanRef}
                        type="text"
                        value={scanInput}
                        onChange={(e) => setScanInput(e.target.value)}
                        placeholder="Bippez un code-barres EAN-13, SKU boutique, SKU fournisseur ou MPN + Entrée..."
                        className="w-full pl-9 pr-3 py-2.5 text-sm font-mono bg-white text-slate-900 rounded-lg border-2 border-blue-400 focus:outline-none focus:border-emerald-400"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={busy || !scanInput.trim()}
                      className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold rounded-lg cursor-pointer disabled:opacity-50"
                    >
                      Valider scan
                    </button>
                  </form>
                )}
              </div>

              {/* Bannière géante de routage "DÉPOSER DANS BAC #X" après un bip */}
              {lastDropBanner && (
                <div className="bg-emerald-600 text-white rounded-xl p-4 shadow-md flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-[11px] uppercase tracking-wider font-bold text-emerald-100">
                      Article scanné · {lastDropBanner.sku} · Emplacement {lastDropBanner.depotLocation}
                    </div>
                    <div className="text-base font-bold">{lastDropBanner.productName}</div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {lastDropBanner.allocations.map((a, idx) => (
                      <div
                        key={`${a.slotIndex}-${idx}`}
                        className="px-4 py-2 rounded-lg bg-white text-emerald-900 font-black text-base shadow-sm flex items-center gap-2"
                      >
                        <span>DÉPOSER DANS BAC #{a.slotIndex}</span>
                        <span className="text-xs font-mono px-2 py-0.5 bg-emerald-100 rounded">
                          {a.orderRef} (+{a.qtyDelta})
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Tableau des articles triés par allée / emplacement dépôt */}
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
                <div className="xl:col-span-8 bg-white border border-slate-200 rounded-lg overflow-hidden">
                  <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                      <MapPin className="w-4 h-4 text-blue-700" />
                      <span>Parcours d’allée trié par emplacement dépôt ({activeWave.pickLines?.length || 0} références)</span>
                    </div>
                    <label className="flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={hideCompletedLines}
                        onChange={(e) => setHideCompletedLines(e.target.checked)}
                      />
                      <span>Masquer les lignes déjà terminées</span>
                    </label>
                  </div>

                  <div className="divide-y divide-slate-200">
                    {visiblePickLines.map((ln) => {
                      const done = ln.pickedQty >= ln.totalQty;
                      return (
                        <div
                          key={ln.lineKey}
                          className={`p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                            done ? 'bg-emerald-50/40' : ln.shortageQty > 0 ? 'bg-amber-50/60' : 'hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-start gap-3 min-w-0">
                            {ln.imageUrl ? (
                              <img
                                src={ln.imageUrl}
                                alt={ln.productName}
                                className="w-12 h-12 rounded border border-slate-200 object-cover bg-white shrink-0"
                              />
                            ) : (
                              <div className="w-12 h-12 rounded border border-slate-200 bg-slate-100 flex items-center justify-center text-slate-400 shrink-0">
                                <ShoppingBasket className="w-5 h-5" />
                              </div>
                            )}
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="px-2 py-0.5 rounded bg-slate-900 text-white font-mono text-xs font-bold">
                                  {ln.depotLocation || 'Allée non définie'}
                                </span>
                                <span className="font-bold text-sm text-slate-900 truncate">{ln.productName}</span>
                                {ln.variantLabel && (
                                  <span className="text-xs text-slate-500">({ln.variantLabel})</span>
                                )}
                              </div>
                              <div className="flex flex-wrap gap-2 text-[11px] font-mono text-slate-600">
                                <span>SKU: {ln.sku}</span>
                                {ln.ean13 && <span>EAN: {ln.ean13}</span>}
                                {ln.supplierSku && <span className="bg-slate-100 px-1 rounded">Fourn: {ln.supplierSku}</span>}
                                <span>Stock dépôt: {ln.stockInternal}</span>
                              </div>
                              <div className="flex flex-wrap gap-1 pt-0.5">
                                {ln.slots.map((sl) => {
                                  const slotDone = sl.qtyPicked >= sl.qtyNeeded;
                                  return (
                                    <span
                                      key={sl.orderId}
                                      className={`px-2 py-0.5 rounded text-[11px] font-bold border ${
                                        slotDone
                                          ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                          : 'bg-blue-50 text-blue-900 border-blue-200'
                                      }`}
                                    >
                                      Bac #{sl.slotIndex} · {sl.qtyPicked}/{sl.qtyNeeded} ({sl.orderRef})
                                    </span>
                                  );
                                })}
                              </div>
                              {ln.shortageQty > 0 && (
                                <div className="text-xs text-amber-800 font-semibold flex items-center gap-1">
                                  <AlertTriangle className="w-3.5 h-3.5" />
                                  <span>Rupture signalée : {ln.shortageQty} manquant(s) — {ln.shortageReason}</span>
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0 justify-end">
                            <div className="text-right mr-1">
                              <div className={`text-lg font-black font-mono ${done ? 'text-emerald-700' : 'text-slate-900'}`}>
                                {ln.pickedQty} / {ln.totalQty}
                              </div>
                              <div className="text-[10px] text-slate-500 uppercase">Prélevé</div>
                            </div>
                            {activeWave.status === 'en_cours' && canWrite && (
                              <>
                                <button
                                  type="button"
                                  disabled={busy || ln.pickedQty <= 0}
                                  onClick={() => void performScanOrStep({ lineKey: ln.lineKey, qtyDelta: -1 })}
                                  className="w-9 h-9 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 flex items-center justify-center cursor-pointer disabled:opacity-40"
                                  title="Retirer 1"
                                >
                                  <Minus className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  disabled={busy || done}
                                  onClick={() => void performScanOrStep({ lineKey: ln.lineKey, qtyDelta: 1 })}
                                  className="w-10 h-9 rounded-lg bg-blue-700 hover:bg-blue-800 text-white font-bold flex items-center justify-center cursor-pointer disabled:opacity-40"
                                  title="Prélever 1 (+1)"
                                >
                                  <Plus className="w-4 h-4" />
                                </button>
                                {!done && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setShortageLine(ln);
                                      setShortageQty(Math.max(1, ln.totalQty - ln.pickedQty));
                                      setShortageReason(ln.shortageReason || 'Rupture constatée en rayon');
                                    }}
                                    className="px-2.5 h-9 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-semibold cursor-pointer"
                                    title="Signaler une rupture"
                                  >
                                    Rupture
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                    {visiblePickLines.length === 0 && (
                      <div className="p-8 text-center text-xs text-slate-500">
                        Toutes les lignes de ce chariot sont prélevées ! Clôturez la vague ci-dessous.
                      </div>
                    )}
                  </div>
                </div>

                {/* Colonne droite : Grille des Bacs Chariot (#1 à #50) + Clôture en lot */}
                <div className="xl:col-span-4 space-y-4">
                  <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
                    <div className="text-xs font-bold text-slate-900 flex items-center justify-between">
                      <span>Grille des Bacs du Chariot ({activeWave.cartSlots?.length || 0})</span>
                      <span className="text-[11px] font-normal text-slate-500">Triés par transporteur</span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-2 gap-2 max-h-96 overflow-y-auto pr-1">
                      {(activeWave.cartSlots || []).map((sl) => {
                        const cls =
                          sl.status === 'pret'
                            ? 'bg-emerald-50 border-emerald-400 text-emerald-950'
                            : sl.status === 'anomalie'
                              ? 'bg-amber-50 border-amber-400 text-amber-950'
                              : sl.status === 'en_cours'
                                ? 'bg-blue-50 border-blue-400 text-blue-950'
                                : 'bg-slate-50 border-slate-200 text-slate-700';
                        return (
                          <div key={sl.orderId} className={`p-2 rounded-lg border-2 text-xs space-y-0.5 ${cls}`}>
                            <div className="flex items-center justify-between font-black">
                              <span>BAC #{sl.slotIndex}</span>
                              <span className="font-mono text-[11px]">
                                {sl.pickedCount}/{sl.itemsCount}
                              </span>
                            </div>
                            <div className="font-mono font-bold text-[11px] truncate">{sl.orderRef}</div>
                            <div className="text-[10px] truncate">{sl.customerName}</div>
                            <div className="text-[10px] opacity-75 truncate flex items-center gap-1">
                              <Truck className="w-2.5 h-2.5 shrink-0" />
                              <span>{sl.carrierName}</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Clôture de la vague & transition statut commandes en lot */}
                  {activeWave.status === 'en_cours' && canWrite && (
                    <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
                      <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                        <span>Clôturer la vague &amp; mettre à jour les commandes</span>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Nouveau statut à appliquer aux commandes prêtes (hors anomalies) :
                        </label>
                        <select
                          value={targetOrderStatusId}
                          onChange={(e) => setTargetOrderStatusId(e.target.value ? Number(e.target.value) : '')}
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                        >
                          <option value="">Ne pas changer le statut des commandes</option>
                          {statuses.map((st) => (
                            <option key={st.id} value={st.id}>
                              {st.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleCompleteWave}
                        className="w-full py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold rounded-md flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>Clôturer le tri &amp; valider le lot</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* =================================================================== */}
      {/* VUE 2 : CRÉATION DE VAGUE CHARIOT (1 À 50 COMMANDES)                 */}
      {/* =================================================================== */}
      {subView === 'create' && (
        <form onSubmit={handleCreateWave} className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-lg p-4 grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Nom / Numéro du chariot</label>
              <input
                type="text"
                required
                value={cartName}
                onChange={(e) => setCartName(e.target.value)}
                placeholder="Chariot #1 (30 bacs)"
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Magasinier / Préparateur</label>
              <input
                type="text"
                required
                value={assignedPicker}
                onChange={(e) => setAssignedPicker(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">Note interne de tournée</label>
              <input
                type="text"
                value={waveNotes}
                onChange={(e) => setWaveNotes(e.target.value)}
                placeholder="Ex: Départ Chronopost 15h30..."
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
              />
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={orderSearch}
                    onChange={(e) => setOrderSearch(e.target.value)}
                    placeholder="Filtrer réf, client, SKU, EAN..."
                    className="pl-8 pr-3 py-1.5 border border-slate-300 rounded-md w-56"
                  />
                </div>
                <select
                  value={carrierFilter}
                  onChange={(e) => setCarrierFilter(e.target.value)}
                  className="px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
                >
                  <option value="all">Tous les transporteurs</option>
                  {carriersList.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <label className="flex items-center gap-1.5 text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeAllOrders}
                    onChange={(e) => setIncludeAllOrders(e.target.checked)}
                  />
                  <span>Inclure aussi les commandes déjà expédiées/archivées</span>
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => selectBatchOrders(20)}
                  className="px-2.5 py-1.5 border border-blue-300 bg-blue-50 text-blue-800 rounded font-semibold cursor-pointer hover:bg-blue-100"
                >
                  Sélectionner 20
                </button>
                <button
                  type="button"
                  onClick={() => selectBatchOrders(50)}
                  className="px-2.5 py-1.5 border border-blue-300 bg-blue-50 text-blue-800 rounded font-semibold cursor-pointer hover:bg-blue-100"
                >
                  Sélectionner 50
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedOrderIds([])}
                  className="px-2.5 py-1.5 border border-slate-300 bg-white text-slate-700 rounded cursor-pointer hover:bg-slate-50"
                >
                  Tout décocher
                </button>
                <button
                  type="submit"
                  disabled={busy || selectedOrderIds.length === 0 || !canWrite}
                  className="px-4 py-1.5 bg-blue-700 hover:bg-blue-800 text-white font-bold rounded flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <ArrowRight className="w-3.5 h-3.5" />
                  <span>Lancer le chariot ({selectedOrderIds.length} cmd)</span>
                </button>
              </div>
            </div>

            <div className="border border-slate-200 rounded-md overflow-x-auto max-h-[440px]">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 sticky top-0">
                  <tr>
                    <th className="py-2 px-3 w-8"></th>
                    <th className="py-2 px-3">Commande</th>
                    <th className="py-2 px-3">Statut</th>
                    <th className="py-2 px-3">Client / Ville</th>
                    <th className="py-2 px-3">Transporteur</th>
                    <th className="py-2 px-3 text-center">Articles</th>
                    <th className="py-2 px-3">Emplacements</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredEligible.map((o) => {
                    const checked = selectedOrderIds.includes(o.id);
                    return (
                      <tr
                        key={o.id}
                        onClick={() => toggleOrderSelect(o.id)}
                        className={`cursor-pointer ${checked ? 'bg-blue-50/70' : 'hover:bg-slate-50'}`}
                      >
                        <td className="py-2 px-3">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => {}}
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleOrderSelect(o.id);
                            }}
                          />
                        </td>
                        <td className="py-2 px-3 font-mono font-bold text-slate-900">
                          <div>{o.reference}</div>
                          {o.activeWaveNumber && (
                            <span className="text-[10px] px-1 py-0.5 rounded bg-amber-100 text-amber-800">
                              Déjà sur {o.activeWaveNumber}
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-3">
                          <span
                            className="px-2 py-0.5 rounded text-[11px] font-semibold text-white"
                            style={{ backgroundColor: o.statusColor || '#64748B' }}
                          >
                            {o.statusName}
                          </span>
                        </td>
                        <td className="py-2 px-3">
                          <div className="font-semibold text-slate-900">{o.customerName}</div>
                          <div className="text-[11px] text-slate-500">
                            {o.shippingPostalCode} {o.shippingCity} ({o.shippingCountryIso})
                          </div>
                        </td>
                        <td className="py-2 px-3 text-slate-700">{o.carrierName}</td>
                        <td className="py-2 px-3 text-center font-mono font-bold">{o.unitsCount}</td>
                        <td className="py-2 px-3 text-[11px] font-mono text-slate-600">
                          {Array.from(new Set(o.lines.map((l) => l.depotLocation || '—'))).join(', ')}
                        </td>
                      </tr>
                    );
                  })}
                  {filteredEligible.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-400">
                        Aucune commande éligible trouvée.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </form>
      )}

      {/* =================================================================== */}
      {/* VUE 3 : HISTORIQUE DES VAGUES                                       */}
      {/* =================================================================== */}
      {subView === 'history' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-2.5 px-4">Vague</th>
                <th className="py-2.5 px-4">Chariot &amp; Préparateur</th>
                <th className="py-2.5 px-4 text-center">Commandes</th>
                <th className="py-2.5 px-4 text-center">Progression</th>
                <th className="py-2.5 px-4">Statut</th>
                <th className="py-2.5 px-4">Date</th>
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {waves.map((w) => (
                <tr key={w.id} className="hover:bg-slate-50">
                  <td className="py-2.5 px-4 font-mono font-bold text-slate-900">{w.waveNumber}</td>
                  <td className="py-2.5 px-4">
                    <div className="font-semibold text-slate-800">{w.cartName}</div>
                    <div className="text-[11px] text-slate-500">{w.assignedPicker}</div>
                  </td>
                  <td className="py-2.5 px-4 text-center font-mono font-bold">{w.totalOrders}</td>
                  <td className="py-2.5 px-4 text-center font-mono">
                    {w.pickedUnits} / {w.totalUnits}
                  </td>
                  <td className="py-2.5 px-4">
                    <span
                      className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                        w.status === 'en_cours'
                          ? 'bg-blue-50 text-blue-700 border border-blue-200'
                          : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      }`}
                    >
                      {w.status === 'en_cours' ? 'En cours' : 'Clôturée'}
                    </span>
                  </td>
                  <td className="py-2.5 px-4 font-mono text-slate-500">
                    {new Date(w.createdAt).toLocaleString('fr-FR')}
                  </td>
                  <td className="py-2.5 px-4 text-right space-x-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedWaveId(w.id);
                        setSubView('active');
                      }}
                      className="text-blue-700 hover:underline cursor-pointer font-semibold"
                    >
                      Ouvrir
                    </button>
                    <button
                      type="button"
                      onClick={() => openPrintableWaveSheet(w)}
                      className="text-slate-700 hover:underline cursor-pointer"
                    >
                      PDF
                    </button>
                    {onOpenShippingLabels && (
                      <button
                        type="button"
                        onClick={() => onOpenShippingLabels(w.id)}
                        className="text-emerald-700 hover:underline cursor-pointer font-semibold"
                      >
                        Étiquettes
                      </button>
                    )}
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() =>
                          requestDelete({
                            title: 'Supprimer cette vague de préparation',
                            itemName: `${w.waveNumber} (${w.cartName})`,
                            canDelete,
                            roleName: data.currentEmployee?.roleName,
                            onConfirm: async () => {
                              await apiFetch(`/api/wave-picking/waves/${w.id}`, { method: 'DELETE' });
                              onToast('Vague supprimée.');
                              await loadAll();
                            },
                          })
                        }
                        className="text-red-600 hover:underline cursor-pointer inline-flex items-center gap-0.5"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {waves.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    Aucune vague de préparation enregistrée.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Modal signalement rupture en rayon */}
      {shortageLine && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitShortage}
            className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-md p-5 space-y-3 text-xs"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <div className="font-bold text-sm text-amber-900 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-amber-600" />
                <span>Signaler une rupture — {shortageLine.sku}</span>
              </div>
              <button type="button" onClick={() => setShortageLine(null)} className="text-slate-400 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="text-slate-700 font-semibold">{shortageLine.productName}</div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Quantité manquante en rayon</label>
              <input
                type="number"
                min={0}
                max={shortageLine.totalQty - shortageLine.pickedQty}
                value={shortageQty}
                onChange={(e) => setShortageQty(Math.max(0, Number(e.target.value) || 0))}
                className="w-full px-3 py-1.5 border border-slate-300 rounded-md font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Motif constaté</label>
              <input
                type="text"
                required
                value={shortageReason}
                onChange={(e) => setShortageReason(e.target.value)}
                className="w-full px-3 py-1.5 border border-slate-300 rounded-md"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShortageLine(null)}
                className="px-3 py-1.5 border border-slate-300 rounded-md cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-1.5 bg-amber-600 hover:bg-amber-700 text-white font-semibold rounded-md cursor-pointer"
              >
                Enregistrer l’anomalie
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal aperçu / impression feuille de ramasse sans window.open */}
      {printHtml && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-4xl h-[85vh] flex flex-col overflow-hidden">
            <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between gap-2">
              <div className="text-sm font-bold truncate">{printHtml.title}</div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => printIframeRef.current?.contentWindow?.print()}
                  className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 rounded text-xs font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Imprimer</span>
                </button>
                <a
                  href={`data:text/html;charset=utf-8,${encodeURIComponent(printHtml.html)}`}
                  download={`${activeWave?.waveNumber || 'ramasse'}.html`}
                  className="px-3 py-1.5 bg-slate-700 hover:bg-slate-600 rounded text-xs font-semibold flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Télécharger</span>
                </a>
                <button type="button" onClick={() => setPrintHtml(null)} className="p-1 hover:bg-white/10 rounded cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <iframe
              ref={printIframeRef}
              srcDoc={printHtml.html}
              title={printHtml.title}
              className="flex-1 w-full bg-white"
            />
          </div>
        </div>
      )}
    </div>
  );
};
