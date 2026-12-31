import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../lib/api.ts';
import { formatDateFr } from '../lib/dateFormat.ts';
import {
  formatEur,
  type AccountingExpenseReport,
  type AccountingFixedAsset,
  type AccountingLedgerItem,
  type BootstrapData,
} from '../types/erp.ts';
import type { DeleteRequest } from './ConfirmDeleteModal.tsx';
import {
  CalendarClock,
  Landmark,
  Plus,
  RefreshCw,
  Send,
  CheckCircle2,
  XCircle,
  Trash2,
  FileCode2,
  Download,
  Copy,
  Mail,
  Receipt,
  Car,
  Building2,
  ChevronDown,
  ChevronRight,
  Upload,
  Eye,
  X,
  CheckCheck,
  BookCheck,
  Save,
} from 'lucide-react';

function downloadXmlOrText(fileName: string, content: string, mime = 'application/xml;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function readReceiptFile(file: File, onError: (m: string) => void): Promise<{ fileName: string; dataUrl: string } | null> {
  return new Promise((resolve) => {
    const okTypes = ['application/pdf', 'image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
    if (!okTypes.includes(file.type)) {
      onError('Format justificatif refusé. Utilisez PDF, PNG, JPG ou WebP.');
      resolve(null);
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      onError('Justificatif trop volumineux (max 4 Mo).');
      resolve(null);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => resolve({ fileName: file.name, dataUrl: String(reader.result || '') });
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(file);
  });
}

function previewFrenchMileageAllowance(km: number, hp: number): { rate: number; amount: number } {
  const d = Math.max(0, km || 0);
  const v = Math.min(7, Math.max(3, Math.round(hp || 5)));
  const ratesUpTo5000: Record<number, number> = { 3: 0.529, 4: 0.606, 5: 0.636, 6: 0.665, 7: 0.697 };
  const ratesOver5000: Record<number, { rate: number; fixed: number }> = {
    3: { rate: 0.316, fixed: 1065 },
    4: { rate: 0.34, fixed: 1330 },
    5: { rate: 0.357, fixed: 1395 },
    6: { rate: 0.374, fixed: 1457 },
    7: { rate: 0.394, fixed: 1515 },
  };
  const ratesOver20000: Record<number, number> = { 3: 0.37, 4: 0.407, 5: 0.427, 6: 0.447, 7: 0.47 };
  if (d <= 5000) {
    const r = ratesUpTo5000[v] ?? 0.636;
    return { rate: r, amount: Math.round(d * r * 100) / 100 };
  }
  if (d <= 20000) {
    const cfg = ratesOver5000[v] ?? ratesOver5000[5];
    const amt = Math.round((d * cfg.rate + cfg.fixed) * 100) / 100;
    return { rate: Math.round((amt / Math.max(1, d)) * 1000) / 1000, amount: amt };
  }
  const r = ratesOver20000[v] ?? 0.427;
  return { rate: r, amount: Math.round(d * r * 100) / 100 };
}

// ============================================================================
// 1. ÉCHÉANCIER 411/401, RELANCES B2B & VIREMENTS SEPA XML (pain.001.001.03)
// ============================================================================
interface LedgerResponse {
  items: Array<AccountingLedgerItem & { remainingAmount: number }>;
  sepaConfig: {
    iban: string;
    bic: string;
    accountHolder: string;
    bankName: string;
    defaultDueDays: number;
  };
  summary: {
    totalReceivable411: number;
    totalPayable401: number;
    overdueReceivable: number;
    overduePayable: number;
    aging: { notDue: number; d1_30: number; d31_60: number; d60plus: number };
  };
}

export const EbpLedgerSepaTab: React.FC<{
  canWrite: boolean;
  canDelete: boolean;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  requestDelete: (req: DeleteRequest) => void;
  onAccountingChanged: () => Promise<void>;
}> = ({ canWrite, canDelete, onToast, requestDelete, onAccountingChanged }) => {
  const [ledger, setLedger] = useState<LedgerResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [filterParty, setFilterParty] = useState<'all' | 'client_411' | 'fournisseur_401' | 'overdue' | 'solde'>('all');
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<number[]>([]);

  // Bank config panel
  const [showBankCfg, setShowBankCfg] = useState(false);
  const [bankForm, setBankForm] = useState({
    iban: '',
    bic: '',
    accountHolder: '',
    bankName: '',
    defaultDueDays: 30,
  });

  // Add manual item modal/form
  const [showAddForm, setShowAddForm] = useState(false);
  const [addForm, setAddForm] = useState({
    partyType: 'fournisseur_401' as 'client_411' | 'fournisseur_401',
    partyName: '',
    auxiliaryAccount: '',
    iban: '',
    bic: '',
    pieceRef: '',
    issueDate: new Date().toISOString().slice(0, 10),
    dueDate: new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 10),
    amountTotal: 0,
    notes: '',
  });

  // SEPA generation panel
  const [sepaExecDate, setSepaExecDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [markPaidBq, setMarkPaidBq] = useState(true);
  const [sepaPreview, setSepaPreview] = useState<{
    batchId: string;
    fileName: string;
    txCount: number;
    totalAmount: number;
    xmlContent: string;
  } | null>(null);

  // Reminder modal
  const [reminderModal, setReminderModal] = useState<{ subject: string; body: string; partyName: string } | null>(null);

  const loadLedger = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<LedgerResponse>('/api/accounting/ledger-items');
      setLedger(res);
      if (res?.sepaConfig) setBankForm(res.sepaConfig);
    } catch (e: any) {
      onToast(e?.message || 'Erreur chargement échéancier 411/401.', 'error');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    void loadLedger();
  }, [loadLedger]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (ledger?.items || []).filter((it) => {
      if (filterParty === 'client_411' && it.partyType !== 'client_411') return false;
      if (filterParty === 'fournisseur_401' && it.partyType !== 'fournisseur_401') return false;
      if (filterParty === 'overdue' && it.status !== 'en_retard') return false;
      if (filterParty === 'solde' && it.status !== 'solde') return false;
      if (!q) return true;
      return (
        it.partyName.toLowerCase().includes(q) ||
        it.pieceRef.toLowerCase().includes(q) ||
        it.auxiliaryAccount.toLowerCase().includes(q) ||
        it.lettrageCode.toLowerCase().includes(q)
      );
    });
  }, [ledger?.items, filterParty, search]);

  const saveCompanyBank = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiFetch('/api/accounting/sepa/company-bank', {
        method: 'PUT',
        body: JSON.stringify(bankForm),
      });
      onToast('IBAN / BIC émetteur SEPA enregistré.');
      setShowBankCfg(false);
      await loadLedger();
    } catch (e: any) {
      onToast(e?.message || 'IBAN/BIC invalide.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSyncLedger = async () => {
    setBusy(true);
    try {
      const res = await apiFetch<{ created411: number; created401: number }>('/api/accounting/ledger-items/sync', {
        method: 'POST',
      });
      onToast(`Échéancier synchronisé : +${res.created411} client(s) 411, +${res.created401} fournisseur(s) 401.`);
      await loadLedger();
    } catch (e: any) {
      onToast(e?.message || 'Erreur synchronisation.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleAddItem = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiFetch('/api/accounting/ledger-items', {
        method: 'POST',
        body: JSON.stringify(addForm),
      });
      onToast(`Échéance ${addForm.pieceRef} ajoutée.`);
      setShowAddForm(false);
      setAddForm({
        ...addForm,
        partyName: '',
        pieceRef: '',
        amountTotal: 0,
        notes: '',
      });
      await loadLedger();
    } catch (e: any) {
      onToast(e?.message || 'Erreur ajout échéance.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleLettrage = async (ids: number[]) => {
    if (ids.length === 0) return;
    setBusy(true);
    try {
      const res = await apiFetch<{ lettrageCode: string; count: number }>('/api/accounting/ledger-items/lettrage', {
        method: 'POST',
        body: JSON.stringify({ itemIds: ids, markAsSolde: true }),
      });
      onToast(`Lettrage ${res.lettrageCode} appliqué sur ${res.count} pièce(s).`);
      setSelectedIds([]);
      await loadLedger();
    } catch (e: any) {
      onToast(e?.message || 'Erreur lettrage.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleRemind = async (id: number, partyName: string) => {
    setBusy(true);
    try {
      const res = await apiFetch<{ subject: string; body: string }>(`/api/accounting/ledger-items/${id}/remind`, {
        method: 'POST',
      });
      setReminderModal({ subject: res.subject, body: res.body, partyName });
      await loadLedger();
    } catch (e: any) {
      onToast(e?.message || 'Erreur génération relance.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateSepa = async () => {
    if (selectedIds.length === 0) {
      onToast('Cochez au moins une facture fournisseur (401) non soldée avec IBAN/BIC.', 'error');
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch<{
        batchId: string;
        fileName: string;
        txCount: number;
        totalAmount: number;
        xmlContent: string;
      }>('/api/accounting/sepa/generate-pain001', {
        method: 'POST',
        body: JSON.stringify({
          itemIds: selectedIds,
          executionDate: sepaExecDate,
          markAsPaidAndBookBq: markPaidBq,
        }),
      });
      setSepaPreview(res);
      downloadXmlOrText(res.fileName, res.xmlContent, 'application/xml;charset=utf-8');
      onToast(`Virement SEPA ${res.batchId} généré (${res.txCount} ordre(s), ${formatEur(res.totalAmount)}).`);
      setSelectedIds([]);
      await loadLedger();
      await onAccountingChanged();
    } catch (e: any) {
      onToast(e?.message || 'Erreur génération fichier SEPA.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const sum = ledger?.summary;

  return (
    <div className="space-y-4">
      {/* KPIs + Balance âgée */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-white border border-slate-200 rounded-lg p-3">
          <div className="text-[11px] font-semibold text-slate-500 uppercase">Clients 411 à encaisser</div>
          <div className="text-lg font-black text-blue-700 font-mono mt-1">{formatEur(sum?.totalReceivable411 || 0)}</div>
          <div className="text-[11px] text-rose-600 font-semibold">dont en retard : {formatEur(sum?.overdueReceivable || 0)}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3">
          <div className="text-[11px] font-semibold text-slate-500 uppercase">Fournisseurs 401 à payer</div>
          <div className="text-lg font-black text-slate-900 font-mono mt-1">{formatEur(sum?.totalPayable401 || 0)}</div>
          <div className="text-[11px] text-amber-700 font-semibold">dont échus : {formatEur(sum?.overduePayable || 0)}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3">
          <div className="text-[11px] font-semibold text-slate-500 uppercase">Balance âgée : Non échu</div>
          <div className="text-base font-bold text-emerald-700 font-mono mt-1">{formatEur(sum?.aging?.notDue || 0)}</div>
          <div className="text-[11px] text-slate-500">1–30j retard : {formatEur(sum?.aging?.d1_30 || 0)}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3">
          <div className="text-[11px] font-semibold text-slate-500 uppercase">Retards 31–60j / +60j</div>
          <div className="text-base font-bold text-rose-700 font-mono mt-1">
            {formatEur((sum?.aging?.d31_60 || 0) + (sum?.aging?.d60plus || 0))}
          </div>
          <div className="text-[11px] text-slate-500">+60j : {formatEur(sum?.aging?.d60plus || 0)}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3 flex flex-col justify-between">
          <div className="text-[11px] font-semibold text-slate-500 uppercase">Émetteur SEPA Société</div>
          <div className="text-[11px] font-mono text-slate-800 truncate mt-1">
            {ledger?.sepaConfig?.iban ? `${ledger.sepaConfig.iban.slice(0, 14)}…` : 'IBAN non configuré'}
          </div>
          <button
            type="button"
            onClick={() => setShowBankCfg((v) => !v)}
            className="mt-1 text-left text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
          >
            {showBankCfg ? 'Fermer config IBAN' : 'Configurer IBAN/BIC société'}
          </button>
        </div>
      </div>

      {/* Config IBAN/BIC Société */}
      {showBankCfg && (
        <form onSubmit={saveCompanyBank} className="bg-slate-50 border border-slate-300 rounded-lg p-4 grid grid-cols-1 md:grid-cols-5 gap-3 text-xs items-end">
          <div className="md:col-span-2">
            <label className="block font-semibold text-slate-700 mb-1">IBAN du compte bancaire émetteur</label>
            <input
              type="text"
              required
              value={bankForm.iban}
              onChange={(e) => setBankForm({ ...bankForm, iban: e.target.value })}
              placeholder="FR76 3000 6000 0112 3456 7890 189"
              className="w-full px-2.5 py-1.5 font-mono border border-slate-300 rounded bg-white"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Code BIC / SWIFT</label>
            <input
              type="text"
              required
              value={bankForm.bic}
              onChange={(e) => setBankForm({ ...bankForm, bic: e.target.value })}
              placeholder="AGRIFRPP"
              className="w-full px-2.5 py-1.5 font-mono border border-slate-300 rounded bg-white"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Titulaire du compte</label>
            <input
              type="text"
              required
              value={bankForm.accountHolder}
              onChange={(e) => setBankForm({ ...bankForm, accountHolder: e.target.value })}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
            />
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={busy || !canWrite}
              className="w-full px-3 py-2 bg-slate-900 text-white font-semibold rounded cursor-pointer flex items-center justify-center gap-1"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Enregistrer IBAN</span>
            </button>
          </div>
        </form>
      )}

      {/* Barre d'actions Échéancier & SEPA */}
      <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['all', 'Toutes'],
                ['client_411', 'Clients 411'],
                ['fournisseur_401', 'Fournisseurs 401'],
                ['overdue', 'En retard'],
                ['solde', 'Soldées'],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setFilterParty(k)}
                className={`px-2.5 py-1 rounded border font-semibold cursor-pointer ${
                  filterParty === k
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {lbl}
              </button>
            ))}
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher tiers, pièce, lettrage..."
              className="px-2.5 py-1 border border-slate-300 rounded w-52"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canWrite && (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleSyncLedger}
                  className="px-3 py-1.5 border border-blue-300 bg-blue-50 text-blue-800 hover:bg-blue-100 rounded font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                  <span>Importer Commandes &amp; Réassorts</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddForm((v) => !v)}
                  className="px-3 py-1.5 bg-slate-900 text-white rounded font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Nouvelle échéance</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Barre lot sélectionné : Lettrage & Virement SEPA pain.001 */}
        {selectedIds.length > 0 && canWrite && (
          <div className="p-3 bg-indigo-50 border border-indigo-200 rounded-md flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="font-bold text-indigo-950">
              {selectedIds.length} échéance(s) sélectionnée(s)
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-1.5">
                <span className="text-slate-700 font-semibold">Date exécution SEPA :</span>
                <input
                  type="date"
                  value={sepaExecDate}
                  onChange={(e) => setSepaExecDate(e.target.value)}
                  className="px-2 py-1 border border-slate-300 rounded bg-white font-mono"
                />
              </div>
              <label className="flex items-center gap-1.5 text-slate-800 cursor-pointer">
                <input type="checkbox" checked={markPaidBq} onChange={(e) => setMarkPaidBq(e.target.checked)} />
                <span>Solder &amp; générer l’écriture BQ (401/512)</span>
              </label>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleLettrage(selectedIds)}
                className="px-3 py-1.5 bg-white border border-indigo-300 text-indigo-800 font-semibold rounded flex items-center gap-1 cursor-pointer hover:bg-indigo-100"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>Lettrer / Solder</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleGenerateSepa}
                className="px-3.5 py-1.5 bg-indigo-700 hover:bg-indigo-800 text-white font-bold rounded flex items-center gap-1.5 cursor-pointer"
              >
                <FileCode2 className="w-3.5 h-3.5" />
                <span>Générer SEPA XML (pain.001)</span>
              </button>
            </div>
          </div>
        )}

        {/* Formulaire ajout manuel échéance */}
        {showAddForm && (
          <form onSubmit={handleAddItem} className="p-3 bg-slate-50 border border-slate-200 rounded-md grid grid-cols-1 md:grid-cols-6 gap-2.5 text-xs items-end">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Type compte</label>
              <select
                value={addForm.partyType}
                onChange={(e) => setAddForm({ ...addForm, partyType: e.target.value as 'client_411' | 'fournisseur_401' })}
                className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white"
              >
                <option value="fournisseur_401">Fournisseur (401)</option>
                <option value="client_411">Client B2B (411)</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Tiers / Société</label>
              <input
                type="text"
                required
                value={addForm.partyName}
                onChange={(e) => setAddForm({ ...addForm, partyName: e.target.value })}
                className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Réf. Facture / Pièce</label>
              <input
                type="text"
                required
                value={addForm.pieceRef}
                onChange={(e) => setAddForm({ ...addForm, pieceRef: e.target.value })}
                className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Montant TTC (€)</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={addForm.amountTotal || ''}
                onChange={(e) => setAddForm({ ...addForm, amountTotal: Number(e.target.value) || 0 })}
                className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Échéance le</label>
              <input
                type="date"
                required
                value={addForm.dueDate}
                onChange={(e) => setAddForm({ ...addForm, dueDate: e.target.value })}
                className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">IBAN (pour SEPA)</label>
              <input
                type="text"
                value={addForm.iban}
                onChange={(e) => setAddForm({ ...addForm, iban: e.target.value })}
                placeholder="FR76..."
                className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">BIC (pour SEPA)</label>
              <input
                type="text"
                value={addForm.bic}
                onChange={(e) => setAddForm({ ...addForm, bic: e.target.value })}
                placeholder="BNPAFRPP"
                className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white font-mono"
              />
            </div>
            <div className="md:col-span-4">
              <label className="block font-semibold text-slate-700 mb-1">Notes</label>
              <input
                type="text"
                value={addForm.notes}
                onChange={(e) => setAddForm({ ...addForm, notes: e.target.value })}
                className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={busy}
                className="w-full py-1.5 bg-blue-700 text-white font-semibold rounded cursor-pointer"
              >
                Enregistrer
              </button>
            </div>
          </form>
        )}

        {/* Table échéancier */}
        <div className="border border-slate-200 rounded-md overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-2 px-3 w-8"></th>
                <th className="py-2 px-3">Compte / Tiers</th>
                <th className="py-2 px-3">Pièce</th>
                <th className="py-2 px-3">Échéance</th>
                <th className="py-2 px-3 text-right">Total TTC</th>
                <th className="py-2 px-3 text-right">Reste dû</th>
                <th className="py-2 px-3">Lettrage / SEPA</th>
                <th className="py-2 px-3">Statut</th>
                <th className="py-2 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredItems.map((it) => {
                const checked = selectedIds.includes(it.id);
                return (
                  <tr key={it.id} className={checked ? 'bg-indigo-50/60' : 'hover:bg-slate-50'}>
                    <td className="py-2 px-3">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSelectedIds((prev) =>
                            prev.includes(it.id) ? prev.filter((x) => x !== it.id) : [...prev, it.id]
                          )
                        }
                      />
                    </td>
                    <td className="py-2 px-3">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                            it.partyType === 'client_411'
                              ? 'bg-blue-50 text-blue-700 border border-blue-200'
                              : 'bg-amber-50 text-amber-800 border border-amber-200'
                          }`}
                        >
                          {it.partyType === 'client_411' ? '411' : '401'}
                        </span>
                        <span className="font-semibold text-slate-900">{it.partyName}</span>
                      </div>
                      {it.iban && <div className="text-[10px] font-mono text-slate-500">IBAN: {it.iban}</div>}
                    </td>
                    <td className="py-2 px-3 font-mono font-bold text-slate-800">{it.pieceRef}</td>
                    <td className="py-2 px-3 font-mono">{formatDateFr(it.dueDate)}</td>
                    <td className="py-2 px-3 text-right font-mono">{formatEur(it.amountTotal)}</td>
                    <td className="py-2 px-3 text-right font-mono font-bold text-slate-900">
                      {formatEur(it.remainingAmount)}
                    </td>
                    <td className="py-2 px-3 text-[11px] font-mono">
                      {it.lettrageCode && <span className="px-1.5 py-0.5 bg-slate-100 rounded mr-1">{it.lettrageCode}</span>}
                      {it.sepaBatchId && <span className="text-indigo-700">{it.sepaBatchId}</span>}
                    </td>
                    <td className="py-2 px-3">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          it.status === 'solde'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : it.status === 'en_retard'
                              ? 'bg-rose-50 text-rose-700 border border-rose-200'
                              : 'bg-slate-100 text-slate-700 border border-slate-200'
                        }`}
                      >
                        {it.status === 'solde'
                          ? 'Soldée'
                          : it.status === 'en_retard'
                            ? 'En retard'
                            : it.status === 'partiel'
                              ? 'Partielle'
                              : 'À échéance'}
                      </span>
                      {it.reminderCount > 0 && (
                        <div className="text-[10px] text-rose-600 mt-0.5">{it.reminderCount} relance(s)</div>
                      )}
                    </td>
                    <td className="py-2 px-3 text-right space-x-2 whitespace-nowrap">
                      {it.partyType === 'client_411' && it.status !== 'solde' && canWrite && (
                        <button
                          type="button"
                          onClick={() => void handleRemind(it.id, it.partyName)}
                          className="text-rose-700 hover:underline cursor-pointer font-semibold inline-flex items-center gap-0.5"
                        >
                          <Mail className="w-3 h-3" />
                          <span>Relancer</span>
                        </button>
                      )}
                      {it.status !== 'solde' && canWrite && (
                        <button
                          type="button"
                          onClick={() => void handleLettrage([it.id])}
                          className="text-emerald-700 hover:underline cursor-pointer font-semibold"
                        >
                          Solder
                        </button>
                      )}
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() =>
                            requestDelete({
                              title: 'Supprimer cette échéance',
                              itemName: `${it.pieceRef} (${it.partyName})`,
                              canDelete,
                              onConfirm: async () => {
                                await apiFetch(`/api/accounting/ledger-items/${it.id}`, { method: 'DELETE' });
                                onToast('Échéance supprimée.');
                                await loadLedger();
                              },
                            })
                          }
                          className="text-red-600 hover:underline cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3 inline" />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {filteredItems.length === 0 && (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-400">
                    Aucune échéance trouvée. Cliquez sur « Importer Commandes &amp; Réassorts » pour peupler automatiquement.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal aperçu XML SEPA pain.001 */}
      {sepaPreview && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-2xl p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between border-b pb-2">
              <div className="font-bold text-sm text-slate-900">
                Remise SEPA ISO 20022 — {sepaPreview.batchId} ({sepaPreview.txCount} virements · {formatEur(sepaPreview.totalAmount)})
              </div>
              <button type="button" onClick={() => setSepaPreview(null)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <pre className="p-3 bg-slate-900 text-emerald-300 rounded font-mono text-[11px] max-h-72 overflow-auto">
              {sepaPreview.xmlContent}
            </pre>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => downloadXmlOrText(sepaPreview.fileName, sepaPreview.xmlContent)}
                className="px-3.5 py-1.5 bg-indigo-700 text-white rounded font-semibold flex items-center gap-1 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Télécharger {sepaPreview.fileName}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal relance B2B */}
      {reminderModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-lg p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between border-b pb-2">
              <div className="font-bold text-sm text-slate-900">Courrier de relance B2B — {reminderModal.partyName}</div>
              <button type="button" onClick={() => setReminderModal(null)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="font-semibold text-slate-800">{reminderModal.subject}</div>
            <textarea
              readOnly
              rows={9}
              value={reminderModal.body}
              className="w-full p-2.5 border border-slate-300 rounded bg-slate-50 font-sans text-xs"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(`${reminderModal.subject}\n\n${reminderModal.body}`).catch(() => {});
                  onToast('Texte de relance copié dans le presse-papiers.');
                }}
                className="px-3 py-1.5 bg-blue-700 text-white rounded font-semibold flex items-center gap-1 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Copier le message</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// 2. NOTES DE FRAIS ÉQUIPE & BARÈME KILOMÉTRIQUE DGFiP → JOURNAL D'OD
// ============================================================================
export const EbpExpenseReportsTab: React.FC<{
  data: BootstrapData;
  canWrite: boolean;
  canDelete: boolean;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  requestDelete: (req: DeleteRequest) => void;
  onAccountingChanged: () => Promise<void>;
}> = ({ data, canWrite, canDelete, onToast, requestDelete, onAccountingChanged }) => {
  const [expenses, setExpenses] = useState<AccountingExpenseReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [previewReceipt, setPreviewReceipt] = useState<{ title: string; dataUrl: string } | null>(null);

  const [form, setForm] = useState({
    employeeId: data.currentEmployee?.id || null,
    employeeName: data.currentEmployee?.name || 'Employé',
    expenseDate: new Date().toISOString().slice(0, 10),
    category: 'repas' as AccountingExpenseReport['category'],
    merchant: '',
    description: '',
    kmDistance: 0,
    vehicleFiscalHp: 5,
    amountHt: 0,
    vatRate: 20,
    receiptFileName: '',
    receiptDataUrl: '',
  });

  const loadExpenses = useCallback(async () => {
    setLoading(true);
    try {
      const rows = await apiFetch<AccountingExpenseReport[]>('/api/accounting/expenses');
      setExpenses(Array.isArray(rows) ? rows : []);
    } catch (e: any) {
      onToast(e?.message || 'Erreur chargement notes de frais.', 'error');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    void loadExpenses();
  }, [loadExpenses]);

  const ikPreview = useMemo(
    () => previewFrenchMileageAllowance(form.kmDistance, form.vehicleFiscalHp),
    [form.kmDistance, form.vehicleFiscalHp]
  );

  const handleCreateExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiFetch('/api/accounting/expenses', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      onToast('Note de frais soumise avec succès.');
      setForm({
        ...form,
        merchant: '',
        description: '',
        kmDistance: 0,
        amountHt: 0,
        receiptFileName: '',
        receiptDataUrl: '',
      });
      await loadExpenses();
    } catch (e: any) {
      onToast(e?.message || 'Erreur création note de frais.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSetStatus = async (id: number, status: 'validee' | 'rejetee') => {
    setBusy(true);
    try {
      await apiFetch(`/api/accounting/expenses/${id}/status`, {
        method: 'POST',
        body: JSON.stringify({ status }),
      });
      onToast(status === 'validee' ? 'Note de frais validée.' : 'Note de frais rejetée.');
      await loadExpenses();
    } catch (e: any) {
      onToast(e?.message || 'Erreur statut.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleBookOd = async (id: number) => {
    setBusy(true);
    try {
      const res = await apiFetch<AccountingExpenseReport>(`/api/accounting/expenses/${id}/book`, { method: 'POST' });
      onToast(`Note comptabilisée en journal d’OD (${res.accountingPieceRef}).`);
      await loadExpenses();
      await onAccountingChanged();
    } catch (e: any) {
      onToast(e?.message || 'Erreur comptabilisation OD.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {canWrite && (
        <form onSubmit={handleCreateExpense} className="bg-white border border-slate-200 rounded-lg p-4 space-y-3 text-xs">
          <div className="font-bold text-slate-900 text-sm flex items-center gap-2">
            <Receipt className="w-4 h-4 text-blue-700" />
            <span>Saisir une note de frais ou indemnité kilométrique (Barème DGFiP)</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Collaborateur</label>
              <select
                value={form.employeeName}
                onChange={(e) => {
                  const emp = (data.employees || []).find((x) => `${x.firstName} ${x.lastName}` === e.target.value);
                  setForm({ ...form, employeeName: e.target.value, employeeId: emp?.id || null });
                }}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
              >
                <option value={data.currentEmployee?.name || 'Admin'}>{data.currentEmployee?.name || 'Admin'}</option>
                {(data.employees || []).map((emp) => {
                  const full = `${emp.firstName} ${emp.lastName}`;
                  return (
                    <option key={emp.id} value={full}>
                      {full} ({emp.roleName})
                    </option>
                  );
                })}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Date de dépense</label>
              <input
                type="date"
                required
                value={form.expenseDate}
                onChange={(e) => setForm({ ...form, expenseDate: e.target.value })}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Nature / Catégorie PCG</label>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value as AccountingExpenseReport['category'] })}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
              >
                <option value="repas">Repas / Restauration (6256)</option>
                <option value="hotel">Hôtel / Déplacement (6256)</option>
                <option value="carburant">Carburant (6061)</option>
                <option value="peage_parking">Péage / Parking (6251)</option>
                <option value="materiel">Petit matériel / Fournitures (6064)</option>
                <option value="kilometrique">Indemnités kilométriques (Barème fiscal 6251)</option>
                <option value="autre">Autre frais (6257)</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Justificatif (PDF / Photo)</label>
              <label className="flex items-center gap-1.5 px-2.5 py-1.5 border border-slate-300 rounded bg-slate-50 cursor-pointer hover:bg-slate-100 truncate">
                <Upload className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                <span className="truncate">{form.receiptFileName || 'Joindre ticket / facture...'}</span>
                <input
                  type="file"
                  accept=".pdf,image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const res = await readReceiptFile(f, (m) => onToast(m, 'error'));
                    if (res) setForm({ ...form, receiptFileName: res.fileName, receiptDataUrl: res.dataUrl });
                  }}
                />
              </label>
            </div>

            {form.category === 'kilometrique' ? (
              <>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1 flex items-center gap-1">
                    <Car className="w-3.5 h-3.5 text-blue-700" />
                    <span>Distance (km)</span>
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={form.kmDistance || ''}
                    onChange={(e) => setForm({ ...form, kmDistance: Number(e.target.value) || 0 })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Puissance fiscale véhicule</label>
                  <select
                    value={form.vehicleFiscalHp}
                    onChange={(e) => setForm({ ...form, vehicleFiscalHp: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                  >
                    <option value={3}>3 CV et moins</option>
                    <option value={4}>4 CV</option>
                    <option value={5}>5 CV</option>
                    <option value={6}>6 CV</option>
                    <option value={7}>7 CV et plus</option>
                  </select>
                </div>
                <div className="md:col-span-2 flex items-center px-3 py-2 bg-emerald-50 border border-emerald-200 rounded text-emerald-900 font-semibold">
                  Barème fiscal appliqué : {ikPreview.rate.toFixed(3)} €/km → Indemnité nette :{' '}
                  <strong className="ml-1 font-mono">{formatEur(ikPreview.amount)}</strong> (sans TVA)
                </div>
              </>
            ) : (
              <>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Commerçant / Enseigne</label>
                  <input
                    type="text"
                    value={form.merchant}
                    onChange={(e) => setForm({ ...form, merchant: e.target.value })}
                    placeholder="Ex: SNCF, Total, Brasserie..."
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Montant HT (€)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={form.amountHt || ''}
                    onChange={(e) => setForm({ ...form, amountHt: Number(e.target.value) || 0 })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Taux TVA (%)</label>
                  <select
                    value={form.vatRate}
                    onChange={(e) => setForm({ ...form, vatRate: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white font-mono"
                  >
                    <option value={20}>20 %</option>
                    <option value={10}>10 %</option>
                    <option value={5.5}>5,5 %</option>
                    <option value={0}>0 % (Exonéré)</option>
                  </select>
                </div>
                <div className="flex items-center px-3 py-2 bg-slate-50 border border-slate-200 rounded font-mono text-slate-800">
                  TTC calculé : <strong className="ml-1">{formatEur(form.amountHt * (1 + form.vatRate / 100))}</strong>
                </div>
              </>
            )}

            <div className="md:col-span-3">
              <label className="block font-semibold text-slate-700 mb-1">Objet / Motif du déplacement ou de la dépense</label>
              <input
                type="text"
                required
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="Ex: Visite fournisseur entrepôt Lyon / Déjeuner client B2B..."
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
              />
            </div>
            <div className="flex items-end">
              <button
                type="submit"
                disabled={busy}
                className="w-full py-2 bg-blue-700 hover:bg-blue-800 text-white font-semibold rounded cursor-pointer flex items-center justify-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Soumettre la note</span>
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs font-bold text-slate-800">
          <span>Notes de frais enregistrées ({expenses.length})</span>
          <button type="button" onClick={() => void loadExpenses()} className="p-1 hover:bg-slate-200 rounded cursor-pointer">
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-2 px-3">N° / Date</th>
                <th className="py-2 px-3">Collaborateur</th>
                <th className="py-2 px-3">Catégorie &amp; Détail</th>
                <th className="py-2 px-3 text-right">HT</th>
                <th className="py-2 px-3 text-right">TVA</th>
                <th className="py-2 px-3 text-right">TTC</th>
                <th className="py-2 px-3">Statut / Pièce OD</th>
                <th className="py-2 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {expenses.map((ex) => (
                <tr key={ex.id} className="hover:bg-slate-50">
                  <td className="py-2 px-3 font-mono">
                    <div className="font-bold text-slate-900">{ex.reportNumber}</div>
                    <div className="text-[11px] text-slate-500">{formatDateFr(ex.expenseDate)}</div>
                  </td>
                  <td className="py-2 px-3 font-semibold text-slate-800">{ex.employeeName}</td>
                  <td className="py-2 px-3">
                    <div className="font-semibold text-slate-900">
                      {ex.category === 'kilometrique'
                        ? `Indemnités Km (${ex.kmDistance} km · ${ex.vehicleFiscalHp} CV @ ${ex.kmRateApplied} €/km)`
                        : `${ex.category.toUpperCase()} — ${ex.merchant || ex.description}`}
                    </div>
                    <div className="text-[11px] text-slate-500">{ex.description} · Cpt {ex.accountNumber}</div>
                  </td>
                  <td className="py-2 px-3 text-right font-mono">{formatEur(ex.amountHt)}</td>
                  <td className="py-2 px-3 text-right font-mono">{formatEur(ex.amountVat)}</td>
                  <td className="py-2 px-3 text-right font-mono font-bold text-slate-900">{formatEur(ex.amountTtc)}</td>
                  <td className="py-2 px-3">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        ex.status === 'comptabilisee'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : ex.status === 'validee'
                            ? 'bg-blue-50 text-blue-700 border border-blue-200'
                            : ex.status === 'rejetee'
                              ? 'bg-rose-50 text-rose-700 border border-rose-200'
                              : 'bg-amber-50 text-amber-800 border border-amber-200'
                      }`}
                    >
                      {ex.status === 'comptabilisee'
                        ? `Comptabilisée (${ex.accountingPieceRef})`
                        : ex.status === 'validee'
                          ? 'Validée'
                          : ex.status === 'rejetee'
                            ? 'Rejetée'
                            : 'Soumise'}
                    </span>
                  </td>
                  <td className="py-2 px-3 text-right space-x-2 whitespace-nowrap">
                    {ex.receiptDataUrl && (
                      <button
                        type="button"
                        onClick={() => setPreviewReceipt({ title: ex.receiptFileName || ex.reportNumber, dataUrl: ex.receiptDataUrl })}
                        className="text-slate-700 hover:underline cursor-pointer inline-flex items-center gap-0.5"
                      >
                        <Eye className="w-3 h-3" />
                        <span>Justif.</span>
                      </button>
                    )}
                    {canWrite && ex.status === 'soumise' && (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleSetStatus(ex.id, 'validee')}
                          className="text-blue-700 hover:underline cursor-pointer font-semibold"
                        >
                          Valider
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleSetStatus(ex.id, 'rejetee')}
                          className="text-rose-700 hover:underline cursor-pointer"
                        >
                          Rejeter
                        </button>
                      </>
                    )}
                    {canWrite && ex.status !== 'comptabilisee' && ex.status !== 'rejetee' && (
                      <button
                        type="button"
                        onClick={() => void handleBookOd(ex.id)}
                        className="text-emerald-700 hover:underline cursor-pointer font-bold inline-flex items-center gap-0.5"
                      >
                        <BookCheck className="w-3 h-3" />
                        <span>Passer en OD</span>
                      </button>
                    )}
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() =>
                          requestDelete({
                            title: 'Supprimer cette note de frais',
                            itemName: `${ex.reportNumber} (${ex.employeeName})`,
                            canDelete,
                            onConfirm: async () => {
                              await apiFetch(`/api/accounting/expenses/${ex.id}`, { method: 'DELETE' });
                              onToast('Note de frais supprimée.');
                              await loadExpenses();
                            },
                          })
                        }
                        className="text-red-600 hover:underline cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3 inline" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {expenses.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-400">
                    Aucune note de frais soumise.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {previewReceipt && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-3xl h-[80vh] flex flex-col overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-900 text-white flex items-center justify-between text-xs font-bold">
              <span>{previewReceipt.title}</span>
              <button type="button" onClick={() => setPreviewReceipt(null)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <iframe src={previewReceipt.dataUrl} title={previewReceipt.title} className="flex-1 w-full bg-slate-100" />
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// 3. IMMOBILISATIONS CLASSE 2 & AMORTISSEMENTS (DOTATIONS 681)
// ============================================================================
export const EbpFixedAssetsTab: React.FC<{
  canWrite: boolean;
  canDelete: boolean;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  requestDelete: (req: DeleteRequest) => void;
  onAccountingChanged: () => Promise<void>;
}> = ({ canWrite, canDelete, onToast, requestDelete, onAccountingChanged }) => {
  const [assets, setAssets] = useState<AccountingFixedAsset[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [bookYear, setBookYear] = useState<number>(() => new Date().getFullYear());

  const [form, setForm] = useState({
    name: '',
    category: '2183_materiel_info' as AccountingFixedAsset['category'],
    acquisitionDate: new Date().toISOString().slice(0, 10),
    commissioningDate: new Date().toISOString().slice(0, 10),
    supplierName: '',
    acquisitionCostHt: 0,
    residualValueHt: 0,
    durationYears: 3,
    depreciationMode: 'lineaire' as 'lineaire' | 'degressif',
    notes: '',
  });

  const loadAssets = useCallback(async () => {
    setLoading(true);
    try {
      const rows = await apiFetch<AccountingFixedAsset[]>('/api/accounting/fixed-assets');
      setAssets(Array.isArray(rows) ? rows : []);
    } catch (e: any) {
      onToast(e?.message || 'Erreur chargement immobilisations.', 'error');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    void loadAssets();
  }, [loadAssets]);

  const handleCreateAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiFetch('/api/accounting/fixed-assets', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      onToast(`Immobilisation « ${form.name} » créée avec son tableau d’amortissement.`);
      setForm({ ...form, name: '', supplierName: '', acquisitionCostHt: 0, residualValueHt: 0, notes: '' });
      await loadAssets();
    } catch (e: any) {
      onToast(e?.message || 'Erreur création immobilisation.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleBookDepreciationYear = async () => {
    setBusy(true);
    try {
      const res = await apiFetch<{ bookedCount: number; totalDotation: number }>(
        '/api/accounting/fixed-assets/book-depreciation',
        {
          method: 'POST',
          body: JSON.stringify({ year: bookYear }),
        }
      );
      if (res.bookedCount === 0) {
        onToast(`Aucune dotation restante à comptabiliser pour l’exercice ${bookYear}.`, 'error');
      } else {
        onToast(
          `Dotations ${bookYear} passées en OD (6811/281x) : ${res.bookedCount} actif(s), total ${formatEur(res.totalDotation)}.`
        );
      }
      await loadAssets();
      await onAccountingChanged();
    } catch (e: any) {
      onToast(e?.message || 'Erreur comptabilisation dotations.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {canWrite && (
        <form onSubmit={handleCreateAsset} className="bg-white border border-slate-200 rounded-lg p-4 space-y-3 text-xs">
          <div className="font-bold text-slate-900 text-sm flex items-center gap-2">
            <Building2 className="w-4 h-4 text-blue-700" />
            <span>Ajouter une immobilisation (Classe 2) &amp; calculer son plan d’amortissement</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
            <div className="md:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">Désignation du bien</label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Ex: MacBook Pro Préparation / Chariot élévateur / Véhicule utilitaire..."
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Catégorie comptable</label>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value as AccountingFixedAsset['category'] })}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
              >
                <option value="2183_materiel_info">2183 Matériel informatique</option>
                <option value="2182_vehicules">2182 Matériel de transport</option>
                <option value="215_outillage">215 Outillage / Rayonnage dépôt</option>
                <option value="2181_installations">2181 Installations générales</option>
                <option value="2184_mobilier">2184 Mobilier</option>
                <option value="205_logiciels">205 Logiciels &amp; Licences</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Coût d’acquisition HT (€)</label>
              <input
                type="number"
                step="0.01"
                min="1"
                required
                value={form.acquisitionCostHt || ''}
                onChange={(e) => setForm({ ...form, acquisitionCostHt: Number(e.target.value) || 0 })}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Mise en service</label>
              <input
                type="date"
                required
                value={form.commissioningDate}
                onChange={(e) => setForm({ ...form, commissioningDate: e.target.value, acquisitionDate: e.target.value })}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Durée (années)</label>
              <input
                type="number"
                min={1}
                max={30}
                required
                value={form.durationYears}
                onChange={(e) => setForm({ ...form, durationYears: Math.max(1, Number(e.target.value) || 3) })}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Mode d’amortissement</label>
              <select
                value={form.depreciationMode}
                onChange={(e) => setForm({ ...form, depreciationMode: e.target.value as 'lineaire' | 'degressif' })}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
              >
                <option value="lineaire">Linéaire (Prorata temporis jours)</option>
                <option value="degressif">Dégressif (Coeff. fiscal)</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Valeur résiduelle HT (€)</label>
              <input
                type="number"
                step="0.01"
                min={0}
                value={form.residualValueHt}
                onChange={(e) => setForm({ ...form, residualValueHt: Math.max(0, Number(e.target.value) || 0) })}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Fournisseur</label>
              <input
                type="text"
                value={form.supplierName}
                onChange={(e) => setForm({ ...form, supplierName: e.target.value })}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
              />
            </div>
            <div className="flex items-end">
              <button
                type="submit"
                disabled={busy}
                className="w-full py-2 bg-blue-700 hover:bg-blue-800 text-white font-semibold rounded cursor-pointer flex items-center justify-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Créer l’immobilisation</span>
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Registre + Dotations exercice en 1 clic */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="font-bold text-slate-900">
            Registre des immobilisations ({assets.length})
          </div>
          {canWrite && (
            <div className="flex items-center gap-2">
              <span className="text-slate-600 font-semibold">Exercice à clôturer :</span>
              <input
                type="number"
                min={2020}
                max={2040}
                value={bookYear}
                onChange={(e) => setBookYear(Number(e.target.value) || new Date().getFullYear())}
                className="w-20 px-2 py-1 border border-slate-300 rounded bg-white font-mono"
              />
              <button
                type="button"
                disabled={busy}
                onClick={handleBookDepreciationYear}
                className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white font-semibold rounded flex items-center gap-1.5 cursor-pointer"
              >
                <BookCheck className="w-3.5 h-3.5" />
                <span>Comptabiliser dotations {bookYear} (6811 / 281x)</span>
              </button>
            </div>
          )}
        </div>

        <div className="divide-y divide-slate-200">
          {assets.map((a) => {
            const isExp = expandedId === a.id;
            return (
              <div key={a.id} className="text-xs">
                <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExp ? null : a.id)}
                      className="p-1 border border-slate-200 rounded bg-white cursor-pointer"
                    >
                      {isExp ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                    </button>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-slate-900">{a.assetCode}</span>
                        <span className="font-bold text-slate-900">{a.name}</span>
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 font-mono text-[10px] text-slate-700">
                          {a.accountAsset} / {a.accountAmort}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Mise en service : {formatDateFr(a.commissioningDate)} · {a.durationYears} ans ({a.depreciationMode}) · Dernière dotation :{' '}
                        {a.lastBookedYear > 0 ? a.lastBookedYear : 'Aucune'}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-4">
                    <div className="text-right">
                      <div className="font-mono font-bold text-slate-900">{formatEur(a.acquisitionCostHt)}</div>
                      <div className="text-[10px] text-slate-500">Valeur d’acquisition HT</div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        a.status === 'amorti'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-blue-50 text-blue-700 border border-blue-200'
                      }`}
                    >
                      {a.status === 'amorti' ? 'Totalement amorti' : 'En service'}
                    </span>
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() =>
                          requestDelete({
                            title: 'Supprimer cette immobilisation',
                            itemName: `${a.assetCode} — ${a.name}`,
                            canDelete,
                            onConfirm: async () => {
                              await apiFetch(`/api/accounting/fixed-assets/${a.id}`, { method: 'DELETE' });
                              onToast('Immobilisation supprimée.');
                              await loadAssets();
                            },
                          })
                        }
                        className="text-red-600 hover:underline cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {isExp && a.schedule && (
                  <div className="px-6 pb-4 pt-1 bg-slate-50/70">
                    <table className="w-full text-left text-[11px] border border-slate-200 bg-white rounded overflow-hidden">
                      <thead className="bg-slate-100 text-slate-700">
                        <tr>
                          <th className="py-1.5 px-3">Année</th>
                          <th className="py-1.5 px-3 text-right">Base amortissable</th>
                          <th className="py-1.5 px-3 text-right">Annuité (Dotation)</th>
                          <th className="py-1.5 px-3 text-right">Amortissements cumulés</th>
                          <th className="py-1.5 px-3 text-right">VNC fin exercice</th>
                          <th className="py-1.5 px-3">État OD</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {a.schedule.map((row) => (
                          <tr key={row.year}>
                            <td className="py-1.5 px-3 font-mono font-bold">{row.year}</td>
                            <td className="py-1.5 px-3 text-right font-mono">{formatEur(row.base)}</td>
                            <td className="py-1.5 px-3 text-right font-mono font-semibold text-blue-700">
                              {formatEur(row.annuity)}
                            </td>
                            <td className="py-1.5 px-3 text-right font-mono">{formatEur(row.cumulative)}</td>
                            <td className="py-1.5 px-3 text-right font-mono font-bold">{formatEur(row.vnc)}</td>
                            <td className="py-1.5 px-3">
                              {a.lastBookedYear >= row.year ? (
                                <span className="text-emerald-700 font-semibold flex items-center gap-1">
                                  <CheckCircle2 className="w-3 h-3" />
                                  <span>Comptabilisée</span>
                                </span>
                              ) : (
                                <span className="text-slate-400">Prévisionnelle</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            );
          })}
          {assets.length === 0 && (
            <div className="p-8 text-center text-xs text-slate-400">
              {loading ? 'Chargement...' : 'Aucune immobilisation enregistrée.'}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
