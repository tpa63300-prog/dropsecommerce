import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { AttachedSubTabsHost } from './AttachedSubTabsHost.tsx';
import { CustomTabContentPanel } from './CustomTabContentPanel.tsx';
import { buildUnifiedMenuTabs, getTabButtonPresentation } from '../lib/adminMenus.ts';
import { getAttachedTabModules } from '../lib/modulePlacement.ts';
import { apiFetch } from '../lib/api.ts';
import {
  imagesToPdfDataUrl,
  downloadVatCa3Pdf,
  downloadInventoryValuationPdf,
} from '../lib/pdfGenerator.ts';
import {
  formatEur,
  type BootstrapData,
  type AccountingAccount,
  type AccountingJournal,
  type AccountingDocument,
  type AccountingEntry,
  type AccountingBankStatement,
  type AccountingExportLog,
  type ModuleMapping,
} from '../types/erp.ts';
import { findCurrency, formatMoney } from '../lib/currency.ts';
import type { DeleteRequest } from './ConfirmDeleteModal.tsx';
import { EbpCorporateAndAiTab } from './EbpCorporateAndAiTab.tsx';
import { LogPeriodPurgeBar } from './LogPeriodPurgeBar.tsx';
import {
  Landmark,
  FileSpreadsheet,
  Sparkles,
  Upload,
  CheckCircle2,
  Circle,
  Download,
  RefreshCw,
  Plus,
  Trash2,
  Eye,
  X,
  BookOpen,
  Boxes,
  GitCompareArrows,
  Calculator,
  History,
  AlertCircle,
  Search,
  Save,
} from 'lucide-react';

interface AccountingOverview {
  moduleEnabled: boolean;
  accounts: AccountingAccount[];
  journals: AccountingJournal[];
  documents: AccountingDocument[];
  entries: AccountingEntry[];
  bankStatements: AccountingBankStatement[];
  exportLogs: AccountingExportLog[];
  mappings: ModuleMapping[];
  summary: {
    totalSalesHt: number;
    totalPurchasesHt: number;
    vatCollected: number;
    vatDeductible: number;
    vatNetDue: number;
    totalDebit: number;
    totalCredit: number;
    isBalanced: boolean;
    entryCount: number;
    pointedCount: number;
    unpointedCount: number;
    docsPendingValidation: number;
    bankLinesUnpointed: number;
    vatByRate: Array<{ rate: number; baseHt: number; vatCollected: number; vatDeductible: number }>;
  };
}

type EbpTab =
  | 'overview'
  | 'documents'
  | 'entries'
  | 'bank'
  | 'vat'
  | 'pcg'
  | 'inventory'
  | 'facturx'
  | 'exports'
  | 'corporate_docs';

interface Props {
  data: BootstrapData;
  externalTabId?: string | null;
  onRefresh?: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  requestDelete: (req: DeleteRequest) => void;
  canWrite: boolean;
  canDelete: boolean;
  onOpenMatching: () => void;
}

const DOC_CATEGORY_LABELS: Record<string, string> = {
  facture_achat: 'Facture d’achat / fournisseur',
  bon_commande_fournisseur: 'Bon de commande fournisseur',
  bon_livraison: 'Bon de livraison fournisseur',
  facture_vente: 'Facture de vente',
  releve_bancaire: 'Relevé bancaire',
  note_frais: 'Note de frais',
  avoir: 'Avoir',
  declaration_tva: 'Déclaration TVA',
  kbis_statut: 'Kbis / Statuts',
  autre: 'Autre justificatif',
};

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function downloadTextFile(fileName: string, content: string, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function EbpAccountingView({
  data,
  externalTabId,
  onRefresh,
  onToast,
  requestDelete,
  canWrite,
  canDelete,
  onOpenMatching,
}: Props) {
  const [tab, setTab] = useState<EbpTab>('overview');
  const [inlineExtraTabId, setInlineExtraTabId] = useState<string | null>(null);

  useEffect(() => {
    if (!externalTabId) return;
    const nativeIds: EbpTab[] = ['overview', 'documents', 'entries', 'bank', 'vat', 'pcg', 'inventory', 'facturx', 'exports', 'corporate_docs'];
    if (nativeIds.includes(externalTabId as EbpTab)) {
      setInlineExtraTabId(null);
      setTab(externalTabId as EbpTab);
    } else {
      setInlineExtraTabId(externalTabId);
    }
  }, [externalTabId]);
  const [overview, setOverview] = useState<AccountingOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  // Factur-X & e-Invoicing B2B + Audit FEC DGFiP
  const [facturxData, setFacturxData] = useState<{
    seller: {
      companyName: string;
      siret: string;
      siren: string;
      vatNumber: string;
      facturxProfile: string;
      pdpProvider: string;
      readyForEinvoicing: boolean;
    };
    orders: Array<{
      id: number;
      reference: string;
      createdAt: string;
      customerName: string;
      customerEmail: string;
      customerCompany: string;
      customerVat: string;
      totalHt: number;
      totalTax: number;
      totalTtc: number;
      currency: string;
    }>;
  } | null>(null);
  const [fxProfile, setFxProfile] = useState<'EN16931' | 'BASIC_WL' | 'EXTENDED'>('EN16931');
  const [fxCategory, setFxCategory] = useState<'BIENS' | 'SERVICES' | 'MIXTE'>('BIENS');
  const [fxVatDebits, setFxVatDebits] = useState(false);
  const [fxDueDays, setFxDueDays] = useState(30);
  const [fxBuyerOverrides, setFxBuyerOverrides] = useState<
    Record<number, { company: string; siret: string; vat: string }>
  >({});
  const [fxXmlPreview, setFxXmlPreview] = useState<{
    fileName: string;
    xmlContent: string;
    eReportingPayload: Record<string, any>;
  } | null>(null);
  const [fecAudit, setFecAudit] = useState<{
    scorePct: number;
    expectedFileName: string;
    rowCount: number;
    totalDebit: number;
    totalCredit: number;
    checks: Array<{ key: string; label: string; ok: boolean; detail: string }>;
  } | null>(null);

  useEffect(() => {
    if (tab === 'facturx' && !facturxData) {
      apiFetch<any>('/api/accounting/facturx/orders')
        .then((r) => {
          setFacturxData(r);
          if (r?.seller?.facturxProfile && ['EN16931', 'BASIC_WL', 'EXTENDED'].includes(r.seller.facturxProfile)) {
            setFxProfile(r.seller.facturxProfile);
          }
        })
        .catch(() => {});
    }
    if (tab === 'exports' && !fecAudit) {
      apiFetch<any>('/api/accounting/fec/validate')
        .then((r) => setFecAudit(r))
        .catch(() => {});
    }
  }, [tab, facturxData, fecAudit]);

  // Preview PDF modal
  const [previewDoc, setPreviewDoc] = useState<{ title: string; fileName: string; dataUrl: string } | null>(null);
  const [docSourceFilter, setDocSourceFilter] = useState<'all' | 'restock'>('all');

  // Scan / Upload document state
  const [docForm, setDocForm] = useState({
    docCategory: 'facture_achat',
    title: '',
    fileName: '',
    fileDataUrl: '',
    mimeType: 'application/pdf' as 'application/pdf' | 'image/png' | 'image/jpeg' | 'image/webp',
    supplierOrParty: '',
    documentRef: '',
    documentDate: new Date().toISOString().slice(0, 10),
    amountHt: 0,
    vatRate: 20,
    amountVat: 0,
    amountTtc: 0,
    suggestedAccount: '607000',
    suggestedJournal: 'AC',
    aiScanned: false,
    aiConfidence: 0,
    extractedNotes: '',
    autoGenerateEntries: true,
    rawTextHint: '',
  });
  const [scanningAi, setScanningAi] = useState(false);

  // Entries filter & manual form
  const [entrySearch, setEntrySearch] = useState('');
  const [entryJournalFilter, setEntryJournalFilter] = useState('all');
  const [entryPointedFilter, setEntryPointedFilter] = useState<'all' | 'pointed' | 'unpointed'>('all');
  const [showNewEntry, setShowNewEntry] = useState(false);
  const [newEntry, setNewEntry] = useState({
    journalCode: 'OD',
    entryDate: new Date().toISOString().slice(0, 10),
    accountNumber: '607000',
    accountLabel: '',
    auxiliaryAccount: '',
    label: '',
    pieceRef: '',
    debit: 0,
    credit: 0,
    vatRate: 20,
  });

  // Bank statement import
  const [bankForm, setBankForm] = useState({
    bankName: 'Banque principale',
    iban: '',
    periodLabel: new Date().toISOString().slice(0, 7),
    fileName: '',
    openingBalance: 0,
    closingBalance: 0,
    csvText: '',
  });
  const [selectedStatementId, setSelectedStatementId] = useState<number | null>(null);

  // VAT CA3 period label
  const [vatPeriod, setVatPeriod] = useState(new Date().toISOString().slice(0, 7));

  // PCG / Journal forms
  const [newAccount, setNewAccount] = useState({
    accountNumber: '',
    label: '',
    accountClass: 6,
    accountType: 'charge' as AccountingAccount['accountType'],
    vatRate: 20,
    ebpCode: '',
  });
  const [newJournal, setNewJournal] = useState({
    code: '',
    name: '',
    journalType: 'od' as AccountingJournal['journalType'],
    defaultCounterpartAccount: '',
  });

  // Inventory rayon filter
  const [rayonFilter, setRayonFilter] = useState('all');

  // Export date range
  const [exportStart, setExportStart] = useState('');
  const [exportEnd, setExportEnd] = useState('');

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<AccountingOverview>('/api/accounting/overview');
      setOverview(res);
      if (!selectedStatementId && res.bankStatements.length > 0) {
        setSelectedStatementId(res.bankStatements[0].id);
      }
    } catch (e: unknown) {
      onToast(e instanceof Error ? e.message : 'Erreur chargement comptabilité EBP.', 'error');
    } finally {
      setLoading(false);
    }
  }, [onToast, selectedStatementId]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const syncOrdersToAccounting = async () => {
    if (!canWrite) return onToast('Droits insuffisants.', 'error');
    setBusy(true);
    try {
      const r = await apiFetch<{ createdOrders: number; createdLines: number }>(
        '/api/accounting/entries/sync-orders',
        { method: 'POST' }
      );
      await loadOverview();
      onToast(
        r.createdOrders > 0
          ? `${r.createdOrders} commande(s) synchronisée(s) (${r.createdLines} écritures VE équilibrées).`
          : 'Toutes les commandes sont déjà synchronisées en comptabilité.'
      );
    } catch (e: unknown) {
      onToast(e instanceof Error ? e.message : 'Erreur synchronisation.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleUploadDocFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const arr = Array.from(files);
    const pdfFile = arr.find((f) => f.type === 'application/pdf');
    try {
      if (pdfFile) {
        if (pdfFile.size > 14_000_000) {
          return onToast('PDF trop volumineux (max 14 Mo).', 'error');
        }
        const dataUrl = await readFileAsDataUrl(pdfFile);
        setDocForm((f) => ({
          ...f,
          fileName: pdfFile.name,
          title: f.title || pdfFile.name.replace(/\.pdf$/i, ''),
          fileDataUrl: dataUrl,
          mimeType: 'application/pdf',
        }));
      } else {
        const imgs = arr.filter((f) => ['image/png', 'image/jpeg', 'image/webp'].includes(f.type));
        if (imgs.length === 0) {
          return onToast('Format non supporté (PDF, PNG, JPEG ou WebP uniquement).', 'error');
        }
        const dataUrls = await Promise.all(imgs.map(readFileAsDataUrl));
        const pdfRes = await imagesToPdfDataUrl(dataUrls, docForm.title || imgs[0].name);
        const baseName = imgs[0].name.replace(/\.[^.]+$/, '') + '.pdf';
        setDocForm((f) => ({
          ...f,
          fileName: baseName,
          title: f.title || baseName.replace(/\.pdf$/i, ''),
          fileDataUrl: pdfRes.dataUrl,
          mimeType: 'application/pdf',
        }));
        onToast(`${imgs.length} image(s) convertie(s) automatiquement en PDF (${pdfRes.pageCount} page(s)).`);
      }
    } catch {
      onToast('Impossible de lire le fichier.', 'error');
    }
  };

  const runAiScan = async () => {
    if (!docForm.fileDataUrl && !docForm.rawTextHint.trim()) {
      return onToast('Importez un fichier ou saisissez un texte à analyser.', 'error');
    }
    setScanningAi(true);
    try {
      const r = await apiFetch<any>('/api/accounting/documents/scan-ai', {
        method: 'POST',
        body: JSON.stringify({
          fileName: docForm.fileName || 'piece.pdf',
          fileDataUrl: docForm.fileDataUrl,
          rawTextHint: docForm.rawTextHint,
          docCategory: docForm.docCategory,
        }),
      });
      setDocForm((f) => ({
        ...f,
        supplierOrParty: r.supplierOrParty || f.supplierOrParty,
        documentRef: r.documentRef || f.documentRef,
        documentDate: r.documentDate || f.documentDate,
        amountHt: Number(r.amountHt || 0),
        vatRate: Number(r.vatRate ?? 20),
        amountVat: Number(r.amountVat || 0),
        amountTtc: Number(r.amountTtc || 0),
        suggestedAccount: r.suggestedAccount || f.suggestedAccount,
        suggestedJournal: r.suggestedJournal || f.suggestedJournal,
        aiScanned: true,
        aiConfidence: Number(r.confidence || 0),
        extractedNotes: r.extractedNotes || '',
        title: f.title || `${r.supplierOrParty || 'Pièce'} ${r.documentRef || ''}`.trim(),
      }));
      onToast(`Analyse IA terminée (confiance ${r.confidence}%). Vérifiez les montants avant enregistrement.`);
    } catch (e: unknown) {
      onToast(e instanceof Error ? e.message : 'Erreur scan IA.', 'error');
    } finally {
      setScanningAi(false);
    }
  };

  const saveAccountingDoc = async () => {
    if (!docForm.title.trim() || !docForm.fileDataUrl) {
      return onToast('Veuillez importer un document PDF/image et renseigner un titre.', 'error');
    }
    setBusy(true);
    try {
      await apiFetch('/api/accounting/documents', {
        method: 'POST',
        body: JSON.stringify(docForm),
      });
      setDocForm({
        docCategory: 'facture_achat',
        title: '',
        fileName: '',
        fileDataUrl: '',
        mimeType: 'application/pdf',
        supplierOrParty: '',
        documentRef: '',
        documentDate: new Date().toISOString().slice(0, 10),
        amountHt: 0,
        vatRate: 20,
        amountVat: 0,
        amountTtc: 0,
        suggestedAccount: '607000',
        suggestedJournal: 'AC',
        aiScanned: false,
        aiConfidence: 0,
        extractedNotes: '',
        autoGenerateEntries: true,
        rawTextHint: '',
      });
      await loadOverview();
      onToast('Pièce comptable enregistrée.');
    } catch (e: unknown) {
      onToast(e instanceof Error ? e.message : 'Erreur enregistrement.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const recalcFromHt = (ht: number, rate: number) => {
    const vat = Math.round(ht * (rate / 100) * 100) / 100;
    const ttc = Math.round((ht + vat) * 100) / 100;
    setDocForm((f) => ({ ...f, amountHt: ht, vatRate: rate, amountVat: vat, amountTtc: ttc }));
  };

  const createManualEntry = async () => {
    if (!newEntry.label.trim() || !newEntry.accountNumber.trim()) {
      return onToast('Compte et libellé requis.', 'error');
    }
    setBusy(true);
    try {
      await apiFetch('/api/accounting/entries', {
        method: 'POST',
        body: JSON.stringify(newEntry),
      });
      setShowNewEntry(false);
      setNewEntry({
        journalCode: 'OD',
        entryDate: new Date().toISOString().slice(0, 10),
        accountNumber: '607000',
        accountLabel: '',
        auxiliaryAccount: '',
        label: '',
        pieceRef: '',
        debit: 0,
        credit: 0,
        vatRate: 20,
      });
      await loadOverview();
      onToast('Écriture comptable ajoutée.');
    } catch (e: unknown) {
      onToast(e instanceof Error ? e.message : 'Erreur création écriture.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const togglePointEntry = async (e: AccountingEntry) => {
    if (!canWrite) return onToast('Droits insuffisants.', 'error');
    try {
      await apiFetch(`/api/accounting/entries/${e.id}/point`, {
        method: 'POST',
        body: JSON.stringify({ isPointed: !e.isPointed }),
      });
      await loadOverview();
    } catch (err: unknown) {
      onToast(err instanceof Error ? err.message : 'Erreur pointage.', 'error');
    }
  };

  const importBankStatement = async () => {
    if (!bankForm.bankName.trim() || !bankForm.periodLabel.trim()) {
      return onToast('Nom de banque et période requis.', 'error');
    }
    const rawLines = bankForm.csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const parsedLines = rawLines
      .map((line) => {
        const sep = line.includes(';') ? ';' : ',';
        const cols = line.split(sep).map((c) => c.replace(/^"|"$/g, '').trim());
        if (cols.length < 3) return null;
        const amount = Number(cols[2].replace(/\s/g, '').replace(',', '.'));
        if (!Number.isFinite(amount)) return null;
        return {
          txDate: cols[0].slice(0, 16),
          label: cols[1].slice(0, 220),
          amount,
          reference: (cols[3] || '').slice(0, 60),
        };
      })
      .filter((x): x is { txDate: string; label: string; amount: number; reference: string } => Boolean(x));

    setBusy(true);
    try {
      const created = await apiFetch<AccountingBankStatement>('/api/accounting/bank-statements', {
        method: 'POST',
        body: JSON.stringify({
          bankName: bankForm.bankName,
          iban: bankForm.iban,
          periodLabel: bankForm.periodLabel,
          fileName: bankForm.fileName || `releve-${bankForm.periodLabel}.csv`,
          openingBalance: Number(bankForm.openingBalance || 0),
          closingBalance: Number(bankForm.closingBalance || 0),
          lines: parsedLines,
        }),
      });
      setSelectedStatementId(created.id);
      setBankForm((b) => ({ ...b, csvText: '', fileName: '' }));
      await loadOverview();
      onToast(`Relevé importé avec ${parsedLines.length} ligne(s).`);
    } catch (e: unknown) {
      onToast(e instanceof Error ? e.message : 'Erreur import relevé.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const runExport = async (format: 'ebp_csv' | 'ebp_txt' | 'fec_dgfip') => {
    setBusy(true);
    try {
      const qs = new URLSearchParams({ format });
      if (exportStart) qs.set('start', exportStart);
      if (exportEnd) qs.set('end', exportEnd);
      const r = await apiFetch<{ fileName: string; rowCount: number; content: string }>(
        `/api/accounting/export?${qs.toString()}`
      );
      downloadTextFile(
        r.fileName,
        r.content,
        format === 'ebp_csv' ? 'text/csv;charset=utf-8' : 'text/plain;charset=utf-8'
      );
      await loadOverview();
      onToast(`Export ${r.fileName} téléchargé (${r.rowCount} écritures).`);
    } catch (e: unknown) {
      onToast(e instanceof Error ? e.message : 'Erreur export.', 'error');
    } finally {
      setBusy(false);
    }
  };

  // Build real stock inventory list (including exact depotLocation / rayon)
  const inventoryItems = useMemo(() => {
    const items: Array<{
      sku: string;
      ean13: string;
      name: string;
      rayon: string;
      stockInternal: number;
      unitCostHt: number;
      unitSaleTtc: number;
    }> = [];
    for (const p of data.products) {
      const baseName = p.translations?.fr?.name || p.sku;
      const rayon = p.depotLocation?.trim() || 'Non classé';
      if (p.variants && p.variants.length > 0) {
        for (const v of p.variants) {
          items.push({
            sku: v.sku,
            ean13: v.ean13 || p.ean13 || '',
            name: `${baseName} — ${v.label}`,
            rayon,
            stockInternal: Number(v.internalStock || 0),
            unitCostHt: Number(v.purchasePriceHt || p.purchasePriceHt || 0),
            unitSaleTtc: Number(v.salePriceTtc || p.salePriceTtc || 0),
          });
        }
      } else {
        items.push({
          sku: p.sku,
          ean13: p.ean13 || '',
          name: baseName,
          rayon,
          stockInternal: Number(p.internalStock || 0),
          unitCostHt: Number(p.purchasePriceHt || 0),
          unitSaleTtc: Number(p.salePriceTtc || 0),
        });
      }
    }
    return items.sort((a, b) => a.rayon.localeCompare(b.rayon) || a.sku.localeCompare(b.sku));
  }, [data.products]);

  const rayons = useMemo(() => Array.from(new Set(inventoryItems.map((i) => i.rayon))).sort(), [inventoryItems]);

  const filteredInventory = useMemo(
    () => (rayonFilter === 'all' ? inventoryItems : inventoryItems.filter((i) => i.rayon === rayonFilter)),
    [inventoryItems, rayonFilter]
  );

  const filteredEntries = useMemo(() => {
    const rows = overview?.entries || [];
    const q = entrySearch.trim().toLowerCase();
    return rows.filter((e) => {
      if (entryJournalFilter !== 'all' && e.journalCode !== entryJournalFilter) return false;
      if (entryPointedFilter === 'pointed' && !e.isPointed) return false;
      if (entryPointedFilter === 'unpointed' && e.isPointed) return false;
      if (!q) return true;
      return (
        e.label.toLowerCase().includes(q) ||
        e.accountNumber.toLowerCase().includes(q) ||
        e.pieceRef.toLowerCase().includes(q) ||
        e.entryNumber.toLowerCase().includes(q)
      );
    });
  }, [overview?.entries, entrySearch, entryJournalFilter, entryPointedFilter]);

  const activeStatement = useMemo(
    () => overview?.bankStatements.find((s) => s.id === selectedStatementId) || overview?.bankStatements[0] || null,
    [overview?.bankStatements, selectedStatementId]
  );

  if (loading && !overview) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-12 text-center text-xs text-slate-500">
        Chargement du module Comptabilité EBP…
      </div>
    );
  }

  const s = overview?.summary;
  const uiCfg = data.company?.adminUiConfig;
  const unifiedAccTabs = buildUnifiedMenuTabs(
    'accounting',
    [
      { id: 'overview' as EbpTab, label: 'Synthèse', icon: <Landmark className="w-3.5 h-3.5" /> },
      { id: 'documents' as EbpTab, label: `Scanner IA & Pièces (${overview?.documents.length || 0})`, icon: <Sparkles className="w-3.5 h-3.5" /> },
      { id: 'entries' as EbpTab, label: `Écritures & Pointage (${overview?.entries.length || 0})`, icon: <FileSpreadsheet className="w-3.5 h-3.5" /> },
      { id: 'bank' as EbpTab, label: `Relevés bancaires (${overview?.bankStatements.length || 0})`, icon: <CheckCircle2 className="w-3.5 h-3.5" /> },
      { id: 'vat' as EbpTab, label: 'TVA CA3 (France)', icon: <Calculator className="w-3.5 h-3.5" /> },
      { id: 'pcg' as EbpTab, label: `Plan comptable (${overview?.accounts.length || 0})`, icon: <BookOpen className="w-3.5 h-3.5" /> },
      { id: 'inventory' as EbpTab, label: 'Inventaire Stock PDF', icon: <Boxes className="w-3.5 h-3.5" /> },
      { id: 'facturx' as EbpTab, label: 'Factur-X & e-Invoicing B2B', icon: <FileSpreadsheet className="w-3.5 h-3.5" /> },
      { id: 'exports' as EbpTab, label: 'Matching & Exports EBP/FEC', icon: <Download className="w-3.5 h-3.5" /> },
      { id: 'corporate_docs' as EbpTab, label: 'Gestion Société, OSS & IA', icon: <Sparkles className="w-3.5 h-3.5" /> },
    ],
    uiCfg,
    getAttachedTabModules(data.modules || [], 'accounting', uiCfg)
  );
  const activeExtraAccTab = inlineExtraTabId
    ? unifiedAccTabs.find((x) => x.kind !== 'native' && x.id === inlineExtraTabId) || null
    : null;

  return (
    <div className="space-y-4">
      {/* Header + 8 Sub-tabs unifiés */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Landmark className="w-4 h-4 text-[#1D4ED8]" />
              Comptabilité EBP — Gestion, Pointage, TVA CA3 & Export FEC
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Module officiel compatible EBP Comptabilité OpenLine, PCG France et norme FEC DGFiP.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {canWrite && (
              <button
                onClick={syncOrdersToAccounting}
                disabled={busy}
                className="px-3 py-1.5 bg-emerald-600 text-white text-xs font-semibold rounded-md hover:bg-emerald-700 flex items-center gap-1.5 disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
                Synchroniser les commandes (VE)
              </button>
            )}
            <button
              onClick={loadOverview}
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white hover:bg-slate-50"
            >
              Actualiser
            </button>
          </div>
        </div>

        {uiCfg?.navigationMode !== 'sidebar_submenus' && (
          <div className="flex flex-wrap items-center gap-1.5 bg-slate-100/90 p-1.5 rounded-lg border border-slate-200">
            {unifiedAccTabs.map((item) => {
              const isAct =
                item.kind === 'native'
                  ? !activeExtraAccTab && tab === item.id
                  : activeExtraAccTab?.id === item.id;
              const pres = getTabButtonPresentation(isAct, {
                bgColor: item.bgColor,
                textColor: item.textColor,
              });
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (item.kind === 'native') {
                      setInlineExtraTabId(null);
                      setTab(item.id);
                    } else {
                      setInlineExtraTabId(item.id);
                    }
                  }}
                  className={pres.className}
                  style={pres.style}
                >
                  {isAct && <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0" />}
                  {item.kind === 'native' && item.icon}
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {activeExtraAccTab && (
        <CustomTabContentPanel
          menuId="accounting"
          customTab={activeExtraAccTab.kind === 'custom' ? activeExtraAccTab.customTab : null}
          pinnedModule={
            activeExtraAccTab.kind === 'pinned_module'
              ? { module: activeExtraAccTab.module, label: activeExtraAccTab.label }
              : null
          }
          data={data}
          onRefresh={async () => {
            if (onRefresh) await onRefresh();
            await loadOverview();
          }}
          onToast={onToast}
          canWrite={canWrite}
        />
      )}

      {!activeExtraAccTab && (
      <AttachedSubTabsHost
        menuId="accounting"
        parentTabKey={tab}
        data={data}
        onRefresh={async () => {
          if (onRefresh) await onRefresh();
          await loadOverview();
        }}
        onToast={onToast}
        canWrite={canWrite}
      >
      {/* TAB 1: SYNTHESE */}
      {tab === 'overview' && s && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {(() => {
              const usdCur = (data.currencies || []).find((c) => c.isoCode === 'USD' && c.isActive) || findCurrency(data.currencies, 'USD');
              const showUsd = usdCur && usdCur.isoCode !== 'EUR';
              return (
                <>
                  <div className="bg-white border border-slate-200 rounded-lg p-4">
                    <div className="text-[11px] font-semibold uppercase text-slate-500">Chiffre d’affaires HT (70x)</div>
                    <div className="text-xl font-bold text-slate-900 mt-1">{formatEur(s.totalSalesHt)}</div>
                    <div className="text-[11px] text-slate-500 mt-1">
                      TVA collectée : {formatEur(s.vatCollected)}
                      {showUsd && (
                        <span className="block font-mono text-[10px] text-indigo-700 mt-0.5">
                          ≈ {formatMoney(s.totalSalesHt, usdCur, { convertFromEur: true })} ({usdCur.isoCode})
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-lg p-4">
                    <div className="text-[11px] font-semibold uppercase text-slate-500">Achats / Charges HT (60-62x)</div>
                    <div className="text-xl font-bold text-slate-900 mt-1">{formatEur(s.totalPurchasesHt)}</div>
                    <div className="text-[11px] text-slate-500 mt-1">
                      TVA déductible : {formatEur(s.vatDeductible)}
                      {showUsd && (
                        <span className="block font-mono text-[10px] text-indigo-700 mt-0.5">
                          ≈ {formatMoney(s.totalPurchasesHt, usdCur, { convertFromEur: true })} ({usdCur.isoCode})
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-lg p-4">
                    <div className="text-[11px] font-semibold uppercase text-slate-500">
                      {s.vatNetDue >= 0 ? 'TVA nette à payer (CA3)' : 'Crédit de TVA (CA3)'}
                    </div>
                    <div className={`text-xl font-bold mt-1 ${s.vatNetDue >= 0 ? 'text-blue-700' : 'text-emerald-700'}`}>
                      {formatEur(Math.abs(s.vatNetDue))}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-1">Collectée − Déductible</div>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-lg p-4">
                    <div className="text-[11px] font-semibold uppercase text-slate-500">Équilibre Grand Livre</div>
                    <div className={`text-lg font-bold mt-1 flex items-center gap-1.5 ${s.isBalanced ? 'text-emerald-700' : 'text-red-600'}`}>
                      {s.isBalanced ? <CheckCircle2 className="w-5 h-5" /> : <AlertCircle className="w-5 h-5" />}
                      {s.isBalanced ? 'Équilibré' : 'Écart détecté'}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-1 font-mono">
                      D: {formatEur(s.totalDebit)} · C: {formatEur(s.totalCredit)}
                    </div>
                  </div>
                </>
              );
            })()}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div className="bg-white border border-slate-200 rounded-lg p-4 flex items-center justify-between">
              <div>
                <div className="font-bold text-slate-800">Pointage écritures</div>
                <div className="text-slate-500 mt-0.5">
                  {s.pointedCount} pointée(s) · <span className="font-semibold text-amber-700">{s.unpointedCount} à pointer</span>
                </div>
              </div>
              <button onClick={() => setTab('entries')} className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 rounded font-semibold">
                Ouvrir
              </button>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4 flex items-center justify-between">
              <div>
                <div className="font-bold text-slate-800">Pièces à valider</div>
                <div className="text-slate-500 mt-0.5">
                  <span className="font-semibold text-blue-700">{s.docsPendingValidation}</span> justificatif(s) en attente
                </div>
              </div>
              <button onClick={() => setTab('documents')} className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 rounded font-semibold">
                Scanner / Valider
              </button>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4 flex items-center justify-between">
              <div>
                <div className="font-bold text-slate-800">Rapprochement bancaire</div>
                <div className="text-slate-500 mt-0.5">
                  <span className="font-semibold text-amber-700">{s.bankLinesUnpointed}</span> ligne(s) non rapprochée(s)
                </div>
              </div>
              <button onClick={() => setTab('bank')} className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 rounded font-semibold">
                Rapprocher
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: SCANNER IA & PIECES */}
      {tab === 'documents' && (
        <div className="space-y-4">
          {canWrite && (
            <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-bold text-sm text-slate-900">Importer ou scanner une pièce comptable (PDF ou photos auto-converties en PDF)</h3>
                <button
                  type="button"
                  onClick={runAiScan}
                  disabled={scanningAi}
                  className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-md flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {scanningAi ? 'Analyse IA en cours…' : 'Extraire les montants via IA (optionnel)'}
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Catégorie de pièce</label>
                  <select
                    value={docForm.docCategory}
                    onChange={(e) => setDocForm({ ...docForm, docCategory: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                  >
                    {Object.entries(DOC_CATEGORY_LABELS).map(([k, l]) => (
                      <option key={k} value={k}>{l}</option>
                    ))}
                  </select>
                </div>
                <div className="md:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">Fichier PDF ou images (multi-pages auto-PDF) *</label>
                  <label className="flex items-center gap-2 px-3 py-1.5 border border-dashed border-slate-400 rounded cursor-pointer hover:bg-slate-50">
                    <Upload className="w-4 h-4 text-[#1D4ED8]" />
                    <span className="truncate">{docForm.fileName || 'Choisir PDF ou PNG/JPEG/WebP…'}</span>
                    <input
                      type="file"
                      multiple
                      accept="application/pdf,image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => handleUploadDocFiles(e.target.files)}
                    />
                  </label>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Date pièce</label>
                  <input
                    type="date"
                    value={docForm.documentDate}
                    onChange={(e) => setDocForm({ ...docForm, documentDate: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Titre *</label>
                  <input
                    value={docForm.title}
                    onChange={(e) => setDocForm({ ...docForm, title: e.target.value })}
                    placeholder="ex: Facture BigBuy nov. 2026"
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Fournisseur / Tiers</label>
                  <input
                    value={docForm.supplierOrParty}
                    onChange={(e) => setDocForm({ ...docForm, supplierOrParty: e.target.value })}
                    placeholder="Nom société"
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Référence facture</label>
                  <input
                    value={docForm.documentRef}
                    onChange={(e) => setDocForm({ ...docForm, documentRef: e.target.value })}
                    placeholder="ex: FA-2026-0842"
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Journal</label>
                    <select
                      value={docForm.suggestedJournal}
                      onChange={(e) => setDocForm({ ...docForm, suggestedJournal: e.target.value })}
                      className="w-full px-2 py-1.5 border border-slate-300 rounded font-mono"
                    >
                      {(overview?.journals || []).map((j) => (
                        <option key={j.code} value={j.code}>{j.code}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Compte PCG</label>
                    <input
                      value={docForm.suggestedAccount}
                      onChange={(e) => setDocForm({ ...docForm, suggestedAccount: e.target.value })}
                      className="w-full px-2 py-1.5 border border-slate-300 rounded font-mono"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-5 gap-3 items-end">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Montant HT (€)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={docForm.amountHt}
                    onChange={(e) => recalcFromHt(Number(e.target.value), docForm.vatRate)}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Taux TVA (%)</label>
                  <select
                    value={docForm.vatRate}
                    onChange={(e) => recalcFromHt(docForm.amountHt, Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono"
                  >
                    <option value={20}>20%</option>
                    <option value={10}>10%</option>
                    <option value={5.5}>5,5%</option>
                    <option value={2.1}>2,1%</option>
                    <option value={0}>0% (Exonéré)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">TVA (€)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={docForm.amountVat}
                    onChange={(e) => setDocForm({ ...docForm, amountVat: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Total TTC (€)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={docForm.amountTtc}
                    onChange={(e) => setDocForm({ ...docForm, amountTtc: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono font-bold"
                  />
                </div>
                <div>
                  <button
                    onClick={saveAccountingDoc}
                    disabled={busy}
                    className="w-full px-3 py-2 bg-[#1D4ED8] hover:bg-blue-700 text-white font-semibold rounded flex items-center justify-center gap-1.5 disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    Archiver pièce
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <label className="flex items-center gap-2 text-slate-700">
                  <input
                    type="checkbox"
                    checked={docForm.autoGenerateEntries}
                    onChange={(e) => setDocForm({ ...docForm, autoGenerateEntries: e.target.checked })}
                  />
                  <span>Générer automatiquement les écritures comptables équilibrées (HT + TVA + Tiers)</span>
                </label>
                {docForm.aiScanned && (
                  <span className="text-indigo-700 font-semibold">
                    IA ({docForm.aiConfidence}%) : {docForm.extractedNotes}
                  </span>
                )}
              </div>
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
            <div className="px-3 py-2 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="font-semibold text-slate-700">
                Pièces comptables archivées ({(overview?.documents || []).filter((d) => docSourceFilter === 'all' || Boolean(d.restockOrderId || d.restockOrderNumber)).length})
              </div>
              <div className="inline-flex rounded border border-slate-300 overflow-hidden text-[11px]">
                <button
                  type="button"
                  onClick={() => setDocSourceFilter('all')}
                  className={`px-2.5 py-1 font-semibold cursor-pointer ${
                    docSourceFilter === 'all' ? 'bg-[#1D4ED8] text-white' : 'bg-white text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  Toutes les pièces
                </button>
                <button
                  type="button"
                  onClick={() => setDocSourceFilter('restock')}
                  className={`px-2.5 py-1 font-semibold cursor-pointer ${
                    docSourceFilter === 'restock' ? 'bg-[#1D4ED8] text-white' : 'bg-white text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  Achats fournisseurs ({(overview?.documents || []).filter((d) => Boolean(d.restockOrderId || d.restockOrderNumber)).length})
                </button>
              </div>
            </div>
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="text-left px-3 py-2">Date</th>
                  <th className="text-left px-3 py-2">Pièce / Tiers</th>
                  <th className="text-left px-3 py-2">Catégorie</th>
                  <th className="text-right px-3 py-2">HT</th>
                  <th className="text-right px-3 py-2">TVA</th>
                  <th className="text-right px-3 py-2">TTC</th>
                  <th className="text-center px-3 py-2">Statut / Pointage</th>
                  <th className="text-right px-3 py-2">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(overview?.documents || [])
                  .filter((d) => docSourceFilter === 'all' || Boolean(d.restockOrderId || d.restockOrderNumber))
                  .map((d) => (
                  <tr key={d.id} className="hover:bg-slate-50">
                    <td className="px-3 py-2 font-mono text-slate-600">{d.documentDate || '—'}</td>
                    <td className="px-3 py-2">
                      <div className="font-semibold text-slate-900 flex flex-wrap items-center gap-1.5">
                        <span>{d.title}</span>
                        {d.restockOrderNumber && (
                          <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200 text-[10px] font-mono font-bold">
                            Achat fourn. {d.restockOrderNumber}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {d.supplierOrParty} {d.documentRef ? `· Réf ${d.documentRef}` : ''} {d.aiScanned ? `· IA ${d.aiConfidence}%` : ''}
                      </div>
                    </td>
                    <td className="px-3 py-2 text-slate-600">{DOC_CATEGORY_LABELS[d.docCategory] || d.docCategory}</td>
                    <td className="px-3 py-2 text-right font-mono">{formatEur(d.amountHt)}</td>
                    <td className="px-3 py-2 text-right font-mono">{formatEur(d.amountVat)}</td>
                    <td className="px-3 py-2 text-right font-mono font-bold">{formatEur(d.amountTtc)}</td>
                    <td className="px-3 py-2 text-center">
                      <span className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                        d.status === 'comptabilise' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'
                      }`}>
                        {d.status === 'comptabilise' ? 'Comptabilisé' : 'À valider'}
                      </span>
                      {d.isPointed && (
                        <div className="text-[10px] text-emerald-700 mt-0.5">Pointé par {d.pointedBy}</div>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          onClick={() => setPreviewDoc({ title: d.title, fileName: d.fileName, dataUrl: d.fileDataUrl })}
                          className="p-1.5 rounded text-slate-600 hover:bg-slate-100"
                          title="Visualiser le PDF"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        {canWrite && d.status !== 'comptabilise' && (
                          <button
                            onClick={async () => {
                              await apiFetch(`/api/accounting/documents/${d.id}/validate`, { method: 'POST' });
                              await loadOverview();
                              onToast('Pièce comptabilisée et pointée.');
                            }}
                            className="px-2 py-1 rounded bg-emerald-600 text-white text-[11px] font-semibold hover:bg-emerald-700"
                          >
                            Comptabiliser
                          </button>
                        )}
                        <button
                          onClick={() =>
                            requestDelete({
                              title: 'Supprimer la pièce comptable',
                              itemName: d.title,
                              description: 'La pièce archivée sera supprimée définitivement.',
                              canDelete,
                              onConfirm: async () => {
                                await apiFetch(`/api/accounting/documents/${d.id}`, { method: 'DELETE' });
                                await loadOverview();
                                onToast('Pièce supprimée.');
                              },
                            })
                          }
                          className="p-1.5 rounded text-red-600 hover:bg-red-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {(overview?.documents || []).length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center text-slate-400">
                      Aucune pièce comptable archivée pour le moment.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: ECRITURES & POINTAGE */}
      {tab === 'entries' && (
        <div className="space-y-3">
          <div className="bg-white border border-slate-200 rounded-lg p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  value={entrySearch}
                  onChange={(e) => setEntrySearch(e.target.value)}
                  placeholder="Compte, libellé, pièce…"
                  className="pl-8 pr-2.5 py-1.5 border border-slate-300 rounded w-52"
                />
              </div>
              <select
                value={entryJournalFilter}
                onChange={(e) => setEntryJournalFilter(e.target.value)}
                className="px-2.5 py-1.5 border border-slate-300 rounded"
              >
                <option value="all">Tous les journaux</option>
                {(overview?.journals || []).map((j) => (
                  <option key={j.code} value={j.code}>{j.code} — {j.name}</option>
                ))}
              </select>
              <select
                value={entryPointedFilter}
                onChange={(e) => setEntryPointedFilter(e.target.value as any)}
                className="px-2.5 py-1.5 border border-slate-300 rounded"
              >
                <option value="all">Tout pointage</option>
                <option value="unpointed">Non pointées uniquement</option>
                <option value="pointed">Pointées uniquement</option>
              </select>
            </div>
            {canWrite && (
              <button
                onClick={() => setShowNewEntry((v) => !v)}
                className="px-3 py-1.5 bg-[#1D4ED8] text-white font-semibold rounded flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                Nouvelle écriture manuelle
              </button>
            )}
          </div>

          {showNewEntry && canWrite && (
            <div className="bg-blue-50/70 border border-blue-200 rounded-lg p-3 grid grid-cols-2 md:grid-cols-8 gap-2 items-end text-xs">
              <div>
                <label className="block font-semibold mb-1">Journal</label>
                <select value={newEntry.journalCode} onChange={(e) => setNewEntry({ ...newEntry, journalCode: e.target.value })} className="w-full px-2 py-1.5 border rounded bg-white font-mono">
                  {(overview?.journals || []).map((j) => <option key={j.code} value={j.code}>{j.code}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Date</label>
                <input type="date" value={newEntry.entryDate} onChange={(e) => setNewEntry({ ...newEntry, entryDate: e.target.value })} className="w-full px-2 py-1.5 border rounded bg-white" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Compte PCG</label>
                <input value={newEntry.accountNumber} onChange={(e) => setNewEntry({ ...newEntry, accountNumber: e.target.value })} className="w-full px-2 py-1.5 border rounded bg-white font-mono" />
              </div>
              <div className="col-span-2">
                <label className="block font-semibold mb-1">Libellé *</label>
                <input value={newEntry.label} onChange={(e) => setNewEntry({ ...newEntry, label: e.target.value })} className="w-full px-2 py-1.5 border rounded bg-white" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Débit (€)</label>
                <input type="number" step="0.01" value={newEntry.debit} onChange={(e) => setNewEntry({ ...newEntry, debit: Number(e.target.value) })} className="w-full px-2 py-1.5 border rounded bg-white font-mono" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Crédit (€)</label>
                <input type="number" step="0.01" value={newEntry.credit} onChange={(e) => setNewEntry({ ...newEntry, credit: Number(e.target.value) })} className="w-full px-2 py-1.5 border rounded bg-white font-mono" />
              </div>
              <button onClick={createManualEntry} disabled={busy} className="px-3 py-1.5 bg-emerald-600 text-white font-semibold rounded">
                Ajouter
              </button>
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-2 py-2 text-center">Pointé</th>
                  <th className="px-3 py-2 text-left">Date</th>
                  <th className="px-2 py-2 text-left">Jrn</th>
                  <th className="px-3 py-2 text-left">Compte</th>
                  <th className="px-3 py-2 text-left">Pièce</th>
                  <th className="px-3 py-2 text-left">Libellé</th>
                  <th className="px-3 py-2 text-right">Débit</th>
                  <th className="px-3 py-2 text-right">Crédit</th>
                  <th className="px-3 py-2 text-left">Pointé par</th>
                  <th className="px-2 py-2 text-right">Suppr.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredEntries.slice(0, 250).map((e) => (
                  <tr key={e.id} className={e.isPointed ? 'bg-emerald-50/30' : 'hover:bg-slate-50'}>
                    <td className="px-2 py-2 text-center">
                      <button onClick={() => togglePointEntry(e)} title="Pointer / dépointer cette écriture">
                        {e.isPointed ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 inline" />
                        ) : (
                          <Circle className="w-4 h-4 text-slate-300 hover:text-blue-600 inline" />
                        )}
                      </button>
                    </td>
                    <td className="px-3 py-2 font-mono">{e.entryDate}</td>
                    <td className="px-2 py-2 font-mono font-bold text-[#1D4ED8]">{e.journalCode}</td>
                    <td className="px-3 py-2 font-mono">{e.accountNumber}</td>
                    <td className="px-3 py-2 font-mono text-slate-500">{e.pieceRef || e.entryNumber}</td>
                    <td className="px-3 py-2 text-slate-900">{e.label}</td>
                    <td className="px-3 py-2 text-right font-mono">{e.debit > 0 ? formatEur(e.debit) : ''}</td>
                    <td className="px-3 py-2 text-right font-mono">{e.credit > 0 ? formatEur(e.credit) : ''}</td>
                    <td className="px-3 py-2 text-[11px] text-slate-500">{e.pointedBy || '—'}</td>
                    <td className="px-2 py-2 text-right">
                      <button
                        onClick={() =>
                          requestDelete({
                            title: 'Supprimer cette écriture comptable',
                            itemName: `${e.journalCode} ${e.accountNumber}`,
                            description: e.label,
                            canDelete,
                            onConfirm: async () => {
                              await apiFetch(`/api/accounting/entries/${e.id}`, { method: 'DELETE' });
                              await loadOverview();
                            },
                          })
                        }
                        className="p-1 text-red-600 hover:bg-red-50 rounded"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
                {filteredEntries.length === 0 && (
                  <tr>
                    <td colSpan={10} className="px-4 py-10 text-center text-slate-400">
                      Aucune écriture. Cliquez sur « Synchroniser les commandes (VE) » pour générer vos premières écritures automatiquement.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: RELEVES BANCAIRES */}
      {tab === 'bank' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
          <div className="lg:col-span-4 space-y-3">
            {canWrite && (
              <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-2.5">
                <h3 className="font-bold text-slate-900">Importer un relevé bancaire (CSV)</h3>
                <input
                  value={bankForm.bankName}
                  onChange={(e) => setBankForm({ ...bankForm, bankName: e.target.value })}
                  placeholder="Nom de la banque"
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    value={bankForm.periodLabel}
                    onChange={(e) => setBankForm({ ...bankForm, periodLabel: e.target.value })}
                    placeholder="2026-11"
                    className="px-2.5 py-1.5 border border-slate-300 rounded font-mono"
                  />
                  <input
                    value={bankForm.iban}
                    onChange={(e) => setBankForm({ ...bankForm, iban: e.target.value })}
                    placeholder="IBAN (optionnel)"
                    className="px-2.5 py-1.5 border border-slate-300 rounded font-mono"
                  />
                </div>
                <textarea
                  rows={5}
                  value={bankForm.csvText}
                  onChange={(e) => setBankForm({ ...bankForm, csvText: e.target.value })}
                  placeholder={'Collez vos lignes CSV (Date;Libellé;Montant;Réf) :\n2026-11-02;VIREMENT STRIPE;1240.50;STR01\n2026-11-04;FACTURE BIGBUY;-412.00;BB88'}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono text-[11px]"
                />
                <button
                  onClick={importBankStatement}
                  disabled={busy}
                  className="w-full py-2 bg-[#1D4ED8] text-white font-semibold rounded hover:bg-blue-700"
                >
                  Importer le relevé
                </button>
              </div>
            )}

            <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100">
              {(overview?.bankStatements || []).map((st) => (
                <div
                  key={st.id}
                  onClick={() => setSelectedStatementId(st.id)}
                  className={`p-3 cursor-pointer flex items-center justify-between ${
                    activeStatement?.id === st.id ? 'bg-blue-50 border-l-4 border-[#1D4ED8]' : 'hover:bg-slate-50'
                  }`}
                >
                  <div>
                    <div className="font-bold text-slate-900">{st.bankName} — {st.periodLabel}</div>
                    <div className="text-[11px] text-slate-500">
                      {(st.lines || []).filter((l) => l.isPointed).length} / {(st.lines || []).length} pointée(s)
                    </div>
                  </div>
                  <button
                    onClick={(ev) => {
                      ev.stopPropagation();
                      requestDelete({
                        title: 'Supprimer le relevé bancaire',
                        itemName: `${st.bankName} (${st.periodLabel})`,
                        description: 'Toutes les lignes de ce relevé seront supprimées.',
                        canDelete,
                        onConfirm: async () => {
                          await apiFetch(`/api/accounting/bank-statements/${st.id}`, { method: 'DELETE' });
                          await loadOverview();
                        },
                      });
                    }}
                    className="p-1 text-red-600 hover:bg-red-50 rounded"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
              {(overview?.bankStatements || []).length === 0 && (
                <div className="p-6 text-center text-slate-400">Aucun relevé importé.</div>
              )}
            </div>
          </div>

          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-lg overflow-x-auto">
            {activeStatement ? (
              <table className="w-full text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-3 py-2 text-center">Rapproché</th>
                    <th className="px-3 py-2 text-left">Date</th>
                    <th className="px-3 py-2 text-left">Libellé bancaire</th>
                    <th className="px-3 py-2 text-right">Montant</th>
                    <th className="px-3 py-2 text-left">Pointé par</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(activeStatement.lines || []).map((l) => (
                    <tr key={l.id} className={l.isPointed ? 'bg-emerald-50/40' : 'hover:bg-slate-50'}>
                      <td className="px-3 py-2 text-center">
                        <button
                          onClick={async () => {
                            await apiFetch(`/api/accounting/bank-lines/${l.id}/point`, {
                              method: 'POST',
                              body: JSON.stringify({ isPointed: !l.isPointed }),
                            });
                            await loadOverview();
                          }}
                        >
                          {l.isPointed ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 inline" />
                          ) : (
                            <Circle className="w-4 h-4 text-slate-300 hover:text-blue-600 inline" />
                          )}
                        </button>
                      </td>
                      <td className="px-3 py-2 font-mono">{l.txDate}</td>
                      <td className="px-3 py-2 font-medium text-slate-900">
                        {l.label} {l.reference ? <span className="text-slate-400 font-mono">({l.reference})</span> : null}
                      </td>
                      <td className={`px-3 py-2 text-right font-mono font-bold ${l.amount >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>
                        {l.amount >= 0 ? '+' : ''}{formatEur(l.amount)}
                      </td>
                      <td className="px-3 py-2 text-[11px] text-slate-500">{l.pointedBy || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div className="p-12 text-center text-slate-400">Importez ou sélectionnez un relevé bancaire à gauche.</div>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: TVA CA3 */}
      {tab === 'vat' && s && (
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Préparation Déclaration TVA — CA3 (France)</h3>
              <p className="text-slate-500">Calcul automatique depuis vos écritures comptables (comptes 70x, 4457x et 4456x).</p>
            </div>
            <div className="flex items-center gap-2">
              <input
                value={vatPeriod}
                onChange={(e) => setVatPeriod(e.target.value)}
                placeholder="2026-11"
                className="px-2.5 py-1.5 border border-slate-300 rounded font-mono w-32"
              />
              <button
                onClick={async () => {
                  const fileName = downloadVatCa3Pdf({
                    companyName: data.company?.companyName || 'Ma Société',
                    siret: data.company?.siret,
                    vatNumber: data.company?.vatNumber,
                    periodLabel: vatPeriod,
                    totalSalesHt: s.totalSalesHt,
                    totalPurchasesHt: s.totalPurchasesHt,
                    vatCollected: s.vatCollected,
                    vatDeductible: s.vatDeductible,
                    vatNetDue: s.vatNetDue,
                    vatByRate: s.vatByRate,
                  });
                  await apiFetch('/api/accounting/export-logs', {
                    method: 'POST',
                    body: JSON.stringify({
                      format: 'tva_ca3_pdf',
                      fileName,
                      rowCount: s.vatByRate.length,
                      totalDebit: s.vatDeductible,
                      totalCredit: s.vatCollected,
                      notes: `PDF TVA CA3 période ${vatPeriod}`,
                    }),
                  });
                  await loadOverview();
                  onToast(`PDF ${fileName} téléchargé.`);
                }}
                className="px-3 py-1.5 bg-[#1D4ED8] text-white font-semibold rounded flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                Télécharger PDF TVA CA3
              </button>
            </div>
          </div>

          <table className="w-full border border-slate-200 rounded overflow-hidden">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="px-3 py-2 text-left">Taux de TVA</th>
                <th className="px-3 py-2 text-right">Base HT ventes</th>
                <th className="px-3 py-2 text-right">TVA collectée (4457x)</th>
                <th className="px-3 py-2 text-right">TVA déductible (4456x)</th>
                <th className="px-3 py-2 text-right">Solde net</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {s.vatByRate.map((r) => (
                <tr key={r.rate}>
                  <td className="px-3 py-2 font-bold">{r.rate}%</td>
                  <td className="px-3 py-2 text-right font-mono">{formatEur(r.baseHt)}</td>
                  <td className="px-3 py-2 text-right font-mono">{formatEur(r.vatCollected)}</td>
                  <td className="px-3 py-2 text-right font-mono">{formatEur(r.vatDeductible)}</td>
                  <td className="px-3 py-2 text-right font-mono font-bold">{formatEur(r.vatCollected - r.vatDeductible)}</td>
                </tr>
              ))}
              <tr className="bg-blue-50 font-bold">
                <td className="px-3 py-2.5">TOTAL CA3</td>
                <td className="px-3 py-2.5 text-right font-mono">{formatEur(s.totalSalesHt)}</td>
                <td className="px-3 py-2.5 text-right font-mono">{formatEur(s.vatCollected)}</td>
                <td className="px-3 py-2.5 text-right font-mono">{formatEur(s.vatDeductible)}</td>
                <td className="px-3 py-2.5 text-right font-mono text-[#1D4ED8]">{formatEur(s.vatNetDue)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 6: PLAN COMPTABLE & JOURNAUX */}
      {tab === 'pcg' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-lg p-4 space-y-3">
            <h3 className="font-bold text-slate-900">Plan Comptable Général (PCG France / Codes EBP)</h3>
            {canWrite && (
              <div className="grid grid-cols-5 gap-2">
                <input value={newAccount.accountNumber} onChange={(e) => setNewAccount({ ...newAccount, accountNumber: e.target.value })} placeholder="N° (ex: 626000)" className="px-2 py-1.5 border rounded font-mono" />
                <input value={newAccount.label} onChange={(e) => setNewAccount({ ...newAccount, label: e.target.value })} placeholder="Libellé du compte" className="col-span-2 px-2 py-1.5 border rounded" />
                <select value={newAccount.accountType} onChange={(e) => setNewAccount({ ...newAccount, accountType: e.target.value as any })} className="px-2 py-1.5 border rounded">
                  <option value="produit">Produit</option>
                  <option value="charge">Charge</option>
                  <option value="tva">TVA</option>
                  <option value="client">Client</option>
                  <option value="fournisseur">Fournisseur</option>
                  <option value="banque">Banque</option>
                  <option value="general">Général</option>
                </select>
                <button
                  onClick={async () => {
                    if (!newAccount.accountNumber || !newAccount.label) return;
                    await apiFetch('/api/accounting/accounts', { method: 'POST', body: JSON.stringify(newAccount) });
                    setNewAccount({ accountNumber: '', label: '', accountClass: 6, accountType: 'charge', vatRate: 20, ebpCode: '' });
                    await loadOverview();
                    onToast('Compte PCG ajouté.');
                  }}
                  className="bg-[#1D4ED8] text-white font-semibold rounded px-2"
                >
                  + Ajouter
                </button>
              </div>
            )}
            <div className="max-h-[420px] overflow-y-auto border border-slate-200 rounded">
              <table className="w-full">
                <thead className="bg-slate-50 border-b border-slate-200 sticky top-0">
                  <tr>
                    <th className="px-3 py-1.5 text-left">Compte</th>
                    <th className="px-3 py-1.5 text-left">Libellé</th>
                    <th className="px-3 py-1.5 text-left">Type</th>
                    <th className="px-3 py-1.5 text-left">Code EBP</th>
                    <th className="px-2 py-1.5 text-right"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(overview?.accounts || []).map((a) => (
                    <tr key={a.id} className="hover:bg-slate-50">
                      <td className="px-3 py-1.5 font-mono font-bold">{a.accountNumber}</td>
                      <td className="px-3 py-1.5">{a.label}</td>
                      <td className="px-3 py-1.5 text-slate-500">{a.accountType}</td>
                      <td className="px-3 py-1.5 font-mono text-slate-500">{a.ebpCode || a.accountNumber}</td>
                      <td className="px-2 py-1.5 text-right">
                        <button
                          onClick={() =>
                            requestDelete({
                              title: 'Supprimer le compte comptable',
                              itemName: a.accountNumber,
                              description: a.label,
                              canDelete,
                              onConfirm: async () => {
                                await apiFetch(`/api/accounting/accounts/${a.id}`, { method: 'DELETE' });
                                await loadOverview();
                              },
                            })
                          }
                          className="text-red-600 p-1 hover:bg-red-50 rounded"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="lg:col-span-4 bg-white border border-slate-200 rounded-lg p-4 space-y-3">
            <h3 className="font-bold text-slate-900">Journaux comptables</h3>
            {canWrite && (
              <div className="space-y-2">
                <div className="grid grid-cols-3 gap-2">
                  <input value={newJournal.code} onChange={(e) => setNewJournal({ ...newJournal, code: e.target.value })} placeholder="Code" className="px-2 py-1.5 border rounded font-mono uppercase" />
                  <input value={newJournal.name} onChange={(e) => setNewJournal({ ...newJournal, name: e.target.value })} placeholder="Nom du journal" className="col-span-2 px-2 py-1.5 border rounded" />
                </div>
                <button
                  onClick={async () => {
                    if (!newJournal.code || !newJournal.name) return;
                    await apiFetch('/api/accounting/journals', { method: 'POST', body: JSON.stringify(newJournal) });
                    setNewJournal({ code: '', name: '', journalType: 'od', defaultCounterpartAccount: '' });
                    await loadOverview();
                    onToast('Journal créé.');
                  }}
                  className="w-full py-1.5 bg-slate-900 text-white font-semibold rounded"
                >
                  + Ajouter journal
                </button>
              </div>
            )}
            <div className="divide-y divide-slate-100 border border-slate-200 rounded">
              {(overview?.journals || []).map((j) => (
                <div key={j.id} className="px-3 py-2 flex items-center justify-between">
                  <div>
                    <span className="font-mono font-bold text-[#1D4ED8] mr-2">{j.code}</span>
                    <span className="font-medium text-slate-800">{j.name}</span>
                  </div>
                  <button
                    onClick={() =>
                      requestDelete({
                        title: 'Supprimer le journal comptable',
                        itemName: j.code,
                        description: j.name,
                        canDelete,
                        onConfirm: async () => {
                          await apiFetch(`/api/accounting/journals/${j.id}`, { method: 'DELETE' });
                          await loadOverview();
                        },
                      })
                    }
                    className="text-red-600 p-1 hover:bg-red-50 rounded"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 7: INVENTAIRE & VALORISATION STOCK PDF */}
      {tab === 'inventory' && (
        <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Inventaire & Valorisation Stock Réel (avec rayons / emplacements dépôt)</h3>
              <p className="text-slate-500">
                {filteredInventory.length} ligne(s) · {filteredInventory.reduce((acc, i) => acc + i.stockInternal, 0)} unité(s) · Valeur achat HT :{' '}
                <span className="font-bold text-slate-900">
                  {formatEur(filteredInventory.reduce((acc, i) => acc + i.stockInternal * i.unitCostHt, 0))}
                </span>
              </p>
            </div>
            <div className="flex items-center gap-2">
              <select value={rayonFilter} onChange={(e) => setRayonFilter(e.target.value)} className="px-2.5 py-1.5 border border-slate-300 rounded">
                <option value="all">Tous les rayons ({rayons.length})</option>
                {rayons.map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
              <button
                onClick={async () => {
                  const fileName = downloadInventoryValuationPdf({
                    companyName: data.company?.companyName || 'Ma Société',
                    siret: data.company?.siret,
                    items: filteredInventory,
                  });
                  await apiFetch('/api/accounting/export-logs', {
                    method: 'POST',
                    body: JSON.stringify({
                      format: 'inventaire_pdf',
                      fileName,
                      rowCount: filteredInventory.length,
                      totalDebit: filteredInventory.reduce((acc, i) => acc + i.stockInternal * i.unitCostHt, 0),
                      totalCredit: filteredInventory.reduce((acc, i) => acc + i.stockInternal * i.unitSaleTtc, 0),
                      notes: `Inventaire valorisé (${rayonFilter === 'all' ? 'tous rayons' : rayonFilter})`,
                    }),
                  });
                  await loadOverview();
                  onToast(`Inventaire PDF ${fileName} téléchargé.`);
                }}
                className="px-3 py-1.5 bg-[#1D4ED8] text-white font-semibold rounded flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                Exporter Inventaire PDF
              </button>
            </div>
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded max-h-[460px]">
            <table className="w-full">
              <thead className="bg-slate-50 border-b border-slate-200 sticky top-0">
                <tr>
                  <th className="px-3 py-2 text-left">Rayon / Empl.</th>
                  <th className="px-3 py-2 text-left">SKU</th>
                  <th className="px-3 py-2 text-left">EAN-13</th>
                  <th className="px-3 py-2 text-left">Produit / Déclinaison</th>
                  <th className="px-3 py-2 text-right">Stock réel</th>
                  <th className="px-3 py-2 text-right">Achat HT unit.</th>
                  <th className="px-3 py-2 text-right">Valeur Achat HT</th>
                  <th className="px-3 py-2 text-right">Valeur Vente TTC</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredInventory.map((it, idx) => (
                  <tr key={`${it.sku}-${idx}`} className="hover:bg-slate-50">
                    <td className="px-3 py-1.5 font-mono font-semibold text-blue-700">{it.rayon}</td>
                    <td className="px-3 py-1.5 font-mono">{it.sku}</td>
                    <td className="px-3 py-1.5 font-mono text-slate-500">{it.ean13 || '—'}</td>
                    <td className="px-3 py-1.5 text-slate-900">{it.name}</td>
                    <td className="px-3 py-1.5 text-right font-mono font-bold">{it.stockInternal}</td>
                    <td className="px-3 py-1.5 text-right font-mono">{formatEur(it.unitCostHt)}</td>
                    <td className="px-3 py-1.5 text-right font-mono font-semibold">{formatEur(it.stockInternal * it.unitCostHt)}</td>
                    <td className="px-3 py-1.5 text-right font-mono">{formatEur(it.stockInternal * it.unitSaleTtc)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB FACTUR-X & E-INVOICING B2B (NORMES FR / EN 16931 / PDP) */}
      {tab === 'facturx' && (
        <div className="space-y-4 text-xs">
          <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Facturation électronique Factur-X (EN 16931) & e-Invoicing B2B / PDP
                </h3>
                <p className="text-slate-500">
                  Générez des factures structurées XML CII conformes à la réforme française 2026/2027 (Chorus Pro & Plateformes de Dématérialisation Partenaires).
                </p>
              </div>
              {facturxData?.seller && (
                <span
                  className={`px-2.5 py-1 rounded-full font-semibold text-[11px] ${
                    facturxData.seller.readyForEinvoicing
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'bg-amber-50 text-amber-800 border border-amber-200'
                  }`}
                >
                  {facturxData.seller.readyForEinvoicing
                    ? `Émetteur prêt — SIREN ${facturxData.seller.siren} · TVA ${facturxData.seller.vatNumber}`
                    : 'Complétez SIREN (9 chiffres) & N° TVA intra dans Paramétrage › Société'}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-1">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Profil Factur-X</label>
                <select
                  value={fxProfile}
                  onChange={(e) => setFxProfile(e.target.value as any)}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                >
                  <option value="EN16931">EN 16931 (Comfort — B2B Standard)</option>
                  <option value="BASIC_WL">BASIC WL (En-têtes uniquement)</option>
                  <option value="EXTENDED">EXTENDED (Complet étendu)</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Catégorie d’opération</label>
                <select
                  value={fxCategory}
                  onChange={(e) => setFxCategory(e.target.value as any)}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                >
                  <option value="BIENS">Livraison de biens (e-commerce)</option>
                  <option value="SERVICES">Prestation de services</option>
                  <option value="MIXTE">Opération mixte (biens + services)</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Échéance paiement (jours)</label>
                <input
                  type="number"
                  min={0}
                  max={120}
                  value={fxDueDays}
                  onChange={(e) => setFxDueDays(Number(e.target.value || 30))}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                />
              </div>
              <div className="flex items-end pb-1">
                <label className="inline-flex items-center gap-2 cursor-pointer font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={fxVatDebits}
                    onChange={(e) => setFxVatDebits(e.target.checked)}
                  />
                  Option TVA sur les débits
                </label>
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 font-bold text-slate-700 flex items-center justify-between">
              <span>Commandes & Factures prêtes pour Factur-X ({facturxData?.orders.length || 0})</span>
              <button
                type="button"
                onClick={() => setFacturxData(null)}
                className="text-[11px] font-semibold text-blue-700 hover:underline cursor-pointer"
              >
                Actualiser la liste
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-slate-50/70 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-3 py-2 text-left">Réf.</th>
                    <th className="px-3 py-2 text-left">Date</th>
                    <th className="px-3 py-2 text-left">Client / Société B2B</th>
                    <th className="px-3 py-2 text-left">SIRET B2B (optionnel)</th>
                    <th className="px-3 py-2 text-left">TVA Intra B2B</th>
                    <th className="px-3 py-2 text-right">TTC</th>
                    <th className="px-3 py-2 text-right">Factur-X XML</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(facturxData?.orders || []).map((ord) => {
                    const ov = fxBuyerOverrides[ord.id] || {
                      company: ord.customerCompany || ord.customerName,
                      siret: '',
                      vat: ord.customerVat || '',
                    };
                    return (
                      <tr key={ord.id} className="hover:bg-slate-50">
                        <td className="px-3 py-2 font-mono font-bold text-slate-900">{ord.reference}</td>
                        <td className="px-3 py-2 text-slate-500">
                          {new Date(ord.createdAt).toLocaleDateString('fr-FR')}
                        </td>
                        <td className="px-3 py-2">
                          <input
                            value={ov.company}
                            onChange={(e) =>
                              setFxBuyerOverrides((prev) => ({
                                ...prev,
                                [ord.id]: { ...ov, company: e.target.value },
                              }))
                            }
                            className="px-2 py-1 border border-slate-200 rounded bg-white w-44"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <input
                            value={ov.siret}
                            onChange={(e) =>
                              setFxBuyerOverrides((prev) => ({
                                ...prev,
                                [ord.id]: { ...ov, siret: e.target.value },
                              }))
                            }
                            placeholder="14 chiffres"
                            className="px-2 py-1 border border-slate-200 rounded bg-white font-mono w-32"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <input
                            value={ov.vat}
                            onChange={(e) =>
                              setFxBuyerOverrides((prev) => ({
                                ...prev,
                                [ord.id]: { ...ov, vat: e.target.value },
                              }))
                            }
                            placeholder="FR..."
                            className="px-2 py-1 border border-slate-200 rounded bg-white font-mono w-32"
                          />
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-semibold">
                          {formatEur(ord.totalTtc)}
                        </td>
                        <td className="px-3 py-2 text-right">
                          <button
                            type="button"
                            disabled={busy || !canWrite}
                            onClick={async () => {
                              setBusy(true);
                              try {
                                const r = await apiFetch<any>('/api/accounting/facturx/generate', {
                                  method: 'POST',
                                  body: JSON.stringify({
                                    orderId: ord.id,
                                    profile: fxProfile,
                                    buyerCompany: ov.company,
                                    buyerSiret: ov.siret,
                                    buyerVatNumber: ov.vat,
                                    operationCategory: fxCategory,
                                    vatOnDebits: fxVatDebits,
                                    paymentDueDays: fxDueDays,
                                  }),
                                });
                                setFxXmlPreview({
                                  fileName: r.fileName,
                                  xmlContent: r.xmlContent,
                                  eReportingPayload: r.eReportingPayload,
                                });
                                await loadOverview();
                                onToast(`Factur-X ${r.invoiceNumber} généré (${fxProfile}).`);
                              } catch (err: any) {
                                onToast(err?.message || 'Erreur génération Factur-X.', 'error');
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="px-2.5 py-1 bg-indigo-700 hover:bg-indigo-800 text-white font-semibold rounded inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <Download className="w-3 h-3" />
                            Générer XML
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                  {(facturxData?.orders || []).length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                        Aucune commande facturable trouvée.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {fxXmlPreview && (
            <div className="bg-slate-900 text-slate-100 rounded-lg p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-mono font-bold text-emerald-300">{fxXmlPreview.fileName}</div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      downloadTextFile(fxXmlPreview.fileName, fxXmlPreview.xmlContent, 'application/xml;charset=utf-8')
                    }
                    className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded cursor-pointer"
                  >
                    Télécharger XML Factur-X
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      downloadTextFile(
                        fxXmlPreview.fileName.replace(/\.xml$/i, '-ereporting.json'),
                        JSON.stringify(fxXmlPreview.eReportingPayload, null, 2),
                        'application/json;charset=utf-8'
                      )
                    }
                    className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded cursor-pointer"
                  >
                    Télécharger Lot e-Reporting PDP (.json)
                  </button>
                  <button
                    type="button"
                    onClick={() => setFxXmlPreview(null)}
                    className="p-1 text-slate-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <pre className="text-[11px] font-mono bg-slate-950 p-3 rounded overflow-x-auto max-h-72 text-sky-200">
                {fxXmlPreview.xmlContent}
              </pre>
            </div>
          )}
        </div>
      )}

      {/* TAB 8: MATCHING & EXPORTS EBP / FEC */}
      {tab === 'exports' && (
        <div className="space-y-4 text-xs">
          {fecAudit && (
            <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-bold text-slate-900">
                    Audit de conformité FEC DGFiP (Article A.47 A-1 du LPF)
                  </h4>
                  <p className="text-slate-500">
                    Nom de fichier normé attendu : <code className="font-mono text-slate-800">{fecAudit.expectedFileName}</code>
                  </p>
                </div>
                <span
                  className={`px-3 py-1 rounded-full font-bold text-xs ${
                    fecAudit.scorePct === 100
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'bg-amber-50 text-amber-800 border border-amber-200'
                  }`}
                >
                  Conformité FEC : {fecAudit.scorePct}%
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
                {fecAudit.checks.map((c) => (
                  <div
                    key={c.key}
                    className={`p-2.5 rounded border ${
                      c.ok ? 'bg-emerald-50/50 border-emerald-200' : 'bg-amber-50/70 border-amber-200'
                    }`}
                  >
                    <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                      <CheckCircle2 className={`w-3.5 h-3.5 shrink-0 ${c.ok ? 'text-emerald-600' : 'text-amber-600'}`} />
                      <span className="truncate">{c.label}</span>
                    </div>
                    <div className="text-[11px] text-slate-600 mt-1">{c.detail}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Exports comptables (EBP OpenLine, EBP TXT, FEC DGFiP normé)</h3>
                <p className="text-slate-500">Protection anti-injection CSV activée et séparateurs français conformes.</p>
              </div>
              <button
                onClick={onOpenMatching}
                className="px-3 py-1.5 border border-blue-200 bg-blue-50 text-[#1D4ED8] font-semibold rounded flex items-center gap-1.5 hover:bg-blue-100"
              >
                <GitCompareArrows className="w-3.5 h-3.5" />
                Configurer le Matching EBP ({overview?.mappings.length || 0} règles)
              </button>
            </div>
            <div className="flex flex-wrap items-end gap-3 pt-1">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Du (optionnel)</label>
                <input type="date" value={exportStart} onChange={(e) => setExportStart(e.target.value)} className="px-2.5 py-1.5 border border-slate-300 rounded" />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Au (optionnel)</label>
                <input type="date" value={exportEnd} onChange={(e) => setExportEnd(e.target.value)} className="px-2.5 py-1.5 border border-slate-300 rounded" />
              </div>
              <button onClick={() => runExport('ebp_csv')} disabled={busy} className="px-3.5 py-2 bg-[#1D4ED8] text-white font-semibold rounded hover:bg-blue-700 flex items-center gap-1.5">
                <Download className="w-3.5 h-3.5" />
                Export EBP OpenLine (.csv ;)
              </button>
              <button onClick={() => runExport('ebp_txt')} disabled={busy} className="px-3.5 py-2 bg-slate-800 text-white font-semibold rounded hover:bg-slate-900 flex items-center gap-1.5">
                <Download className="w-3.5 h-3.5" />
                Export EBP Classique (.txt)
              </button>
              <button onClick={() => runExport('fec_dgfip')} disabled={busy} className="px-3.5 py-2 bg-emerald-700 text-white font-semibold rounded hover:bg-emerald-800 flex items-center gap-1.5">
                <Download className="w-3.5 h-3.5" />
                Export FEC DGFiP (.txt TAB)
              </button>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 font-bold text-slate-700 flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-1.5">
                <History className="w-3.5 h-3.5" />
                Historique des imports & exports comptables ({overview?.exportLogs.length || 0})
              </span>
              <LogPeriodPurgeBar
                section="accounting_export_logs"
                sectionLabel="Historique Comptabilité EBP"
                onPurged={loadOverview}
                onToast={onToast}
                canDelete={canDelete}
                requestDelete={requestDelete}
                compact
              />
            </div>
            <table className="w-full">
              <thead className="bg-slate-50/70 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-3 py-2 text-left">Date</th>
                  <th className="px-3 py-2 text-left">Sens</th>
                  <th className="px-3 py-2 text-left">Format</th>
                  <th className="px-3 py-2 text-left">Fichier</th>
                  <th className="px-3 py-2 text-right">Lignes</th>
                  <th className="px-3 py-2 text-left">Opérateur</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(overview?.exportLogs || []).map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50">
                    <td className="px-3 py-2 font-mono text-slate-500">{new Date(log.createdAt).toLocaleString('fr-FR')}</td>
                    <td className="px-3 py-2">
                      <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${log.direction === 'export' ? 'bg-blue-50 text-blue-700' : 'bg-indigo-50 text-indigo-700'}`}>
                        {log.direction}
                      </span>
                    </td>
                    <td className="px-3 py-2 font-mono">{log.format}</td>
                    <td className="px-3 py-2 font-medium text-slate-900">{log.fileName}</td>
                    <td className="px-3 py-2 text-right font-mono">{log.rowCount}</td>
                    <td className="px-3 py-2 text-slate-600">{log.createdBy}</td>
                  </tr>
                ))}
                {(overview?.exportLogs || []).length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                      Aucun import ou export enregistré.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ONGLET GESTION SOCIÉTÉ, BALANCE, TVA OSS UE & ASSISTANT IA */}
      {tab === 'corporate_docs' && (
        <EbpCorporateAndAiTab
          data={data}
          entries={overview?.entries || []}
          canWrite={canWrite}
          onToast={onToast}
        />
      )}

      {/* In-app PDF Preview Modal */}
      {previewDoc && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-4xl h-[85vh] flex flex-col overflow-hidden">
            <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between">
              <div className="text-sm font-bold truncate">{previewDoc.title} ({previewDoc.fileName})</div>
              <div className="flex items-center gap-2">
                <a
                  href={previewDoc.dataUrl}
                  download={previewDoc.fileName}
                  className="px-3 py-1 bg-blue-600 hover:bg-blue-700 rounded text-xs font-semibold"
                >
                  Télécharger
                </a>
                <button onClick={() => setPreviewDoc(null)} className="p-1 hover:bg-white/10 rounded">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <iframe src={previewDoc.dataUrl} title={previewDoc.title} className="flex-1 w-full bg-slate-100" />
          </div>
        </div>
      )}
      </AttachedSubTabsHost>
      )}
    </div>
  );
}
